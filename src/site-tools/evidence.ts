import type { Take } from '../model'
import type { Workshop } from '../workshop'
import { choice, number, object, partId, partIds, string, takeId, tool } from './inputs'
import { missing, staleTake, unknownPart, type Recording } from './report'
import { metres, vector } from './parts'
import { interval, track, trajectory } from './motion'
import { state } from './readings'
import { query, trace } from './events'

const eventId=string(80,'An event ID from this recording.')
export const bodyId=string(100,'Full body ID, such as row:0. Inspect rg_get_state_at_time to find moving body IDs.')
export const seconds=number(0,60.1)
const offset=number(0,1000000,true)

export function lookup(s:Workshop,id:string) {
  const tools=s.siteTools
  const r=tools.draft ? tools.draft.findTake(id):tools.recording()
  return r?.takeId===id?r:undefined
}
export function hasPoses(take:Recording['take']):take is Take {
  return 'samples' in take&&'keys' in take
}
export const noPoses={error:'NO_POSES',message:'Only events remain for this earlier trial. Restore its design and simulate again to measure movement or subsystem state.'}

export function evidenceTools(s:Workshop) {
  return [
    tool('rg_get_state_at_time','Read body IDs, feature labels, positions (mm), rotations and estimated world velocities at timeSeconds. Filter by partIds or one bodyId. Includes circuit current and voltage, water level and flow when recorded.',true,
      object({takeId,timeSeconds:seconds},{partIds,bodyId,offset}),a=>{
        const r=lookup(s,a.takeId)
        if(!r)return staleTake
        if(missing(r.take.machine,a.partIds))return unknownPart
        if(!hasPoses(r.take))return noPoses
        return {takeId:r.takeId,source:r.source,...state(r.take,a.timeSeconds,a.partIds,a.bodyId,a.offset)}
      }),
    tool('rg_get_trajectory','Measure travel, maximum displacement, height and a short path in world mm over the recording or interval. For compound motion choose bodyId from rg_get_state_at_time. localMm tracks an offset on that body. crossingYmm finds its first upward height crossing.',true,
      object({takeId,partId},{bodyId,fromSeconds:seconds,toSeconds:seconds,samples:number(2,32,true),localMm:vector,crossingYmm:number(-60000,60000)}),a=>{
        const r=lookup(s,a.takeId)
        if(!r)return staleTake
        if(!hasPoses(r.take))return noPoses
        const {start,end}=interval(r.take,a.fromSeconds,a.toSeconds)
        return {takeId:r.takeId,source:r.source,basis:'Calculated from replay frames and interpolated endpoints. Extrema are sampled. Values between frames may differ.',
          ...trajectory(track(r.take,a.partId,a.bodyId),start,end,a.samples,a.localMm&&metres(a.localMm),a.crossingYmm)}
      }),
    tool('rg_query_events','Filter recorded events by interval, partIds, type or minimum contact impulse. participant defaults to either. Use actor for outcomes, both for a pair. With eventId alone, read one event. Music includes instrument hits and nominal pitches where known.',true,
      object({takeId},{partIds,participant:choice(['either','actor','both']),type:choice(['signal','impact','bell','chime','music','outcome']),
        eventId,fromSeconds:seconds,toSeconds:seconds,minImpulseNs:number(0,100000),offset,limit:number(1,32,true)}),a=>{
        const r=lookup(s,a.takeId)
        if(!r)return staleTake
        if(missing(r.take.machine,a.partIds))return unknownPart
        return query(r,a)
      }),
    tool('rg_trace_chain','Trace possible handoffs by shared participants forward or backward from one eventId or partId. A part starts at first interaction forward or last outcome backward. Check inferred links with measured times and trajectories.',true,
      object({takeId,direction:choice(['forward','backward'])},{eventId,partId,limit:number(1,32,true)}),a=>{
        const r=lookup(s,a.takeId)
        if(!r)return staleTake
        if(a.partId&&missing(r.take.machine,[a.partId]))return unknownPart
        return trace(r,a.direction,a.eventId,a.partId,a.limit)
      }),
  ]
}
