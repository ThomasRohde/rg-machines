// Long studies keep the film and a short table of contents available even
// while inspecting the last experiment. Only offer sections with evidence.
const contents=(()=>{
  const bar=$('studyIndex'), films=$('studyFilm'), menu=$('studyJump')
  const candidates=[
    ['results','Overview'],['allRuns','Film comparison'],['tenAnswers','Conclusions'],
    ['timing','Render times'],['framePlot','Frame chart'],['forecast','Estimate time and disk'],
    ['quality','Material details'],['surfacePanel','Surfaces'],['diffHeader','Errors'],
    ['motionRegions','Motion stability'],['alternatives','Lower sample caps'],['limitStudy','4K stretch tests'],
    ['tracking','Moving details'],['optics','Optical tests'],['exportReview','Additional films'],
    ['research','Experiments'],['trialBench','All trials'],['repeats','Repeated runs'],
    ['priorities','Next steps'],['method','Method and machine']
  ]
  const sections=()=>candidates.filter(([key])=>{
    const node=$(key)
    return node && !node.closest('[hidden]') && (node.childElementCount||node.textContent.trim())
  })
  function jump(key){
    const target=$(key)
    if(!target)return
    if(target.tagName==='DETAILS')target.open=true
    target.scrollIntoView({block:'start',behavior:'instant'})
    target.setAttribute('tabindex','-1')
    target.focus({preventScroll:true})
  }
  menu.onchange=()=>{
    if(!menu.value)return
    const to=menu.value
    menu.value=''
    jump(to)
  }
  films.onchange=()=>{
    const chosen=data.films[Number(films.value)]
    const old=sections().filter(([key])=>$(key).getBoundingClientRect().top<=bar.offsetHeight+12)
      .sort(([a],[b])=>$(b).getBoundingClientRect().top-$(a).getBoundingClientRect().top)
    const keep=chosen.name===series.name?series.frames[pos]:undefined
    loadFilm(chosen,keep)
    const active=new Set(sections().map(([key])=>key))
    jump(old.find(([key])=>active.has(key))?.[0]??'results')
  }
  function overview(){
    const body=$('allRuns')
    body.hidden=data.films.length<=1
    if(body.hidden)return
    const rows=data.films.map((f,i)=>{
      const [b,c,p]=f.runs.map(r=>r.delivery)
      const link='<button data-go="'+i+'" title="Open the film comparison">'+html(f.name)+
        ' · '+html(f.resolution)+' ↗</button>'
      return [link,f.frames.length,f.whole?'Two encodes':'Frames only',seconds(b),seconds(c),seconds(p),
        num(b/c,2)+'×',num(b/p,2)+'×',...f.quality.map(q=>num(q.mean.flip,5))]
    })
    $('allRunRows').innerHTML=table(['Film','Frames','Output','Cycles','Cinematic','Production',
      'C speedup','P speedup','C FLIP','P FLIP'],rows)
    body.querySelectorAll('button[data-go]').forEach(button=>button.onclick=()=>{
      const f=data.films[Number(button.dataset.go)]
      if(series!==f)loadFilm(f)
      jump('screen')
    })
  }
  function update(){
    bar.hidden=false
    if(!films.options.length){
      films.replaceChildren(...data.films.map((f,i)=>new Option(f.name+' · '+f.resolution,String(i))))
      films.disabled=data.films.length===1
      overview()
      if(data.answers?.length){
        $('tenAnswers').hidden=false
        $('conclusions').innerHTML=essay(data.answers)
      }
    }
    films.value=String(data.films.indexOf(series))
    menu.replaceChildren(new Option('Jump to…',''),...sections().map(([k,v])=>new Option(v,k)))
  }
  return update
})()
