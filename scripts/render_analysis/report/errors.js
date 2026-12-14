// The same decoded instant contains both images and all four diagnostic rows.
// Use the original measurement associated with the source frame, never a new score
// derived from the review video. Never interpolate a transition across edits.
function prepareDifferences(){
  const dialog=$('differences'), player=$('errorVideo')
  const plates=Array.from($('errorGrid').querySelectorAll('canvas'))
  const targets=plates.map(node=>node.getContext('2d',{alpha:false}))
  const modes=[
    ['Absolute','rgbMAE','0.25','Mean absolute RGB error against Cycles. Bright areas differ more.'],
    ['FLIP','flip','1.0','Perceptual difference from Cycles. Bright areas differ more.'],
    ['Frame change','temporalMAE','0.083','Error in the change since the preceding frame.'],
    ['Motion compensated','warpedMAE','0.083','Change error after optical flow. Rejected pixels are black.']
  ]
  let sourceURL, index, mode=1, pending, tick=0
  function state(){
    $('errorPlay').setAttribute('aria-label',player.paused?'Play differences':'Pause differences')
    $('errorPlay').querySelector('use').setAttribute('href',player.paused?'#playIcon':'#pauseIcon')
  }
  function message(value){
    $('errorBlank').hidden=!value
    $('errorBlank').textContent=value
  }
  function waiting(i){
    pending=Math.max(0,Math.min(series.frames.length-1,i))
    $('errorGrid').setAttribute('aria-busy','true')
    $('errorFrame').textContent='Loading…'
    $('scoreC').textContent=$('scoreP').textContent='—'
    $('errorPrev').disabled=pending===0
    $('errorNext').disabled=pending===series.frames.length-1
    $('errorSeek').value=pending
    $('errorSeek').setAttribute('aria-valuetext','Frame '+series.frames[pending])
  }
  function paint(now){
    if(pending!==undefined||!dialog.open||player.readyState<2||player.seeking)return
    const {width:w,height:h,starts}=series.errors
    index=Math.max(0,Math.min(series.frames.length-1,now))
    const frame=series.frames[index]
    $('errorGrid').setAttribute('aria-busy','false')
    $('errorFrame').textContent='Frame '+frame
    $('errorPrev').disabled=index===0
    $('errorNext').disabled=index+1===series.frames.length
    $('errorSeek').value=index
    $('errorSeek').setAttribute('aria-valuetext','Frame '+frame)
    const cut=mode>=2&&starts.includes(frame)
    for(let i=0;i<2;i++){
      targets[i].drawImage(player,i*w,0,w,h,0,0,w,h)
      if(cut)targets[i+2].clearRect(0,0,w,h)
      else targets[i+2].drawImage(player,i*w,(mode+1)*h,w,h,0,0,w,h)
      const score=series.quality[i].measurements[index][modes[mode][1]]
      $(i?'scoreP':'scoreC').textContent=cut?'—':num(score,5)
    }
    message(cut?'Start of a shot or excerpt. No preceding frame to compare.':'')
  }
  function move(i){
    player.pause()
    waiting(i)
    if(player.readyState>=1)player.currentTime=(pending+.25)/series.rate
  }
  function cancel(){
    if(!tick)return
    if(player.cancelVideoFrameCallback)player.cancelVideoFrameCallback(tick)
    else cancelAnimationFrame(tick)
    tick=0
  }
  function next(){
    cancel()
    if(!dialog.open||player.paused)return
    const sample=(_,v)=>{
      tick=0
      if(pending===undefined)paint(Math.floor((v?.mediaTime??player.currentTime)*series.rate+.001))
      next()
    }
    tick=player.requestVideoFrameCallback?player.requestVideoFrameCallback(sample):requestAnimationFrame(sample)
  }
  async function toggle(){
    if(!dialog.open||player.readyState<1)return
    if(!player.paused){player.pause();return}
    if(index>=series.frames.length-1)move(0)
    try{await player.play()}catch(e){if(e.name!=='AbortError')message('Playback failed. Please try Chrome or Edge.')}
  }
  function select(i){
    mode=i
    $('errorMax').textContent=modes[i][2]
    $('errorNote').textContent=modes[i][3]
    paint(index)
  }
  player.onplaying=()=>{state();next()}
  player.onended=()=>{state();paint(series.frames.length-1)}
  player.onpause=()=>{
    cancel()
    state()
    if(pending===undefined)paint(Math.floor(player.currentTime*series.rate+.001))
  }
  player.onseeked=()=>{
    if(!dialog.open||player.seeking)return
    const sample=Math.floor(player.currentTime*series.rate)
    if(pending!==undefined&&pending!==sample)return
    pending=undefined
    paint(sample)
  }
  player.onloadeddata=()=>{
    const expected=series.errors
    if(!dialog.open||!expected)return
    if(player.videoWidth!==2*expected.width||player.videoHeight!==5*expected.height||
       Math.abs(player.duration-series.frames.length/series.rate)>.02){
      message('The expected diagnostic frames are unavailable.')
      return
    }
    player.playbackRate=+$('errorSpeed').value
    move(pending??index)
  }
  player.onerror=()=>{if(dialog.open)message('Could not decode this local reel. Please try Chrome or Edge.')}
  $('errorPlay').onclick=toggle
  $('errorPrev').onclick=()=>move((pending??index)-1)
  $('errorNext').onclick=()=>move((pending??index)+1)
  $('errorSeek').oninput=e=>move(+e.target.value)
  $('errorSpeed').onchange=e=>{player.playbackRate=+e.target.value}
  $('openSource').onclick=()=>{
    const frame=series.frames[pending??index]
    dialog.close()
    goToFrame(frame,true)
  }
  dialog.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('select,input'))return
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      move((pending??index)+(e.key==='ArrowRight'?1:-1))
      e.preventDefault()
    }
    if(e.code==='Space'&&!e.target.matches('button')){toggle();e.preventDefault()}
  }
  dialog.onclose=()=>{
    cancel()
    player.pause()
    $('errorFrame').textContent=''
    $('scoreC').textContent=$('scoreP').textContent=''
    player.removeAttribute('src')
    player.load()
    URL.revokeObjectURL(sourceURL)
    sourceURL=undefined
  }
  $('playDifferences').onclick=()=>{
    video.pause()
    stopTracking()
    index=pos
    $('errorSeek').max=series.frames.length-1
    waiting(index)
    $('errorTitle').textContent=series.name+' · '+series.resolution+' · differences from Cycles'
    choices('errorModes',modes.map(m=>m[0]),mode,select)
    for(const canvas of plates){
      canvas.width=series.errors.width
      canvas.height=series.errors.height
    }
    select(mode)
    message('Opening differences…')
    sourceURL=mediaURL('error-'+series.id)
    player.src=sourceURL
    dialog.showModal()
    player.load()
    $('errorPlay').focus()
  }
}
prepareDifferences()
