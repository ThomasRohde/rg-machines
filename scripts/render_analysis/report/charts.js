// Render to a high-DPI canvas. Tables underneath expose the underlying values.
const activeCharts=[]
function plotShell(id,name,keys){
  const el=$(id)
  const box=document.createElement('div')
  box.className='plot'
  const head=document.createElement('div')
  head.className='plotHeader'
  head.innerHTML='<strong>'+html(name)+'</strong><div class="legend">'+keys.map(k=>
    '<span>'+swatch(k)+html(labels[k])+'</span>').join('')+'</div>'
  const canvas=document.createElement('canvas'),out=document.createElement('div')
  out.className='plotoutput'
  box.append(head,canvas,out)
  el.replaceChildren(box)
  return [canvas,out]
}
function axes(c,xmax,ymax,xTitle,yTitle){
  const rect=c.getBoundingClientRect(),s=Math.max(1,window.devicePixelRatio)
  const w=Math.round(rect.width),h=Math.round(rect.height)
  c.width=w*s;c.height=h*s
  const p=c.getContext('2d')
  p.scale(s,s)
  const small=w<560
  const x0=small?38:55,y0=20,x1=w-(small?14:22),y1=h-30
  const X=x=>x0+(x1-x0)*x/xmax
  const Y=y=>y1-(y1-y0)*y/ymax
  p.lineWidth=1;p.font='12px Segoe UI, sans-serif'
  p.fillStyle='#455f65'
  p.textAlign='right'
  for(let i=0;i<=4;i++){
    const v=ymax*i/4, y=Y(v)
    p.strokeStyle='#dce6e8'
    p.beginPath();p.moveTo(x0,y);p.lineTo(x1,y);p.stroke()
    p.fillText(Number(v.toPrecision(3)).toString(),x0-7,y+4)
  }
  p.textAlign='left'
  p.fillText(yTitle,x0,12)
  p.textAlign='right'
  p.fillText(xTitle,x1,12)
  return {p,X,Y,x0,x1,y0,y1,small}
}
function tone(k){
  return getComputedStyle(document.querySelector('.paper')).getPropertyValue('--'+tones[k]).trim()
}
const upperLimit=x=>{const base=10**Math.floor(Math.log10(Math.max(x,1e-8)))
  return Math.ceil(x*2.15/base)*base/2}
