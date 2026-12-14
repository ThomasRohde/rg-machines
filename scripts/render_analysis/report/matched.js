// A separately timed change to Cycles. A close mean on the four fitting
// frames is a reason to compare the motion, never a visual-equivalence test.
let matchTimer
function stopMatch(){
  clearInterval(matchTimer)
  matchTimer=undefined
  if($('matchPlay')){
    $('matchPlay').textContent='Loop at ¼ speed'
    press($('matchPlay'),false)
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMatch()})
function capChart(doc){
  const grid=doc.candidates.toSorted((a,b)=>a.cap-b.cap)
  const [canvas,out]=plotShell('fitChart','Cycles sample cap and perceptual error',[0,1,2])
  const limits=doc.modes
  let pick=grid.findIndex(x=>x.cap===limits[0].selected),coords=[]
  const describe=t=>'Cycles · '+t.cap+' samples   /   '+num(t.mean,2)+' s per frame   /   FLIP '+num(t.flip,5)+'   /   SSIM '+num(t.ssim,5)
  canvas.tabIndex=0
  canvas.setAttribute('role','slider')
  canvas.setAttribute('aria-label','Cycles sample cap. Use left and right arrows to inspect each rendering.')
  canvas.setAttribute('aria-valuemin','0')
  canvas.setAttribute('aria-valuemax',String(grid.length-1))
  function paint(){
    const xmax=upperLimit(Math.max(...grid.map(t=>t.mean)))
    const ymax=upperLimit(Math.max(...grid.map(t=>t.flip),...limits.map(q=>q.flip)))
    const {p,X,Y,x0,x1,y1,small}=axes(canvas,xmax,ymax,'Seconds per frame','FLIP ↓')
    p.textAlign='center'
    const steps=small?4:8
    for(let i=0;i<=steps;i++){
      const v=xmax*i/steps
      p.fillText(String(Number(v.toPrecision(3))),X(v),y1+20)
    }
    const marks=[]
    for(const [j,test] of limits.entries()){
      const y=Y(test.flip)
      p.beginPath()
      p.strokeStyle=tone(j+1)
      p.lineWidth=1.6
      p.setLineDash([6,4])
      p.moveTo(x0,y)
      p.lineTo(x1,y)
      p.stroke()
      marks.push(test.selected)
    }
    p.setLineDash([])
    coords=grid.map(t=>[X(t.mean),Y(t.flip)])
    p.strokeStyle=tone(0)
    p.lineWidth=1.8
    p.beginPath()
    coords.forEach(([x,y],i)=>p[i?'lineTo':'moveTo'](x,y))
    p.stroke()
    for(const [i,t] of grid.entries()){
      const [x,y]=coords[i]
      const selected=marks.indexOf(t.cap)
      p.beginPath()
      p.fillStyle=tone(0)
      p.arc(x,y,i===pick?6:4,0,Math.PI*2)
      p.fill()
      p.lineWidth=selected<0?1:2.5
      p.strokeStyle=selected<0?'white':tone(selected+1)
      p.stroke()
      if(i===pick){
        p.fillStyle='#153038'
        p.font='bold 14px Segoe UI, sans-serif'
        p.fillText(String(t.cap),x,y<32?y+24:y-13)
      }
    }
    out.textContent=describe(grid[pick])
    canvas.setAttribute('aria-valuenow',String(pick))
    canvas.setAttribute('aria-valuetext',out.textContent)
  }
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    e.stopPropagation()
    const delta=e.key==='ArrowRight'?1:-1
    pick=e.key==='Home'?0:e.key==='End'?grid.length-1:Math.max(0,Math.min(grid.length-1,pick+delta))
    paint()
  }
  canvas.onpointermove=canvas.onclick=e=>{
    const distance=([x,y])=>Math.hypot(x-e.offsetX,y-e.offsetY)
    pick=coords.reduce((best,p,i)=>distance(p)<distance(coords[best])?i:best,0)
    paint()
  }
  activeCharts.push(paint)
  paint()
}
function fittedMotion(track){
  const n=track.side, titles=['Raw reference',...track.names]
  const meanOf=a=>a.reduce((s,v)=>s+v,0)/a.length
  $('matchedMotion').innerHTML=h3('What changes between frames?')+
    para('These 4K crops follow six parts of Breakfast Bell. The raw reference averages separate high-sample exposures without denoising. Select a detail to compare the same 96 × 96 pixels across the films.')+
    '<div class="choices" id="motionTests"><button id="motionVote">Blind test with the original films</button>'+
    '<button id="fittedVote">Blind test with the fitted sample caps</button></div>'+
    '<div class="choices" id="matchMenu" aria-label="Reference sample"></div>'+
    '<div id="matchTiles">'+titles.map(title=>'<figure><canvas width="'+n+'" height="'+n+
      '" aria-label="'+html(title)+'"></canvas><figcaption>'+html(title)+'</figcaption><span></span></figure>').join('')+'</div>'+
    '<div id="matchBar"><button id="matchPlay" aria-pressed="false">Loop at ¼ speed</button>'+
    '<input type="range" id="matchFrame" aria-label="Cropped film frame" min="0"><output id="matchAt"></output></div>'+
    note('Errors are mean absolute RGB differences in display levels out of 255. Change measures the error in the difference between adjacent images. Both use a common AgX transform on the linear images. The measurements omit frames 14, 41, 50 and 56 and any step touching them. The viewer includes these frames for continuity.')+
    '<div id="matchScores" class="table"></div>'+
    note('The pooled columns cover '+track.windows+' windows and '+track.steps+' steps. Each window counts once. These observations test other times in the same film and can still be correlated with the fitting views.')
  $('motionVote').onclick=()=>ballot.begin('motion')
  $('fittedVote').onclick=()=>ballot.begin('fitted')
  const input=$('matchFrame'),play=$('matchPlay'),tiles=[...$('matchTiles').children]
  let image,view,frame
  function move(i){
    if(!image?.naturalWidth)return
    frame=i
    input.value=String(i)
    const f=view.frames[i]
    input.setAttribute('aria-valuetext','Frame '+f)
    $('matchAt').textContent='Frame '+f+' · '+(view.kept.includes(f)?'scored':'fit only')
    for(const [j,box] of tiles.entries()){
      const target=box.querySelector('canvas').getContext('2d',{alpha:false})
      target.drawImage(image,n*i,n*j,n,n,0,0,n,n)
    }
  }
  function show(index){
    stopMatch()
    view=track.views[index]
    frame=0
    input.disabled=play.disabled=true
    input.value=0
    input.max=view.frames.length-1
    $('matchAt').textContent='Loading detail'
    image=new Image()
    const current=image
    image.onload=()=>{
      if(image!==current)return
      if(image.width!==view.frames.length*n||image.height!==tiles.length*n){
        $('matchAt').textContent='Invalid detail size'
        return
      }
      input.disabled=play.disabled=false
      move(0)
    }
    image.onerror=()=>{if(current===image)$('matchAt').textContent='Could not load detail'}
    image.src=view.image
    for(const [i,box] of tiles.entries()){
      box.querySelector('span').textContent=i===0?num(view.samples,0)+' samples':
        num(meanOf(view.rows[i-1].error),2)+' error'
    }
    makeTable('matchScores',['Source','Detail error','Detail change','Pooled error','Pooled change'],
      track.pooled.map((r,j)=>[html(r.name),num(meanOf(view.rows[j].error),3),num(meanOf(view.rows[j].change),3),
        num(r.error,3),num(r.change,3)]))
  }
  input.oninput=()=>{stopMatch();move(+input.value)}
  play.onclick=()=>{
    if(matchTimer!==undefined){stopMatch();return}
    video.pause()
    stopTracking()
    press(play,true)
    play.textContent='Pause detail'
    matchTimer=setInterval(()=>move((frame+1)%view.frames.length),1000/6)
  }
  choices('matchMenu',track.views.map(s=>s.title),0,show)
  show(0)
}
function fitSensitivity(sensitivity){
  if(!sensitivity?.length)return ''
  const entries=[['flip','FLIP'],['psnr','PSNR'],['ssim','SSIM'],['msSsim','MS-SSIM'],
    ['deltaE76','ΔE'],['edgeF1','Edge F1'],['relativeYMAE','Y error']]
  return '<details id="fitSensitivity"><summary>How much does the chosen cap depend on the test?</summary>'+
    para('The main comparison uses the nearest mean FLIP across all four shots. These checks use the same calibration images and leave the timed films unchanged.')+
    '<div class="table">'+table(['Renderer',...entries.map(p=>p[1])],
      sensitivity.map((r,i)=>[engineName(i+1),...entries.map(([key])=>{
        const option=r.options[key]
        return String(option.cap)+(option.spanned?'':' *')
      })]))+'</div>'+
    note('Closest Cycles sample caps if each metric were used alone. An asterisk means the native score falls outside the measured Cycles range. Only the FLIP choices produced additional films.')+
    h3('Leave one shot out')+
    para('Pick the closest mean FLIP on the other three views, then compare the omitted one. A positive gap means Cycles has the higher error on that view. With only four views the range describes sensitivity to this film.')+
    '<div class="table">'+table(['Renderer','Omitted','Cap','Fit gap |Δ|','Native FLIP','Cycles FLIP','Gap on omitted view'],
      sensitivity.flatMap((r,i)=>r.omitted.map(v=>[engineName(i+1),'F'+v.frame,v.cap,
        num(v.train,5),num(v.native,5),num(v.cycles,5),num(v.cycles-v.native,5)])))+
    '</div></details>'
}

