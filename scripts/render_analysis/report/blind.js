// Anonymous, within-viewer comparison of lossless stills and moving details.
function createBallot(current,pause=()=>{}){
  const dialog=$('ballot'), panel=$('ballotPairs'), choices=$('ballotChoices')
  const pairs=[[0,1],[0,2],[1,2]]
  let order=[],votes=[],generation=0,download='',busy=false
  let film, names, jobs, runs, mode
  const motion=data.matches?.['4k']?.motion
  const bell=data.films.find(s=>s.id==='bell4k')
  const scrub=$('ballotFrame'), play=$('ballotPlay')
  let timer, showFrame
  function stop(){
    clearInterval(timer)
    timer=undefined
    play.textContent='Play at ¼ speed'
    play.setAttribute('aria-pressed','false')
  }
  function toggle(){
    if(timer!==undefined){stop();return}
    if(!showFrame||busy||!dialog.open)return
    play.textContent='Pause'
    play.setAttribute('aria-pressed','true')
    timer=setInterval(()=>showFrame((+scrub.value+1)%(+scrub.max+1)),1000/6)
  }
  function reset(){
    stop()
    showFrame=undefined
    play.disabled=scrub.disabled=true
  }
  play.onclick=toggle
  scrub.oninput=()=>{stop();showFrame?.(+scrub.value)}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  // Never create a false movement across a fitting frame. Keep the
  // earliest run if equally long stretches remain on either side.
  function longest(view){
    let best=[],span=[]
    for(const frame of view.kept){
      if(span.at(-1)!==frame-1)span=[]
      span.push(frame)
      if(span.length>best.length)best=span
    }
    return best
  }
  async function moving(token,index,a,b){
    const view=motion.views[index], n=motion.side, frames=longest(view)
    $('ballotCrop').textContent=view.title
    $('ballotMeta').textContent='Breakfast Bell  /  4K  /  '+n+' × '+n+' pixels'
    panel.style.setProperty('--pixels',3*n+'px')
    panel.style.setProperty('--shape','1')
    $('ballotAt').textContent='Loading'
    const image=new Image()
    image.src=view.image
    await image.decode()
    if(token!==generation||!dialog.open)return
    if(frames.length<2||image.naturalWidth!==n*view.frames.length||image.naturalHeight!==n*(1+names.length))
      throw Error('Invalid motion detail')
    const contexts=[a,b].map((row,i)=>{
      const tile=document.createElement('canvas')
      tile.width=tile.height=n
      tile.setAttribute('aria-label','View '+(i?'B':'A'))
      panel.children[i].querySelector('div').replaceChildren(tile)
      return [tile.getContext('2d',{alpha:false}),row]
    })
    scrub.max=frames.length-1
    showFrame=i=>{
      scrub.value=i
      const frame=frames[i], x=n*view.frames.indexOf(frame)
      scrub.setAttribute('aria-valuetext','Frame '+frame)
      $('ballotAt').textContent='Frame '+frame
      // Each row is a whole film, with the independent raw average first.
      for(const [ctx,row] of contexts)ctx.drawImage(image,x,n*(1+row),n,n,0,0,n,n)
    }
    showFrame(0)
    play.disabled=scrub.disabled=false
    loading(false)
    $('ballotCount').focus({preventScroll:true})
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.hidden)toggle()
  }
  function random(n){
    // Avoid a preference for a side when the number of views is odd.
    let x,cap=2**32-2**32%n
    do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=cap)
    return x%n
  }
  function shuffle(list){
    for(let i=list.length-1;i>0;i--){
      const k=random(i+1),temp=list[i]
      list[i]=list[k];list[k]=temp
    }
    return list
  }
  function schedule(size,options=pairs){
    // Each crop appears once in each block. Each pair gets equal turns
    // on either side, with a random extra turn where required.
    const all=Array.from({length:size},(_,i)=>i),out=[]
    const sides=options.map(()=>{
      const side=random(2)
      return shuffle(all.map(i=>(side+i)%2))
    })
    const rotated=all.map(()=>shuffle(options.map((_,i)=>i)))
    for(let block=0;block<options.length;block++){
      const indices=shuffle(all.slice())
      if(size>1 && out.at(-1)?.index===indices[0])indices.push(indices.shift())
      for(const index of indices){
        const id=rotated[index][block],side=sides[id][index]
        out.push({index,a:options[id][side],b:options[id][1-side]})
      }
    }
    return out
  }
  function loading(active){
    busy=active
    for(const node of choices.children)node.disabled=active
    panel.setAttribute('aria-busy',String(active))
  }
  async function display(){
    const token=++generation
    loading(true)
    reset()
    const {index,a,b}=order[votes.length]
    $('ballotCount').textContent='Pair '+(votes.length+1)+' of '+order.length
    $('ballotProgress').style.width=(votes.length/order.length*100)+'%'
    if(mode!=='detail'){
      try{await moving(token,index,a,b)}
      catch{if(token===generation)$('ballotCrop').textContent='Could not load moving details. Close and reopen the review.'}
      return
    }
    const crop=film.crops[index]
    $('ballotCrop').textContent=crop.label+'  /  Frame '+crop.frame
    $('ballotMeta').textContent=crop.width+' × '+crop.height+' crop  ·  '+film.width+' × '+film.height+' source'
    panel.style.setProperty('--pixels',crop.width+'px')
    panel.style.setProperty('--shape',crop.width+' / '+crop.height)
    // Decode both offscreen so neither decode time nor the previous
    // assignment can identify a renderer in the next pair.
    const images=[a,b].map((k,i)=>{
      const img=new Image()
      img.alt='View '+(i?'B':'A')
      img.src=crop.images[k]
      return img
    })
    try{
      await Promise.all(images.map(image=>image.decode()))
      if(token!==generation||!dialog.open)return
      images.forEach((img,i)=>panel.children[i].querySelector('div').replaceChildren(img))
      loading(false)
      $('ballotCount').focus({preventScroll:true})
    }catch(error){
      if(token===generation)$('ballotCrop').textContent='Could not decode both crops. Close and reopen the review.'
    }
  }
  function finish(){
    reset()
    $('ballotRating').hidden=true
    $('ballotOutcome').hidden=false
    $('ballotCount').textContent='Your choices'
    $('ballotProgress').style.width='100%'
    const rows=runs.map(([a,b])=>{
      const match=votes.filter(v=>[v.a,v.b].includes(a)&&[v.a,v.b].includes(b))
      const wins=k=>match.filter(v=>v.preferred===k).length
      return [html(names[a]),wins(a),html(names[b]),wins(b),wins(null)]
    })
    $('ballotScores').innerHTML=table(['Renderer','Chosen','Renderer','Chosen','No preference'],rows)
    const still=mode==='detail'
    const span=v=>still?v.frame:v.frames[0]+'–'+v.frames.at(-1)
    $('ballotRows').innerHTML=table(['Pair','Crop',still?'Frame':'Frames','A','B','Preferred'],votes.map((v,i)=>[
      i+1,html(v.label),span(v),html(names[v.a]),html(names[v.b]),html(names[v.preferred]??'No preference')]))
    $('ballotFilm').textContent=film.name+'  /  '+film.resolution+'  /  '+votes.length+' pairs'
    $('ballotResultNote').textContent=still?
      'Each row counts your preferences between two renderers in this film. You judged lossless crops. Screen size may have reduced their display scale.':
      'You judged magnified details from uncompressed frames. The loops use contiguous frames outside the four fitting views. Each native film appeared three times on each side.'+
      (mode==='fitted'?' Each comparison used the selected Cycles sample cap.':' Both comparisons used the original Cycles film.')
    const result={schema:still?'rg-blind-detail/1':'rg-blind-motion/1',film:film.name,source:film.source,
      width:film.width,height:film.height,jobs,prompt:$('ballotQuestion').textContent,votes}
    if(!still)Object.assign(result,{comparison:mode,playbackFps:6,sourceFps:24})
    download=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'}))
    $('ballotSave').href=download
    $('ballotSave').download='rg-choices-'+film.id+(still?'':'-'+mode)+'.json'
    $('ballotReview').open=false
    $('ballotCount').focus()
    dialog.scrollTop=0
  }
  function begin(kind='detail'){
    if(dialog.open)return false
    const still=kind==='detail'
    film=still?current():bell
    if(!film?.crops?.length||(!still&&!motion))return false
    pause()
    mode=kind
    names=still?labels:motion.names
    const ids=still?film.runs.map(r=>r.id):motion.ids
    jobs=ids.map((id,i)=>({name:names[i],id}))
    runs=still?pairs:kind==='motion'?[[1,0],[2,0]]:
      data.matches['4k'].film.pairs.map(row=>[row.native,row.cycles])
    order=schedule(still?film.crops.length:motion.views.length,runs)
    votes=[]
    $('ballotQuestion').textContent=still?'Which looks more like a photograph?':'Which motion looks more like filmed action?'
    $('ballotHint').textContent=still?
      'Each crop appears in three pairs. The order and sides are randomized. Names appear after the last choice. Closing discards your answers.':
      'Six details appear twice in random order. The views loop together at quarter speed. Pause or move the slider to inspect a frame. Names appear at the end. Closing discards your answers.'
    $('ballotTransport').hidden=still
    $('ballotRating').hidden=false
    $('ballotOutcome').hidden=true
    dialog.showModal()
    dialog.scrollTop=0
    display()
    return true
  }
  function vote(choice){
    if(busy||!dialog.open||votes.length===order.length)return
    const {index,a,b}=order[votes.length]
    let detail
    if(mode==='detail'){
      const {frame,label,width,height,x,y}=film.crops[index]
      detail={label,frame,x,y,width,height}
    }else{
      const view=motion.views[index]
      detail={label:view.title,frames:longest(view),width:motion.side,height:motion.side}
    }
    votes.push({index,...detail,a,b,choice,preferred:choice==='A'?a:choice==='B'?b:null})
    if(votes.length===order.length)finish()
    else display()
  }
  choices.onclick=e=>{
    const choice=e.target.closest('button')?.dataset.prefer
    if(choice&&e.detail<=1)vote(choice)
  }
  dialog.onclose=()=>{
    generation++
    reset()
    if(download)URL.revokeObjectURL(download)
    download=''
    $('ballotSave').removeAttribute('href')
    $('ballotScores').replaceChildren()
    $('ballotRows').replaceChildren()
    for(const view of panel.querySelectorAll('figure div'))view.replaceChildren()
    votes=[];order=[]
    document.documentElement.classList.remove('reviewOnly')
    if(['#blind-details','#blind-motion','#blind-fitted'].includes(location.hash))location.hash='screen'
  }
  $('detailTest').onclick=()=>begin()
  if($('blindCrops'))$('blindCrops').onclick=()=>begin()
  return {begin,schedule,longest}
}
