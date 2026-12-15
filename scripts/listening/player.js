'use strict'

// File URLs do not offer fetch across all of our target browsers. The local
// stream scripts carry the WAV bytes unmodified. Keep just one decoded set.
const $=id=>document.getElementById(id)
const clips=window.lab.clips
const pending=new Map(), decoding=new Map()
window.rgAudio=(key,files)=>pending.get(key)?.(files)
function load(clip,ctx) {
  // A fast A → B → A navigation can revisit an example before the first
  // load finishes. Share that promise rather than stealing its callback.
  if(!decoding.has(clip.key)) decoding.set(clip.key,
    decode(clip,ctx).finally(()=>decoding.delete(clip.key)))
  return decoding.get(clip.key)
}
async function decode(clip,ctx) {
  const script=document.createElement('script')
  try {
    const data=await new Promise((resolve,reject)=>{
      pending.set(clip.key,resolve)
      script.src=clip.stream
      script.onerror=()=>reject(Error('Missing playback data. Keep the streams folder with this page.'))
      script.onload=()=>reject(Error('The playback data is out of date. Rebuild the gallery.'))
      document.head.appendChild(script)
    })
    if(data.length!==clip.tracks.length) throw Error('A soundtrack is missing.')
    return await Promise.all(data.map(async (encoded,i)=>{
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
      const buffer=await ctx.decodeAudioData(bytes.buffer)
      if(buffer.numberOfChannels!==2||buffer.sampleRate!==48000||buffer.length!==clip.tracks[i].frames)
        throw Error('A soundtrack does not match the recorded timeline.')
      return buffer
    }))
  } finally {
    pending.delete(clip.key)
    script.remove()
  }
}
function el(tag,content) {
  const node=document.createElement(tag)
  if(content!=null) node.textContent=content
  return node
}
function press(button,on) { button.setAttribute('aria-pressed',String(on)) }
function current(node,on) {
  if(on) node.setAttribute('aria-current','true')
  else node.removeAttribute('aria-current')
}
const clamp=(v,max)=>Math.min(max,Math.max(0,v))
const timecode=(s)=>{
  const t=Math.round(s*100)
  return Math.floor(t/6000)+':'+String(Math.floor(t/100)%60).padStart(2,'0')+'.'+String(t%100).padStart(2,'0')
}
const letter=i=>'ABC'[i]
let scrubResume=false
let clip,track=1,ctx,buffers,pass=0,offset=0,nodes=[],started=null,looping=false,playing=false,raf=0
const length=()=>clip.tracks[0].frames/48000
const position=()=>{
  if(started===null) return offset
  const p=offset+Math.max(0,ctx.currentTime-started)
  return looping?p%length():Math.min(length(),p)
}
function update() {
  const seconds=position()
  $('now').textContent=timecode(seconds)
  $('cursor').style.left=(100*seconds/length())+'%'
  $('seek').value=Math.round(seconds*48000)
  $('seek').setAttribute('aria-valuetext',seconds.toFixed(2)+' seconds')
  $('play').classList.toggle('playing',playing)
  $('play').classList.toggle('busy',playing&&started===null)
  $('play').setAttribute('aria-label',playing?'Pause':'Play')
  cancelAnimationFrame(raf)
  if(playing) raf=requestAnimationFrame(update)
}
const gain=i=>i!==track?0:Math.pow(10,($('level').checked?clip.tracks[i].trim:0)/20)*+$('gain').value/100
function levels() {
  // All sources keep running. A short complementary fade avoids a hard
  // discontinuity or a timeline restart, even on repeated rapid switches.
  if(!nodes.length) return
  const now=ctx.currentTime
  nodes.forEach(({bus},i)=>bus.gain.setTargetAtTime(gain(i),now,.004))
}
function pause(at=position()) {
  pass++
  for(const {bus,source} of nodes) {
    source.onended=()=>{source.disconnect();bus.disconnect()}
    bus.gain.setTargetAtTime(0,ctx.currentTime,.002)
    source.stop(ctx.currentTime+.018)
  }
  nodes=[]
  offset=at
  playing=false
  started=null
  update()
}
async function play() {
  if(playing) return
  const ticket=++pass
  playing=true
  if(offset>=length()) offset=0
  $('error').hidden=true
  update()
  try {
    ctx??=new AudioContext({sampleRate:48000})
    const resume=ctx.resume()
    buffers??=load(clip,ctx)
    const [,decoded]=await Promise.all([resume,buffers])
    if(pass!==ticket) return
    nodes=decoded.map((buffer,i)=>{
      const source=ctx.createBufferSource(), bus=ctx.createGain()
      source.buffer=buffer
      source.loop=looping
      bus.gain.value=gain(i)
      source.connect(bus).connect(ctx.destination)
      return {bus,source}
    })
    nodes[0].source.onended=()=>{
      if(pass!==ticket) return
      for(const {source,bus} of nodes) {source.disconnect();bus.disconnect()}
      nodes=[]
      pause(length())
    }
    started=ctx.currentTime+.018
    for(const {source} of nodes) source.start(started,offset)
    update()
  } catch(e) {
    if(pass!==ticket) return
    pause(offset)
    buffers=null
    $('error').textContent='Playback failed. '+e.message+' You can still open the WAV files below.'
    $('error').hidden=false
  }
}
function seek(seconds) {
  const resume=playing
  pause(Math.round(clamp(seconds,length())*48000)/48000)
  if(resume&&offset<length()) void play()
}
function toggle() { if(playing) pause();else void play() }
function repeat() {
  const at=position()
  looping=!looping
  press($('loop'),looping)
  if(started!==null) {
    offset=at
    started=Math.max(started,ctx.currentTime)
    for(const {source} of nodes) source.loop=looping
  }
}

