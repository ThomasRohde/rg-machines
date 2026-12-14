// Extend a complete delivery only. The first verified image and process
// overhead occur once. Extra frames use the measured steady interval.
let requestedSeconds=30
function planCost(){
  const root=$('forecast')
  root.hidden=!series.whole
  root.replaceChildren()
  if(root.hidden)return
  const runs=series.runs
  root.innerHTML=h3('Estimate another film')+
    '<div class="durationPick"><label for="filmDuration">Running time</label>'+
    '<input type="range" min="5" max="120" id="filmDuration">'+
    '<output for="filmDuration" id="budgetRead"></output>'+
    '<div class="choices">'+[5,30,60].map(s=>'<button data-duration="'+s+'">'+s+' s</button>').join('')+
    '</div></div><div class="table" id="budgetTable"></div>'+
    note('This assumes similar shots at '+series.resolution+' and '+series.rate+' fps. It charges setup and the first verified frame once, then extends the remaining render time and both encodes at the observed rate. Storage includes the linear EXRs, RGB16 PNGs and two movies. Allow extra space for scratch files. A busier room, different compression or changes in GPU clocks can change the result.')
  const input=$('filmDuration')
  const buttons=root.querySelectorAll('button')
  function choose(s){
    input.value=String(s)
    requestedSeconds=s
    const frames=s*series.rate
    input.setAttribute('aria-valuetext',s+' seconds, '+frames+' frames')
    for(const button of buttons)button.setAttribute('aria-pressed',String(+button.dataset.duration===s))
    $('budgetRead').textContent=s+' s   /   '+num(frames,0)+' frames'
    const gib=x=>num(x/2**30,2)+' GiB'
    const rows=runs.map((r,i)=>{
      const m=r.duration
      const t=m.first+(frames-1)*m.following+frames*m.encode+m.overhead
      const a=m.pairBytes*frames,b=m.movieBytes*frames
      return [engineName(i),'<b>'+seconds(t)+'</b>',gib(a),gib(b),'<b>'+gib(a+b)+'</b>']
    })
    const fields=['Renderer','Delivery time','Frame pairs','MP4 + ProRes','Total storage']
    makeTable('budgetTable',fields,rows)
    for(const row of $('budgetTable').querySelectorAll('tbody tr')){
      for(const td of row.cells)td.dataset.field=fields[td.cellIndex]
    }
  }
  input.oninput=()=>choose(input.valueAsNumber)
  for(const button of buttons)button.onclick=()=>choose(+button.dataset.duration)
  choose(requestedSeconds)
}
