import type { Machine, Take } from '../model'
import type { Workshop } from '../workshop'
import { Editor } from '../documents/editor'
import { machineFrom, MAX_MOVERS, MAX_PARTS } from '../documents/format'
import { validate } from './validation'
import { report, type Experiment } from './experiment'
import type { Plan } from './sweep'
import { runExperiment } from './experiment-run'
import { primarySurface } from '../physics/surfaces'
import { evaluate, type Goal, type GoalSet, type Evaluation } from './goals'
import { runSimulation } from '../simulation'
import { missing, partDetails, position, readTake, unknownPart, type Recording } from './report'

type Trial = Recording & {revision:string;take:Take}

export { validate } from './validation'

/** An immutable editor snapshot plus two trials. Only the newest trial needs poses.
 * This object never writes to the workshop editor, its undo stack, URL or autosave. */
export class Draft {
  readonly base:Machine
  doc:Machine
  revision=crypto.randomUUID()
  validation:ReturnType<typeof validate>
  private last?:Trial
  private previous?:Recording
  private job?:AbortController
  progress?:{done:number;total:number}
  experiments:Experiment[]=[]
  selectedCandidate?:{experimentId:string;candidateId:string}
  goalSet?:GoalSet
  assessment?:Evaluation
  proposed=false
  trials=0
  reason?:string
  private checkpoints=new Map<string,{doc:Machine;revision:string;label:string;reason?:string}>()

  constructor(private readonly s:Workshop,doc:Machine,readonly source:'blank'|'current'|'example',original?:Recording) {
    this.base=s.doc
    this.doc=machineFrom(doc)
    this.validation=validate(this.doc)
    this.previous=original
  }
  get running() { return !!this.job }
  get current() { return this.last?.revision===this.revision ? this.last : undefined }
  get stale() { return this.base!==this.s.doc }
  findTake(id:string) {
    return [this.last,this.previous].find(r=>r?.takeId===id)
  }
  define(goals:Goal[]) {
    this.selectedCandidate=undefined
    this.goalSet={goals,base:this.doc,revision:this.revision,goalId:crypto.randomUUID()}
    this.assessment=this.current?evaluate(this.current.take,goals,this.doc):undefined
    this.s.changed()
  }
  status() {
    return {
      revision:this.revision,startedFrom:this.source,name:this.doc.name,partCount:this.doc.parts.length,space:this.doc.space,
      durationSeconds:this.doc.duration,proposed:this.proposed,running:this.running,
      takeId:this.current?.takeId??null,previousTakeId:(this.current?this.previous:this.last??this.previous)?.takeId??null,
      progress:this.progress,selectedCandidate:this.selectedCandidate,latestExperimentId:this.experiments[0]?.experimentId,
      validation:this.validation,goalId:this.goalSet?.goalId,goals:this.goalSet?.goals,evaluation:this.assessment,
    }
  }
  info() {
    const {pos,size}=primarySurface(this.doc.space)
    return {...this.status(),maxParts:MAX_PARTS,maxMovingPieces:MAX_MOVERS,
      surface:{centerMm:position([pos[0],pos[1]+size[1]/2,pos[2]]),widthMm:size[0]*1000,depthMm:size[2]*1000}}
  }
  checkpoint(action:'list'|'save'|'restore'|'remove',id?:string,label?:string) {
    if(action==='save'){
      if(id || !label)throw new Error('Save requires a label and no checkpointId.')
      if(this.checkpoints.size>=6)throw new Error('Six checkpoints retained. Remove one before saving.')
      id=crypto.randomUUID()
      this.checkpoints.set(id,{doc:this.doc,revision:this.revision,label,reason:this.reason})
    } else if(action==='restore'||action==='remove'){
      const point=id&&this.checkpoints.get(id)
      if(!point || label)throw new Error('Use a checkpointId from list with no label.')
      if(action==='restore'){
        this.install(point.doc)
        this.reason=point.reason
      } else this.checkpoints.delete(id!)
    } else if(label||id) throw new Error('List takes no label or checkpointId.')
    return {...this.status(),checkpointId:id,checkpoints:[...this.checkpoints].map(([checkpointId,p])=>
      ({checkpointId,label:p.label,revision:p.revision,name:p.doc.name,partCount:p.doc.parts.length}))}
  }
  checkpointDoc(id?:string) {
    if(!id)return this.base
    const point=this.checkpoints.get(id)
    if(!point)throw new Error('Unknown checkpoint. Use rg_checkpoint with action list.')
    return point.doc
  }
  install(doc:Machine) {
    const validation=validate(doc)
    this.doc=doc
    this.revision=crypto.randomUUID()
    this.validation=validation
    this.reason=undefined
    this.assessment=undefined
    this.selectedCandidate=undefined
    this.s.sync()
  }
  edit(action:(editor:Editor)=>string[]) {
    // All operations use a throwaway editor. Publish once, only after the full batch validates.
    const editor=new Editor(this.doc)
    const ids=action(editor)
    if (editor.doc===this.doc) throw new Error('Specify a change to the draft.')
    this.install(editor.doc)
    return {...this.status(),...(ids.length>16&&{changedIds:ids}),parts:ids.slice(0,16).map(id=>{
      const part=this.doc.parts.find(p=>p.id===id)!
      return {id,kind:part.kind,name:part.name,...partDetails(part)}
    })}
  }
  cancel() { this.job?.abort() }
  async experiment(plan:Plan,signal?:AbortSignal) {
    return this.work(signal,async(job,current)=>{
      const progress=(done:number)=>{
        if(!current())return
        this.progress={done,total:plan.trials}
        this.s.changed()
      }
      progress(0)
      const run=await runExperiment(plan,job,progress)
      if(!current())return {error:'CANCELLED'}
      this.experiments=[run,...this.experiments].slice(0,3)
      return report(run)
    },'EXPERIMENT_FAILED')
  }
  async simulate(partIds?:string[],signal?:AbortSignal) {
    if (missing(this.doc,partIds)) return unknownPart
    if (!this.validation.canSimulate) return {error:'INVALID_DESIGN',message:this.validation.error,validation:this.validation}
    return this.work(signal,async(job,current)=>{
      const take=await runSimulation(this.doc,job)
      if(!current())return {error:'CANCELLED'}
      if (this.last) {
        const {takeId,source,take:{machine,hits,duration}}=this.last
        this.previous={takeId,source,take:{machine,hits,duration}}
      }
      this.last={take,takeId:this.s.siteTools.id(take.samples),source:'simulation',revision:this.revision}
      this.assessment=this.goalSet?evaluate(take,this.goalSet.goals,this.goalSet.base):undefined
      this.trials++
      return {...readTake(this.last,partIds),goalId:this.goalSet?.goalId,evaluation:this.assessment,revision:this.revision,previousTakeId:this.previous?.takeId??null}
    },'SIMULATION_FAILED')
  }
  private async work(signal:AbortSignal|undefined,run:(job:AbortSignal,current:()=>boolean)=>Promise<object>,code:string){
    if(signal?.aborted)return {error:'CANCELLED'}
    const revision=this.revision
    const job=this.job=new AbortController()
    const current=()=>!job.signal.aborted&&!this.stale&&this.s.siteTools.draft===this&&revision===this.revision
    const cancel=()=>job.abort()
    signal?.addEventListener('abort',cancel,{once:true})
    this.s.changed()
    try {
      return await run(job.signal,current)
    } catch (e) {
      return current()?{error:code,message:(e as Error).message}:{error:'CANCELLED'}
    } finally {
      signal?.removeEventListener('abort',cancel)
      this.progress=undefined
      this.job=undefined
      this.s.changed()
    }
  }
}
