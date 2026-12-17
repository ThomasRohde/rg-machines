import { electrical, reach } from '../props/power-layout'
import { wet } from '../props/water-layout'
import type { Machine, Take } from '../model'
import type { Workshop } from '../workshop'
import { Editor } from '../documents/editor'
import { machineFrom, MAX_MOVERS, MAX_PARTS, movers } from '../documents/format'
import { openMounts, placementProblem } from '../documents/placement'
import { clocked } from '../props/gearing'
import { primarySurface, workSurfaceHeight } from '../physics/surfaces'
import { runSimulation } from '../simulation'
import { missing, partDetails, position, readTake, unknownPart, type Recording } from './report'

type Trial = Recording & {revision:string;take:Take}

function validate(doc:Machine) {
  const count=movers(doc)
  const problem=placementProblem(doc.parts,undefined,doc.space)
  const outside=doc.parts.find(p=>workSurfaceHeight(doc.space,p.pos[0],p.pos[2])===undefined)
  const error=problem || (outside ? outside.name+' is outside the work area.' :
    count===0 && !doc.parts.some(wet) && !doc.parts.some(electrical) ? 'Add a moving part to run the machine.' : null)
  const openEnds=doc.parts.filter(p=>p.ends && !clocked(p) &&
    (!p.ends[0] || p.kind!=='drum' && !p.ends[1] || p.kind==='lead' && (reach(p,doc.parts)??Infinity)>p.length+.0001)).map(p=>p.id)
  return {canSimulate:!error,error,movingPieces:count,
    unsupportedMounts:openMounts(doc).map(p=>p.id),openEnds}
}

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
  proposed=false
  trials=0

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
  status() {
    return {
      revision:this.revision,startedFrom:this.source,name:this.doc.name,partCount:this.doc.parts.length,space:this.doc.space,
      durationSeconds:this.doc.duration,proposed:this.proposed,running:this.running,
      takeId:this.current?.takeId??null,previousTakeId:(this.current?this.previous:this.last??this.previous)?.takeId??null,
      validation:this.validation,
    }
  }
  info() {
    const {pos,size}=primarySurface(this.doc.space)
    return {...this.status(),maxParts:MAX_PARTS,maxMovingPieces:MAX_MOVERS,
      surface:{centerMm:position([pos[0],pos[1]+size[1]/2,pos[2]]),widthMm:size[0]*1000,depthMm:size[2]*1000}}
  }
  edit(action:(editor:Editor)=>string[]) {
    // All operations use a throwaway editor. Publish once, only after the full batch validates.
    const editor=new Editor(this.doc)
    const ids=action(editor)
    if (editor.doc===this.doc) throw new Error('Specify a change to the draft.')
    const validation=validate(editor.doc)
    this.doc=editor.doc
    this.revision=crypto.randomUUID()
    this.validation=validation
    this.s.sync()
    return {...this.status(),parts:ids.map(id=>{
      const part=this.doc.parts.find(p=>p.id===id)!
      return {id,kind:part.kind,name:part.name,...partDetails(part)}
    })}
  }
  cancel() { this.job?.abort() }
  async simulate(partIds?:string[],signal?:AbortSignal) {
    if (missing(this.doc,partIds)) return unknownPart
    if (!this.validation.canSimulate) return {error:'INVALID_DESIGN',message:this.validation.error,validation:this.validation}
    if (signal?.aborted) return {error:'CANCELLED'}
    const job=this.job=new AbortController()
    const cancel=()=>job.abort()
    signal?.addEventListener('abort',cancel,{once:true})
    this.s.changed()
    try {
      const take=await runSimulation(this.doc,job.signal)
      if (job.signal.aborted || this.stale || this.s.siteTools.draft!==this) return {error:'CANCELLED'}
      if (this.last) {
        const {takeId,source,take:{machine,hits,duration}}=this.last
        this.previous={takeId,source,take:{machine,hits,duration}}
      }
      this.last={take,takeId:this.s.siteTools.id(take.samples),source:'simulation',revision:this.revision}
      this.trials++
      return {...readTake(this.last,partIds),revision:this.revision,previousTakeId:this.previous?.takeId??null}
    } catch (e) {
      return job.signal.aborted ? {error:'CANCELLED'} : {error:'SIMULATION_FAILED',message:(e as Error).message}
    } finally {
      signal?.removeEventListener('abort',cancel)
      this.job=undefined
      this.s.changed()
    }
  }
}
