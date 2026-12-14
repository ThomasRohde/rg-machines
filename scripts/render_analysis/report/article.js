const makeTable=(id,headers,rows)=>{$(id).innerHTML=table(headers,rows)}
const engineName=i=>swatch(i)+html(labels[i])
const h3=s=>'<h3>'+html(s)+'</h3>'
const note=s=>'<p class="note">'+html(s)+'</p>'
const para=s=>'<p>'+html(s)+'</p>'
const essay=items=>'<div class="essay">'+items.map(([h,p])=>'<div><h4>'+html(h)+'</h4>'+para(p)+'</div>').join('')+'</div>'
function picture(src,label){
  return '<figure><img src="'+src+'" alt="'+html(label)+'"><figcaption>'+html(label)+'</figcaption></figure>'
}
function verification(){
  const view=$('deliveryAudit')
  const proof=series.verification
  view.hidden=!proof
  view.open=false
  if(!proof)return
  const p=proof.camera
  const captions=proof.runs.flatMap((run,index)=>run.files.map(f=>{
    const a=f.audio
    const name=f.codec==='h264'?'MP4':'ProRes HQ'
    return [engineName(index),'<a href="'+html(f.url)+'" target="_blank" rel="noopener">'+name+' ↗</a>',
      num(f.bytes/2**20,1),num(f.ssim.mean,6),num(f.ssim.min,6)+' · F'+f.ssim.at,
      a?(a.exactPCM?'Exact PCM':html(a.codec.toUpperCase())):'Silent',
      quantity(a?.mixSync?.offsetMs,'ms',2),quantity(a?.strikeSync?.offsetMs,'ms',2)]
  }))
  $('deliveryContent').innerHTML=para('The audit checked '+num(proof.pairs,0)+' EXR and PNG pairs across all three renderers. '+
    'The browser compared '+num(p.poses,0)+' recorded poses, including '+num(p.visible,0)+' visible projections. '+
    'The largest screen position difference was '+num(p.worstPixels,6)+' pixels on a 1920 × 1080 grid, equivalent to '+num(p.worstPixels*series.width/1920,6)+' at output size.')+
    (captions.length?'<div class="table" tabindex="0" role="region" aria-label="Decoded movies">'+
      table(['Worker','Local file','MiB','Mean SSIM','Lowest SSIM','Audio','Mix offset','Bell offset'],captions)+'</div>'+
      note('Each delivery was decoded and checked at every timestamp against its own source images in the target pixel format. This SSIM measures encoding loss. Mix offset compares the decoded soundtrack with the exported mix. Bell offset uses the first strike. The original film links require the adjacent render folders.') :
      note('The selection covers excerpts. The individual viewing files and synchronized player are separate review encodes.'))
}
function timing(){
  verification()
  const runs=series.runs
  const whole=series.whole
  const longest=Math.max(...runs.map(r=>r.delivery))
  $('bars').innerHTML=runs.map((r,i)=>'<div class="bar '+tones[i]+'"><span>'+html(labels[i])+'</span>'+
    '<span class="track"><i style="width:'+100*r.delivery/longest+'%"></i></span><span>'+seconds(r.delivery)+
    '</span><strong>'+num(runs[0].delivery/r.delivery,2)+'×</strong></div>').join('')
  makeTable('timingTable',['Worker','First verified','Mean','Warm mean','Median','p95','Min – max','Render wall',whole?'Delivery':'Sequence wall'],
    runs.map((r,i)=>[engineName(i),num(r.first)+' s',num(r.mean),num(r.warm),num(r.median),num(r.p95),
      num(r.min)+' – '+num(r.max),seconds(r.wall),seconds(r.delivery)]))
  $('timingTable').insertAdjacentHTML('beforeend',note('Times are seconds unless marked. Warm mean excludes the first completion. '+
    (whole?'Delivery covers the full movie, both encodes and decode verification.':'This is a selected range. Times omit video encoding. Proof reels are made separately.')+
    ' Speedups use wall time relative to Cycles.'))
  const list=[
    ['Validation and probe',r=>num(r.probe+r.validate)+' s'],
    ['Compile the scene',r=>num(r.scene,3)+' s'],
    ['Worker to ready',r=>num(r.ready)+' s'],
    ['Geometry generation',r=>num(r.startup.geometry,3)+' s'],
    ['Pipeline and context',r=>r.native?num(r.startup.context+r.startup.startup.pipeline,3)+' s':'Included in Cycles'],
    ['Texture load',r=>r.native?num(r.startup.startup.textures,3)+' s':'Included in Cycles'],
    ['Mesh upload and GAS',r=>r.native?num(r.startup.startup.geometryUploadAndGas,3)+' s':'Included in Cycles'],
    ['Motion and camera / frame',r=>num(1000*r.stages.motion,2)+' ms'],
    ['Instance structure / frame',r=>r.native?num(1000*r.stages.acceleration,2)+' ms':'Included in Cycles'],
    ['Tracing / frame',r=>num(r.stages.trace,3)+' s'+(r.native?'':' with OIDN')],
    ['Denoiser / frame',r=>r.native?num(r.stages.denoise,3)+' s':'Included in Cycles'],
    ['Readback / frame',r=>r.native?num(r.stages.readback,3)+' s':'Included in Cycles'],
    ['Display conversion / frame',r=>r.native?num(r.stages.color,3)+' s':'Included in PNG'],
    ['EXR / frame',r=>num(r.stages.exr,3)+' s'],
    ['PNG / frame',r=>num(r.stages.png,3)+' s'],
    ['Full paths / pixel',r=>num(r.stages.meanSamples,2)],
    ...(series.runs.some(r=>r.stages.solar)?[
      ['Reflection cap / selected pixel',r=>num(r.stages.solar?.limit,0)],
      ...(series.runs.some(r=>r.stages.solar?.focus)?[
        ['Pilot / ordinary reflection rays',r=>{
          const p=r.stages.solar?.focus
          return p?p.pilot+' / '+p.base:'—'
        }],
        ['Reflections at cap',r=>percent(r.stages.solar?.focus?.fraction)],
      ]:[]),
      ['Reflection coverage',r=>percent(r.stages.solar?.coverage)],
      ['Extra camera rays / frame',r=>num(r.stages.solar?.perFrame,0)],
      ['Reflection pass / frame, part of trace',r=>quantity(r.stages.solar?.seconds,'s',3)],
    ]:[]),
    ['Mean frame latency',r=>quantity(r.stages.latency,'s',3)],
    ['Top-level build / refit / reuse',r=>r.native?Object.values(r.stages.operations).join(' / '):'—'],
    ['Temporal guide and filter',r=>quantity(r.stages.neighbours?.time,'s',3)],
    ['Pixels with a neighbour',r=>percent(r.stages.neighbours?.coverage)],
    ['Additional exposures',r=>num(r.stages.neighbours?.extra,0)],
    ['Precomputed lighting, total',r=>r.stages.precompute?num(r.stages.precompute,3)+' s':'—'],
    ['Verification, frame pairs',r=>num(r.verify)+' s'],
    ['Encoding and video checks',r=>whole?num(r.encode)+' s':'—'],
    ['GPU before start',r=>r.preflight?r.preflight.priorPercent.join(' / ')+' %':'—'],
    ['Wait before timing',r=>quantity(r.preflight?.seconds,'s',1)],
    ['Peak adapter memory',r=>quantity(r.gpu.adapterMiB?.peak,'MiB',0)],
    ['Peak Rust GPU buffers',r=>quantity(r.bufferMiB,'MiB',0)],
    ['Peak worker RAM',r=>quantity(r.gpu.workerPeakMiB,'MiB',0)],
    ['Mean GPU activity',r=>quantity(r.gpu.gpuPercent?.mean,'%',1)],
    ['Mean board power',r=>quantity(r.gpu.powerW?.mean,'W',1)],
    ['Mean SM clock',r=>quantity(r.gpu.clockMHz?.mean,'MHz',0)],
    ['Estimated board energy',r=>quantity(r.board.energy.boardWh,'Wh',2)],
    ['Estimated board energy / frame',r=>quantity(r.board.energy.perFrameJ,'J',1)],
    ['Power sampling coverage',r=>percent(r.board.energy.coverage)],
    ['Energy in sampled intervals',r=>quantity(r.board.energy.sampledWh,'Wh',2)],
    ['Longest interval between readings',r=>quantity(r.board.energy.longestGap,'s',2)],
    ['Gaps over three seconds',r=>num(r.board.energy.gaps,0)],
    ['Peak temperature',r=>quantity(r.gpu.temperatureC?.peak,'°C',0)],
    ['Power limit active',r=>percent(r.gpu.powerLimitedFraction)],
    ['Thermal limit active',r=>percent(r.gpu.thermalLimitedFraction)],
    ['1 Hz samples',r=>num(r.gpu.samples,0)],
    ['Image pairs on disk',r=>num(r.bytes/2**30,2)+' GiB'],
    ['Delivered films on disk',r=>whole?num(r.films/2**20,1)+' MiB':'—'],
    ...(whole?[
      ['30 s film, projected',r=>seconds(r.estimate30)],
      ['60 s film, projected',r=>seconds(r.estimate60)],
    ]:[]),
  ]
  $('phases').innerHTML='<div class="table">'+table(['Measurement',...labels],list.map(([s,f])=>[s,...runs.map(f)]))+'</div>'+
    note('Stage durations overlap. The instance counts include every newly traced exposure. An output drawn entirely from the three existing slots needs no instance update. The Cycles render operator includes acceleration, tracing and denoising. EXR and display work share the native writer. Adapter counters include other uses of the device. Rust buffers cover direct CUDA allocations tracked by the worker. They exclude driver, library and texture-array allocations. Worker RAM is the peak process working set. When enabled, the preflight waits for three readings at 20% or less before starting the timer. The worker monitor checks for background renders regardless. A dash means unavailable or inapplicable.')+
    '<p class="note">Peak adapter memory</p>'+memoryBars(runs)+
    '<div id="board"></div>'+note('Estimated energy integrates the reported power over worker time, including setup and image writes. The first and last readings extend to the endpoints. A total requires at least ten readings, 90% coverage, no gap over three seconds and both endpoints within two seconds. The partial figure counts only intervals up to three seconds between actual readings and excludes both tails. Figures exclude the CPU, display panel, separate probe and movie encoding.')+packingTable()
  boardTraces(runs)
  $('frameNote').hidden=!series.windows
  timePlot('framePlot','Interval between completed frames','Seconds',runs.map((r,k)=>({k,values:r.times})),2)
  planCost()
}
const percent=x=>x==null?'—':num(100*x,1)+'%'
const quantity=(x,u,n)=>x==null?'—':num(x,n)+' '+u
function packingTable(){
  const p=data.packing
  if(!p)return ''
  const before=p.codecs.find(x=>x.name==='ZIP16')
  const after=p.codecs.find(x=>x.name==='PIZ')
  return '<section id="packer">'+h3('Saving a 4K frame · CPU replay')+
    para('The worker can encode linear EXR and graded PNG at the same time. This test passes the same four Breakfast Bell images through five lossless EXR encoders. Each row averages 12 runs. All 60 decoded EXRs matched the input pixels and each frame produced the same RGB16 PNG across all five choices.')+
    '<div class="table" tabindex="0" role="region" aria-label="Lossless file comparison">'+
      table(['EXR codec','EXR MiB','PNG MiB','EXR time','Colour + PNG','Pair wall','Median wall'],p.codecs.map(r=>[
        html(r.name),num(r.exrBytes/2**20,2),num(r.pngBytes/2**20,2),quantity(r.exr,'s',3),
        quantity(r.color+r.png,'s',3),quantity(r.outputWall,'s',3),quantity(r.median,'s',3)]))+'</div>'+
    (p.output?para('The release uses '+p.output.codec+'. Its EXRs were '+percent(1-after.exrBytes/before.exrBytes)+
      ' smaller than ZIP16 on the four inputs. We verified the compression tag on '+p.output.frames+' native EXRs across both films and resolutions.'):'')+
    (p.earlier?note('The table uses the dedicated CPU run. During the first pass other CPU analysis and compilation were running. Its pair times were '+
      p.earlier.codecs.map(r=>r.name+' '+num(r.outputWall,3)+' s').join(', ')+'. All 60 output pairs matched byte for byte between passes.'):'')+
    note('Frames 14, 41, 50 and 56 from a native Production trial. Six CPU threads, rotating order, three rounds per frame. Readback and validation are outside this interval. The inputs have already been rounded to half precision. These measurements isolate the writer and cannot predict a full film speedup because the next frame can render during the write.')+'</section>'
}
function memoryBars(runs){
  const max=Math.max(1,...runs.map(r=>r.gpu.adapterMiB?.peak||0))
  return runs.map((r,i)=>'<div class="bar '+tones[i]+'"><span>'+html(labels[i])+'</span>'+
    '<span class="track"><i style="width:'+100*(r.gpu.adapterMiB?.peak||0)/max+'%"></i></span>'+
    '<span>'+quantity(r.gpu.adapterMiB?.peak,'MiB',0)+'</span></div>').join('')
}
let cropIndex=0,zoom=1
const cropLabel=(k)=>k<3?labels[k]:('Cycles · '+series.reference.cap+' spp cap')
function cropView(i){
  cropIndex=i
  const crop=series.crops[i]
  $('cropNote').textContent='Frame '+crop.frame+'  /  '+crop.width+' × '+crop.height+' pixels from x '+crop.x+', y '+crop.y+'. '+crop.comment
  $('crops').style.setProperty('--count',crop.images.length)
  $('crops').innerHTML=crop.images.map((src,k)=>picture(src,cropLabel(k))).join('')
}
let aimX=.5,aimY=.5
function zoomPosition() {
  const c=series.crops[cropIndex]
  const w=c.width*zoom,h=c.height*zoom
  for(const pad of $('zoomImages').querySelectorAll('.detailPad')){
    pad.style.maxWidth=w+'px'
    pad.style.height='min('+h+'px,55vh)'
    const x=Math.round(Math.max(0,w-pad.clientWidth)*aimX)
    const y=Math.round(Math.max(0,h-pad.clientHeight)*aimY)
    for(const image of pad.querySelectorAll('img')){
      image.style.width=w+'px'
      image.style.height=h+'px'
      image.style.transform='translate('+-x+'px,'+-y+'px)'
    }
  }
}
function panDetails(e) {
  const r=e.currentTarget.getBoundingClientRect()
  aimX=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))
  aimY=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))
  zoomPosition()
}
function detailLayout(){
  const c=series.crops[cropIndex]
  const group=$('zoomImages')
  const selected=$('detailLayout').value
  const indices=selected?selected.split(',').map(Number):null
  group.classList.toggle('isSplit',!!indices)
  $('detailWipe').hidden=!indices
  group.style.setProperty('--count',indices?1:c.images.length)
  const src=i=>'<img draggable="false" alt="" src="'+c.images[i]+'">'
  const padStart=name=>'<div class="detailPad" tabindex="0" aria-label="'+
    html(name+' detail. Arrow keys pan the images.')+'">'
  if(indices){
    const [a,b]=indices
    group.innerHTML='<figure>'+padStart(cropLabel(a)+' / '+cropLabel(b))+src(a)+
      '<div class="cropOverlay">'+src(b)+'</div><div class="cropSeam"></div></div></figure>'
    $('detailLeft').textContent=cropLabel(a)
    $('detailRight').textContent=cropLabel(b)
    $('detailSplit').oninput()
  }else{
    group.innerHTML=c.images.map((_,i)=>'<figure>'+padStart(cropLabel(i))+src(i)+
      '</div><figcaption>'+html(cropLabel(i))+'</figcaption></figure>').join('')
  }
  for(const pad of group.querySelectorAll('.detailPad')){
    pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);panDetails(e)}
    pad.onpointermove=e=>{if(e.pointerType==='mouse'||pad.hasPointerCapture(e.pointerId))panDetails(e)}
    pad.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      aimX=Math.max(0,Math.min(1,aimX+(e.key==='ArrowLeft'?-.1:e.key==='ArrowRight'? .1 : 0)))
      aimY=Math.max(0,Math.min(1,aimY+(e.key==='ArrowUp'?-.1:e.key==='ArrowDown'? .1 : 0)))
      zoomPosition()
    }
  }
  zoomPosition()
}
$('detailLayout').onchange=detailLayout
$('detailSplit').oninput=()=>{
  const percent=Number($('detailSplit').value)/10
  $('zoomImages').style.setProperty('--split',percent+'%')
  $('detailSplit').setAttribute('aria-valuetext',percent+' percent from '+$('detailLeft').textContent)
}
$('zoom').onclick=()=>{
  video.pause()
  stopTracking()
  const c=series.crops[cropIndex]
  $('zoomTitle').textContent=c.label+'   /   Frame '+c.frame
  const modes=[[0,1],[0,2]]
  if(c.images.length===4)modes.push([3,0],[3,1],[3,2])
  $('detailLayout').replaceChildren(new Option('Side by side',''),
    ...modes.map(([a,b])=>new Option(cropLabel(a)+'  /  '+cropLabel(b),a+','+b)))
  $('detailSplit').value='500'
  aimX=aimY=.5
  zoom=1
  choices('zoomChoices',['1:1','2×','4×'],0,i=>{zoom=2**i;zoomPosition()})
  $('loupe').showModal()
  detailLayout()
}
window.addEventListener('resize',()=>{if($('loupe').open)zoomPosition()})
let mapIndex=0
function renderMaps(){
  const maps=series.maps[compare-1]
  function inspect(i){
    mapIndex=i
    const map=maps[i]
    $('diagnostics').innerHTML=picture(map.absolute,'Mean absolute RGB error. Range 0 to 0.25.')+
      picture(map.flip,'FLIP perceptual error. Range 0 to 1.')+
      (map.temporal?picture(map.temporal,'Change error since the previous frame. Range 0 to 0.083.')+
        picture(map.warped,'After motion compensation. Rejected pixels shown in black.'):'')
  }
  const span=document.createElement('span')
  span.textContent='Blender Cycles compared with'
  const other=compare===1?2:1
  $('diffHeader').replaceChildren(span,button(labels[compare],()=>{},true),button(labels[other],()=>setPair(other),false))
  mapIndex=Math.min(mapIndex,maps.length-1)
  choices('diffMenu',maps.map(m=>m.title),mapIndex,inspect)
  inspect(mapIndex)
}
// Compare changes at fixed sensor positions or along points on the same
// surface. Use the same support for the reference and both renderers.
function motionByRegion(){
  const m=series.motionErrors
  if(!m)return
  $('temporal').insertAdjacentHTML('beforeend','<details id="motionRegions"><summary>Motion across surfaces and blurred edges</summary>'+
    para('Follow the same surface between frames or compare fixed sensor positions. The table covers '+
      m.pairs.length+' consecutive pairs at '+series.width+' × '+series.height+' across all selected shots.')+
    '<div class="choices" id="motionMethod" aria-label="Motion comparison"></div>'+
    '<div class="table" id="motionRows" role="region" aria-label="Changes by ray coverage" tabindex="0"></div>'+
    note('Cycles change is the mean absolute change in brightness. The two error columns measure how much the native change differs from the Cycles change. All figures use a 0 to 255 display scale. Select a row to see when the difference occurs.')+
    '<p class="note" id="motionHelp"></p><div id="motionCurve"></div>'+
    '<div class="choices" id="motionInspect"></div>'+
    note('The graph leaves a gap after cuts, missing frames and intervals without support. Peak buttons include the two frame numbers and the number of pixel samples. Small areas can give large values. A reflection can move independently of the surface underneath it.')+
    '</details>')
  const panel=$('motionRegions')
  let selected=3, field='aligned', release
  const byFrame=new Map(m.pairs.map(row=>[row.frame,row.readings]))
  function show(){
    if(!panel.isConnected)return
    release?.()
    const base=m.pooled[0]
    const paired=field==='aligned'
    $('motionHelp').textContent=paired?
      'Each pixel must project back to a visible surface within 0.35 pixels of the starting point. The match rate is the share of the current group that passed this test.':
      'Each comparison uses the same screen location in both images, including newly visible regions. The group is determined in the later image.'
    makeTable('motionRows',['Surface group','Pixel samples',paired?'Match rate':'Area','Cycles change','Cinema error','Production error'],
      base.map((r,j)=>['',num(paired?r.valid:r.pixels,0),
        paired?(r.pixels?percent(r.valid/r.pixels):'—'):percent(r.pixels/(series.width*series.height*m.pairs.length)),
        ...m.pooled.map(values=>num(values[j][field],3))]))
    for(const [j,cell] of [...$('motionRows').querySelectorAll('tbody td:first-child')].entries()){
      const toggle=button(base[j].name,()=>{
        selected=j
        show()
        $('motionRows').querySelector('button[aria-pressed=true]').focus({preventScroll:true})
      },j===selected)
      cell.append(toggle)
    }
    const lines=[1,2].map(k=>({k,values:series.frames.map(frame=>byFrame.get(frame)?.[k][selected][field]??null)}))
    release=timePlot('motionCurve',base[selected].name+' · change error','Display levels',lines,3)
    const peaks=$('motionInspect')
    peaks.replaceChildren()
    for(const {k,values} of lines){
      const peak=Math.max(...values.filter(Number.isFinite))
      if(!Number.isFinite(peak))continue
      const frame=series.frames[values.indexOf(peak)], point=byFrame.get(frame)[k][selected]
      const count=paired?point.valid:point.pixels
      const jump=button(labels[k]+' peak · F'+(frame-1)+'–'+frame+' · '+num(count,0)+' px ↗',()=>{
        setPair(k)
        goToFrame(frame,true)
      })
      jump.title=num(peak,3)+' display levels'
      peaks.append(jump)
    }
  }
  choices('motionMethod',['Follow surface','Same pixel'],0,i=>{field=i?'raw':'aligned';show()})
  panel.ontoggle=()=>{
    if(panel.open)show()
    else release?.()
  }
}