function checkViews(test,canOpen){
  const block=test.checks
  if(!block)return ''
  const {jobs,frames}=block
  const trials=test.film.jobs
  const title=k=>k<3?labels[k]:'Cycles · '+trials[k].cap
  const open=f=>canOpen?'<button data-check="'+f+'" title="Open the 512-sample reference and selected native mode">F'+f+'</button>':'F'+f
  const details=block.pairs.map(row=>labels[row.native]+' had lower FLIP on '+row.lower+
    ' of '+frames.length+' views compared with Cycles at a cap of '+trials[row.cycles].cap+'.')
  const quarters=frames.map((f,i)=>[open(f),...jobs.map(line=>num(line.metrics.perFrame[i],5))])
  return '<div id="viewChecks">'+h3('Do the selected settings hold up on other frames?')+
    para('Two extra 512-sample references per shot show the view one quarter and three quarters through the shot. These eight frames played no part in choosing a Cycles cap. '+details.join(' '))+
    '<div class="table" id="checkMeans">'+table(['Renderer','Cap','Fit FLIP','Check FLIP','By duration','SSIM','Patch LPIPS','Edge F1','Y error'],
      jobs.map((line,i)=>[engineName(i>2?0:i),trials[i].cap,num(trials[i].quality.flip,5),num(line.flip.uniform,5),
        num(line.flip.byDuration,5),num(line.metrics.ssim,5),num(line.neural.mean,5),num(line.metrics.edgeF1,4),percent(line.metrics.relativeYMAE)]))+'</div>'+
    note('Check FLIP gives each shot equal weight. By duration weights its two-frame mean by the shot length ('+
      block.counts.join(', ')+' frames). This approximates the whole film. The other check metrics give equal weight to all eight views. Similar scores can conceal different defects. Both sets of references use the regular Cycles seed and denoising.')+
    '<details id="checkFrames"><summary>FLIP for all eight checks</summary>'+
    (canOpen?para('Select a frame to compare its full-size reference with the native mode. Both menus also offer the additional Cycles settings. The originals require the local benchmark folders.'):'')+
    '<div class="table">'+table(['Frame',...jobs.map((_,i)=>title(i))],quarters)+'</div></details></div>'
}

