// Read-only review of a finished RG Render job. No Blender, browser or GPU.
// Use the original input and verified frames, never a path from the job JSON.
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { frameCount } from '../src/cinema/filmPlan.ts'
import { MAX_FILM } from '../src/documents/archive.ts'
import { readMovie } from '../src/documents/movie.ts'
import { frameName } from '../renderer/arguments.ts'
import { assertWave, audioRoot } from '../renderer/audio.ts'
import { clipMix, verifyFilm } from '../renderer/encode.ts'
import { valid } from '../renderer/job.ts'
import { capture, ffmpeg, ffprobe, hash } from '../renderer/platform.ts'

function alignment(file, out, {fps, frames, pixelFormat}, first) {
  const times = JSON.parse(capture(ffprobe, ['-v','error','-select_streams','v:0',
    '-show_entries','frame=best_effort_timestamp_time','-of','json',file], 8*1024**2))
  assert.equal(times.frames.length,frames,'Unexpected timestamp count')
  times.frames.forEach(({best_effort_timestamp_time:t},i)=>{
    assert.ok(Math.abs(+t-i/fps)<.000001,'Unexpected presentation time at frame '+i)
  })

  // Match the exact range conversion and chroma subsampling of the encoder.
  const scale = 'scale=out_color_matrix=bt709:in_range=pc:out_range=tv:flags=lanczos+accurate_rnd'
  const stats = capture(ffmpeg, ['-nostdin','-v','error','-xerror','-filter_complex_threads','2',
    '-threads','2','-i',file,'-threads','2','-f','image2','-framerate',String(fps),'-start_number',String(first),'-i',join(out,'frames','%06d.png'),
    '-filter_complex','[1:v]'+scale+',format='+pixelFormat+'[ref];[0:v][ref]ssim=stats_file=-:shortest=1[v]',
    '-map','[v]','-an','-f','null','-'], 8*1024**2).toString()
  const scores = Array.from(stats.matchAll(/All:([\d.]+)/g), match=>Number(match[1]))
  assert.ok(scores.length===frames && scores.every(Number.isFinite),'Incomplete frame comparison')
  const min = Math.min(...scores)
  return {first:scores[0],last:scores.at(-1),min,at:scores.indexOf(min),
    mean:+(scores.reduce((a,b)=>a+b)/frames).toFixed(6)}
}

async function check() {
  const [input,dir,reference,...extra] = process.argv.slice(2)
  assert.ok(input && dir && !extra.length,'Usage: node scripts/verify-render.mjs FILM JOB_DIRECTORY [STUDIO_WAV]')
  const out = resolve(dir)
  const read = name=>JSON.parse(readFileSync(join(out,name),'utf8'))
  assert.ok(!existsSync(join(out,'.rg-render.lock')),'Wait for the render to finish')
  assert.ok(statSync(input).size<=MAX_FILM,'Input exceeds the movie size limit')
  const bytes = readFileSync(input)
  const {id,spec} = read('job.json')
  assert.ok(spec.format===1 && hash(JSON.stringify(spec))===id && spec.input===hash(bytes),'Wrong job or input file')
  const {settings} = spec
  const {rate,width,height} = settings
  assert.ok(Number.isInteger(rate) && rate>=1 && rate<=120 && width>=160 && width<=7680 &&
    width%32===0 && height===width*9/16,'Invalid output dimensions or rate')
  const movie = await readMovie(bytes)
  const {take,choices,shots} = movie
  const duration = movie.timing?.duration??take.duration
  const total = frameCount(duration,rate,choices.speed)
  const summary = read('summary.json')
  const {first,count}=summary.clip??{first:0,count:total}
  assert.ok(Number.isInteger(first)&&first>=0&&Number.isInteger(count)&&count>0&&first+count<=total,'Invalid clip interval')
  assert.ok(summary.id===id && summary.source===spec.input && (summary.complete||summary.clip) &&
    summary.total===total && summary.verified>=count && summary.verified<=total && summary.films.length,
    'Expected a verified preview, clip or film')
  if(summary.audio)assert.ok(['original','studio','silent'].includes(summary.audio.track),'Unknown soundtrack')
  if(summary.audio?.track==='original')assert.ok(movie.mix,'Missing embedded Original')
  assert.deepEqual(summary.settings,settings,'Output settings differ from job')
  if (summary.audio?.track==='silent') movie.mix=undefined
  if (summary.audio?.track==='studio') {
    // Stay read-only. Only a fixed SHA-256 key, never a path from job JSON.
    assert.match(summary.audio.key,/^[a-f0-9]{64}$/)
    const path=reference??join(audioRoot(),summary.audio.key+'.wav')
    const samples=Math.ceil(duration*48000/choices.speed)
    assert.equal(statSync(path).size,44+6*samples,'Missing or incomplete Studio reference')
    const wav=readFileSync(path)
    assertWave(wav,samples,24)
    assert.equal(hash(wav),summary.audio.sha256,'Wrong Studio soundtrack')
    movie.mix=wav
  }else assert.ok(!reference,'A reference WAV is only used for Studio')
  const source=summary.clip?clipMix(movie,first,count,rate):movie
  const master = summary.films.length===2
  const names = master ? ['film.mp4','master.mov'] : ['film.mp4']
  assert.deepEqual(summary.films.map(f=>f.file),names,'Unexpected output list')
  const cuts = []
  let previous
  for (let i=first;i<first+count;i++) {
    assert.ok(valid({out,id},i),'Missing or damaged image pair at frame '+i)
    const receipt = read(join('receipts',frameName(i)+'.json'))
    const time = i*choices.speed/rate
    const shot = shots.findLast(s=>time>=s.t)
    assert.ok(receipt.time===time && receipt.cut===shot.t,'Unexpected time or cut at frame '+i)
    if (previous!==shot) cuts.push({frame:i,seconds:time,shot:shot.label})
    previous = shot
  }
  const films = names.map((name,i)=>{
    const file = join(out,name)
    const film = verifyFilm(file,source,settings,count,i===1,!!summary.clip)
    assert.equal(film.bytes,summary.films[i].bytes,'File size changed after encoding')
    return {name,...film,ssim:alignment(file,out,film,first)}
  })
  console.log(JSON.stringify({input:spec.input,track:summary.audio?.track,first,verifiedPairs:count,cuts,films},null,2))
}

check().catch(error=>{
  console.error('RG Render verification failed:',error.message)
  process.exitCode = 1
})
