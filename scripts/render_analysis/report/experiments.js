// The same physical cameras and masks apply to every row in one experiment.
// Keep the two scales separate, with both axes starting at zero.
const trialChoice={set:null, metric:'flip', order:'recorded', baseline:0}
function trialMetrics(set){
  const first=set.points[0]
  const available=[]
  function add(id,label,value,digits,note){
    if(set.points.every(r=>Number.isFinite(value(r)) && value(r)>=0))
      available.push({id,label,value,digits,note})
  }
  add('flip','FLIP error',r=>r.quality.flip,5,'Perceptual error over the full image, averaged over frames.')
  add('ssim','1 − SSIM',r=>1-r.quality.ssim,5,'Structural dissimilarity over the full image. The detailed table reports SSIM.')
  add('luma','Linear luminance error',r=>r.quality.relativeYMAE,5,'Absolute scene-linear brightness error divided by the average reference luminance of each frame.')
  add('colour','Colour difference ΔE76',r=>r.quality.deltaE76,3,'Mean colour difference in CIE Lab on the graded images.')
  add('warp','Motion-compensated error',r=>r.quality.warpedMAE,5,'Error in the change between consecutive frames after aligning visible regions.')
  add('quiet','Flicker in quiet areas',r=>r.quality.quietFlicker,5,'Average absolute change between native frames on smooth areas with little motion in the pooled images. Slow lighting changes also contribute.')
  const apertures=first.areas?.aperture||[]
  for(const [i,mask] of apertures.entries()){
    if(!mask.pixels)continue
    add('a'+i,'RGB · '+mask.name,r=>r.areas.aperture[i].mae,3,
      'Mean absolute RGB error on a 0–255 scale for '+num(mask.pixels,0)+' pixels across the selection. Five independent shutter and lens probes define the region before rendering.')
  }
  for(const [i,mask] of (first.areas?.motion||[]).entries()){
    const ref=first.areas.motionReference[i]
    const note='Absolute error in the change in display brightness over '+first.areas.pairs+
      ' within-shot frame pairs, in 0–255 levels. '
    if(mask.valid)add('rigid'+i,'Tracked · '+mask.name,r=>r.areas.motion[i].aligned,3,note+
      'Independent rigid-body projections agree in both directions on '+num(mask.valid,0)+' of '+
      num(mask.pixels,0)+' current pixels. Cycles itself changes by '+num(ref.aligned,3)+
      ' here. A visible glass surface can carry a changing reflection.')
    if(mask.pixels)add('raster'+i,'Unwarped · '+mask.name,r=>r.areas.motion[i].raw,3,note+
      'Uses all '+num(mask.pixels,0)+' current pixels at the same image locations, including newly exposed surfaces. '+
      'The Cycles change averages '+num(ref.raw,3)+' levels.')
  }
  for(const [i,w] of (first.windows||[]).entries()){
    const region='Frames '+w.frames[0]+'–'+w.frames.at(-1)+'. Compare to the mean of independent raw Cycles exposures ('+num(w.samples,0)+' samples per pixel) in a 96 × 96 window following the recorded object. '
    const field='Mean absolute RGB error in display levels after the same grade. '
    add('window'+i,'Crop · '+w.title,r=>r.windows[i].trial.rgbMAE,3,region+field+
        'Ordinary Cycles measured '+num(w.baseline.rgbMAE,3)+'.')
    add('windowMotion'+i,'Change · '+w.title,r=>r.windows[i].trial.changeMAE,3,region+
        'Error in the change in RGB levels over consecutive frame pairs in the moving window. Ordinary Cycles measured '+num(w.baseline.changeMAE,3)+'.')
    if(w.trial.aperture){
      const narrow='Scene-linear luminance inside a 32-pixel radius around the projected highlight area. '
      for(const [key,label,desc] of [['pixel','Sun · pixel error','Mean absolute pixel error. '],
        ['level','Sun · level error','Average the region first, then compare the mean brightness. '],
        ['motion','Sun · change error','Error in the change in mean brightness. ']]){
        add('sun'+key,label,r=>r.windows[i].trial.aperture[key],5,region+narrow+desc+
          'Ordinary Cycles measured '+num(w.baseline.aperture[key],5)+'.')
      }
    }
  }
  const surfaces=first.areas?.finishes||{}
  const fields=Object.keys(surfaces).sort((a,b)=>surfaces[b].pixels-surfaces[a].pixels)
  for(const name of fields){
    const mask=surfaces[name]
    add('m'+name,'Luma · '+name,r=>255*r.areas.finishes[name].lumaMAE,3,
      'Mean absolute display luma error on a 0–255 scale across '+num(mask.pixels,0)+' pixels of '+name+'. The pinhole mask excludes material boundaries. Defocus or motion can still mix surfaces.')
  }
  return available
}

