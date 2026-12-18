import { DirectionDesk } from './site-tools/direction'
import type { Workshop } from './workshop'
import type { Draft } from './site-tools/draft'
import { allows, permitted, type Access } from './site-tools/access'
import { diagnosticTools } from './site-tools/diagnose'
import { evidenceTools } from './site-tools/evidence'
import { cinemaTools, type PreparedExport } from './site-tools/cinema'
import { Presentation } from './site-tools/presentation'
import { visualTools } from './site-tools/visual'
import { spatialTools } from './site-tools/spatial'
import { discoveryTools } from './site-tools/discovery'
import { authoringTools } from './site-tools/authoring'
import { cursor, object, partIds, string, takeId, tool } from './site-tools/inputs'
import { indexOf, invalidCursor, missing, page, partDetails, readTake, staleTake, unknownPart, type Recording } from './site-tools/report'
import { diagnostics } from './diagnostics'

// Keep the experimental browser contract local. No global shim or fallback transport.
interface SiteTool {
  name: string
  description: string
  inputSchema: object
  outputSchema?: object
  annotations: {readOnlyHint:boolean; untrustedContentHint:boolean}
  execute: (input:unknown, options?:{signal?:AbortSignal}) => object
}
interface ModelContext {
  registerTool(tool:SiteTool, options:{signal:AbortSignal}): void | Promise<void>
}
interface ToolManager {
  registerTool(tool:Pick<SiteTool,'name'|'execute'> & {
    naturalLanguageProperties:Pick<SiteTool,'description'|'inputSchema'|'annotations'> & {outputSchema:object}
  }, options:{signal:AbortSignal}):void | Promise<void>
}
function browserContext() {
  try {
    if (!globalThis.isSecureContext || window.top!==window) return
    const api = (document as Document & {modelContext?:ModelContext}).modelContext
    if (typeof api?.registerTool==='function') return api
    // December 2026 draft. Prefer the document API of shipping hosts when both exist.
    const manager = (window as Window & {toolManager?:ToolManager}).toolManager
    if (typeof manager?.registerTool==='function') return {
      registerTool({name,execute,description,inputSchema,annotations,outputSchema={type:'object'}}, options) {
        return manager.registerTool({name,execute,naturalLanguageProperties:{
          description,inputSchema,outputSchema,annotations,
        }},options)
      },
    } satisfies ModelContext
  } catch { /* The browser may block access by policy. */ }
}

const eventId=string(80,'An eventId returned for this take by rg_read_take.')

/** One grant per open machine. Stop also invalidates callbacks retained by a host. */
export class SiteTools {
  private grant?: AbortController
  private ids = new WeakMap<object,string>()
  private registrations = 0
  level:Access='inspect'
  projectId=''
  lastTool?:string
  get authoring() {return this.registeredCount>0 && allows(this.level,'draft')}
  draft?:Draft
  pendingExport?:PreparedExport
  readonly director:DirectionDesk
  readonly presentation:Presentation
  constructor(private readonly s:Workshop) { this.director=new DirectionDesk(s); this.presentation=new Presentation(s) }
  get supported() { return !!browserContext() }
  get enabled() { return !!this.grant }
  get registeredCount() { return this.registrations }
  get registering() { return this.enabled && !this.registrations }

