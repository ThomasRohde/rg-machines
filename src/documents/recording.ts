import type {Take} from '../model.ts'

export const MAX_TAKE = 96 * 1024 * 1024
export const HEADER_LIMIT = 12 * 1024 * 1024

/** Reserve the complete header budget before the first step. Older recordings,
 * fractional lengths that round differently, and oversized runs keep their preview. */
export function allocateSolverTrack(duration:number, frames:number, fps:number, hz:number, stride:number) {
  const ticks = Math.round(duration*hz)
  const floats = (ticks+1)*stride
  if (ticks !== frames*hz/fps || floats*4+HEADER_LIMIT+4+64*1024 > MAX_TAKE) return
  try { return new Float32Array(floats) }
  catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
}

const playback=new WeakMap<Take,Take>()

/** The live workshop can scrub between its 60 Hz preview frames. Use
 * the existing solver buffer for the geometry at these times, just as
 * RG Film does. Derive moving sounds from those same poses. Keep the
 * edit, recorded events and ordinary Take file unchanged. Recordings
 * without the extra buffer pass through. */
export function playbackPoses(take:Take){
  if(!take.solverSamples)return take
  let view=playback.get(take)
  if(!view){
    const {solverSamples,...rest}=take
    view={...rest,samples:solverSamples,fps:take.hz}
    playback.set(take,view)
  }
  return view
}
