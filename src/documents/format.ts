import { requireFilmSupport } from './filmSupport.ts'
import { MAX_TAKE, HEADER_LIMIT } from './recording.ts'
import { kinds, materials, MAX_EVENTS, type Bookmark, type Hit, type Machine, type Part, type Take, type V3 } from '../model.ts'
import { readCircuit } from '../props/power-recording.ts'
import { electrical, validPin } from '../props/power-layout.ts'
import { readWater } from '../props/water-recording.ts'
import { screwOffset, wet } from '../props/water-layout.ts'
import { scale } from '../props/music.ts'
import { keys as tineCount } from '../props/music-layout.ts'
import { bladeCount } from '../props/wind-layout.ts'
import { clocked, gearProblem } from '../props/gearing.ts'
import { onToneBar } from '../physics/chime.ts'
import { mechanisms, type Adjustable } from '../catalog/mechanisms.ts'
import type { Ends } from '../model.ts'
import { bodies } from '../physics/layout.ts'

export const MAX_PARTS = 192
export const MAX_MOVERS = 512
const MAX_DOC = 1024 * 1024
const LINK_LIMIT = 24 * 1024
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

function check(test: unknown, detail: string): asserts test {
  if (!test) throw new Error(detail)
}
function finite(x: unknown, min: number, max: number): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max
}
function point(x: unknown, bound = 150): x is V3 {
  return Array.isArray(x) && x.length === 3 && x.every(n => finite(n, -bound, bound))
}
function label(x: unknown): x is string {
  return typeof x === 'string' && x.length <= 80 && !!x.trim() && !/[\u0000-\u001F]/.test(x)
}
function id(x: unknown): x is string {
  return typeof x === 'string' && /^[a-zA-Z0-9_-]{1,72}$/.test(x)
}
function record(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}

function validatePart(p: Part, ids: Set<string>) {
  check(p && id(p.id) && !ids.has(p.id) && label(p.name), 'Each part needs a valid name and unique ID.')
  ids.add(p.id)
  check(kinds.includes(p.kind) && materials.includes(p.material), 'Unknown part or material.')
  const supported=mechanisms[p.kind].finishes
  check(!supported || supported.includes(p.material),'Unsupported finish for '+p.name+'.')
  check(p.profile===undefined || (p.kind==='ramp' && (p.profile==='switchback' || (p.profile==='straight' && p.bend===0))),'Unknown ramp profile.')
  check(p.group === undefined || label(p.group), 'Invalid assembly name.')
  check(point(p.pos, 60) && finite(p.yaw, -1000, 1000) && finite(p.angle, -10, 10), 'Invalid position or angle.')
  check(finite(p.mass, 0.00001, 1000) && finite(p.friction, 0, 3) && finite(p.bounce, 0, 1),
    'Check mass, friction and bounce.')
  check(finite(p.length, 0.001, 20) && finite(p.height, 0, 20) && finite(p.width, 0.001, 20)
    && finite(p.bend, -6, 6), 'The part dimensions are outside the editor range.')
  check(!['domino','weight','support','lever','pendulum','chime'].includes(p.kind) || p.height >= 0.001,
    'This part must be at least one millimetre tall.')
  check(finite(p.pivot, 0, 1) && Number.isInteger(p.count) && finite(p.count, 1, 200)
    && finite(p.spacing, 0, 1), 'Invalid pivot, count or spacing.')
  const mechanism=mechanisms[p.kind]
  for(const [key,[lo,hi]] of Object.entries(mechanism.bounds??{})) {
    check(finite(p[key as Adjustable],lo,hi),p.name+' has an invalid '+key+'.')
  }
  const extra:Pick<Part,'tune'|'ends'>={}
  if(mechanism.parameters) {
    check(record(p.tune),'Missing physical settings for '+p.name+'.')
    extra.tune={}
    for(const [key,{label,min,max}] of Object.entries(mechanism.parameters)) {
      check(finite(p.tune[key],min,max),'Invalid '+label+' for '+p.name+'.')
      extra.tune[key]=p.tune[key]
    }
  }
  if(p.kind==='sign')check(typeof p.message==='string' && /^[A-Z0-9 !?.-]{1,7}$/.test(p.message) &&
    p.message.trim().length>0,'Choose up to seven letters, numbers or marks for the sign.')
  if(p.kind==='siphon')check(Number.isInteger(extra.tune!.prime),'Set Primed to 0 or 1.')
  if(p.kind==='battery')check(Number.isInteger(extra.tune!.enabled),'Set Power to 0 or 1.')
  if(p.kind==='musicbox')check(Number.isInteger(extra.tune!.latch),'Set Start to 0 or 1.')
  if(mechanism.link) {
    check(Array.isArray(p.ends) && p.ends.length===2,'A connector needs two endpoints.')
    extra.ends=p.ends.map(e=>{
      if(e===null) return null
      check(record(e) && id(e.part) && id(e.body) && point(e.local,20),'Invalid attachment.')
      return {part:e.part,body:e.body,local:e.local}
    }) as Ends
  }
  // Copy only fields the current schema understands. No data from a link is executed.
  const { id: key, name, kind, pos, yaw, material, mass, friction, bounce, length,
    height, width, angle, count, spacing, pivot, bend, group } = p
  return { id: key, name, kind, pos, yaw, material, mass, friction, bounce, length,
    height, width, angle, count, spacing, pivot, bend, ...(group ? { group } : {}), ...(p.profile ? {profile:p.profile} : {}), ...(kind==='sign'?{message:p.message}:{}), ...extra }
}