  /** Some hosts attach their registrar after the workshop first renders.
   * Recheck availability without granting access or reopening a previous grant. */
  watchSupport(known:boolean) {
    const refresh=()=>{
      const supported=this.supported
      if(known===supported)return
      known=supported
      this.s.changed()
    }
    refresh()
    const checks=known ? [] : [250,1000,3000,10000].map(ms=>window.setTimeout(refresh,ms))
    window.addEventListener('focus',refresh)
    window.addEventListener('pageshow',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      checks.forEach(id=>window.clearTimeout(id))
      window.removeEventListener('focus',refresh)
      window.removeEventListener('pageshow',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  }

  definitions() {
    return [...this.replayTools(),...visualTools(this.s),...cinemaTools(this.s),...this.director.tools(),...discoveryTools(this.s),...spatialTools(this.s),...evidenceTools(this.s),...diagnosticTools(this.s),...authoringTools(this.s)]
  }

  async setAccess(level:Access) {
    if(this.grant&&this.level===level)return
    if(!this.supported){this.stop();return}
    if(this.grant)this.revoke(allows(level,'draft')&&!!this.draft)
    await this.enable(level)
  }

  async enable(access:Access|boolean=false) {
    const api = browserContext()
    if (this.grant || !api) return
    const grant = this.grant = new AbortController()
    this.level=typeof access==='boolean' ? access?'simulate':'replay' : access
    this.projectId=crypto.randomUUID()
    this.s.changed()
    try {
      const allowed=new Set(permitted(this.level))
      const definitions=this.definitions().filter(tool=>allowed.has(tool.name))
      await Promise.all(definitions.map(async definition=>{
        return api.registerTool({
          ...definition,
          execute:(input, options)=>{
            if (!this.registrations || grant.signal.aborted || options?.signal?.aborted)
              return {error:'INACTIVE',message:'Site tools are inactive or this call was cancelled.'}
            if (!this.s.ready || this.s.busy || this.s.error)
              return {error:'BUSY',message:'Wait for the workshop to be ready.'}
            const label=definition.name.slice(3).replaceAll('_',' ')
            if(label!==this.lastTool){
              this.lastTool=label
              this.s.changed()
            }
            return definition.execute(input,options)
          },
        },{signal:grant.signal})
      }))
      if (grant.signal.aborted) return
      this.registrations=definitions.length
      this.s.changed()
    } catch {
      if (grant.signal.aborted) return
      this.stop()
      this.s.toast('Site tools could not start. Check browser support and permissions.')
    }
  }

  stop() { this.revoke(false) }

  private revoke(keepDraft:boolean) {
    if (!this.grant) return
    this.lastTool=undefined
    this.director.clear()
    this.registrations=0
    if(this.s.panel==='exportReview')this.s.panelTo(null)
    this.pendingExport=undefined
    this.presentation.restore(true,false)
    this.grant.abort()
    this.grant = undefined
    this.level='inspect'
    this.projectId=''
    if(keepDraft)this.draft?.cancel()
    else{
      this.ids = new WeakMap()
      this.discard()
    }
    this.s.changed()
  }

  discard() {
    if (!this.draft) return
    this.presentation.restore(true,false)
    this.draft.cancel()
    if (this.s.panel==='draftChanges') this.s.panel=null
    if (this.s.watching) this.s.build()
    this.draft=undefined
    this.s.sync()
  }

  id(key:object) {
    if (!this.ids.has(key)) this.ids.set(key,crypto.randomUUID())
    return this.ids.get(key)!
  }

  revision() {
    return this.draft?.revision??this.id(this.s.earlierTake ? this.s.current : this.s.doc)
  }

  recording():Recording|undefined {
    if (this.draft) return this.draft.current
    const take=this.s.watching ? this.s.take : this.s.currentTake
    if (take) return {take,takeId:this.id(take.samples),source:this.s.takeOrigin(take)}
  }

  private replayTools() {
    const s=this.s
    return [
      tool('rg_inspect_machine','Inspect the visible RG machine or temporary draft. Get its revision, takeId and parts by page. Pass partIds for authored positions in mm (XYZ, Y up), angles in degrees and dimensions. In Watch this describes the recorded design.',true,
        object({},{partIds,cursor}),args=>{
          const machine=s.current
          const requested=args.partIds
          if (missing(machine,requested)) return unknownPart
          if (requested && args.cursor) return invalidCursor
          // Workers clone the machine. Switching directly to Watch retains the authored revision.
          const revision=this.revision()
          const list=page(requested ? machine.parts.filter(p=>requested.includes(p.id)) : machine.parts,revision,args.cursor)
          if (!list) return invalidCursor
          const recording=this.recording()
          return {
            ...this.draft?.status(),draft:!!this.draft,revision,mode:s.mode,name:machine.name,
            takeId:recording?.takeId??null,earlierTake:s.earlierTake,source:recording?.source??null,
            space:machine.space,durationSeconds:machine.duration,
            selectedIds:s.watching || this.draft ? [] : [...s.editor.ids],partCount:machine.parts.length,
            parts:list.items.map(p=>({id:p.id,kind:p.kind,name:p.name,...(requested && partDetails(p))})),
            nextCursor:list.nextCursor,
          }
        }),
      tool('rg_read_take','Read recorded events in time order. Pass partIds to check signals and strikes across the whole take, including missing outcomes. By default only the first 16 signal parts and instruments are summarized. For signals a is the actor and b its optional trigger. Impacts are contact pairs.',true,
        object({takeId},{partIds,cursor}),args=>{
          const r=this.draft ? this.draft.findTake(args.takeId) : this.recording()
          if (!r && !this.draft) return {error:'NO_TAKE',message:'Run the current design first.'}
          if (!r || r.takeId!==args.takeId) return staleTake
          return readTake(r,args.partIds,args.cursor,s.earlierTake)
        }),
      tool('rg_show_event','In Watch, pause playback and seek to an event returned by rg_read_take. Changes the playhead only.',false,
        object({takeId,eventId}),args=>{
          const r=this.recording()
          if (!r) return {error:'NO_TAKE',message:'Run the current design first.'}
          if (args.takeId!==r.takeId) return staleTake
          if (!s.watching) return {error:'NOT_WATCHING',message:'Open Watch to seek this take.'}
          if (s.recording || s.panel) return {error:'BUSY',message:'Finish recording or close the open dialog first.'}
          const {events}=diagnostics(r.take)
          const hit=events[indexOf(args.eventId,r.takeId,events.length)]
          if (!hit) return {error:'UNKNOWN_EVENT',message:'Use an eventId from rg_read_take for this take.'}
          this.presentation.begin()
          this.presentation.range=undefined
          s.stop()
          s.seekTake(hit.t)
          return {...args,timeSeconds:s.studio.time,paused:!s.clock.playing}
        }),
    ]
  }
}
