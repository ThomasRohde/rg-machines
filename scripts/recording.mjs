import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'

// An independent reader for the browser's exported files. Keep runtime cost
// out of equality checks while comparing the entire packet of recorded motion.
export function readRecording(file) {
  assert.equal(file.toString('ascii',0,4),'RGT1')
  const unpacked=gunzipSync(file.subarray(4),{maxOutputLength:96*1024*1024})
  const end=4+unpacked.readUInt32LE(0)
  assert(end<=unpacked.length && end<=4+12*1024*1024)
  const {computeMs,...data}=JSON.parse(unpacked.toString('utf8',4,end))
  const poses=unpacked.subarray(end)
  assert.equal(poses.length,28*data.keys.length*(Math.round(data.duration*data.fps)+1))
  return {data,poses,computeMs}
}

export function sameRecording(name,first,next) {
  assert.deepEqual(next.data,first.data,name+' changed the design, timing or contacts')
  assert(next.poses.equals(first.poses),name+' changed a recorded pose')
}
