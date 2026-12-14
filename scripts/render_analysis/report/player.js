const tones = ['b','c','p']
const num = (x,n=2) => x==null?'—':Number(x).toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n})
function seconds(value){
  if(value==null)return '—'
  if(value<59.95)return num(value,1)+' s'
  const t=Math.round(value), hours=Math.floor(t/3600), mins=Math.floor(t%3600/60)
  return (hours?hours+'h ':'')+mins+'m '+t%60+'s'
}
const swatch = i => '<i class="swatch '+tones[i]+'"></i>'
const press = (node,state) => node.setAttribute('aria-pressed',String(state))
const button = (name,click,on) => {
  const b=document.createElement('button')
  b.type='button'
  b.textContent=name
  b.onclick=click
  if(on!==undefined)press(b,on)
  return b
}
function choices(id,items,active,select) {
  $(id).replaceChildren(...items.map((s,i)=>button(s,()=>{
    for(const [j,node] of [...$(id).children].entries())press(node,i===j)
    select(i)
  },i===active)))
}

let series, pos=0, compare=1, reversed=false, blinded=false, reelURL='', ready=false
let pendingPos, request=0, mediaGeneration=0
const video=$('source'), ctx=$('picture').getContext('2d',{alpha:false})
const shotAt=i=>series.shots.findLast(s=>s.pos<=i)??series.shots[0]
const chosen=()=>reversed?[compare,0]:[0,compare]
function draw(){
  if(!ready||video.readyState<2)return
  const w=video.videoWidth,h=video.videoHeight/3
  const [a,b]=chosen()
  const t=Math.round(w*(+$('wipe').value)/1000)
  if(t>0)ctx.drawImage(video,0,a*h,t,h,0,0,t,h)
  if(t<w)ctx.drawImage(video,t,b*h,w-t,h,t,0,w-t,h)
}
function updateLabels() {
  const fraction=+$('wipe').value/1000
  $('stage').style.setProperty('--wipe',fraction*100+'%')
  $('divider').hidden=fraction===0||fraction===1
  $('leftLabel').hidden=fraction<.16
  $('rightLabel').hidden=fraction>.84
  const [a,b]=chosen()
  $('leftLabel').textContent=blinded?'A':labels[a]
  $('rightLabel').textContent=blinded?'B':labels[b]
  $('wipe').setAttribute('aria-valuetext',Math.round(fraction*100)+'% left image')
  for(const node of $('pair').children)press(node,+node.dataset.pair===compare)
}
let showIntervals=false
function renderTimeMode(){
  $('fullClock').hidden=showIntervals
  $('perFrame').hidden=!showIntervals
  press($('totalMode'),!showIntervals)
  press($('frameMode'),showIntervals)
}
$('totalMode').onclick=()=>{showIntervals=false;renderTimeMode()}
$('frameMode').onclick=()=>{showIntervals=true;renderTimeMode()}
function deliveryClock(item){
  const first=item.runs[0].delivery
  $('totalMode').textContent=item.whole?'Full delivery':'Selection'
  $('totalTimes').innerHTML=item.runs.map((r,i)=>
    '<div class="rowmeter">'+swatch(i)+html(labels[i])+'<strong>'+seconds(r.delivery)+
    '</strong><span class="gain '+tones[i]+'">'+num(first/r.delivery,2)+'×</span></div>').join('')
  $('clockNote').textContent='Cycles cap '+item.runs[0].settings.samples+' · '+
    (item.whole?'both encodes included':'frames only')
  renderTimeMode()
}
function updateFrame(next,fromPlay=false){
  pos=Math.max(0,Math.min(series.frames.length-1,next))
  const frame=series.frames[pos]
  const shot=shotAt(pos)
  $('seek').value=pos
  $('seek').setAttribute('aria-valuetext','Frame '+frame)
  $('elapsed').parentElement.style.setProperty('--progress',100*pos/Math.max(1,series.frames.length-1)+'%')
  if(document.activeElement!==$('frame')||!fromPlay)$('frame').value=frame
  $('clock').textContent=num(frame/series.rate,3)+' s'
  $('shotLabel').textContent=shot.name
  for(const [i,node] of [...$('shots').children].entries())press(node,series.shots[i]===shot)
  $('frameMode').textContent='Frame '+frame
  $('times').innerHTML=series.runs.map((r,i)=>'<div class="rowmeter">'+swatch(i)+html(labels[i])+
    '<strong>'+num(r.times[pos],2)+' s</strong></div>').join('')
  const inputs=series.windows?.rows[pos]?.generated
  $('newWork').hidden=!inputs
  if(inputs)$('newWork').textContent=inputs.length?'New native exposures  ·  '+inputs.map(i=>'F'+i).join(', '):
    'All native exposures ready'
  if(series.images){
    const entries=originalFrames()
    for(const [i,link] of [...$('photoLinks').children].entries()){
      link.hidden=!entries[i]
      if(link.hidden){link.removeAttribute('href');continue}
      const uri=entries[i].folder+'/'+String(frame).padStart(6,'0')+'.png'
      link.href=uri
      link.title='Open the original RGB16 PNG for frame '+frame
    }
    $('imageIndex').textContent='Original frame '+frame
  }
  $('prev').disabled=pos===0
  $('next').disabled=pos===series.frames.length-1
}
function seekTo(index,resume=false){
  if(!resume)video.pause()
  updateFrame(Math.round(index))
  pendingPos=pos
  if(ready) {
    // Inside the frame, away from presentation timestamp boundaries.
    video.currentTime=(pos+.25)/series.rate
  }
}
function goToFrame(frame,scroll=false){
  const found=series.frames.reduce((best,n,j)=>Math.abs(n-frame)<Math.abs(series.frames[best]-frame)?j:best,0)
  seekTo(found)
  if(scroll)$('screen').scrollIntoView()
}
function transportState(){
  const playing=!video.paused&&!video.ended
  $('play').querySelector('use').setAttribute('href',playing?'#pauseIcon':'#playIcon')
  $('play').setAttribute('aria-label',playing?'Pause':'Play')
}
function onVideoFrame(now,metadata){
  if(!ready)return
  if(!video.seeking && !video.paused && pendingPos===undefined){
    const time=metadata?metadata.mediaTime:video.currentTime
    updateFrame(Math.floor(time*series.rate+.001),true)
    draw()
  }
  if(!video.paused)watchFrames()
}
function watchFrames(){
  if(video.requestVideoFrameCallback) {
    if(request)video.cancelVideoFrameCallback(request)
    request=video.requestVideoFrameCallback(onVideoFrame)
  } else {
    cancelAnimationFrame(request)
    request=requestAnimationFrame(onVideoFrame)
  }
}
function fail(message) {
  $('status').hidden=false
  $('status').textContent=message
}
async function togglePlay(){
  if(!ready)return
  if(!video.paused) {video.pause();return}
  if(pos===series.frames.length-1)seekTo(0)
  try {await video.play()} catch(e){if(e.name!=='AbortError')fail('Playback failed. Open this file in Chrome or Edge.')}
}
video.onplaying=()=>{stopMatch();stopTracking();transportState();watchFrames()}
video.onpause=()=>{
  transportState()
  if(ready&&!video.seeking&&pendingPos===undefined) {
    updateFrame(Math.floor(video.currentTime*series.rate),true)
    draw()
  }
}
video.onended=()=>{updateFrame(series.frames.length-1);draw();transportState()}
video.onseeked=()=>{
  if(!ready||video.seeking)return
  if(pendingPos!==undefined && Math.floor(video.currentTime*series.rate)!==pendingPos)return
  pendingPos=undefined
  $('status').hidden=true
  draw()
}
video.onerror=()=>fail('This browser could not decode the local H.264 reel. Use Chrome or Edge.')
function mediaURL(id){
  const text=$(id).textContent.trim()
  const blocks=[]
  for(let i=0;i<text.length;i+=65536){
    const s=text.slice(i,i+65536)
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),x=>x.charCodeAt(0))
    blocks.push(bytes)
  }
  return URL.createObjectURL(new Blob(blocks,{type:'video/mp4'}))
}
function loadFilm(item,keepFrame){
  const index=keepFrame??item.favourite
  video.pause()
  ready=false
  const generation=++mediaGeneration
  series=item
  deliveryClock(item)
  $('blindPanel').hidden=true
  $('filmName').textContent=item.name
  $('movie').value=item.name
  const group=data.films.filter(s=>s.name===item.name)
  choices('resolutions',group.map(s=>s.resolution),group.indexOf(item),i=>loadFilm(group[i],series.frames[pos]))
  $('spec').textContent=item.width+' × '+item.height+'  /  '+item.rate+' fps  /  '+item.frames.length+' frames'
  $('seek').max=item.frames.length-1
  $('frame').min=item.frames[0]
  $('frame').max=item.frames.at(-1)
  $('marks').innerHTML=item.shots.slice(1).map(s=>'<i style="left:'+100*s.pos/(item.frames.length-1)+'%"></i>').join('')
  $('shots').replaceChildren(...item.shots.map(s=>{
    const b=button(s.name,()=>goToFrame(s.frame))
    const img=new Image()
    img.src=s.image;img.alt=''
    b.prepend(img)
    b.title='Go to '+s.name+', frame '+s.frame
    return b
  }))
  $('reviewInfo').textContent=item.reviewCaption
  $('links').innerHTML=item.links.map((v,i)=>'<a href="'+html(v)+'" title="Open native delivery in the local results folder" target="_blank" rel="noopener">'+html(labels[i])+' ↗</a>').join('')
  function extra(url,label,title,id){
    if(!url)return
    const detail=document.createElement('a')
    detail.href=url
    detail.textContent=label+' ↗'
    detail.title=title
    detail.id=id
    detail.target='_blank'
    detail.rel='noopener'
    $('links').append(detail)
  }
  extra(item.comparison?.url,'Side by side','All three views with unscaled detail and sound','sideBySide')
  extra(item.companion,'¼-speed detail','Three synchronized close-ups in a silent viewing copy','quarterSpeed')
  $('links').hidden=!$('links').childElementCount
  $('sources').hidden=!item.images
  $('photoLinks').innerHTML=(item.images||[]).map((_,i)=>'<a target="_blank" rel="noopener">'+html(cropLabel(i))+' ↗</a>').join('')
  fail('Opening film…')
  goToFrame(index)
  updateLabels()
  if(reelURL)URL.revokeObjectURL(reelURL)
  video.onloadeddata=()=>{
    if(mediaGeneration!==generation)return
    if(video.videoHeight!==video.videoWidth*27/16||Math.abs(video.duration-item.frames.length/item.rate)>.03)
      return fail('Unexpected review reel dimensions or duration.')
    $('picture').width=video.videoWidth
    $('picture').height=video.videoHeight/3
    ready=true
    video.playbackRate=+$('speed').value
    seekTo(pos)
  }
  reelURL=mediaURL('reel-'+item.id)
  video.src=reelURL
  video.load()
  tracking()
  renderArticle()
}
function setPair(i){
  compare=i
  if(!blinded)$('blindPanel').hidden=true
  updateLabels()
  draw()
  if(!data.control)renderMaps()
}
$('pair').onclick=e=>{
  const b=e.target.closest('button')
  if(b)setPair(+b.dataset.pair)
}
$('wipe').oninput=()=>{updateLabels();draw()}
$('seek').oninput=()=>seekTo(+$('seek').value)
$('frame').onchange=()=>goToFrame(+$('frame').value)
$('frame').onkeydown=e=>{if(e.key==='Enter')$('frame').blur()}
$('play').onclick=togglePlay
$('prev').onclick=()=>seekTo(pos-1)
$('next').onclick=()=>seekTo(pos+1)
$('speed').onchange=()=>{video.playbackRate=+$('speed').value}
$('sound').onclick=()=>{
  video.muted=!video.muted
  $('sound').querySelector('use').setAttribute('href',video.muted?'#mutedIcon':'#soundIcon')
  $('sound').setAttribute('aria-label',video.muted?'Unmute':'Mute')
}
$('expand').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen()
  else if($('player').requestFullscreen)await $('player').requestFullscreen()
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&blinded){setBlind(false);return}
  if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,button,summary,a')||document.querySelector('dialog[open]'))return
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();seekTo(pos+(e.key==='ArrowRight'?1:-1))}
})
function setBlind(value){
  stopMatch()
  stopTracking()
  video.pause()
  blinded=value
  reversed=value && crypto.getRandomValues(new Uint8Array(1))[0]<128
  document.body.classList.toggle('blinded',value)
  $('blindPanel').hidden=!value
  for(const node of document.querySelectorAll('[data-vote]'))node.hidden=!value
  $('blindCrops').hidden=!value||!series?.crops?.length
  $('exitBlind').textContent=value?'Exit':'Close'
  $('blindPanel').querySelector('span').textContent='Which side looks more like a filmed machine?'
  $('wipe').value=500
  $('movie').disabled=value||$('movie').options.length===1
  $('screen').scrollIntoView({behavior:'instant'})
  updateLabels();draw()
  if(value)$('play').focus()
}
$('blind').onclick=()=>setBlind(true)
$('exitBlind').onclick=()=>setBlind(false)
document.querySelectorAll('[data-vote]').forEach(node=>node.onclick=()=>{
  if(!blinded)return
  const [a,b]=chosen()
  const result='A was '+labels[a]+' and B was '+labels[b]+'. '+(node.dataset.vote==='tie'?'No preference.':'You chose '+node.dataset.vote+'.')
  setBlind(false)
  $('blindPanel').hidden=false
  $('blindPanel').querySelector('span').textContent=result
})
const ballot=createBallot(()=>series,()=>{
  if(blinded)setBlind(false)
  stopMatch()
  video.pause()
})
function init(){
  const names=[...new Set(data.films.map(s=>s.name))]
  $('movie').replaceChildren(...names.map(name=>new Option(name,name)))
  $('movie').disabled=names.length===1
  $('movie').onchange=()=>{
    const group=data.films.filter(s=>s.name===$('movie').value)
    loadFilm(group.find(s=>s.width===series.width)||group[0])
  }
  if(data.control) {
    if(data.controls){
      for(const node of document.querySelectorAll('.paper section:not(#optics)'))node.hidden=true
    }else document.querySelector('.paper').hidden=true
    document.querySelector('nav').hidden=true
  }
  controls()
  loadFilm(data.films[0])
  function anonymousReview(){
    const kind={'#blind-details':'detail','#blind-motion':'motion','#blind-fitted':'fitted'}[location.hash]
    if(!kind||$('ballot').open)return
    document.documentElement.classList.add('reviewOnly')
    if(!ballot.begin(kind))document.documentElement.classList.remove('reviewOnly')
  }
  window.addEventListener('hashchange',anonymousReview)
  anonymousReview()
}