function draw() {
  const waves=[...$('waves').children]
  if(!waves.length) return
  const dpr=window.devicePixelRatio||1
  const trims=clip.tracks.map(t=>$('level').checked?Math.pow(10,t.trim/40):1)
  const scale=Math.max(.08,...clip.tracks.map((t,i)=>Math.pow(10,t.peak/40)*trims[i]))
  waves.forEach((canvas,i)=>{
    const peaks=atob(clip.tracks[i].waveform)
    const width=canvas.width=Math.max(1,Math.round(canvas.clientWidth*dpr))
    const height=canvas.height=Math.round(canvas.clientHeight*dpr)
    const g=canvas.getContext('2d')
    const color=getComputedStyle(canvas).color
    const centre=height/2
    g.fillStyle=color
    g.globalAlpha=.16
    for(let n=0;n<6;n++) g.fillRect(Math.round(n*width/6),0,1,height)
    g.fillRect(0,Math.floor(centre),width,1)
    g.globalAlpha=i===track?1:.64
    for(let x=0;x<width;x++) {
      const first=Math.floor(x*peaks.length/width)
      const end=Math.ceil((x+1)*peaks.length/width)
      let value=0
      for(let j=first;j<end;j++) value=Math.max(value,peaks.charCodeAt(j))
      const amplitude=value/255*trims[i]/scale*height*.44
      if(amplitude>.4) g.fillRect(x,centre-amplitude,1,2*amplitude)
    }
  })
}
function choose(index) {
  if(!clip.tracks[index]) return
  track=index
  levels()
  const focused=document.activeElement?.classList.contains('variant')
  ;[...$('variants').children].forEach((button,i)=>{
    press(button,i===track)
    if(i===track&&focused) button.focus({preventScroll:true})
  })
  ;[...$('metrics').children].forEach((row,i)=>current(row,i===track))
  draw()
}
function tracks() {
  $('waves').replaceChildren()
  $('variants').replaceChildren()
  $('metrics').replaceChildren()
  clip.tracks.forEach((t,i)=>{
    const button=el('button')
    button.className='variant'
    button.append(el('kbd',letter(i)),el('span',t.label))
    button.onclick=()=>choose(i)
    button.setAttribute('aria-keyshortcuts',letter(i))
    $('variants').append(button)
    const wave=el('canvas')
    wave.className='lane'
    wave.setAttribute('aria-hidden','true')
    $('waves').append(wave)
    const row=el('tr')
    const download=el('a',t.bits+'-bit WAV')
    download.href=t.file
    download.download=clip.id+'-'+(i===0?'original':i===1?'studio':'studio-room')+'.wav'
    download.setAttribute('aria-label','Download '+t.label+' '+t.bits+'-bit WAV')
    const icon=$('take').firstElementChild.cloneNode(true)
    download.prepend(icon)
    const cell=el('td')
    cell.append(download)
    const corr=el('td',t.correlation?.toFixed(2)??'—')
    const trim=el('td',(t.trim>0?'+':'')+t.trim.toFixed(1)+' dB')
    corr.className=trim.className='wide'
    row.append(el('td',t.label),el('td',t.lufs<=-120?'Below gate':t.lufs.toFixed(1)+' LUFS'),el('td',t.truePeak<=-120?'—':t.truePeak.toFixed(1)+' dBTP'),corr,trim,cell)
    $('metrics').append(row)
  })
  $('ruler').replaceChildren(...Array.from({length:7},(_,i)=>el('span',+(length()*i/6).toFixed(2)+(i===6?' s':''))))
  $('seek').max=clip.tracks[0].frames
  choose(clip.tracks[track]?track:1)
}
function select(index) {
  const resume=playing||scrubResume
  scrubResume=false
  if(clip) pause(0)
  clip=clips[(index+clips.length)%clips.length]
  buffers=null
  $('error').hidden=true
  $('picker').value=clip.id
  $('title').textContent=clip.title
  $('detail').textContent=clip.detail
  $('portrait').src='portraits/'+clip.id+'.webp'
  $('end').textContent=timecode(length())
  $('movie').hidden=!clip.movie
  if(clip.movie) $('movie').href=clip.movie
  else $('movie').removeAttribute('href')
  $('take').href=clip.file
  $('take').querySelector('span').textContent=clip.file.endsWith('.rgfilm')?'Source film':'Source take'
  const original=clip.provenance==='Embedded'?'Original is the embedded workshop soundtrack.':'Original was mixed in the workshop from this take.'
  $('provenance').textContent=original+' Both engines use the same recorded motion.'
  for(const item of document.querySelectorAll('.item')) {
    current(item,item.dataset.id===clip.id)
    if(item.hasAttribute('aria-current')) item.scrollIntoView({block:'nearest'})
  }
  location.hash=clip.id
  tracks()
  update()
  if(resume) void play()
}
function openHash() {
  const id=location.hash.slice(1)
  if(id===clip?.id) return
  const index=clips.findIndex(s=>s.id===id)
  select(index<0?0:index)
}
function move(step) { select(clips.indexOf(clip)+step) }
function init() {
  $('missing').hidden=true
  let group
  $('count').textContent=clips.length
  clips.forEach((c,i)=>{
    if(!group||group.label!==c.group) {
      $('list').append(el('h3',c.group))
      group=el('optgroup')
      group.label=c.group
      $('picker').append(group)
    }
    const option=el('option',c.title)
    option.value=c.id
    group.append(option)
    const button=el('button')
    button.dataset.id=c.id
    button.className='item'
    const thumb=el('img')
    thumb.alt=''
    thumb.src='portraits/'+c.id+'.webp'
    button.append(thumb,el('span',c.title),el('time',+(c.duration/c.speed).toFixed(1)+' s'))
    button.onclick=()=>select(i)
    $('list').append(button)
  })
  $('picker').onchange=()=>select(clips.findIndex(s=>s.id===$('picker').value))
  $('play').onclick=toggle
  $('loop').onclick=repeat
  $('level').onchange=()=>{levels();draw()}
  $('gain').oninput=levels
  // Dragging a range can emit hundreds of input events. Reposition the
  // cursor while held, rescheduling the paired buffers only once on release.
  $('seek').onpointerdown=()=>{
    scrubResume=playing
    if(playing) pause()
  }
  $('seek').oninput=()=>seek(+$('seek').value/48000)
  const release=()=>{
    if(scrubResume&&offset<length()) void play()
    scrubResume=false
  }
  window.addEventListener('pointerup',release)
  window.addEventListener('pointercancel',release)
  $('prev').onclick=()=>move(-1)
  $('next').onclick=()=>move(1)
  $('help').onclick=()=>$('guide').showModal()
  $('movie').onclick=()=>pause()
  window.addEventListener('hashchange',openHash)
  window.addEventListener('resize',draw)
  window.addEventListener('keydown',e=>{
    if($('guide').open||e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='SELECT') return
    const key=e.key.toLowerCase()
    if(key===' '&&e.target.matches('input[type=checkbox],a')) return
    if(e.target===$('gain')&&['arrowleft','arrowright'].includes(key)) return
    const action={
      __proto__:null,
      ' ':toggle,l:repeat,m:()=>$('level').click(),
      '[':()=>move(-1),']':()=>move(1),a:()=>choose(0),b:()=>choose(1),c:()=>choose(2),
      arrowleft:()=>seek(position()-.25),arrowright:()=>seek(position()+.25),
      '?':()=>$('guide').showModal(),
    }[key]
    if(typeof action!=='function') return
    e.preventDefault()
    if(!e.repeat||key.startsWith('arrow')) action()
  })
  openHash()
}
init()