export function movers(doc: Machine) {
  return doc.parts.reduce((n, p) => n + (mechanisms[p.kind].movingBodies ?? (p.kind === 'domino' ? p.count :
    p.kind==='kalimba' ? tineCount : p.kind==='musicbox' ? 2 :
    p.kind==='shutter' ? bladeCount : p.kind==='sailcart' ? 3 :
    clocked(p) && p.kind!=='clockmotor' && p.kind!=='flywheel' ? 2 : mechanisms[p.kind].motion==='fixed' ? 0 : 1)), 0)
}

export function machineFrom(value: unknown): Machine {
  check(record(value) && value.version === 1 && label(value.name) && (value.space==='table'||value.space==='room'),
    'Expected an RG Machines version 1 design.')
  check(finite(value.duration, 1, 60), 'Run length must be between 1 and 60 seconds.')
  check(Array.isArray(value.parts) && value.parts.length <= MAX_PARTS, 'Too many parts in this design.')
  check(Array.isArray(value.views) && value.views.length <= 24, 'Invalid saved views.')
  const ids = new Set<string>()
  const parts = value.parts.map(p => validatePart(p, ids))
  const targets=new Map(parts.map(p=>[p.id,p]))
  for(const p of parts) if(clocked(p)){
    const problem=gearProblem(parts,p)
    check(!problem,problem??'Invalid drive.')
  }else if(p.ends) {
    const [a,b]=p.ends
    check(p.kind!=='drum'||!b,'The winding drum has one load hook.')
    check(!a || !b || a.part!==b.part,'Choose two different parts for '+p.name+'.')
    for (const e of p.ends) if(e) {
      const target=targets.get(e.part)
      check(target && (!target.ends || clocked(target)) && bodies(target).some(body=>body.key===e.part+':'+e.body),
        'Missing attachment on '+p.name+'.')
      if(p.kind==='lead')check(validPin(target,e),'Clip the lead to an electrical terminal.')
    }
  }
  const views = value.views.map((v: Bookmark) => {
    check(v && label(v.name) && point(v.target) && point(v.eye) && finite(v.fov, 2, 100),
      'Invalid camera bookmark.')
    check(Math.hypot(...v.eye.map((n,i)=>n-v.target[i]))>=.001,'Camera and target are too close.')
    return { name: v.name, target: v.target, eye: v.eye, fov: v.fov }
  })
  const doc = { version: 1 as const, name: value.name, space: value.space as Machine['space'], duration: value.duration, parts, views }
  check(movers(doc) <= MAX_MOVERS, 'This design has too many moving pieces.')
  return doc
}

function parseBytes(bytes: Uint8Array) {
  try { return JSON.parse(decoder.decode(bytes)) as unknown }
  catch { throw new Error('Invalid JSON. Open an exported RG Machines design or take.') }
}

async function transform(blob: Blob, direction: 'unpack' | 'pack', maxBytes: number) {
  const codec = direction === 'unpack' ? new DecompressionStream('gzip') : new CompressionStream('gzip')
  const reader = blob.stream().pipeThrough(codec).getReader()
  const pieces: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maxBytes) {
      await reader.cancel()
      throw new Error('File exceeds the size limit.')
    }
    pieces.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const piece of pieces) { bytes.set(piece, offset); offset += piece.byteLength }
  return bytes
}

export function designFile(machine: Machine) {
  return new Blob([JSON.stringify(machineFrom(machine), null, 2)], { type: 'application/json' })
}

