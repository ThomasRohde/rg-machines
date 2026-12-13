import type { Part, V3 } from './model'
import type { Workshop } from './workshop'
import { mechanisms } from './catalog/mechanisms'
import { geometryFields, property } from './documents/fields'
import { diagnostics } from './diagnostics'

// Keep the experimental browser contract local. No global shim or fallback transport.
interface SiteTool {
  name: string
  description: string
  inputSchema: object
  annotations: {readOnlyHint:boolean; untrustedContentHint:boolean}
  execute: (input:unknown, options?:{signal?:AbortSignal}) => object
}
interface ModelContext {
  registerTool(tool:SiteTool, options:{signal:AbortSignal}): void | Promise<void>
}
function browserContext() {
  try {
    if (!globalThis.isSecureContext || window.top!==window) return
    const api = (document as Document & {modelContext?:ModelContext}).modelContext
    if (typeof api?.registerTool==='function') return api
  } catch { /* The browser may block access by policy. */ }
}

const pageSize = 25
const partLimit = 16
const partIds = {
  type:'array', minItems:1, maxItems:partLimit, uniqueItems:true,
  items:{type:'string',minLength:1,maxLength:72},
  description:'IDs from rg_inspect_machine. Request details or named outcomes for these parts.',
}
const cursor = {type:'string',minLength:1,maxLength:80,description:'The nextCursor from the preceding page.'}
const takeId = {type:'string',minLength:1,maxLength:80,description:'The current takeId from rg_inspect_machine.'}
const eventId = {type:'string',minLength:1,maxLength:80,description:'An eventId returned for this take by rg_read_take.'}
const definitions = [
  {
    name:'rg_inspect_machine', properties:{partIds,cursor}, required:[],
    description:'Inspect the visible RG machine and get its takeId. List parts by page, or pass partIds for authored positions in mm (XYZ, Y up), angles in degrees and dimensions. In Watch this describes the recorded design.',
  },
  {
    name:'rg_read_take', properties:{takeId,partIds,cursor}, required:['takeId'],
    description:'Read recorded events in time order. Pass partIds to check signals and strikes across the whole take, including missing outcomes. By default only the first 16 signal parts and instruments are summarized. For signals a is the actor and b its optional trigger. Impacts are contact pairs.',
  },
  {
    name:'rg_show_event', properties:{takeId,eventId}, required:['takeId','eventId'],
    description:'In Watch, pause playback and seek to an event returned by rg_read_take. Changes the playhead only.',
  },
] as const

type Name = typeof definitions[number]['name']
type Args = {partIds?:string[]; cursor?:string; takeId?:string; eventId?:string}

function valid(input:unknown, definition:typeof definitions[number]): input is Args {
  if (!input || typeof input!=='object' || Array.isArray(input)) return false
  if (!definition.required.every(key=>Object.hasOwn(input,key))) return false
  return Object.entries(input).every(([key,v])=>{
    if (!Object.hasOwn(definition.properties,key)) return false
    if (key==='partIds') return Array.isArray(v) && v.length>0 && v.length<=partLimit &&
      new Set(v).size===v.length && v.every(id=>typeof id==='string' && id.length>0 && id.length<=72)
    return typeof v==='string' && v.length>0 && v.length<=80
  })
}

const position = (v:V3) => v.map(n=>+(n*1000).toFixed(5))
function partDetails(p:Part) {
  const mechanism = mechanisms[p.kind]
  const geometry = geometryFields(p).map(key=>{
    const {label,unit,factor} = property(p,key)
    return {label,unit,value:+(p[key]*factor).toFixed(5)}
  })
  return {
    positionMm:position(p.pos), yawDegrees:+(p.yaw*180/Math.PI).toFixed(5), geometry,
    material:p.material, friction:p.friction, bounce:p.bounce,
    ...(mechanism.motion!=='fixed' && {massGrams:+(p.mass*1000).toFixed(5)}),
    ...(p.kind==='ramp' && {profile:p.profile??'curve'}),
    ...(p.ends && {ends:p.ends.map(e=>e && {partId:e.part,body:e.body,localMm:position(e.local)})}),
    ...(p.tune && {settings:Object.entries(mechanism.parameters??{}).map(([key,param])=>
      ({label:param.label,value:p.tune![key],unit:param.unit}))}),
  }
}

// Cursors and event IDs are meaningful only within their originating snapshot.
function indexOf(token:string, owner:string, length:number) {
  const index = Number(token.slice(owner.length+1))
  return Number.isInteger(index) && index>=0 && index<length && token===owner+':'+index ? index : -1
}
function page<T>(items:readonly T[], owner:string, token?:string) {
  const start = token===undefined ? 0 : indexOf(token,owner,items.length)
  if (start<0 || start%pageSize!==0) return
  const end = start+pageSize
  return {start,items:items.slice(start,end),nextCursor:end<items.length ? owner+':'+end : null}
}

type WorkshopState = Pick<Workshop,'doc'|'current'|'watching'|'currentTake'|'take'|'earlierTake'|'takeOrigin'|
  'mode'|'editor'|'ready'|'busy'|'error'|'recording'|'panel'|'clock'|'stop'|'seek'|'changed'|'toast'>

