// Worker traces share a vertical scale. Horizontal positions represent a
// fraction of each worker's lifetime, independent of frame order and duration.
function boardTraces(runs){
  const seriesData=runs.map(r=>r.board)
  const fields=[
    ['watts','Power','W',1],['clock','SM clock','MHz',0],['temperature','Temperature','°C',0],
    ['memory','Memory','MiB',0],['utilization','GPU activity','%',0],
  ]
  if(!seriesData.some(b=>b.readings.length))return
  $('board').innerHTML='<div class="choices" id="boardMenu" aria-label="Adapter reading"></div>'+
    '<div id="boardTraces"></div><label class="boardCursor"><span id="boardTime"></span>'+
    '<input aria-label="Fraction of worker time" type="range" min="0" max="1000" value="500" id="boardPosition"></label>'+
    note('Traces share a vertical scale and run from start to finish of each worker. The cursor samples the same percentage of elapsed time. The workers ran one after another. The adapter can serve other applications at the same time.')
  const slider=$('boardPosition')
  const rows=$('boardTraces')
  function choose(field){
    const [key,,unit,decimals]=fields[field]
    const lines=seriesData.map((b,k)=>{
      const col=b.columns.indexOf(key)
      const points=b.readings.filter(v=>Number.isFinite(v[col])).map(v=>[v[0]/b.energy.seconds,v[col],v[0]])
      return {k,points,duration:b.energy.seconds}
    })
    let top=1
    for(const {points} of lines) for(const [,value] of points)top=Math.max(top,value)
    top=['utilization','temperature'].includes(key)?Math.max(top,100):upperLimit(top)
    rows.replaceChildren()
    for(const {k,points,duration} of lines){
      const graph=document.createElement('div')
      graph.className='powerRow '+tones[k]
      graph.innerHTML='<span>'+engineName(k)+'<small>'+num(duration,1)+' s</small></span>'+
        '<div class="spark"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke"/></svg><i class="sparkCursor"></i>'+
        '<small>'+num(top,0)+' '+unit+'</small><small>0</small></div><output></output>'
      const d=[]
      let last
      for(const [x,y,t] of points){
        d.push((last===undefined||t-last>3?'M':'L')+(1000*x).toFixed(2)+' '+(99-98*y/top).toFixed(2))
        last=t
      }
      graph.querySelector('path').setAttribute('d',d.join(' '))
      rows.append(graph)
    }
    const units=v=>num(v,decimals)+' '+unit
    slider.oninput=()=>{
      const u=Number(slider.value)/1000
      $('boardTime').textContent=num(100*u,1)+'% of worker time'
      slider.setAttribute('aria-valuetext',$('boardTime').textContent)
      for(const {points,duration,k} of lines){
        // Binary search on timestamp, including partly missing counters.
        let lo=0,hi=points.length
        while(lo<hi){
          const m=(lo+hi)>>1
          if(points[m][0]<u)lo=m+1
          else hi=m
        }
        let p=points[lo]
        if(lo>0&&(!p||u-points[lo-1][0]<p[0]-u))p=points[lo-1]
        const row=rows.children[k]
        row.querySelector('i.sparkCursor').style.left=100*u+'%'
        const value=row.querySelector('output')
        value.textContent=p&&Math.abs(p[0]-u)*duration<2?units(p[1]):'—'
      }
    }
    for(const pad of rows.querySelectorAll('.spark')){
      pad.onpointermove=pad.onclick=e=>{
        const r=pad.getBoundingClientRect()
        slider.value=Math.round((e.clientX-r.left)*1000/r.width)
        slider.oninput()
      }
    }
    slider.oninput()
  }
  choices('boardMenu',fields.map(f=>f[1]),0,choose)
  choose(0)
}