function queueEvidence(set){
  if(!set.schedules?.length)return ''
  let count=0,pixels=0,files=0
  const lines=[]
  for(const item of set.schedules){
    count+=item.count
    pixels+=item.pixels
    files+=item.files
    for(const [k,id] of [item.control,item.aligned].entries()){
      const point=set.points.find(x=>x.id===id)
      lines.push([html(point.label),item.step[k],item.rows[k],num(item.launches[k],0),
        num(item.continued[k]/1e6,2),num(item.trace[k],3),num(item.delivery[k],2)])
    }
  }
  return '<div id="queueEvidence">'+h3('Did the same rays finish sooner?')+
    para('The paired checks found the same sample counts and exactly equal display and linear values at '+
      num(pixels,0)+' pixel locations across '+count+' frame pairs. '+files+' of '+2*count+
      ' image files also matched byte for byte.')+
    '<div class="table" tabindex="0" role="region" aria-label="Queue work">'+
    table(['Variant','Step','Band rows','Launches','Requeued · M','Trace s / frame','Total s'],lines)+'</div>'+
    note('Step is the maximum samples per launch. Band rows limit the work in flight. Requeued counts millions of pixel entries passed to another launch, including multiple passes for the same pixel. These are counts of work. Hardware occupancy was unavailable.')+'</div>'
}

function workerEvidence(set){
  if(!set.versions?.length)return ''
  const short=d=>html(d.slice(0,12))
  const lines=set.versions.map(v=>[
    short(v.binary),v.snapshot?short(v.snapshot):'Unavailable',short(v.shader),
    v.hosts.map(h=>h?short(h):'Unavailable').join(', '),v.rows,v.changed])
  const noteText='Each executable digest comes from the render job. Archived files are checked against it. Snapshot is the Git revision recorded when a copy was saved. Host is the revision at launch. Development sometimes continued while an earlier executable ran. Edited counts launches with local changes to tracked files.'
  return '<details id="trialBuilds"><summary>Worker and shader identity</summary>'+note(noteText)+
    '<div class="table" tabindex="0" role="region" aria-label="Verified research builds">'+
    table(['Binary','Snapshot','Shader set','Host','Runs','Edited'],lines)+'</div>'+
    note('Digests show the first 12 characters. Full values and the selected transport program, when available, are in the measurements.')+'</details>'
}

// Keep each decision tied to two real jobs, even when the user changes
// metric or sorting. The clock and error figures come from the full table.
function decisionIndex(sets, open){
  if(!data.decisions?.length)return
  const lines=data.decisions.map(item=>{
    const index=sets.findIndex(g=>g.name===item.group)
    const group=sets[index]
    const positions=[item.first,item.last].map(job=>group.points.findIndex(p=>p.job===job))
    const [a,b]=positions.map(i=>group.points[i])
    const metric=trialMetrics(group).find(m=>m.id===item.metric)
    if(!metric||a.id!==item.ids[0]||b.id!==item.ids[1])throw Error('Missing evidence for '+item.title)
    const unit=metric.id==='warp'?'Motion error':metric.label
    const clock=[a,b].map(p=>num(p.seconds,3)).join(' → ')
    const error=[a,b].map(p=>num(metric.value(p),metric.digits)).join(' → ')
    return {index,positions,item,unit,clock,error,context:group.scope}
  })
  const container=$('decisions')
  container.innerHTML=h3('Which changes mattered?')+
    para('Read each row from left to right, from control to test. The tests use different settings and cannot be added together. Lower error means closer agreement with the stated Cycles reference. Select a row to inspect both jobs in the full experiment.')+
    '<div class="decisionRows">'+lines.map((l,i)=>
      '<button class="decision" type="button" aria-controls="trialBench" data-open="'+i+'">'+
      '<span><strong>'+html(l.item.title)+'</strong><span>'+html(l.item.detail)+'</span></span>'+
      '<span><small>Seconds per frame</small><b>'+html(l.clock)+'</b></span>'+
      '<span><small>'+html(l.unit)+'</small><b>'+html(l.error)+'</b></span>'+
      '<span class="decisionLink">'+html(l.context)+'<span>View test ↓</span></span></button>').join('')+'</div>'
  container.onclick=e=>{
    const button=e.target.closest('button.decision')
    if(!button)return
    const l=lines[Number(button.dataset.open)]
    open(l.index,l.item.metric,...l.positions)
  }
}

