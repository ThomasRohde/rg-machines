// The same physical cameras and masks apply to every row in one experiment.
// Keep the two scales separate, with both axes starting at zero.
const trialChoice={set:null, metric:'flip', order:'recorded'}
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
  add('quiet','Flicker in quiet areas',r=>r.quality.quietFlicker,5,'Difference in the change between frames where the reference is nearly static.')
  const apertures=first.areas?.aperture||[]
  for(const [i,mask] of apertures.entries()){
    if(!mask.pixels)continue
    add('a'+i,'RGB · '+mask.name,r=>r.areas.aperture[i].mae,3,
      'Mean absolute RGB error on a 0–255 scale for '+num(mask.pixels,0)+' pixels across the selection. Five independent shutter and lens probes define the region before rendering.')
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

function trialBench(sets,screen){
  if(!sets.length)return
  const root=$('trialBench')
  const options=items=>items.map(([id,text])=>'<option value="'+html(id)+'">'+html(text)+'</option>').join('')
  root.innerHTML='<div class="trialPick"><label>Experiment<select id="trialMenu">'+
    options(sets.map((s,i)=>[i,s.name]))+'</select></label>'+
    '<label>Image error<select id="trialMeasure"></select></label>'+
    '<label>Order<select id="trialOrder">'+options([['recorded','Study order'],['speed','Fastest first'],['error','Lowest error first']])+
    '</select></label></div><div id="trialNotes"></div>'+
    '<div class="trialRead" id="trialRead" role="status"></div><div id="trialChart"></div><div id="trialInfo"></div>'
  const menu=$('trialMenu'),measure=$('trialMeasure'),order=$('trialOrder')
  let metrics=[]
  function draw(){
    const set=sets[Number(menu.value)]
    const metric=metrics.find(m=>m.id===measure.value)
    const control=set.points[0]
    const rows=set.points.map((r,i)=>({name:r.label,base:i===0,t:r.seconds,e:metric.value(r)}))
    const [reference]=rows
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
    const unit=' Each bar starts at zero. The thin line marks the control in its column.'
    const title=win+' Fastest was '+fast.name+' at '+seconds(fast)+' per frame.'
    $('trialRead').textContent=title
    function bar(v,ref,max,value,style){
      const size=(100*v/max).toFixed(4)
      const marker=(100*ref/max).toFixed(4)
      return '<div class="trialBar '+style+'"><span aria-hidden="true"><i style="width:'+size+
        '%"></i><b style="left:'+marker+'%"></b></span><strong>'+html(value)+'</strong></div>'
    }
    const cells=rows.map(r=>[
      html(r.name)+(r.base?'<small>Control</small>':''),
      bar(r.t,reference.t,timeMax,seconds(r),'speed'),
      bar(r.e,reference.e,errorMax,num(r.e,metric.digits),'error')])
    const caption='The same '+control.order.length+' frames at '+num(control.settings.width,0)+' × '+num(control.settings.height,0)+
      ' in every row. Short trials can differ in GPU clocks and temperature.'
    $('trialChart').innerHTML=note(metric.note+unit)+
      '<div class="trialBars">'+table(['Variant','Mean time per frame',metric.label],cells)+'</div>'+note(caption)
  }
  function select(){
    const set=sets[Number(menu.value)]
    trialChoice.set=set.name
    $('trialNotes').innerHTML=para(set.note)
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
  menu.onchange=select
  measure.onchange=order.onchange=draw
  select()
}