function exposureNote(row){
  const frames=list=>list.map(i=>'F'+i).join(', ')
  const newWork=row.generated.length?'traced '+frames(row.generated):'all inputs ready'
  return 'Native exposures for F'+row.index+'  ·  used '+frames(row.needed)+'  ·  '+newWork+
    '  ·  neighbour accepted on '+row.coverage.map(v=>num(v*100,1)+'%').join(' / ')+' of pixels (Cinematic / Production)'
}
function timePlot(id,name,units,lines,precision){
  const keys=lines.map(l=>l.k)
  const [canvas,out]=plotShell(id,name,keys)
  const frames=series.frames
  const highest=upperLimit(Math.max(.0001,...lines.flatMap(l=>l.values.filter(Number.isFinite))))
  let selected=pos
  canvas.tabIndex=0
  canvas.setAttribute('role','slider')
  canvas.setAttribute('aria-label',name+'. Left and right arrows to inspect, Enter to view a frame.')
  canvas.setAttribute('aria-valuemin','0')
  canvas.setAttribute('aria-valuemax',String(frames.length-1))
  let point
  function paint(){
    const n=frames.length-1
    const {p,X,Y,x0,x1,y0,y1,small}=axes(canvas,Math.max(1,n),highest,'Source frame',units)
    point=x=>Math.max(0,Math.min(n,Math.round((x-x0)/(x1-x0)*n)))
    p.textAlign='center'
    const step=Math.max(1,Math.ceil(n/(small?4:10)))
    for(let i=0;i<=n;i+=step){
      if(n-i<step*.7&&i!==n)continue
      p.fillText(String(frames[i]),X(i),y1+20)
    }
    if(n%step)p.fillText(String(frames[n]),x1,y1+20)
    for(const shot of series.shots.slice(1)){
      const x=X(shot.pos-.5)
      p.beginPath();p.setLineDash([3,5]);p.strokeStyle='#94aaad'
      p.moveTo(x,y0);p.lineTo(x,y1);p.stroke();p.setLineDash([])
    }
    for(const line of lines){
      p.beginPath();p.strokeStyle=tone(line.k);p.lineWidth=2;p.lineJoin='round'
      let connected=false
      for(const [i,y] of line.values.entries()){
        if(!Number.isFinite(y)){connected=false;continue}
        if(!connected || frames[i]!==frames[i-1]+1)p.moveTo(X(i),Y(y))
        else p.lineTo(X(i),Y(y))
        connected=true
      }
      p.stroke()
    }
    p.beginPath();p.strokeStyle='#395963';p.lineWidth=1;p.moveTo(X(selected),y0);p.lineTo(X(selected),y1);p.stroke()
    for(const line of lines){
      const y=line.values[selected]
      if(Number.isFinite(y)){
        p.beginPath();p.fillStyle=tone(line.k);p.arc(X(selected),Y(y),4,0,Math.PI*2);p.fill()
      }
    }
    const label='F'+frames[selected]+'  /  '+shotAt(selected).name+'   ·   '+
      lines.map(l=>labels[l.k]+' '+num(l.values[selected],precision)).join('   ·   ')
    canvas.setAttribute('aria-valuenow',String(selected))
    const row=id==='framePlot'&&series.windows?.rows[selected]
    const note=row?exposureNote(row):''
    canvas.setAttribute('aria-valuetext',note?label+'. '+note:label)
    out.textContent=label
    if(note){
      const detail=document.createElement('div')
      detail.className='exposureNote'
      detail.textContent=note
      out.append(detail)
    }
  }
  const jump=()=>goToFrame(frames[selected],true)
  canvas.onpointermove=e=>{if(e.pointerType!=='touch'){selected=point(e.offsetX);paint()}}
  canvas.onclick=e=>{selected=point(e.offsetX);paint();jump()}
  canvas.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();jump()}
    if(e.key==='Home'||e.key==='End'){
      e.stopPropagation();e.preventDefault();selected=e.key==='Home'?0:frames.length-1
      paint()
    }
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.stopPropagation();e.preventDefault()
      selected=Math.min(frames.length-1,Math.max(0,selected+(e.key==='ArrowRight'?1:-1)))
      paint()
    }
  }
  activeCharts.push(paint)
  paint()
  return ()=>{
    const index=activeCharts.indexOf(paint)
    if(index>=0)activeCharts.splice(index,1)
  }
}
function tradePlot(id,points){
  const keys=[...new Set(points.map(x=>x.engine))].sort()
  const [canvas,out]=plotShell(id,'Time and perceptual error',keys)
  let pick=0,coords=[]
  canvas.tabIndex=0
  canvas.setAttribute('role','slider')
  canvas.setAttribute('aria-label','Inspect a test with the left and right arrow keys')
  canvas.setAttribute('aria-valuemin','0')
  canvas.setAttribute('aria-valuemax',String(points.length-1))
  function paint(){
    const xmax=upperLimit(Math.max(...points.map(x=>x.seconds)))
    const ymax=upperLimit(Math.max(...points.map(x=>x.error)))
    const {p,X,Y,y1,small}=axes(canvas,xmax,ymax,'Seconds per frame','FLIP ↓')
    p.textAlign='center'
    const intervals=small?4:8
    for(let i=0;i<=intervals;i++){
      const v=xmax*i/intervals
      p.fillText(String(Number(v.toPrecision(3))),X(v),y1+20)
    }
    coords=points.map(t=>[X(t.seconds),Y(t.error)])
    for(const k of keys){
      const ordered=points.filter(t=>t.engine===k).sort((a,b)=>a.seconds-b.seconds)
      p.beginPath();p.strokeStyle=tone(k);p.lineWidth=1.5
      for(const [j,t] of ordered.entries())p[j?'lineTo':'moveTo'](X(t.seconds),Y(t.error))
      p.stroke()
    }
    for(const [i,t] of points.entries()){
      const [x,y]=coords[i]
      p.beginPath();p.fillStyle=tone(t.engine);p.arc(x,y,i===pick?6:4,0,Math.PI*2)
      p.fill();p.lineWidth=1;p.strokeStyle='white';p.stroke()
    }
    const t=points[pick]
    out.textContent=labels[t.engine]+'  /  '+t.label+'  /  '+num(t.seconds,2)+' s per frame  /  FLIP '+num(t.error,4)
    canvas.setAttribute('aria-valuenow',String(pick))
    canvas.setAttribute('aria-valuetext',out.textContent)
  }
  canvas.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.stopPropagation()
      e.preventDefault()
      pick=Math.max(0,Math.min(points.length-1,pick+(e.key==='ArrowRight'?1:-1)))
      paint()
    }
  }
  canvas.onpointermove=canvas.onclick=e=>{
    const distance=([x,y])=>Math.hypot(x-e.offsetX,y-e.offsetY)
    pick=coords.reduce((best,p,i)=>distance(p)<distance(coords[best])?i:best,0)
    paint()
  }
  activeCharts.push(paint)
  paint()
}
let resizing
window.addEventListener('resize',()=>{
  cancelAnimationFrame(resizing)
  resizing=requestAnimationFrame(()=>{for(const redraw of activeCharts)redraw()})
})