function apertureBreakdown(){
  const c=series.aperture
  if(!c)return
  const verify=c.verification
  const target=$('reference')
  target.insertAdjacentHTML('beforeend','<details id="aperturePanel"><summary>Which pixels are hard to render?</summary>'+
    para('An independent geometry pass looks through the centre and four points on the lens at different times in the shutter. A pixel has mixed coverage if the visible object or finish changes, or if the ray distance changes by more than 2%. The test uses geometry alone to assign groups. Glass takes precedence over metal.')+
    '<div class="apertureGrid"><figure><img id="apertureMap" alt=""><figcaption id="apertureCaption"></figcaption></figure>'+
    '<div><div id="apertureFrames"></div><div id="apertureLegend"></div><button id="apertureFocus">Open frame in viewer ↑</button></div></div>'+
    note('Each entry shows mean RGB error · share of squared error.')+
    '<div id="apertureTable" class="table" tabindex="0" role="region" aria-label="Error by visibility group"></div>'+
    note('Rows compare all three renders with the higher-sample Cycles reference at frames '+c.frames.join(', ')+'. Each renderer column gives the mean absolute RGB error on a 0 to 255 scale, followed by that group’s share of the renderer’s total squared error. The map shows one selected still at a time. Measurements use the full resolution.')+
    (verify?note('A separate four-sample diagnostic checked the experimental budget on the GPU. It differed from the raster prediction at '+
      num(verify.different,0)+' of '+num(verify.pixels,0)+' pixels. The selected delivery modes can allocate paths differently.'):'')+
    '</details>')
  const groups=c.tests[0].groups
  $('apertureLegend').innerHTML=groups.map((v,i)=>'<span><i style="background:'+c.colours[i]+'"></i>'+html(v.name)+'</span>').join('')
  makeTable('apertureTable',['Group','Area',...labels],groups.map((v,i)=>[
    html(v.name),num(v.coverage*100,2)+'%',...c.tests.map(t=>{
      const g=t.groups[i]
      return g.pixels?num(g.mae,2)+' · '+num(g.energy*100,1)+'%':'—'
    })
  ]))
  function view(i){
    const row=c.rows[i]
    $('apertureMap').src=row.image
    $('apertureMap').alt='Material and optical coverage, frame '+row.frame
    $('apertureCaption').textContent='Frame '+row.frame+' · '+c.width+' × '+c.height+' source'
    $('apertureFocus').onclick=()=>goToFrame(row.frame,true)
  }
  choices('apertureFrames',c.frames.map(i=>'F'+i),0,view)
  view(0)
}

