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