/** One grant per open machine. Stop also invalidates callbacks retained by a host. */
export class SiteTools {
  private grant?: AbortController
  private ids = new WeakMap<object,string>()
  private active = false
  constructor(private readonly s:WorkshopState) {}
  get supported() { return !!browserContext() }
  get enabled() { return !!this.grant }

  async enable() {
    const api = browserContext()
    if (this.grant || !api) return
    const grant = this.grant = new AbortController()
    this.s.changed()
    try {
      await Promise.all(definitions.map(async definition=>{
        const {name,description,properties,required} = definition
        return api.registerTool({
          name, description, inputSchema:{type:'object',properties,required,additionalProperties:false},
          annotations:{readOnlyHint:name!=='rg_show_event',untrustedContentHint:true},
          execute:(input, options)=>{
            if (!this.active || grant.signal.aborted || options?.signal?.aborted)
              return {error:'INACTIVE',message:'Site tools are inactive or this call was cancelled.'}
            if (!valid(input,definition))
              return {error:'INVALID_INPUT',message:'Check the required IDs and allowed arguments.'}
            return this.execute(name,input)
          },
        },{signal:grant.signal})
      }))
      if (!grant.signal.aborted) this.active = true
    } catch {
      if (grant.signal.aborted) return
      this.stop()
      this.s.toast('Site tools could not start. Check browser support and permissions.')
    }
  }

  stop() {
    if (!this.grant) return
    this.active = false
    this.grant.abort()
    this.grant = undefined
    this.ids = new WeakMap()
    this.s.changed()
  }

  private id(key:object) {
    if (!this.ids.has(key)) this.ids.set(key,crypto.randomUUID())
    return this.ids.get(key)!
  }

  private execute(name:Name, args:Args) {
    const s = this.s
    if (!s.ready || s.busy || s.error) return {error:'BUSY',message:'Wait for the workshop to be ready.'}
    const machine = s.current
    const take = s.watching ? s.take : s.currentTake
    // A rename can wrap the same immutable recording in a new Take object.
    const takeId = take ? this.id(take.samples) : null
    const context = {takeId,earlierTake:s.earlierTake,source:take ? s.takeOrigin(take) : null}
    const invalidCursor = {error:'INVALID_CURSOR',message:'Request the first page again without a cursor.'}
    const requested = args.partIds
    if (requested?.some(id=>!machine.parts.some(p=>p.id===id)))
      return {error:'UNKNOWN_PART',message:'Get current part IDs with rg_inspect_machine.'}
    if (name==='rg_inspect_machine') {
      if (requested && args.cursor) return invalidCursor
      // Workers clone the machine. Switching directly to Watch retains the authored revision.
      const revision = this.id(s.earlierTake ? machine : s.doc)
      const list = page(requested ? machine.parts.filter(p=>requested.includes(p.id)) : machine.parts, revision, args.cursor)
      if (!list) return invalidCursor
      return {
        ...context, revision, mode:s.mode, space:machine.space, durationSeconds:machine.duration,
        selectedIds:s.watching ? [] : [...s.editor.ids], partCount:machine.parts.length,
        parts:list.items.map(p=>({id:p.id,kind:p.kind,name:p.name,...(requested && partDetails(p))})),
        nextCursor:list.nextCursor,
      }
    }
    if (!take || !takeId) return {error:'NO_TAKE',message:'Run the current design first.'}
    if (args.takeId!==takeId) return {error:'STALE_TAKE',message:'Get the current takeId with rg_inspect_machine.'}
    const {events,action,outcomes} = diagnostics(take)
    if (name==='rg_read_take') {
      const list = page(events,takeId,args.cursor)
      if (!list) return invalidCursor
      const targets = requested ?? machine.parts.filter(p=>mechanisms[p.kind].signal || mechanisms[p.kind].voice).map(p=>p.id)
      return {
        ...context, durationSeconds:take.duration, eventCount:events.length,
        outcomesTruncated:targets.length>partLimit,
        outcomes:outcomes(targets.slice(0,partLimit)).map(({eventIndex,...outcome})=>({
          ...outcome,eventId:eventIndex===null ? null : takeId+':'+eventIndex,
        })),
        events:list.items.map((h,i)=>({
          eventId:takeId+':'+(list.start+i), timeSeconds:h.t, type:h.type, action:action(h),
          a:h.a, b:h.b, ...(h.type!=='signal' && {impulseNs:h.impulse}),
        })),
        nextCursor:list.nextCursor,
      }
    }
    if (!s.watching) return {error:'NOT_WATCHING',message:'Open Watch to seek this take.'}
    if (s.recording || s.panel) return {error:'BUSY',message:'Finish recording or close the open dialog first.'}
    const hit = events[indexOf(args.eventId!,takeId,events.length)]
    if (!hit) return {error:'UNKNOWN_EVENT',message:'Use an eventId from rg_read_take for this take.'}
    s.stop()
    s.seek(hit.t)
    return {takeId,eventId:args.eventId,timeSeconds:s.clock.time(),paused:!s.clock.playing}
  }
}