function shotCost(){
  const section=$('byShot')
  section.hidden=!series.byShot
  section.open=false
  if(!series.byShot)return
  function select(index){
    const rows=series.byShot
    const engine=labels[index+1]
    const temporal=rows.some(row=>row.native[index].coverage!=null)
    const headers=['Shot','Frames','Cycles s','Rust s','Speedup','Mean spp',...(temporal?['Reuse']:[]),
      'SSIM ↑','FLIP ↓','Warped MAE','Highest FLIP']
    makeTable('shotGrid',headers,rows.map(row=>{
      const sample=row.native[index]
      const range=row.start===row.end?row.start:row.start+'–'+row.end
      return [html(row.name),range,num(row.cyclesSeconds),num(sample.meanSeconds),num(sample.speedup)+'×',
        num(sample.spp,1),...(temporal?[percent(sample.coverage)]:[]),num(sample.ssim,4),num(sample.flip,4),
        num(sample.warpedMAE,5),'']
    }))
    for(const [j,cell] of [...$('shotGrid').querySelectorAll('tbody td:last-child')].entries()){
      const sample=rows[j].native[index]
      const jump=button('F'+sample.worst+' ↗',()=>{setPair(index+1);goToFrame(sample.worst,true)})
      jump.setAttribute('aria-label','View '+engine+' against Cycles at frame '+sample.worst+', FLIP '+num(sample.worstFlip,4))
      jump.title='FLIP '+num(sample.worstFlip,4)
      cell.append(jump)
    }
    $('shotContext').textContent=engine+' and Cycles, averaged over the same source frames. Speedup compares mean intervals between completed images. These omit setup and movie encoding. A gap or cut starts a new row. Warped error uses only valid within-shot transitions.'+
      (temporal?' Reuse is the share of pixels that incorporated a neighbouring frame. Time includes all extra exposures.':'')+
      ' Choose a frame to inspect the largest perceptual difference in that shot.'
  }
  choices('shotMode',labels.slice(1),compare-1,select)
  select(compare-1)
}
function quality(){
  shotCost()
  $('extremes').hidden=!series.peaks
  if(series.peaks){
    const {side,image,rows}=series.peaks
    $('peakIntro').textContent='Every '+side+' × '+side+' square in the original PNGs was checked. For each shot or excerpt, the largest mean RGB difference from Cycles across both modes sets the position and frame. The highlighted value identifies that mode. Small bright reflections can dominate a patch while the whole frame scores well. Select a frame to inspect its surroundings.'
    $('peakSheet').src=image
    $('peakButtons').replaceChildren(...rows.map(p=>button(p.label+' · F'+p.frame+' ↗',()=>{
      setPair(p.native)
      goToFrame(p.frame,true)
    })))
  }
  $('playDifferences').hidden=!series.errors
  choices('cropMenu',series.crops.map(c=>c.label),0,cropView)
  cropView(0)
  const fields=['psnr','ssim','msSsim','flip','deltaE76','edgeF1','linearBias','relativeYMAE']
  const values=(q)=>fields.map((name,i)=>name==='relativeYMAE'?percent(q[name]):num(q[name],[2,4,4,4,2,3,4,3][i]))
  const headings=['Compared with Cycles','PSNR (dB) ↑','SSIM ↑','MS-SSIM ↑','FLIP ↓','ΔE76 ↓','Edge F1 ↑','Y bias','Y error ↓']
  makeTable('qualityTable',headings,series.quality.map((q,i)=>[engineName(i+1),...values(q.mean)]))
  $('qualityIntro').textContent='Mean of '+series.frames.length+' matched source pairs per renderer. Uncompressed display RGB and scene-linear EXR are checked by SHA-256. FLIP uses 67 pixels per degree. Positive Y bias means brighter scene-linear luminance.'
  timePlot('qualityPlot','Perceptual difference from the standard Cycles render','FLIP',series.quality.map((q,i)=>({k:i+1,values:q.errors})),4)
  const title=document.createElement('span')
  title.textContent='Highest FLIP error'
  $('worst').replaceChildren(title,...series.quality.map((q,i)=>button(labels[i+1]+'   F'+q.worst,()=>{setPair(i+1);goToFrame(q.worst,true)})))
  const ref=series.reference
  $('reference').innerHTML=ref?h3('Higher-sample reference')+para(ref.description)+
    '<div class="table">'+table(['Against '+ref.cap+' samples',...headings.slice(1)],ref.means.map((q,i)=>[engineName(i),...values(q)]))+'</div>'+
    note(ref.convergence)+(ref.comparison?note('Changing the reference cap from '+ref.comparison.settings.samples+' to '+
      ref.cap+' samples gave a mean SSIM of '+num(ref.comparison.means.ssim,5)+' and FLIP of '+
      num(ref.comparison.means.flip,5)+' over the same four frames.'):'')+(ref.lpips?note('Mean LPIPS across all native 480 × 270 patches of these stills. '+
      ref.lpips.map((m,i)=>labels[i]+' '+num(m.mean,4)).join(', ')+'. Lower is closer. This uses SqueezeNet v0.1, with no spatial resampling.'):''):''
  apertureBreakdown()
  mapIndex=0
  renderMaps()
  $('temporal').innerHTML=h3('Motion and stability')+
    '<div class="table">'+table(['Paired transitions','Count','Change error','Warped error','Flow coverage','Flat area','Flicker','Cycles'],
      series.quality.map((q,i)=>[engineName(i+1),q.pairs,num(q.mean.temporalMAE,5),num(q.mean.warpedMAE,5),percent(q.mean.flowCoverage),
        percent(q.mean.quietCoverage),num(q.mean.quietFlicker,5),num(q.mean.quietFlickerRef,5)]))+'</div>'+
    note('Only adjacent frames within a shot count. Errors are mean absolute luma differences on a 0 to 1 display scale. Flicker estimates the mean change in flat areas with little motion, selected jointly for each pair of engines. Real changes in lighting and focus also count. The flow grid is 960 × 540. Inspect reflections and refractive motion by eye.')
  motionByRegion()
  if(series.quality.every(q=>q.direction)){
    const directions=series.quality.map(q=>q.direction)
    const selection=directions[0]
    const rows=[]
    for(const [key,name] of Object.entries({changing:'Changing pixels',recorded:'Recorded bodies',specular:'Glass and metal',
      appearing:'Newly visible or mixed',disappearing:'About to be occluded or mixed'})){
      if(!selection.summary[key])continue
      const group=directions.map(d=>d.summary[key])
      const signed=v=>v==null?'—':(v>0?'+':'')+num(v*100,2)+'%'
      rows.push([html(name),num(group[0].pixels,0),...group.flatMap(r=>[num(r.mae,4),signed(r.lag)])])
    }
    $('temporal').insertAdjacentHTML('beforeend','<details><summary>Test for trailing edges</summary>'+
      para('This check uses '+selection.centers.length+' frame centres with a preceding and a following image in the same shot. '+
        'It asks whether the error looks more like an earlier frame or a later one. At least one neighbouring reference image must differ by 0.06 in display luma.')+
      '<div class="table">'+table(['Region','Pixel samples','Cinema MAE','Cinema lag','Production MAE','Production lag'],rows)+'</div>'+
      note('A 10% blend from the preceding image gives +10% in this test. A blend from the next image gives a negative value. '+
        'The fit also allows for symmetric blur, contrast and changes in average brightness. An edge position error, a moving reflection or a different shutter can give the same signal. '+
        'A visual review is needed to tell whether a trail is visible. '+
        (selection.guides?'Regions use native pinhole visibility and can overlap.':'Only the reference image changes define this selection.'))+'</details>')
  }
  $('notes').innerHTML=essay(series.notes)
}
function moreFilms(){
  const view=$('exportReview')
  const entries=data.exports||[]
  view.hidden=!entries.length
  if(!entries.length||$('exportList').children.length)return
  const image=document.createElement('img')
  image.id='exportImage'
  $('exportPlate').append(image)
  const files=entries.flatMap(test=>(test.delivery?.runs||[]).flatMap(r=>r.files))
  const count=entries.reduce((n,x)=>n+x.frames.length,0)
  $('exportIntro').textContent='Each renderer made '+count+' additional frames at 960 × 540. The images show the largest FLIP difference for each export across both Rust modes. Scores average all selected frames against ordinary Cycles at the same size.'+
    (files.length?' The separate 640 × 360 movies check the entire take, audio and encoding in Production.':'')
  function select(index){
    const test=entries[index],check=test.verification.camera
    $('exportImage').src=test.image
    $('exportImage').alt=test.name+' at frame '+test.focus+' in Cycles, Rust Cinematic and Rust Production'
    $('exportCaption').textContent=test.note+' Shown at frame '+test.focus+'.'
    $('exportCounts').textContent=test.frames.length+' frames per renderer. The camera check measured '+
      num(check.poses,0)+' poses with a maximum screen error of '+num(check.worstPixels,5)+' pixels on a 1920 × 1080 grid.'
    makeTable('exportTable',['Compared with Cycles','SSIM ↑','FLIP ↓','ΔE76 ↓','Edge F1 ↑','Max FLIP','Frame'],
      test.modes.map((mode,n)=>[engineName(n+1),num(mode.quality.ssim,5),num(mode.quality.flip,4),
        num(mode.quality.deltaE76,3),num(mode.quality.edgeF1,4),num(mode.worstFlip,4),mode.worst]))
    const details=$('exportGeometry'), g=test.geometry
    details.hidden=!g
    if(g){
      const {model:m,mesh,motion}=g
      function plate(name,src,alt){
        const img=new Image()
        img.id=name+'Plate';img.alt=alt;img.src=src
        $(name+'Proof').replaceChildren(img)
      }
      const k=n=>num(n,0)
      $('exportParts').textContent=k(m.parts)+' authored parts produced '+k(m.bodies)+' rigid bodies, '+
        k(m.keys)+' with recorded motion. The worker used the existing film contract.'
      makeTable('partTable',['Kind','Authored finish','Parts','Bodies'],
        m.pairs.map(row=>[html(row.kind),html(row.material),k(row.count),k(row.bodies)]))
      $('exportMeshes').textContent='The two independent meshes differ on the closest material for '+
        k(mesh.mismatches)+' of '+k(mesh.pixels)+' camera rays, including '+k(mesh.interiorDisagreements)+
        ' away from boundaries. The last column marks differences in red.'
      plate('mesh',g.meshImage,'Evaluated Blender and Rust surfaces with disagreements marked')
      $('exportMotion').textContent='OptiX and the Rust CPU rasterizer disagreed on material or instance for '+
        k(motion.errors)+' of '+k(motion.pixels)+' shutter samples. Of these, '+k(motion.awayFromEdge)+
        ' were away from edges. The first '+Math.min(6,test.frames.length)+' selected frames show projected centres on the left. On the right, pale green marks motion seen by both methods.'
      plate('motion',g.motionImage,'Material IDs, projected centres and movement during the shutter')
    }
    const full=test.delivery
    $('exportFilms').innerHTML=full?para('Production rendered all '+full.pairs+' frames in '+seconds(full.deliverySeconds)+
      ' including encoding and verification. '+(full.runs[0].files[0].audio?'The MP4 has stereo audio.':'Both deliveries have no audio stream.'))+
      '<div class="foot">'+full.runs[0].files.map(file=>'<a href="'+html(file.url)+
        '" target="_blank" rel="noopener">'+html(file.codec==='h264'?'MP4':'ProRes HQ')+' ↗</a>').join('')+'</div>':''
  }
  choices('exportList',entries.map(x=>x.name),0,select)
  select(0)
}
function sceneEvidence(){
  moreFilms()
  if(data.inventory){
    const scenes=data.inventory.items
    const frames=scenes.reduce((n,x)=>n+x.frames,0)
    const unique=scenes.reduce((n,x)=>n+x.distinctExposures,0)
    const body=scenes.map(x=>[html(x.film.replace(/\.rgfilm$/,'')),num(x.frames,0),num(x.shots,0),
      num(x.uniqueShapes??x.uniqueMeshes,0)+' / '+num(x.instances,0),num(x.triangles,0),
      num(x.triangles-(x.trianglesGeometric??x.trianglesResident),0),percent(x.trianglesUnbound/x.triangles),
      num(x.roots,0),percent(x.movingRootExposures/(x.frames*x.roots)),num(x.distinctLenses,0),num(x.distinctExposures,0)])
    $('trials').insertAdjacentHTML('beforeend',h3('What can the renderer keep between frames?')+
      para('An independent geometry pass examined '+num(frames,0)+' exposures across '+scenes.length+
        ' exports. Counting distinct combinations of shutter poses and lenses within each movie gives '+
        num(unique,0)+' exposures. The renderer keeps the triangles and textures on the GPU and updates the moving transforms.')+
      '<div class="table" tabindex="0" role="region" aria-label="Geometry across the export collection">'+
      table(['Film','Frames','Shots','Shapes / instances','Triangles','Shared','Fixed','Bodies','Moving','Lens paths','Exposures'],body)+
      '</div>'+note('Shared counts triangle records that repeated positions and indices let the acceleration structures omit. Each instance keeps its own shading. Fixed is the fraction of triangles never attached to a moving root. Moving is the fraction of recorded body exposures with a pose change during that shutter. Each lens path and exposure uses nine keys. Counts cover each complete input, including frames outside the timed selections.'))
  }
  if(data.adjustments?.length)historyStudy(data.adjustments)
}

