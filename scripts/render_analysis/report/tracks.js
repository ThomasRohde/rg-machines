// A single RGB8 contact sheet keeps all three tracks exactly in step.
// Draw integer subrectangles. No resizing or interpolation in the canvas.
let detailTimer, detailIndex=0, motionStrip, detailTrack
function stopTracking(){
  clearInterval(detailTimer)
  detailTimer=undefined
  $('trackPlay').textContent='Loop at ¼ speed'
  press($('trackPlay'),false)
}
function detailDraw(index){
  if(!motionStrip?.naturalWidth)return
  const {width:w,height:h,frames}=detailTrack
  detailIndex=(index+frames.length)%frames.length
  for(const [k,canvas] of [...$('trackScreen').querySelectorAll('canvas')].entries()){
    canvas.getContext('2d',{alpha:false}).drawImage(motionStrip,w*k,h*detailIndex,w,h,0,0,w,h)
  }
  $('trackSeek').value=detailIndex
  const label='Frame '+frames[detailIndex].index
  $('trackFrame').textContent=label
  $('trackSeek').setAttribute('aria-valuetext',label)
}
function selectTrack(i){
  stopTracking()
  const t=detailTrack=series.tracks[i]
  $('trackScreen').innerHTML=labels.map((label,j)=>'<figure><figcaption>'+swatch(j)+html(label)+
    '</figcaption><canvas width="'+t.width+'" height="'+t.height+'" aria-label="'+
    html(t.title+' in '+label)+'"></canvas></figure>').join('')
  $('trackSeek').max=t.frames.length-1
  $('trackFrame').textContent='Loading…'
  $('trackNote').textContent='Each '+t.width+' × '+t.height+' crop follows the same recorded point in frames '+
    t.frames[0].index+'–'+t.frames.at(-1).index+'. Windows move in whole pixels. RGB16 sources are rounded to 8 bits per channel and stored as lossless PNG. Narrow screens scale the views to fit.'
  const img=motionStrip=new Image()
  img.onload=()=>{
    if(img!==motionStrip)return
    if(img.naturalWidth!==3*t.width||img.naturalHeight!==t.frames.length*t.height){
      $('trackFrame').textContent='Unexpected image size'
      return
    }
    const current=t.frames.findIndex(row=>row.index===series.frames[pos])
    detailDraw(current<0?Math.floor(t.frames.length/2):current)
  }
  img.onerror=()=>{if(img===motionStrip)$('trackFrame').textContent='Cannot read image'}
  img.src=t.image
}
function tracking(){
  stopTracking()
  motionStrip=undefined
  $('tracking').hidden=!series.tracks?.length
  if($('tracking').hidden)return
  choices('trackMenu',series.tracks.map(t=>t.title),0,selectTrack)
  selectTrack(0)
}
$('trackPlay').onclick=()=>{
  if(detailTimer!==undefined){stopTracking();return}
  if(!motionStrip?.naturalWidth)return
  stopMatch()
  video.pause()
  $('trackPlay').textContent='Pause loop'
  press($('trackPlay'),true)
  detailTimer=setInterval(()=>detailDraw(detailIndex+1),4000/series.rate)
}
$('trackBack').onclick=()=>{stopTracking();detailDraw(detailIndex-1)}
$('trackNext').onclick=()=>{stopTracking();detailDraw(detailIndex+1)}
$('trackSeek').oninput=()=>{stopTracking();detailDraw(+$('trackSeek').value)}
$('trackOpen').onclick=()=>{
  stopTracking()
  if(motionStrip?.naturalWidth)goToFrame(detailTrack.frames[detailIndex].index,true)
}
video.addEventListener('play',stopTracking)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTracking()})
