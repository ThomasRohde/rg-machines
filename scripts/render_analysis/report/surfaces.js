// The matte depicts one real source frame. Its statistics cover every eligible
// interior in the selected stills, before any resizing or review compression.
function surfaceComparison(){
  const data=series.surfaces
  $('surfacePanel').hidden=!data
  const area=$('surfaceArea')
  area.replaceChildren()
  if(!data)return
  for(const id of ['surfaceView','surfaceMask']){
    const image=new Image()
    image.id=id
    area.append(image)
  }
  const materials=data.rows
  const titles={Miss:'Background',End:'End grain',BrassRim:'Brass trim',Glass:'Glass marble',
    Ivory:'Ivory lacquer',Pip:'Pips',Red:'Red lacquer',Aqua:'Aqua inlay',Cobalt:'Cobalt inlay'}
  const name=v=>titles[v.name]||v.name
  const selector=$('surfaceSelect')
  const signed=x=>(x>0?'+':'')+num(x,2)
  const base=data.high?0:1
  const captions=data.high?'512-sample Cycles reference':'ordinary Cycles render'
  const detail=s=>s.refHighPass>1e-10?num(s.testHighPass/s.refHighPass,2)+'×':'—'
  $('surfaceSummary').textContent='Each row measures visible interiors against the '+captions+
    ' at frames '+data.frames.join(', ')+'. The outline shows the frame with the most measured pixels of this finish.'
  selector.replaceChildren(...materials.map((m,i)=>new Option(name(m),i)))
  function display(index){
    const row=materials[index], summary=row.stats[0]
    $('surfaceView').src=data.images[row.focus]
    $('surfaceMask').src=row.mask
    $('surfaceView').alt='Reference at frame '+row.focus
    $('surfaceMask').alt='Measured '+name(row)+' interiors'
    $('surfaceCaption').textContent='Frame '+row.focus+' · '+name(row)
    $('surfaceExtent').textContent=num(summary.pixels,0)+' pixels over '+summary.frames.length+
        (summary.frames.length===1?' still':' stills')+' · '+num(100*summary.share,3)+'% of the entire sample'
    $('surfaceFocus').onclick=()=>goToFrame(row.focus,true)
    makeTable('surfaceTable',['Renderer','Error ↓','Bias','Detail','Correlation ↑'],row.stats.map((s,i)=>[
      engineName(i+base),num(255*s.lumaMAE,2),signed(255*s.lumaBias),detail(s),num(s.highPassCorrelation,3)
    ]))
    $('surfaceDetail').textContent='Mean absolute luma error and signed bias use 8-bit display units. A positive bias means brighter. Detail compares edge energy with the reference. Correlation checks where those edges occur. Noise can increase energy.'
  }
  selector.onchange=()=>display(+selector.value)
  const glass=materials.findIndex(m=>m.name==='Glass')
  selector.value=String(Math.max(0,glass))
  display(+selector.value)
  $('surfaceMetrics').innerHTML=note('Each surface mask comes from a 960 × 540 pinhole view. A two-pixel erosion excludes boundary regions. Defocus, glass, motion and silhouettes limit the accuracy of this attribution. Values are pixel-weighted across the selected frames. The colour columns give signed RGB differences in 8-bit display units. Linear Y is the ratio of mean scene-linear luminance.')+
    labels.slice(base).map((label,i)=>'<h4>'+html(label)+'</h4><div class="table">'+
      table(['Finish','Area','Error ↓','Bias R','Bias G','Bias B','Linear Y','Detail','Correlation ↑'],materials.map(row=>{
        const s=row.stats[i]
        return [html(name(row)),num(s.share*100,3)+'%',num(s.lumaMAE*255,2),...s.biasRGB.map(value=>signed(value*255)),
          s.referenceLinearY>1e-6?num(s.testLinearY/s.referenceLinearY,3):'—',detail(s),num(s.highPassCorrelation,3)]
      }))+'</div>').join('')
}