function research(){
  const tr=data.trials
  $('trials').innerHTML=para(tr.intro)+(tr.points.length?'<div id="trade"></div><div class="table">'+
    table(['Preset','Experiment','Sample cap','s / frame','SSIM','FLIP'],tr.points.map(t=>
      [engineName(t.engine),html(t.label),t.samples,num(t.seconds,3),num(t.ssim,4),num(t.error,4)]))+'</div>':'')+
    essay(tr.observations)
  const screens=data.ablations||[]
  function screen(set){
    const control=set.points[0]
    const temporal=set.points.some(t=>t.neighbours!=null)
    const solar=set.points.some(t=>t.solar)
    const focus=set.points.some(t=>t.solar?.focus)
    const grid=set.points.some(t=>t.built>0)
    const moving=set.points.some(t=>t.quality.warpedMAE!=null)
    const cols=['Variant','Mean s','Control / test','Warm s','Total s','Trace s','Filter s',
      ...(grid?['Grid s total','Reuse']:[]),...(temporal?['Extra frames','Reused pixels','Motion s']:[]),
      ...(solar?['Solar cap','Coverage',...(focus?['At solar cap']:[]),'M extra rays / frame','Solar s']:[]),
      'Mean spp','SSIM','FLIP',...(moving?['Warped MAE']:[]),'GPU MHz','Power W','Worker','Program']
    const rows=set.points.map(row=>[html(row.label),num(row.seconds,3),num(control.seconds/row.seconds,2)+'×',num(row.warm,3),
      num(row.wall,2),num(row.trace,3),num(row.denoise,3),...(grid?[row.built?num(row.precompute,3):'—',percent(row.hits)]:[]),
      ...(temporal?[row.neighbours?.extra??0,percent(row.neighbours?.coverage??0),num(row.neighbours?.time??0,3)]:[]),
      ...(solar?[num(row.solar?.limit,0),percent(row.solar?.coverage),...(focus?[percent(row.solar?.focus?.fraction)]:[]),num((row.solar?.perFrame??0)/1e6,2),
        num(row.solar?.seconds??0,3)]:[]),
      num(row.spp,1),num(row.quality.ssim,5),num(row.quality.flip,4),...(moving?[num(row.quality.warpedMAE,5)]:[]),
      num(row.adapter.clockMHz?.mean,0),num(row.adapter.powerW?.mean,1),
      html(row.binary?.slice(0,12)??'—'),html(row.transport?.slice(0,12)??'—')])
    const separate=solar?note('Mean spp counts full paths. Coverage gives the fraction of all traced pixels selected for extra glass reflection rays. These rays are shown in millions per requested frame. Trace time includes the reflection pass.'+
      (focus?' For the concentrated estimates, 32 pilot rays test each covered pixel. The next column gives the fraction at the full cap. All other covered pixels get 128 samples. The count includes discarded probes. Uniform estimates use the entire cap everywhere in the mask.':'')):''
    const help=temporal?note('Extra frames count all warm-up exposures. Motion includes the guide pass and two-sided filter, averaged over requested frames. Trace time includes the rays for warm-up.'):''
    return '<details class="screen"><summary>'+html(set.name)+'<span>'+set.points.length+' runs</span></summary>'+
      para(set.note)+'<div class="table" tabindex="0" role="region" aria-label="'+html(set.name)+'">'+table(cols,rows)+'</div>'+separate+help+'</details>'
  }
  if(screens.length){
    const current=screens.filter(g=>!g.historical)
    const archive=screens.filter(g=>g.historical)
    let blocks='<div id="decisions"></div>'+h3('Full experiment results')+note('Each table uses its first row as the control. Times per frame include image output. Total seconds cover the entire selection, including startup. Warm excludes the first completion. The laptop power limit affected clocks during these tests.')
    if(current.length)blocks+='<div id="trialBench"></div>'
    if(archive.length){
      blocks+='<details class="early"><summary>Earlier engineering trials · '+archive.length+' groups</summary>'+
        para('Some early kernels blurred moving objects during light transport. These timings document the investigation. A change to ray order sometimes corrected the blur as well. Use the subsequent controls above to judge the improvements in isolation. See the path check in the optical tests.')+
        archive.map(screen).join('')+'</details>'
    }
    $('trials').insertAdjacentHTML('beforeend',blocks)
    trialBench(current,screen)
  }
  sceneEvidence()
  for(const set of data.history||[]){
    const baseline={name:'No history',filterSeconds:0,guideSeconds:0,coverage:0,after:set.before}
    $('trials').insertAdjacentHTML('beforeend',h3(set.title)+para(set.note)+
      '<div class="table">'+table(['Method','Guides s','Filter s','Added s / frame','Reused pixels','SSIM','FLIP','Quiet flicker','Warped MAE'],
        [baseline,...set.variants].map(item=>{
          const m=item.after
          return [html(item.name),num(item.guideSeconds,3),num(item.filterSeconds,3),
            num(item.guideSeconds+item.filterSeconds,3),percent(item.coverage),num(m.ssim.mean,5),num(m.flip.mean,5),
            num(m.quietFlicker.mean,5),num(m.warpedMAE.mean,5)]
        }))+'</div>'+note('The filter uses the previous and next images only when available in the same shot. It rejects occlusions and large colour changes. The guide cost includes the CPU geometry pass. Filtering time excludes loading source frames and saving or scoring results. This CPU test does not alter any of the movies. The GPU filter is measured separately.'))
  }
  if(tr.points.length)tradePlot('trade',tr.points)
  $('repeats').innerHTML=para(data.repeatNote)+'<div class="table">'+
    table(['Selection','Worker','Run 1','Run 2','Run 3','Mean ± SD (s)','CV','Speedup'],data.repeats.map(t=>[
      html(t.selection),engineName(t.engine),...t.deliveries.map(v=>num(v,2)),num(t.mean)+' ± '+num(t.sd),
      percent(t.sd/t.mean),num(t.speedup,2)+'×']))+'</div>'
  if(!data.repeats.length)$('repeats').innerHTML=para(data.repeatNote)
  if(data.repeats.length && data.repeats.every(t=>t.consistency)){
    const pair=(p,k)=>p[k]+' / '+p.pairs
    $('repeats').insertAdjacentHTML('beforeend',h3('Do the repetitions produce identical pixels?')+
      para('Each selected frame in runs two and three is compared with the same frame in run one. The file counts compare SHA-256 digests. The pixel counts compare the decoded channels, so a change to metadata alone cannot count as image drift.')+
      '<div class="table">'+table(['Selection','Worker','Same PNG files','Same RGB16','Mean |Δ|','Max |Δ|','Same EXR files','Same linear RGB','Mean linear |Δ|','Max linear |Δ|'],
        data.repeats.map(t=>{
          const {png,exr}=t.consistency
          return [html(t.selection),engineName(t.engine),pair(png,'sameBytes'),pair(png,'samePixels'),num(png.mae,5),num(png.peak,4),pair(exr,'sameBytes'),pair(exr,'samePixels'),num(exr.mae,6),num(exr.peak,5)]
        }))+'</div>'+
      note('Display differences use continuous code values scaled to 0–255. Linear differences use unbounded scene RGB. Means include all channels and all pixels.'))
    if(data.repeats.every(t=>t.fullFilm)){
      $('repeats').insertAdjacentHTML('beforeend',h3('What changes when the renderer seeks?')+
        para('Run one is also compared with the same frames in the full film. Each worker starts with an empty frame store. The exposure count includes images generated for temporal filtering outside the requested selection. A previous or next exposure cannot cross a cut.')+
        '<div class="table">'+table(['Selection','Worker','Requested','Traced','Extra','First frame (s)','Warm frame (s)','Same RGB16','Max |Δ|','Same linear RGB','Max linear |Δ|'],
          data.repeats.map(t=>{
            const {png,exr}=t.fullFilm, c=t.exposures
            return [html(t.selection),engineName(t.engine),c.requested,c.generated,'+'+c.extra,
              num(t.meanFirst,2),num(t.meanWarm,2),pair(png,'samePixels'),num(png.peak,4),pair(exr,'samePixels'),num(exr.peak,5)]
          }))+'</div>'+note('Counts are per run. Timings average three runs. First includes setup through the first verified frame. Warm averages subsequent completion intervals, including any additional exposures needed after a gap.'))
    }
  }
  if(data.promotion?.length){
    $('repeats').insertAdjacentHTML('beforeend','<section id="promotion">'+h3('Did the selected settings carry over to the film?')+
      para('Each 4K motion test started with an empty frame store and rendered 19 requested frames in four ranges. The release rendered all 120 in sequence. Both used the same GPU, paths, reflection pass, motion protection and denoising. The compact release has a different binary and a smaller set of GPU programs, so the two runs cannot share cached frames.')+
      '<div class="table" tabindex="0" role="region" aria-label="Preset verification">'+
      table(['Worker','Programs','Test exposures','Same budget','Same filter coverage','Same RGB16','Same linear RGB','Peak display |Δ|','Peak linear |Δ|'],
        data.promotion.map(row=>{
          const {png,exr}=row.comparison
          const matched=n=>n+' / '+row.selections.length
          return [engineName(row.engine),row.programs.join(' → '),row.costs[0].generated,
            matched(row.selections.filter(r=>r.sameBudget).length),matched(row.selections.filter(r=>r.sameCoverage).length),
            matched(png.samePixels),matched(exr.samePixels),num(png.peak,5),num(exr.peak,6)]
        }))+'</div>'+note('Budget compares the per-frame distribution of path counts. Filter coverage compares the fraction of pixels using an adjacent exposure. The image comparisons decode and check all three channels at native resolution.')+'</section>')
  }
  if(data.promotion?.every(row=>row.installation)&&data.promotion.length===2){
    const comparisons=data.promotion.map(row=>row.installation.comparison)
    const total=key=>comparisons.reduce((count,r)=>count+r[key].samePixels,0)
    const pairs=comparisons.reduce((count,r)=>count+r.png.pairs,0)
    $('promotion').insertAdjacentHTML('beforeend','<div id="packageCheck">'+
      h3('Can another installation reproduce a single frame?')+
      para('The Windows source package built a separate worker without Blender. It sought directly to frame 54 at the Bell cut, then 14 in Release and 53 on the Lever side of the cut. Each seek used a fresh process. For each mode the worker traced seven exposures to deliver those three frames. The adjacent shots shared no history.')+
      note('Compared with continuous 4K rendering, '+total('png')+' / '+pairs+' RGB16 frames and '+
        total('exr')+' / '+pairs+' scene-linear frames matched every decoded channel. Both builds have distinct cache identities. These separate seeks are excluded from film timing.')+'</div>')
  }
  if(data.colour){
    const c=data.colour, entries=c.runs.flatMap(r=>r.frames)
    const channels=entries.reduce((s,r)=>s+r.processor.channels,0)
    const measure=(rows,k)=>num(rows.reduce((s,r)=>s+r[k].mae*r[k].channels,0)/
      rows.reduce((s,r)=>s+r[k].channels,0),3)
    const rows=c.runs.map(r=>{
      const a=r.frames, peak=Math.max(...a.map(v=>v.processor.max))
      return [html(r.name)+' · '+html(r.resolution),a.length,
        measure(a,'processor'),peak,measure(a,'original'),measure(a,'quantization')]
    })
    const decoders=c.runs.flatMap(r=>r.browsers.map(b=>{
      const v=b.comparisons
      return [html(r.name)+' · '+html(r.resolution)+' · F'+r.frames[0].frame,
        html(b.channel==='msedge'?'Edge':'Chrome')+' '+html(b.version.split('.')[0]),
        num(v.native.samples/1e6,2)+' M',v.native.different,v.nativeIcc.different,num(v.bare.mae,2)]
    }))
    $('repeats').insertAdjacentHTML('beforeend','<details id="colourProof"><summary>Checking the display transform · '+
      measure(entries,'processor')+' levels of mean error out of 65,535</summary>'+
      para('Both processors read the same half-float scene-linear EXR. Across '+entries.length+' images and '+
        num(channels/1e6,2)+' million channel values we compared the native transform with OpenColorIO '+
        c.ocio+' using Blender’s AgX view, Medium High Contrast look and Rec.1886 display. All differences in this table are absolute 16-bit code values.')+
      '<div class="table">'+table(['Sequence','Stills','Rust vs OCIO · mean','Peak','Rust vs PNG · mean','OCIO vs PNG · mean'],rows)+'</div>'+
      note('The last two columns include the precision difference between the saved EXR and the original Cycles PNG made from the render buffer. The scene-linear values survived the Rust EXR round trip exactly.')+
      (decoders.length?h3('How the browser reads the colour tags')+
      para('On the first reference still in each set we kept the image payload fixed and replaced only the colour tags. The two middle counts show how many decoded 8-bit channels changed from the Cycles interpretation. The final column shows the mean change when all colour information is removed.')+
      '<div class="table">'+table(['Test frame','Browser','Channels','Native tags','ICC only','Untagged · mean'],decoders)+'</div>':'')+
      '</details>')
  }
  if(data.preservation){
    const c=data.preservation
    $('repeats').insertAdjacentHTML('beforeend',h3('Did the Blender images change?')+
      para('The original workshop renderer and the instrumented Cycles worker used the same exported movie, OptiX device, Blender build, texture files and rendering settings. All '+c.cameraPairs+' frame times and shot keys matched. Of '+num(c.projections.poses,0)+' pose records, '+c.projections.changed+' differed numerically across '+c.projections.differingFrames.length+' frames. The largest displacement was '+num(c.projections.pixels,6)+' native 4K pixels. The comparison uses the original branch’s final 4K images only to check for changes. All performance measurements here use fresh runs.')+
      '<div class="table">'+table(['Channels','Identical frames','Mean absolute change','Largest change','Frame with highest mean'],
        [['Display RGB · 0 to 255',c.png],['Scene-linear RGB',c.exr]].map(([label,v])=>{
          const worst=v.rows.reduce((a,b)=>a.mae>=b.mae?a:b)
          return [label,v.samePixels+' / '+v.pairs,num(v.mae,6),num(v.peak,5),'F'+String(worst.index).padStart(3,'0')+' · '+num(worst.mae,6)]
        }))+'</div>'+
      note('Adaptive stopping, denoising and hardware execution can vary. The measured changes include any such variation. Compare with the repeat tests above.')+
      (c.peaks?'<details><summary>Inspect the two largest changes</summary>'+
        picture(c.peaks.image, 'Native-size crops at the largest display and linear differences. The amber ticks locate each peak. The right column amplifies display differences 32 times.')+
        note('The linear peak changed by '+num(c.peaks.rows[1].displayPeakAtPoint,3)+' levels on the display scale after the view transform.')+
        '</details>':''))
  }
  if(data.cache?.length){
    $('repeats').insertAdjacentHTML('beforeend',h3('Starting with an empty shader cache')+
      para('Each engine rendered frames 14 and 56 at 1080p with private, empty OptiX and CUDA cache folders. A second fresh process used those same folders. Both passes started with empty image directories. The OS file cache was left alone.')+
      '<div class="table">'+table(['Worker','Pass','Probe s','To ready s','First verified s','Second frame s','Job wall s','OptiX before','OptiX after','CUDA after'],
        data.cache.flatMap(t=>[t.empty,t.populated].map((r,i)=>[engineName(t.engine),i?'Repeat':'Empty',
          num(r.probe),num(r.workerReady),num(r.first),num(r.second),num(r.delivery),
          ...[r.before.optix,r.after.optix,r.after.cuda].map(a=>num(a.bytes/2**20,2)+' MiB')])))+'</div>'+
      note('Time to the first verified frame includes validation, the probe, loading, any compilation and initial rendering. The first probe can populate the cache used by the worker. Timing differences include normal run variation.')+
      note(data.cache.map(({engine,populated:r})=>labels[engine]+(r.cacheObserved?' wrote OptiX cache data':' left no observable OptiX cache data')+
        (r.sameDisplay&&r.sameLinear?' and reproduced both image pairs exactly.':' and differed on '+[!r.sameDisplay?'PNG':'',!r.sameLinear?'linear RGB':''].filter(Boolean).join(' and ')+'.')).join(' '))+
      (data.cache.every(t=>t.changes)?
        '<div class="table" id="startPairs">'+table(['Worker','Same display pixels','Same linear pixels','Mean |Δ| / 255','Peak |Δ| / 255','Mean linear |Δ|','Peak linear |Δ|'],
          data.cache.map(({engine,changes:{png,exr}})=>[engineName(engine),png.samePixels+' / '+png.pairs,
            exr.samePixels+' / '+exr.pairs,num(png.mae,5),num(png.peak,4),num(exr.mae,6),num(exr.peak,5)]))+'</div>'+
        note('These comparisons use decoded RGB16 and scene-linear EXR. Each pair could differ for reasons other than cache state. Two frames do not establish which process caused a change.'):''))
  }
  $('priorities').innerHTML=essay(data.priorities)
}
function method(){
  $('methodText').innerHTML=essay(data.method)
  const h=data.hardware
  $('system').innerHTML='<p>'+html(h.cpu)+' with '+h.logicalThreads+' logical processors, '+num(h.ramBytes/2**30,1)+
    ' GiB memory. '+html(h.system)+'. Node '+html(h.node)+'.</p><pre>'+html(h.gpu+'\n\n'+h.rust+'\n\n'+series.runs[0].tools.join('\n'))+
    '</pre><div class="table">'+table(['Worker','Path cap','Direct solar cap','Threshold','Shutter','Exposure','Denoiser','API','Version'],
    series.runs.map((r,i)=>[engineName(i),r.settings.samples,r.stages.solar?.limit??'—',num(r.settings.threshold,3),r.settings.shutter+'°',num(r.settings.exposure,2),
      html(r.native?({optix:'OptiX HDR',oidn:'OIDN + guides','oidn-fast':'OIDN raw guides','oidn-quick':'OIDN fast guides','oidn-balanced':'OIDN balanced guides','oidn-spatial':'OIDN + local guides',off:'Disabled'}[r.settings.denoiser??'optix']):'OIDN'),html(r.info.api||r.info.device),html(r.info.version)]))+'</div>'
  $('identity').innerHTML=para('All indices are zero-based. The measured-data download includes the frame schedules, render build identities, quality scores, timing counters and measured repeat data.')+
    '<pre>'+html('Source SHA-256  '+series.source+'\nMaterial set  '+series.assets+'\n\n'+series.runs.map((r,i)=>
      labels[i]+'\nCommit  '+r.commit+'\nJob  '+r.id+'\n'+(r.native?'PTX  '+r.info.shader:'Blender build  '+r.info.build)+
      '\nExecution order  '+r.order.join(', ')).join('\n\n'))+'</pre>'
}
$('download').onclick=()=>{
  // Match assemble.slim() for array entries as well. JSON.stringify
  // would otherwise turn omitted image elements into null placeholders.
  const media=v=>typeof v==='string'&&v.startsWith('data:')
  const text=JSON.stringify(data,(k,v)=>Array.isArray(v)?v.filter(x=>!media(x)):media(v)?undefined:v,2)+'\n'
  const href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=href;a.download='RG-renderer-measurements.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(href),3000)
}
function renderArticle(){
  if(data.control)return
  activeCharts.length=0
  $('finding').textContent=series.finding
  $('abstract').textContent=series.abstract
  $('recommend').innerHTML=data.recommend.map(([k,v])=>'<div><strong>'+html(k)+'</strong>'+para(v)+'</div>').join('')
  for(const node of document.querySelectorAll('.context'))node.textContent=series.name+'  /  '+series.width+' × '+series.height
  timing()
  quality()
  priceMatch()
  surfaceComparison()
  research()
  method()
  contents()
}
init()
