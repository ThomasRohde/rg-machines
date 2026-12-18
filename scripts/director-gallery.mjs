// Run from the repository root with Node 24/26, ffmpeg and ffprobe.
// Keep review takes, videos, measurements and the generated page out of git.
import {readFileSync as read, writeFileSync as write, mkdirSync, existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {readMovie} from '../src/documents/movie.ts'
import {readProject} from '../src/direction/project.ts'
import {compile} from '../src/direction/compiler.ts'
import {occurrences, takeAt} from '../src/direction/time.ts'

const root='output/director'
const path=f=>join(root,f)
const hash=v=>createHash('sha256').update(v).digest('hex')
const digest=file=>hash(read(path(file)))
const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file])).streams
const ffmpeg=(...args)=>execFileSync('ffmpeg',['-hide_banner','-v','error','-threads','2',...args],{maxBuffer:100000000})
const decode=file=>ffmpeg('-i',file,'-vn','-ac','2','-ar','48000','-c:a','pcm_s16le','-f','s16le','-')
const rootname=id=>['turns','hand'].includes(id)?'preview/'+id:'showcase/'+id
const playlist=[
  ['room','Across the Room','One Take',0,'The camera travels the room in one unbroken shot. Watch it leave the marble to find the swinging gate, then settle on the lever and striker.'],
  ['table','Breakfast Bell','Cinematic',3.83,'The cut rides the wave of dominoes. Time stretches at the lever so you can see exactly how the striker reaches the brass.'],
  ['curtain','The Curtain Call','Cinematic',10.6,'Follow a falling marble into a trolley, then watch a rising cork set the stage for the duck and the candle.'],
  ['manual','Brass at the Bend','Director Studio',1.01,'A hand-directed cut at the bend, a slower approach and a focus pull to the bell. Open the project to compare this edit with the automatic take.'],
  ['agent','High Wire · Double Bounce','WebMCP',5.84,'An agent gave the two contacts room to breathe, then pulled back for the marble’s return. The project includes the original One Take.'],
  ['native','Breakfast Bell','RG Render',3.83,'The Cinematic edit rendered with native ray tracing and Studio Audio. Switch to the browser film to compare the same camera and timing.'],
  ['turns','The Impossible Turn','Loop study',3,'A single moving viewpoint on a looping track. This smaller proof tests the camera through fast changes of direction.'],
  ['hand','Breakfast Bell','Timing study',3.26,'The original camera edit with two hand-authored speed changes. Compare the pitch and timing of the final strike with the archive.'],
]
const notes={agent:'agent.md',manual:'manual.md',native:'native/VERIFICATION.md',room:'planner.md',table:'planner.md',curtain:'planner.md',turns:'planner.md'}

// Compare decodes with the actual audio master, including material at
// multiple points in the film. Find the lag of a short high-energy window.
function measure(master,encoded) {
  const N=Math.floor(Math.min(master.byteLength,encoded.byteLength)/4)
  const mono=bytes=>Float32Array.from({length:N},(_,i)=>(bytes.readInt16LE(i*4)+bytes.readInt16LE(i*4+2))/65536)
  const x=mono(master),y=mono(encoded)
  let xy=0,xx=0,yy=0,peak=0,best=0,offset=0
  for(let i=0;i<N;i++){
    xy+=x[i]*y[i]
    xx+=x[i]*x[i]
    yy+=y[i]*y[i]
    peak=Math.max(peak,Math.abs(y[i]))
  }
  for(let j=2048;j<N-6144;j+=4096) {
    let energy=0
    for(let i=j;i<j+4096;i++)energy+=x[i]*x[i]
    if(energy>best){best=energy;offset=j}
  }
  let lag=0,score=-Infinity
  for(let k=-1500;k<=1500;k++){
    let dot=0,power=0
    for(let i=offset;i<offset+4096;i++){
      const v=y[i+k]
      dot+=x[i]*v
      power+=v*v
    }
    const candidate=dot/Math.sqrt(power*best)
    if(candidate>score){score=candidate;lag=k}
  }
  const correlation=xy/Math.sqrt(xx*yy)
  assert(peak>.005 && correlation>.92 && Math.abs(lag)<48,JSON.stringify({peak,correlation,lag,score}))
  return {peakDbFS:20*Math.log10(peak),correlation,lagSamples:lag,windowSeconds:offset/48000,windowCorrelation:score}
}

