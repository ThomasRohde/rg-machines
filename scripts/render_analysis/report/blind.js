// Anonymous, within-viewer comparison of lossless material details.
// The normal film control separately supports a single moving A/B trial.
const ballot=(()=>{
  const dialog=$('ballot'), panel=$('ballotPairs'), choices=$('ballotChoices')
  const pairs=[[0,1],[0,2],[1,2]]
  let order=[],votes=[],generation=0,download='',busy=false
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
  function schedule(size){
    // Each crop appears once in each block. Each pair gets equal turns
    // on either side, with a random extra turn where required.
    const all=Array.from({length:size},(_,i)=>i),out=[]
    const sides=pairs.map(()=>{
      const side=random(2)
      return shuffle(all.map(i=>(side+i)%2))
    })
    const rotated=all.map(()=>shuffle([0,1,2]))
    for(let block=0;block<3;block++){
      const indices=shuffle(all.slice())
      if(size>1 && out.at(-1)?.index===indices[0])indices.push(indices.shift())
      for(const index of indices){
        const id=rotated[index][block],side=sides[id][index]
        out.push({index,a:pairs[id][side],b:pairs[id][1-side]})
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
    const {index,a,b}=order[votes.length],crop=series.crops[index]
    $('ballotCount').textContent='Pair '+(votes.length+1)+' of '+order.length
    $('ballotCrop').textContent=crop.label+'  /  Frame '+crop.frame
    $('ballotMeta').textContent=crop.width+' × '+crop.height+' crop  ·  '+series.width+' × '+series.height+' source'
    $('ballotProgress').style.width=(votes.length/order.length*100)+'%'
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
    $('ballotRating').hidden=true
    $('ballotOutcome').hidden=false
    $('ballotCount').textContent='Your choices'
    $('ballotProgress').style.width='100%'
    const rows=pairs.map(([a,b])=>{
      const match=votes.filter(v=>[v.a,v.b].includes(a)&&[v.a,v.b].includes(b))
      const wins=k=>match.filter(v=>v.preferred===k).length
      return [html(labels[a]),wins(a),html(labels[b]),wins(b),wins(null)]
    })
    $('ballotScores').innerHTML=table(['Renderer','Chosen','Renderer','Chosen','No preference'],rows)
    $('ballotRows').innerHTML=table(['Pair','Crop','Frame','A','B','Preferred'],votes.map((v,i)=>[
      i+1,html(v.label),v.frame,html(labels[v.a]),html(labels[v.b]),html(labels[v.preferred]??'No preference')]))
    $('ballotFilm').textContent=series.name+'  /  '+series.resolution+'  /  '+votes.length+' pairs'
    const result={schema:'rg-blind-detail/1',film:series.name,source:series.source,
      width:series.width,height:series.height,jobs:series.runs.map((r,i)=>({name:labels[i],id:r.id})),
      prompt:$('ballotQuestion').textContent,votes}
    download=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'}))
    $('ballotSave').href=download
    $('ballotSave').download='rg-choices-'+series.id+'.json'
    $('ballotReview').open=false
    $('ballotCount').focus()
    dialog.scrollTop=0
  }
  function begin(){
    if(!series?.crops?.length||dialog.open)return
    if(blinded)setBlind(false)
    video.pause()
    order=schedule(series.crops.length)
    votes=[]
    $('ballotRating').hidden=false
    $('ballotOutcome').hidden=true
    dialog.showModal()
    dialog.scrollTop=0
    display()
  }
  function vote(choice){
    if(busy||!dialog.open||votes.length===order.length)return
    const {index,a,b}=order[votes.length]
    const {frame,label,width,height,x,y}=series.crops[index]
    votes.push({index,label,frame,x,y,width,height,a,b,choice,
      preferred:choice==='A'?a:choice==='B'?b:null})
    if(votes.length===order.length)finish()
    else display()
  }
  choices.onclick=e=>{
    const choice=e.target.closest('button')?.dataset.prefer
    if(choice&&e.detail<=1)vote(choice)
  }
  dialog.onclose=()=>{
    generation++
    if(download)URL.revokeObjectURL(download)
    download=''
    $('ballotSave').removeAttribute('href')
    $('ballotScores').replaceChildren()
    $('ballotRows').replaceChildren()
    for(const view of panel.querySelectorAll('figure div'))view.replaceChildren()
    votes=[];order=[]
    document.documentElement.classList.remove('reviewOnly')
    if(location.hash==='#blind-details')location.hash='screen'
  }
  $('detailTest').onclick=begin
  $('blindCrops').onclick=begin
  return {begin,schedule}
})()
