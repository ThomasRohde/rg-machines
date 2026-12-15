import { readFileSync, mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { root,dest } from './harness.mjs'
import { scenes } from './scenes.mjs'
import { loudness,meter,match,sha } from './meter.mjs'
import './verify-fixtures.mjs'

const {browser,scenes:recordings}=JSON.parse(readFileSync(join(dest,'recordings.json')))
const receipts=JSON.parse(readFileSync(join(dest,'studio.json')))
assert.equal(new Set(Object.values(receipts).map(r=>r.binary)).size,1,'Refresh all Studio tracks with one build.')
const {binary:workerSha256,engineVersion}=receipts.toy
const clips=[]
mkdirSync(join(dest,'streams'),{recursive:true})
for(const {id,title,group,detail} of scenes) {
  const r=recordings.find(s=>s.id===id)
  const frames=Math.ceil(r.duration*48000/r.speed)
  const files=[
    ['Original','original/'+id+'.wav',16],
    [id==='striker'?'Studio · Table':'Studio','studio/'+id+'.wav',24],
  ]
  if(id==='striker') files.push(['Studio · Room','studio/striker-room.wav',24])
  const payload=[]
  const tracks=files.map(([label,file,bits])=>{
    const {metrics,waveform,pcm}=meter(join(dest,file),frames,bits)
    if(bits===24) {
      const receipt=receipts[file.slice('studio/'.length,-4)]
      assert.equal(receipt.recordingSha256,r.recordingSha256,'Outdated recording for '+file)
      assert.equal(receipt.sha256,metrics.sha256,'Studio WAV changed since generation '+file)
    }
    payload.push(pcm.toString('base64'))
    return {label,file,waveform,...metrics}
  })
  assert.equal(tracks[0].sha256,r.originalSha256)
  const gains=match(tracks)
  tracks.forEach((track,i)=>{
    track.trim=gains[i]
    // Remeasure after applying the static gain. Absolute gating means a
    // calculated offset alone cannot guarantee the perceived-level match.
    const measured=track.trim?loudness(join(dest,track.file),track.trim):track
    track.matchedLufs=measured.lufs
    track.matchedPeak=measured.truePeak
  })
  if(new Set(tracks.map(t=>t.sha256)).size!==tracks.length) throw Error(id+' has duplicate tracks')
  const key=sha(tracks.map(t=>t.sha256).join('/')).slice(0,20)
  // file:// pages cannot reliably fetch sibling WAVs. A lazy, local classic
  // script per example delivers the exact same bytes to one AudioContext.
  const stream='streams/'+id+'.js'
  writeFileSync(join(dest,stream),'window.rgAudio('+JSON.stringify(key)+','+JSON.stringify(payload)+')\n')
  const movie='../movies/'+id+'.mp4'
  clips.push({...r,title,group,detail,tracks,key,stream,movie:existsSync(join(dest,movie))?movie:undefined})
  console.log(id,tracks.map(t=>t.lufs+' LUFS').join(' / '),'→',+(tracks[0].lufs+tracks[0].trim).toFixed(2))
}

copyFileSync(join(root,'public','rg-icon.png'),join(dest,'rg-icon.png'))
for(const name of ['player.js','gallery.css','index.html']) copyFileSync(join(import.meta.dirname,name),join(dest,name))
const catalog={browser,workerSha256,engineVersion,clips}
writeFileSync(join(dest,'library.js'),'window.lab='+JSON.stringify(catalog)+'\n')
writeFileSync(join(dest,'measurements.json'),JSON.stringify(catalog,(k,v)=>k==='waveform'?undefined:v,2)+'\n')
console.log('Open',join(dest,'index.html'))
