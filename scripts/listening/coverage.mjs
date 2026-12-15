// Offline, human-readable companion to the checked machine-readable matrix.
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import { scenes } from './scenes.mjs'

const source = join(import.meta.dirname, '../../renderer/studio/coverage.json')
const out = join(import.meta.dirname, '../../output/studio')
const { counts:c, materialLibrary, entries } = JSON.parse(readFileSync(source, 'utf8'))
const title = new Map(scenes.map(s=>[s.id,s.title]))
const html = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const list = (items, sep=' · ') => items.map(html).join(sep)
function listen(id) {
  assert(title.has(id) && /^[a-z-]+$/.test(id))
  return '<a href="lab/index.html#'+id+'">'+html(title.get(id))+'</a>'
}
function family(f) {
  const count = f.presets.flatMap(p=>p.finishes).length
  const { spanMm, hz, t60Seconds } = f.nominal
  const lines = [
    ['Construction',f.construction==='finish'?'Selected finish':f.construction],
    ['Resonator',f.resonator+' · '+hz+' Hz at '+spanMm+' mm · '+t60Seconds+' s decay'],
    ['Activation',f.excitation.join(' · ')],
    ['Sustained motion',f.continuous.condition],
    ['Signal',f.action.marker && f.action.marker+' · '+f.action.response],
    ['Recorded inputs',f.recorded.join(' · ')],
    ['Tests',f.validation.join(' · ')],
    ['Limitation',f.limitation],
  ]
  const direct = f.listening.presentIn
  const sample = f.listening.related
  return '<details class="part" id="'+html(f.kind)+'" data-section="'+html(f.category)+'" data-present="'+!!direct.length+'">'+
    '<summary><span><b>'+html(f.name)+'</b><small>'+html(f.category)+' · '+html(f.kind)+'</small></span>'+
    '<span>'+html(f.character)+'</span><span class="numeric">'+count+(count===1?' finish':' combinations')+'</span></summary>'+
    '<section><dl>'+lines.filter(l=>l[1]).map(([k,v])=>'<dt>'+k+'</dt><dd>'+html(v)+'</dd>').join('')+
    '<dt>In the gallery</dt><dd>'+(direct.map(listen).join(' · ')||'No recording of this part in the collection.')+'</dd>'+
    (direct.includes(sample)?'':'<dt>Related model</dt><dd>'+listen(sample)+'</dd>')+
    '</dl><div class="scroll"><table><thead><tr><th>Preset</th><th>Finishes</th><th>Authored settings</th></tr></thead><tbody>'+
    f.presets.map(p=>'<tr><td>'+html(p.label)+'</td><td>'+list(p.finishes)+'</td><td>'+
      list(Object.entries(p.geometry).map(([k,v])=>k+' '+(typeof v==='object'?JSON.stringify(v):v)).concat(p.pitch?[p.pitch.toFixed(1)+' Hz']:[]))+
      '</td></tr>').join('')+'</tbody></table></div></section></details>'
}
const categories=[...new Set(entries.map(f=>f.category))]
const fields=['hardness','elasticity','pitch','sustain','grain','brightness','radiation']
const materials = materialLibrary.map(m=>'<tr><th>'+html(m.name)+'</th><td>'+html(m.description)+'</td>'+
  fields.map(k=>'<td>'+m[k]+'</td>').join('')+'</tr>').join('')
