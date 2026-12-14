// Optional whole-frame inspection. Only a user action can request the
// RGB16 files. Embedded playback, crops and charts work without this folder.
function sourceInspector(){
  const dialog=$('masters'), view=$('masterView'), map=$('masterMap')
  const selects=[$('masterA'),$('masterB')], panes=[$('masterLeft'),$('masterRight')]
  const range=$('masterRange'), scales=[0,1,2,4,8]
  let center, scale, requestId=0, drag, images, pixelScale
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
  const current=()=>series.frames[pos]
  const available=i=>i<3||series.reference?.frames.includes(current())
  function path(i){
    const folder=series.images[i]
    // Only canonical benchmark output next to this file is loadable.
    if(location.protocol!=='file:'||location.host||!available(i)||
       !/^\.\.\/[a-z0-9_-]+\/(blender|rust|rust-production)-\d+\/frames$/i.test(folder)||
       !Number.isSafeInteger(current())||current()<0||current()>999999)
      throw Error('Unsupported path')
    return folder+'/'+String(current()).padStart(6,'0')+'.png'
  }
  function position(){
    if(!dialog.open||!images)return
    const ratio=window.devicePixelRatio||1
    const w=view.clientWidth,h=view.clientHeight
    const width=series.width,height=series.height
    const s=scale?scale/ratio:Math.min(w/width,h/height)
    pixelScale=s
    function axis(key,span,dimension){
      const size=dimension*s
      if(size<=span)return (span-size)/2
      const value=clamp(span/2-center[key]*s,span-size,0)
      center[key]=(span/2-value)/s
      return Math.round(value*ratio)/ratio
    }
    const x=axis('x',w,width),y=axis('y',h,height)
    for(const im of images)Object.assign(im.style,{
      left:x+'px',top:y+'px',width:width*s+'px',height:height*s+'px',
      imageRendering:scale?'pixelated':'auto',
    })
    const left=Math.max(0,-x/s),top=Math.max(0,-y/s)
    const dw=Math.min(width,w/s),dh=Math.min(height,h/s)
    Object.assign(map.lastElementChild.style,{
      left:left*100/width+'%',top:top*100/height+'%',width:dw*100/width+'%',height:dh*100/height+'%',
    })
    $('masterOrigin').textContent='X '+Math.round(left)+'–'+(Math.round(left+dw)-1)+
      '  ·  Y '+Math.round(top)+'–'+(Math.round(top+dh)-1)
  }
  function zoom(n){
    scale=scales[n]
    for(const [i,b] of [...$('masterScale').children].entries())press(b,n===i)
    position()
  }
  function divide(){
    view.style.setProperty('--lineAt',+range.value/10+'%')
    range.setAttribute('aria-valuetext',Math.round(+range.value/10)+'% left image')
    $('masterSeam').hidden=+range.value===0||+range.value===1000
  }
  function release(){
    images=null
    drag=null
    for(const node of [...panes,map])node.replaceChildren()
  }
  async function load(originals){
    const id=++requestId
    release()
    dialog.dataset.state='loading'
    $('masterTitle').textContent='Frame '+current()
    $('masterSize').textContent=series.width+' × '+series.height+' · RGB16'
    $('masterNotice').hidden=false
    $('masterNotice').firstElementChild.textContent='Opening original frames…'
    $('masterFallback').hidden=true
    $('masterOrigin').textContent=''
    $('masterPrev').disabled=pos===0
    $('masterNext').disabled=pos===series.frames.length-1
    const ids=series.images.map((_,i)=>i).filter(available)
    const selected=originals.map((v,i)=>ids.includes(v)?v:i?compare:0)
    if(selected[0]===selected[1])selected[1]=ids.find(i=>i!==selected[0])
    selects.forEach((select,k)=>{
      select.replaceChildren(...ids.map(i=>new Option(cropLabel(i),i)))
      select.value=selected[k]
    })
    try{
      const photos=await Promise.all(selected.map(async i=>{
        const image=new Image()
        image.alt=cropLabel(i)+' at frame '+current()
        image.draggable=false
        image.src=path(i)
        await image.decode()
        if(image.naturalWidth!==series.width||image.naturalHeight!==series.height)
          throw Error('Frame size changed')
        return image
      }))
      if(id!==requestId||!dialog.open)return
      images=photos
      panes.forEach((node,i)=>node.replaceChildren(photos[i]))
      const thumb=photos[0].cloneNode()
      thumb.alt=''
      map.replaceChildren(thumb,document.createElement('i'))
      position()
      divide()
      $('masterNotice').hidden=true
      dialog.dataset.state='ready'
    }catch{
      if(id!==requestId||!dialog.open)return
      $('masterNotice').firstElementChild.textContent='The original PNGs need the local benchmark folders. The selected crops are embedded in this report.'
      $('masterFallback').hidden=false
      dialog.dataset.state='missing'
    }
  }
  const sources=()=>selects.map(s=>+s.value)
  for(const [i,select] of selects.entries())select.onchange=()=>{
    const ids=sources()
    if(ids[0]===ids[1])ids[1-i]=ids[i]===0?compare:0
    load(ids)
  }
  function next(step){
    seekTo(pos+step)
    load(sources())
  }
  $('masterPrev').onclick=()=>next(-1)
  $('masterNext').onclick=()=>next(1)
  $('masterClose').onclick=()=>dialog.close()
  $('masterFallback').onclick=()=>{dialog.close();$('zoom').click()}
  dialog.onclose=()=>{++requestId;release();dialog.dataset.state='closed'}
  $('inspectFrame').onclick=()=>{
    if(!series.images||blinded)return
    video.pause()
    const c=series.crops.find(v=>v.frame===current())
    center=c?{x:c.x+c.width/2,y:c.y+c.height/2}:{x:series.width/2,y:series.height/2}
    range.value=500
    dialog.showModal()
    zoom(1)
    view.focus({preventScroll:true})
    load([0,compare])
  }
  $('masterScale').replaceChildren(...scales.map((z,i)=>button(z?z+'×':'Fit',()=>zoom(i),i===1)))
  range.oninput=divide
  map.onpointerdown=e=>{
    if(!images||e.button!==0)return
    const box=map.getBoundingClientRect()
    center={x:(e.clientX-box.x)/box.width*series.width,y:(e.clientY-box.y)/box.height*series.height}
    if(scale===0)zoom(1)
    position()
  }
  view.onpointerdown=e=>{
    if(e.button!==0||!images||!e.isPrimary)return
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...center},seam:!!e.target.closest('#masterSeam')}
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId||!images)return
    if(drag.seam){
      range.value=1000*(e.clientX-view.getBoundingClientRect().x)/view.clientWidth
      divide()
    }else if(scale){
      center={x:drag.start.x-(e.clientX-drag.x)/pixelScale,y:drag.start.y-(e.clientY-drag.y)/pixelScale}
      position()
    }
  }
  view.onlostpointercapture=()=>{drag=null}
  view.onkeydown=e=>{
    if(!images||e.altKey||e.ctrlKey||e.metaKey)return
    const move=e.shiftKey?128:32
    if(e.key==='ArrowRight')center.x+=move
    else if(e.key==='ArrowLeft')center.x-=move
    else if(e.key==='ArrowDown')center.y+=move
    else if(e.key==='ArrowUp')center.y-=move
    else if(e.key==='+'||e.key==='=')zoom(Math.min(scales.length-1,scales.indexOf(scale)+1))
    else if(e.key==='-')zoom(Math.max(0,scales.indexOf(scale)-1))
    else if(e.key==='PageUp')next(-1)
    else if(e.key==='PageDown')next(1)
    else return
    e.preventDefault()
    position()
  }
  new ResizeObserver(position).observe(view)
}
sourceInspector()
