import type { CameraChoice, Workshop } from '../workshop'
import type { Machine, Take } from '../model'
import type { Marks } from '../viewport/annotations'
import type { Stage } from '../viewport/stage'
import type { follow } from './framing'

type Saved={
  machine:Machine
  camera:CameraChoice
  entered:boolean
  watch:boolean
  pose?:ReturnType<Stage['saveView']>
  time:number
  speed:number
  playing:boolean
}

/** One reversible viewing session per grant. Nothing here enters an editor or recording. */
export class Presentation {
  private saved?:Saved
  private resumeStudio?:()=>void
  selection?:string[]
  isolate?:string[]
  marks?:Marks
  following?:ReturnType<typeof follow>
  range?:{start:number;end:number;loop:boolean}
  constructor(private readonly s:Workshop) {}

  get active() { return !!this.saved }
  status(){
    return {active:this.active,highlightedIds:this.selection??[],isolatedIds:this.isolate??[],
      annotation:this.marks?.label??null,following:this.following?.bodyId??null,interval:this.range??null}
  }
  begin(entered=false){
    const s=this.s
    if(this.saved)return
    this.saved={machine:s.current,camera:s.camera,watch:s.watching,entered,
      pose:s.stage?.saveView(),time:s.clock.time(),speed:s.clock.speed,playing:s.clock.playing}
    this.resumeStudio=s.studio.suspend()
  }
  clear(){
    this.following=undefined
    this.selection=this.isolate=undefined
    this.marks=undefined
    this.range=undefined
  }
  /** Tear down before a user edit, a change of mode or a fresh take. */
  leave(){
    const saved=this.saved
    this.saved=undefined
    this.resumeStudio?.()
    this.resumeStudio=undefined
    this.clear()
    if(saved?.pose&&saved.watch===this.s.watching)this.s.stage?.restoreView(saved.pose)
  }
  checkMachine(){
    if(this.saved&&this.saved.machine!==this.s.current)this.leave()
  }
  restore(exit=true,resume=true) {
    const saved=this.saved
    if(!saved)return
    const s=this.s
    this.leave()
    if(saved.entered&&exit&&s.watching){s.build();return}
    if(saved.watch&&s.watching){
      s.stop()
      s.camera=saved.camera
      s.clock.rate(saved.speed)
      s.clock.seek(saved.time)
      if(saved.playing&&resume&&!document.hidden&&!s.busy)s.play()
    }
    s.sync()
  }

  async open(take:Take,signal?:AbortSignal) {
    const s=this.s
    const id=s.siteTools.projectId
    const cancelled=()=>signal?.aborted||id!==s.siteTools.projectId
    if(cancelled())return false
    if(s.watching){this.begin();return true}
    this.restore()
    const ready=s.siteTools.draft?s.previewDraft(false):s.present(take,false)
    this.begin(true)
    const abort=()=>{if(id===s.siteTools.projectId&&take===s.take)this.restore()}
    signal?.addEventListener('abort',abort,{once:true})
    try{
      await ready
      return !cancelled()&&s.watching&&s.take===take&&this.active&&!s.busy
    }finally{
      signal?.removeEventListener('abort',abort)
    }
  }

  advance() {
    const {range,s}=this
    if(!range||s.clock.time()<range.end)return
    if(range.loop)s.seek(range.start)
    else{
      this.range=undefined
      s.stop()
      s.seek(range.end)
    }
  }
}