mkdirSync(path('gallery'),{recursive:true})
const films=[],report=[]
for(const [id,title,kind,posterSeconds,description] of playlist){
  const asset=rootname(id==='native'?'table':id)
  const file=rootname(id)+'.mp4'
  const edit=asset+'.rgdirection',archive=asset+'.rgfilm'
  const {take,project}=await readProject(new Blob([read(path(edit))]))
  const d=project.directions.find(v=>v.id===project.active)
  const compiled=compile(d,take)
  const movie=await readMovie(read(path(archive)))
  assert.deepEqual(compiled.timing,movie.timing)
  const normal=compiled.shots.map(s=>({...s,frames:s.frames.map(f=>({...f,fov:f.fov??s.fov}))}))
  assert.deepEqual(normal,movie.shots,id+': camera track changed on reopen')
  assert.deepEqual(take.hits,movie.take.hits)
  const samples=take.solverSamples??take.samples
  assert.equal(hash(new Uint8Array(samples.buffer,samples.byteOffset,samples.byteLength)),
    hash(new Uint8Array(movie.take.samples.buffer,movie.take.samples.byteOffset,movie.take.samples.byteLength)))
  const {timing}=compiled
  let maxTimeError=0
  for(const h of take.hits)for(const t of occurrences(timing,h.t))
    maxTimeError=Math.max(maxTimeError,Math.abs(takeAt(timing,t)-h.t))
  assert(maxTimeError<1e-7)
  const streams=probe(path(file)),video=streams.find(s=>s.codec_type==='video'),audio=streams.find(s=>s.codec_type==='audio')
  const [n,q]=video.r_frame_rate.split('/').map(Number),fps=n/q
  assert.equal(Number(video.nb_frames),Math.ceil(fps*timing.duration))
  assert.equal(video.width,file.startsWith('preview/')?960:1920)
  assert.equal(video.height,video.width*9/16)
  assert.equal(audio.channels,2)
  assert.equal(+audio.sample_rate,48000)
  assert(Math.abs(Number(audio.duration)-timing.duration)<.05)
  const source=id==='native'?decode(path('native/breakfast-studio.wav')):Buffer.from(movie.mix.subarray(44))
  const sound=measure(source,decode(path(file)))
  const original=['room','table','curtain','hand'].includes(id)?'../../review/'+(id==='hand'?'table':id)+'.mp4':
    id==='native'?'showcase/table.mp4':undefined
  const poster='gallery/'+id+'.jpg'
  ffmpeg('-ss',String(posterSeconds),'-i',path(file),'-frames:v','1','-vf','scale=1080:-2','-q:v','3','-y',path(poster))
  const info={id,title,kind,description,poster,original,edit,archive,file,notes:notes[id],width:video.width,height:video.height,fps,
    frames:+video.nb_frames,seconds:timing.duration,takeSeconds:take.duration,poseHz:movie.take.fps,shots:compiled.shots.length,soundMode:timing.sound}
  const stamps=original?timing.spans.map(s=>[s.start,s.end,s.from,s.to]):[]
  films.push({...info,stamps})
  const bells=take.hits.filter(h=>['chime','bell'].includes(h.type)).map(h=>({recorded:h.t,film:occurrences(timing,h.t)}))
  report.push({...info,events:take.hits.length,maxTimeError,bells,sound,
    sha256:{movie:digest(file),project:digest(edit),film:digest(archive)}})
  console.log(id,info.frames,'frames',info.fps+' fps',info.poseHz+' Hz poses',sound.correlation.toFixed(5),'correlation',sound.lagSamples,'samples offset')
}
write(path('report.json'),JSON.stringify(report,null,2))
const page=read('scripts/director-gallery.html','utf8')
write(path('index.html'),page.replace('/* GALLERY_DATA */',JSON.stringify(films).replaceAll('<','\\u003c')))