function trialBench(sets,screen){
  if(!sets.length)return
  const root=$('trialBench')
  const options=items=>items.map(([id,text])=>'<option value="'+html(id)+'">'+html(text)+'</option>').join('')
  // Group only the menu. Preserve each group's measurement order and IDs.
  const scopes=new Map()
  sets.forEach((s,i)=>{
    const label=s.scope||'Measurements'
    if(!scopes.has(label))scopes.set(label,[])
    scopes.get(label).push([i,s.name])
  })
  const groups=[...scopes].map(([label,choices])=>'<optgroup label="'+html(label)+'">'+options(choices)+'</optgroup>').join('')
  root.innerHTML='<div class="trialPick"><label>Experiment<select id="trialMenu">'+
    groups+'</select></label>'+
    '<label>Image error<select id="trialMeasure"></select></label>'+
    '<label>Order<select id="trialOrder">'+options([['recorded','Study order'],['speed','Fastest first'],['error','Lowest error first']])+
    '</select></label></div><div id="trialNotes"></div>'+
    '<div class="trialRead" id="trialRead" role="status"></div><div id="trialChart"></div><div id="trialQueue"></div><div id="trialInfo"></div><div id="trialWorkers"></div>'
  const menu=$('trialMenu'),measure=$('trialMeasure'),order=$('trialOrder')
  let selectedTest=null
  let metrics=[]
  function draw(){
    const set=sets[Number(menu.value)]
    const metric=metrics.find(m=>m.id===measure.value)
    const control=set.points[0]
    const rows=set.points.map((r,i)=>({name:r.label,idx:i,t:r.seconds,e:metric.value(r)}))
    const reference=rows[trialChoice.baseline]
    const timeMax=Math.max(...rows.map(r=>r.t))
    const errorMax=Math.max(1e-10,...rows.map(r=>r.e))
    if(order.value==='speed')rows.sort((a,b)=>a.t-b.t)
    if(order.value==='error')rows.sort((a,b)=>a.e-b.e)
    trialChoice.order=order.value
    trialChoice.metric=metric.id
    const seconds=r=>num(r.t,3)+' s'
    const lowest=rows.reduce((a,b)=>a.e<=b.e?a:b)
    const fast=rows.reduce((a,b)=>a.t<=b.t?a:b)
    const best=rows.filter(r=>num(r.e,metric.digits)===num(lowest.e,metric.digits))
    const win=best.length===1?'Lowest observed error on '+lowest.name+' at '+num(lowest.e,metric.digits)+'.':
      best.length+' variants tie at the displayed precision of '+num(lowest.e,metric.digits)+'.'
    const unit=' Select a variant name to move the comparison line. Bars start at zero. Percentages show the change from '+reference.name+'.'
    const title=win+' Fastest was '+fast.name+' at '+seconds(fast)+' per frame.'
    $('trialRead').textContent=title
    function bar(v,ref,max,value,style){
      const size=(100*v/max).toFixed(4)
      const marker=(100*ref/max).toFixed(4)
      const pct=ref>0?(v/ref-1)*100:null
      const delta=pct===null?'—':(pct>=.05?'+':'')+num(Math.abs(pct)<.05?0:pct,1)+'%'
      return '<div class="trialBar '+style+'"><span aria-hidden="true"><i style="width:'+size+
        '%"></i><b style="left:'+marker+'%"></b></span><strong>'+html(value)+'</strong><em>'+delta+'</em></div>'
    }
    const cells=rows.map(r=>[
      '<button class="trialRef'+(r.idx===selectedTest?' selectedTest':'')+'" type="button" aria-pressed="'+(r===reference)+'" data-row="'+r.idx+
      '" aria-label="Compare against '+html(r.name)+'">'+html(r.name)+'</button>'+(r===reference?'<small>Base</small>':r.idx===selectedTest?'<small>Test</small>':''),
      bar(r.t,reference.t,timeMax,seconds(r),'speed'),
      bar(r.e,reference.e,errorMax,num(r.e,metric.digits),'error')])
    const caption='The same '+control.order.length+' frames at '+num(control.settings.width,0)+' × '+num(control.settings.height,0)+
      ' in every row. Short trials can differ in GPU clocks and temperature.'
    $('trialChart').innerHTML=note(metric.note+unit)+
      '<div class="trialBars">'+table(['Variant','Mean time per frame',metric.label],cells)+'</div>'+note(caption)
  }
  function select(){
    const set=sets[Number(menu.value)]
    if(trialChoice.set!==set.name||trialChoice.baseline>=set.points.length)trialChoice.baseline=0
    trialChoice.set=set.name
    $('trialNotes').innerHTML=para(set.note)
    $('trialQueue').innerHTML=queueEvidence(set)
    $('trialWorkers').innerHTML=workerEvidence(set)
    $('trialInfo').innerHTML=screen({...set,name:'All timings and image scores',note:''})
    metrics=trialMetrics(set)
    measure.innerHTML=options(metrics.map(m=>[m.id,m.label]))
    if(metrics.some(m=>m.id===trialChoice.metric))measure.value=trialChoice.metric
    draw()
  }
  const index=sets.findIndex(s=>s.name===trialChoice.set)
  const detail=sets.findIndex(s=>s.points[0].areas?.finishes?.Glass)
  menu.value=String(index>=0?index:Math.max(0,detail))
  order.value=trialChoice.order
  $('trialChart').onclick=e=>{
    const button=e.target.closest('button.trialRef')
    if(!button)return
    selectedTest=null
    trialChoice.baseline=Number(button.dataset.row)
    draw()
    $('trialChart').querySelector('[aria-pressed="true"]').focus({preventScroll:true})
  }
  menu.onchange=()=>{selectedTest=null;select()}
  decisionIndex(sets,(index,id,base,test)=>{
    menu.value=String(index)
    order.value='recorded'
    trialChoice.set=sets[index].name
    trialChoice.baseline=base
    trialChoice.metric=id
    selectedTest=test
    select()
    root.scrollIntoView({block:'start',behavior:'instant'})
    menu.focus({preventScroll:true})
  })
  measure.onchange=order.onchange=draw
  select()
}
