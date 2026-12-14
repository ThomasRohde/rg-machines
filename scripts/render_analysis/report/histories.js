// The same frame can intersect several masks. Compare equal selections
// across variants, or inspect one pair without summing overlapping areas.
const historyChoice={index:-1,key:''}
function historyStudy(sets){
  const names={
    glass:'Glass interior',blurGlass:'Glass at edge',metal:'Metal interior',
    blurMetal:'Metal at edge',blurOther:'Other mixed',hiddenBoth:'Hidden on both sides',
    bodies:'Other bodies',scenery:'Fixed surfaces',
  }
  const fields=Object.keys(names).filter(k=>sets.some(s=>s.summary[k]))
  if(historyChoice.index<0)historyChoice.index=sets.length-1
  const host=$('trials')
  host.insertAdjacentHTML('beforeend',
    '<section id="reuseStudy">'+h3('Where did the GPU use its neighbours?')+
    para('Each pair uses the same ray transport, sampling and spatial filter. A separate CPU pass checks which surfaces the camera can see. Choose an area to compare its results across tests.')+
    '<div class="trialPick"><label>Temporal filter test<select id="reusePair">'+
    sets.map((s,i)=>'<option value="'+i+'">'+html(s.title)+'</option>').join('')+
    '</select></label><label>Compare one area<select id="reuseArea"><option value="">All areas in this pair</option>'+
    fields.map(k=>'<option value="'+k+'">'+names[k]+'</option>').join('')+
    '</select></label></div><p class="trialRead" id="reuseRead" role="status"></p>'+
    '<div class="table" id="reuseGrid" tabindex="0" role="region" aria-label="Independent temporal audit"></div>'+
    note('Changed counts include any difference in the original RGB16 frames. The bars show the fraction with a change above 1/255 in any channel. Peak and mean absolute RGB error use a 0–255 scale. Both errors use the same Cycles exposures. Peak frame is the first frame with the largest change.')+
    note('Centre-ray masks exclude a two-pixel boundary. The two edge rows count untrimmed pixels where a shutter or lens ray saw glass or metal and the centre ray missed that material. Other mixed covers a change in surface or a depth break without metal or glass. Hidden on both sides means the surface was occluded, outside the image or at incompatible depth in both adjacent frames. It overlaps the other areas.')+
    '</section>')
  const mode=$('reusePair'),area=$('reuseArea')
  function draw(){
    const pair=sets[historyChoice.index],key=historyChoice.key
    mode.value=String(historyChoice.index)
    area.value=key
    const entries=key?sets.filter(s=>s.summary[key]).map(s=>[s,key]):fields.filter(k=>pair.summary[k]).map(k=>[pair,k])
    const rows=entries.map(([set,k])=>{
      const r=set.summary[k],fraction=r.overOne/r.pixels
      const peak=r.peak?set.rows.find(v=>v.regions[k]?.peak===r.peak).index:null
      const bar='<div class="share"><span aria-hidden="true"><i style="width:'+(100*fraction)+'%"></i></span>'+
        (fraction>0&&fraction<.00005?'&lt;0.01%':num(100*fraction,2)+'%')+'</div>'
      return [html(key?set.title:names[k]),num(r.pixels,0),num(r.changed,0),bar,
        num(255*r.peak,2),peak==null?'—':'F'+peak,num(255*r.baseError,3),num(255*r.filteredError,3)]
    })
    makeTable('reuseGrid',[key?'Filter test':'Area','Pixel samples','Changed','Over 1 code','Peak','Frame','MAE before','MAE after'],rows)
    if(key){
      const samples=[...new Set(entries.map(([s])=>s.rows.length))].sort((a,b)=>a-b)
      $('reuseRead').textContent=names[key]+' · '+(entries.length===1?'One test covering '+samples[0]+' frames.':
        entries.length+' tests covering '+samples.join(' or ')+' frames each. Compare rows with matching resolutions and sample counts.')
    }else{
      const used=pair.rows.reduce((sum,r)=>sum+r.coverage,0)/pair.rows.length
      $('reuseRead').textContent=pair.rows.length+' exposures. The filter accepted a neighbour for '+
        percent(used)+' of pixels on average. A match can leave the display value unchanged.'
    }
  }
  mode.onchange=()=>{historyChoice.index=Number(mode.value);historyChoice.key='';draw()}
  area.onchange=()=>{historyChoice.key=area.value;draw()}
  draw()
}