export async function designLink(machine: Machine, base: string) {
  const url = new URL(base)
  url.search = ''
  const data = await transform(new Blob([JSON.stringify(machineFrom(machine))]), 'pack', MAX_DOC)
  check(data.byteLength < LINK_LIMIT * 0.75, 'Too large for a link. Share the design file instead.')
  const encoded = btoa(String.fromCharCode(...data)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
  url.hash = 'm=' + encoded
  return url.href
}

export async function readLink(hash: string) {
  check(hash.length <= LINK_LIMIT + 3 && /^#m=[A-Za-z0-9_-]+$/.test(hash), 'Invalid design link.')
  const data = atob(hash.slice(3).replaceAll('-','+').replaceAll('_','/'))
  const bytes = Uint8Array.from(data, c => c.charCodeAt(0))
  return machineFrom(parseBytes(await transform(new Blob([bytes]), 'unpack', MAX_DOC)))
}

// .rgtake = "RGT1" + gzip(uint32LE JSON length, UTF-8 header, float32LE poses).
// Keep samples binary so exporting a long take doesn't require an enormous JSON string.
const magic = 'RGT1'
export async function takeFile(take: Take) {
  const { samples, solverSamples: _dense, ...meta } = take
  const head = encoder.encode(JSON.stringify(meta))
  const len = new ArrayBuffer(4)
  new DataView(len).setUint32(0, head.length, true)
  check(head.length <= HEADER_LIMIT && head.length + 4 + samples.byteLength <= MAX_TAKE,
    'Recording too large. Choose a shorter run.')
  const body = await transform(new Blob([len, head, samples.slice().buffer]), 'pack', MAX_TAKE-4)
  return new Blob([magic, body], { type: 'application/octet-stream' })
}

export function checkedTake(meta: unknown, samples: Float32Array): Take {
  check(record(meta), 'Invalid recording header.')
  const machine = machineFrom(meta.machine)
  const { keys, fps, hits, hz, duration, computeMs } = meta
  const expected=machine.parts.flatMap(p=>bodies(p)).filter(b=>b.motion!=='fixed')
  check(Array.isArray(keys) && (keys.length>0||machine.parts.some(wet)||machine.parts.some(electrical)) && keys.length===expected.length && expected.every((body,i)=>keys[i]===body.key),
    'The recording does not match the design.')
  check(finite(fps, 1, 240) && Number.isInteger(fps) && finite(hz, fps, 1000) && finite(duration, 0.01, 60.1)
    && Math.abs(Math.round(machine.duration*fps)/fps-duration)<1e-6
    && finite(computeMs, 0, 3600000), 'Invalid take timing.')
  check(samples instanceof Float32Array && samples.length === (Math.round(fps * duration) + 1) * keys.length * 7
    && samples.every(Number.isFinite), 'Incomplete or invalid frame data.')
  for (let i=0; i<samples.length; i+=7) {
    check(Math.max(Math.abs(samples[i]), Math.abs(samples[i+1]), Math.abs(samples[i+2])) < 50000 &&
      Math.abs(samples[i+3]**2 + samples[i+4]**2 + samples[i+5]**2 + samples[i+6]**2 - 1) < 0.02,
      'Invalid recorded pose.')
  }
  const moving=new Set<string>()
  const ids = new Map(machine.parts.map(p => [p.id,p]))
  for(const [index,body] of expected.entries()) {
    moving.add(body.partId)
    const offset=index*7
    // Float32 storage and quaternion sign are immaterial to the initial pose.
    const sign=body.rot.reduce((sum,n,i)=>sum+n*samples[offset+3+i],0)<0 ? -1 : 1
    // Accept the former tilted lid seat and initial screw axle height
    // without relaxing any other position or rotation check.
    const part=ids.get(body.partId)!
    const close=(i:number,n:number)=>Math.abs(samples[offset+i]-n)<.00001+Math.abs(n)*1e-7
    const offsetY=screwOffset(part,samples[offset+1])
    check(body.pos.every((n,i)=>close(i,n)||i===1&&(offsetY!==0&&close(i,n+offsetY)||
        part.kind==='lid'&&close(i,part.pos[1]+part.length*(Math.sin(part.angle)*.5+Math.abs(Math.cos(part.angle))*.044))))
      && body.rot.every((n,i)=>Math.abs(samples[offset+3+i]-sign*n)<.0001),
      'Initial recorded pose differs from the design.')
  }
  check(Array.isArray(hits) && hits.length <= MAX_EVENTS, 'Invalid event count.')
  let time=0
  const events = hits.map((h: Hit) => {
    check(h && ids.has(h.a) && (h.b==='' || ids.has(h.b)) && point(h.pos, 50000) && finite(h.t, time, duration+0.001)
      && finite(h.impulse, 0, 1e9) && ['impact','roll','bell','chime','signal'].includes(h.type), 'Invalid impact event.')
    const a=ids.get(h.a), b=ids.get(h.b)
    if(h.type==='signal') check(a && mechanisms[a.kind].signal,'Invalid mechanism signal.')
    else check(moving.has(h.a) || moving.has(h.b),'An impact requires a moving body.')
    if(h.type==='bell') {
      const bell=a?.kind==='bell' ? a : b
      check(bell?.kind==='bell' && h.impulse>0,'No bell in the recorded impact.')
      const [x,y,z]=bell.pos
      const tolerance=.002 + .02*bell.length
      check(Math.hypot(h.pos[0]-x,h.pos[2]-z)<=bell.length*.5+tolerance
        && h.pos[1]>=y+bell.length*.14-tolerance && h.pos[1]<=y+bell.length*.72+tolerance,
        'The recorded impact is outside the bell.')
    }
    if(h.type==='chime') {
      const instrument=a?.kind==='chime' ? a : b
      check(instrument?.kind==='chime' && h.impulse>0 && onToneBar(instrument,h.pos),'Invalid chime bar strike.')
    }
    if(h.type==='roll') check((a && mechanisms[a.kind].rolls) || (b && mechanisms[b.kind].rolls),'Invalid rolling event.')
    if(h.type==='signal' && (a?.kind==='musicbox'||a?.kind==='kalimba'))
      check(h.note!==undefined && Number.isInteger(h.note) && finite(h.note,0,(a.kind==='kalimba'?tineCount:scale.length)-1),'Invalid instrument note.')
    else check(h.note===undefined,'Unexpected instrument note.')
    if(h.result!==undefined) check(h.type==='signal' && (a?.kind==='loop' && (h.result==='lost'||h.result==='returned') ||
      a?.kind==='switchtrack' && h.result==='alternate'),'Invalid guide signal.')
    time=h.t
    return { ...(h.note===undefined?{}:{note:h.note}), ...(h.result?{result:h.result}:{}),a: h.a, b: h.b, t: h.t, impulse: h.impulse, pos: h.pos, type: h.type }
  })
  const circuit=readCircuit(meta.circuit,machine,hz,duration)
  const water=readWater(meta.water,machine,duration)
  return { machine, samples, keys, fps, duration, hz, computeMs, hits: events, ...(circuit?{circuit}:{}), ...(water?{water}:{}) }
}

/** Extra poses are only accepted for the same preview. Do not mix recordings or
 * feed the denser stream back into Director, audio cues, or the ordinary Take file. */
export function filmPoses(take: Take): Take {
  const {solverSamples, samples, fps, hz, keys} = take
  if (solverSamples === undefined) return checkedTake(take,samples)
  check(fps === 60 && hz === 240, 'Unexpected solver track rate.')
  const dense = checkedTake({...take, fps:hz},solverSamples)
  const stride = keys.length*7
  for (let i=0; i<samples.length; i+=stride) {
    for (let j=0; j<stride; ++j) {
      check(Object.is(samples[i+j],solverSamples[4*i+j]), 'Preview and film poses disagree.')
    }
  }
  return dense
}

export function libraryTake(value: Take) {
  const take = checkedTake(value,value.samples)
  if (value.solverSamples !== undefined) {
    take.solverSamples = value.solverSamples
    filmPoses(take)
  }
  return take
}

export async function openFile(file: Blob, forFilm = false): Promise<Machine | Take> {
  check(file.size <= MAX_TAKE, 'Maximum file size is 96 MiB.')
  if (await file.slice(0,4).text() !== magic) {
    check(file.size <= MAX_DOC, 'Design exceeds 1 MiB.')
    return machineFrom(parseBytes(new Uint8Array(await file.arrayBuffer())))
  }
  const bytes = await transform(file.slice(4), 'unpack', MAX_TAKE)
  check(bytes.length >= 4, 'Incomplete recording.')
  const end = new DataView(bytes.buffer).getUint32(0, true) + 4
  check(end <= HEADER_LIMIT+4 && end <= bytes.length && (bytes.length-end)%4 === 0, 'Invalid recording length.')
  const meta = parseBytes(bytes.subarray(4,end))
  const take = checkedTake(meta, new Float32Array(bytes.buffer.slice(end)))
  // Check authored features before the ordinary design reader's normalization
  // can hide properties irrelevant to the workshop's current part settings.
  if (forFilm) requireFilmSupport(meta as Take)
  return take
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.download = name.replace(/[<>:"/\\|?*]/g, '_')
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