assert.equal(entries.length,c.families)
assert.equal(entries.flatMap(f=>f.presets.flatMap(p=>p.finishes)).length,c.combinations)
mkdirSync(out,{recursive:true})
copyFileSync(source,join(out,'coverage.json'))
writeFileSync(join(out,'coverage.html'),`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Workshop acoustics · RG Machines</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;width:min(94%,1060px);font:16px/1.48 "Segoe UI",sans-serif;background:#f6f3eb;color:#172e32;padding-bottom:75px}
header{margin:40px 0 24px}nav{display:flex;flex-wrap:wrap;gap:18px;border-bottom:1px solid #c0c9bf;padding:0 0 14px}nav strong{margin-right:auto;letter-spacing:.04em}
h1{font:normal clamp(38px,6vw,64px)/1.12 Georgia,serif;letter-spacing:-.03em;margin:28px 0 12px}a{color:#08665d;text-underline-offset:3px}
h2{font-size:21px;margin:0}p{max-width:83ch}header p{font-variant-numeric:tabular-nums;color:#385960;font-size:18px}
details{border-bottom:1px solid #cdd1c8}details[open]{background:#fffdf8}
summary{display:grid;grid-template-columns:16px 1.05fr 2fr 150px;align-items:center;gap:14px;padding:15px 12px;cursor:pointer}
summary:before{content:'+';font-size:23px;color:#946021}details[open] summary:before{content:'−'}summary:hover{background:#e8e9de}
small{display:block;color:#546365}.numeric{font-size:14px;color:#535d58;text-align:right;font-variant-numeric:tabular-nums}
section{padding:0 24px 24px 42px}dl{display:grid;grid-template-columns:185px 1fr;gap:7px}dt{font-weight:600;color:#526357}dd{margin:0}
.scroll{overflow-x:auto}table{border-collapse:collapse;font-size:14px;width:100%}td,th{padding:9px 13px;text-align:left;border-bottom:1px solid #d5dad3}th{background:#e2eadf}
#controls{margin-top:22px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:#173634;color:white;padding:13px;border-radius:6px}
input,select{font:inherit;color:#173634;background:#fffdf7;border:none;border-radius:4px;padding:8px;max-width:100%}input{flex:auto;min-width:9rem}
output{font-variant-numeric:tabular-nums;min-width:100px;text-align:center}.info{grid-template-columns:16px auto;text-align:left}
@media(max-width:720px){summary{grid-template-columns:14px auto 110px;gap:8px;padding:12px 6px}summary span:nth-child(2){grid-column:2/4;grid-row:2}.numeric{font-size:12px}
section{padding:0 12px 12px}dl{display:block}dd{margin-bottom:10px}input{width:100%}html{font-size:15px}header{margin-top:24px}}
</style>
<header><nav><strong>RG Machines · Studio Audio</strong><a href="lab/index.html">Listening gallery</a><a href="coverage.json">JSON matrix</a></nav>
<h1>Workshop acoustics</h1>
<p>${c.families} families &nbsp; / &nbsp; ${c.presets} presets &nbsp; / &nbsp; ${c.combinations} preset and finish combinations</p></header>
<main><p>Open a part to see its construction, excitation, recorded inputs and limits. Each combination has a tested contact response. ${c.familiesPresentInGallery} families appear in the ${c.galleryScenes} recordings. A part can be present without sounding. Related examples demonstrate similar models.</p>
<details><summary class="info"><h2>Material library · ${c.acousticMaterials} responses</h2></summary>
<section><p>These are relative synthesis parameters. Geometry, finish, contact and mounting modify the nominal modes. Preset dimensions use metres and masses use kilograms unless otherwise labelled.</p>
<div class="scroll"><table><thead><tr><th>Material</th><th>Character</th>${fields.map(f=>'<th>'+f+'</th>').join('')}</tr></thead><tbody>${materials}</tbody></table></div></section></details>
<div id="controls"><input type="search" aria-label="Search the catalog" placeholder="Search parts, materials or sounds">
<select id="section" aria-label="Category"><option value="">All categories</option>${categories.map(g=>'<option>'+html(g)+'</option>').join('')}</select>
<select id="presence" aria-label="Listening examples"><option value="">All parts</option><option value="true">In a recording</option><option value="false">Related example only</option></select>
<output aria-live="polite">${c.families} families</output></div>
${entries.map(family).join('')}
</main>
<script>
const q=document.querySelector('input'),s=document.querySelector('#section'),p=document.querySelector('#presence')
const rows=[...document.querySelectorAll('.part')].map(el=>[el,el.textContent.toLowerCase()])
function filter(){
  let count=0
  for(const [el,text] of rows){
    el.hidden=!!((p.value && p.value!==el.dataset.present)||(s.value && s.value!==el.dataset.section)||!text.includes(q.value.trim().toLowerCase()))
    if(!el.hidden) count++
  }
  document.querySelector('output').textContent=count===1?'1 family':count+' families'
}
document.querySelector('#controls').addEventListener('input',filter)
function focusFamily(){
  const target=document.getElementById(location.hash.slice(1))
  if(target?.classList.contains('part')){target.open=true;target.scrollIntoView()}
}
addEventListener('hashchange',focusFamily)
filter();focusFamily()
</script></html>`)
console.log('Coverage report',join(out,'coverage.html'),c)