function speedLimits(test){
  if(!test.limits)return ''
  const original=data.films.find(f=>f.id==='bell4k')
  const rows=[1,2].map(mode=>({
    mode, label:labels[mode], timing:original.runs[mode], film:{means:original.quality[mode-1].mean},
    check:test.checks.jobs[mode].metrics
  }))
  const all=[...rows,...test.limits]
  const row=({mode,label,timing:t,film,check,audit})=>{
    const clips=audit?.runs[0].files.map(file=>'<a href="'+html(file.url)+'" target="_blank" rel="noopener">'+
      (file.name.endsWith('mp4')?'MP4':'ProRes')+' ↗</a>').join(' · ')
    const goal=mode===1?10:1
    return [html(label),t.settings.samples,html(t.settings.denoiser),num(t.mean,3),num(t.p95,2),seconds(t.delivery),
      num(check.flip,5),num(film.means.flip,5),num(film.means.warpedMAE,5),t.mean<goal?'Yes':'No',clips||'Main comparison']
  }
  return '<div id="limitStudy">'+h3('What would it cost to go faster?')+
    para('The stretch goals are under 10 seconds per frame for Cinematic and under 1 second for Production. Three additional films use the same release build, camera, workshop and 120-frame sequence. Only the sample cap and the indicated denoiser change. Both Production trials use a single path at ordinary pixels, two at boundaries and up to four at glass or mixed metal. The separate reflected sunlight pass stays on.')+
    '<div class="table" id="limitResults">'+table(['Setting','Cap','Filter','Mean s','p95 s','Delivery',
        'Check FLIP','Film FLIP','Motion','Below goal','Films'],all.map(row))+'</div>'+
    note('The target applies to the mean interval including output. Delivery also pays for startup and both encodes. Check FLIP uses the eight extra 512-sample frames. Film FLIP compares all 120 images with the original 96-sample Cycles film. Motion compares changes in brightness after aligning 116 within-shot pairs. Smaller errors are better.')+
    note('These time targets say nothing about image quality. Use the moving crops below to judge the result. For a full-resolution comparison on this computer, choose Breakfast Bell at 4K and use Compare original PNGs.')+'</div>'
}

