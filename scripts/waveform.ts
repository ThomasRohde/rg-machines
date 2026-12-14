/** Delay of a mono reference relative to the stereo sum near a recorded strike.
 * Compare up to 54 ms, searching +/-50 ms. Also used by the browser gallery. */
export function compare(source:Float32Array, pcm:Int16Array, time:number, rate=48000) {
  const base = Math.round(time * rate)
  let score = -Infinity, offset = 0
  const length=Math.min(2600,source.length)
  for (let delay = -2400; delay <= 2400; delay++) {
    if (base+delay<0 || base+delay+length>pcm.length/2) continue
    let a2 = 0, b2 = 0, ab = 0
    for (let n = 0; n < length; n++) {
      const a = source[n], i = 2 * (base + n + delay)
      const b = pcm[i] + pcm[i+1]
      a2 += a*a
      b2 += b*b
      ab += a*b
    }
    const value = ab / Math.sqrt(a2 * b2)
    if (value > score) { score = value; offset = delay }
  }
  return {correlation: +score.toFixed(5), offsetSamples:offset, offsetMs:+(1000*offset/rate).toFixed(3)}
}