function priceMatch(){
  stopMatch()
  const size=series.width===3840?'4k':'hd'
  const test=data.matches?.[size]
  $('alternatives').hidden=!test
  if(!test)return
  const {selection,film,room,motion}=test
  const rows=film.jobs.map((line,i)=>{
    const q=line.quality, cost=line.timing
    const files=line.audit?.runs[0].files
    const links=files?.map(f=>'<a target="_blank" rel="noopener" href="'+html(f.url)+'">'+
      (f.name.endsWith('mp4')?'MP4':'ProRes')+' ↗</a>').join(' · ')
    return [engineName(i>2?0:i),line.cap,seconds(cost.delivery),num(cost.mean,3),num(q.flip,5),
      num(room.jobs[i].quality.flip,5),num(q.ssim,5),num(q.deltaE76,3),links||'Main comparison']
  })
  $('fitted').textContent='Breakfast Bell · '+(size==='4k'?'4K':'1080p')+' · 120 frames'
  $('matchText').innerHTML=para('Reducing the sample cap also makes Cycles faster. For each native mode, we chose the closest of 15 Cycles settings by mean FLIP on four frames of Breakfast Bell. Each selected setting then rendered a complete new film with sound and both encodes.')+
    '<div class="matchResults">'+film.pairs.map((pair,j)=>{
      const t=selection.modes[j]
      const alt=film.jobs[pair.cycles],native=film.jobs[pair.native]
      const s=selection.candidates.find(c=>c.cap===t.selected)
      return '<div><h4>'+engineName(pair.native)+'</h4><strong>'+num(pair.speedup,2)+'×</strong>'+
        '<span>Cycles at '+t.selected+' samples / native delivery time</span>'+
        para('Cycles took '+seconds(alt.timing.delivery)+' and '+labels[pair.native]+' took '+seconds(native.timing.delivery)+
          '. The four fitting views averaged '+num(s.flip,5)+' FLIP in Cycles and '+num(t.flip,5)+' in the native render.')+'</div>'
    }).join('')+'</div>'+
    '<div class="table" id="matchFilms">'+table(['Renderer','Cap','Delivery','Mean s','Bell FLIP ↓','Room FLIP ↓','Bell SSIM ↑','Bell ΔE ↓','Additional films'],rows)+'</div>'+
    note('All times in this table cover the full five-second Breakfast Bell film. Delivery includes startup and encoding. Mean seconds per frame excludes both. Each Bell score uses frames 14, 41, 50 and 56 of the actual film. The Room score uses the same cap on '+room.frames.length+' views of Across the Room without retuning. All references use a 512-sample Cycles cap.')+
    note('A match on one metric can hide differences in colour, reflections and texture. The reference renderer and its noise pattern can favour Cycles. These are single film deliveries. Repeated timings in this study use the original settings.')+
    '<div id="fitChart"></div>'+
    note('Each dot is a fresh Cycles run on the four fitting frames. Time on this plot covers frames alone. Dashed lines mark the native FLIP targets at this resolution. Use the pointer or the arrow keys to inspect the tested caps.')+
    fitSensitivity(test.sensitivity)+
    checkViews(test,series.id==='bell'+size)+
    '<details id="matchGrid"><summary>All 15 Cycles caps and individual fitting errors</summary><div class="table">'+
    table(['Cap','Mean s','FLIP ↓',...selection.frames.map(i=>'F'+i),'SSIM ↑','Edge F1 ↑','Y error ↓'],
      selection.candidates.toSorted((a,b)=>a.cap-b.cap).map(c=>[c.cap,num(c.mean,3),num(c.flip,5),
        ...c.perFrame.map(v=>num(v,5)),num(c.ssim,5),num(c.edgeF1,4),percent(c.relativeYMAE)]))+'</div></details>'+speedLimits(test)
  for(const item of document.querySelectorAll('#checkFrames button[data-check]')){
    item.onclick=()=>{
      goToFrame(+item.dataset.check)
      inspectOriginals([3,compare])
    }
  }
  capChart(selection)
  $('matchedMotion').replaceChildren()
  if(motion)fittedMotion(motion)
}
