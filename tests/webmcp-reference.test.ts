import { readFileSync, writeFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { catalog } from '../src/catalog/inventory'
import { kinds } from '../src/model'
import { access, accessLabel, permitted, scopes } from '../src/site-tools/access'
import { describe } from '../src/site-tools/parts'
import { siteHost } from './site-host'

afterEach(()=>vi.unstubAllGlobals())

// Normal test and CI runs never write. Only the maintainer's explicit refresh updates these files.
function verify(file:string,body:string){
  const path='docs/webmcp/'+file
  const expected=body.trimEnd()+'\n'
  if(process.env.RG_WRITE_WEBMCP_DOCS==='1')writeFileSync(path,expected)
  const actual=readFileSync(path,'utf8').replaceAll('\r\n','\n')
  expect(actual===expected,file+' is stale. Regenerate as described in docs/webmcp.md').toBe(true)
}

function cell(items:readonly string[]) {
  return items.length ? items.map(key=>'`'+key+'`').join(', ') : '—'
}

it('keeps the WebMCP inventory and tool reference aligned with the actual registrations',async()=>{
  const {tools}=await siteHost('prepare')
  const definitions=tools.definitions()
  const rows=access.flatMap(level=>scopes[level].map(name=>{
    const tool=definitions.find(t=>t.name===name)!
    return {name,minimumAccess:level,description:tool.description,annotations:tool.annotations,
      inputSchema:tool.inputSchema,...(tool.outputSchema&&{outputSchema:tool.outputSchema})}
  }))
  expect(rows.map(t=>t.name)).toEqual(permitted('prepare'))
  verify('inventory.json',JSON.stringify({access,tools:rows},null,2))

  const lines=[
    '# WebMCP tool reference',
    '',
    'Generated from the '+rows.length+' registrations. [Guide and examples](../webmcp.md) · [JSON schemas](inventory.json) · [Catalog](catalog.md)',
    '',
    'Every tool takes one JSON object. Empty input is `{}`. **Required** lists unconditional keys. Some operations need a combination of optional keys, such as a family or an existing part ID. Check the description and schema. Read-only calls can still return untrusted project data.',
    '',
    'XYZ positions use mm, Y up. Authored yaw is in degrees. Time is in seconds. Use each numeric field’s returned unit. Treat revisions, IDs and pagination tokens as opaque. An error result contains `error` and may include `message`. Check it before using the next ID.',
  ]
  for(const level of access){
    lines.push('','## '+accessLabel[level]+' · '+permitted(level).length+' available','',
      '| Tool | Purpose and effect | Required | Optional |','| --- | --- | --- | --- |')
    for(const entry of rows.filter(t=>t.minimumAccess===level)){
      const {required,properties}=entry.inputSchema as {required:string[];properties:Record<string,object>}
      const optional=Object.keys(properties).filter(key=>!required.includes(key))
      const read=entry.annotations.readOnlyHint?' · read':''
      lines.push('| `'+entry.name+'`'+read+' | '+entry.description.replaceAll('|','\\|')+' | '+cell(required)+' | '+cell(optional)+' |')
    }
  }
  verify('reference.md',lines.join('\n'))
  tools.stop()
})

it('derives catalog coverage from each preset and every supported material',async()=>{
  const {tools,s}=await siteHost('inspect')
  const rows:string[]=[]
  let shelf=0,all=0
  for(const f of catalog.families)for(const variant of f.variants){
    const info=describe(catalog,s.current,{family:f.id,variant:variant.id})
    expect(info.kind).toBe(f.kind)
    shelf+=info.shelfFinishes.length
    all+=info.materials.length
    const keys=info.values.map(v=>v.key)
    const settings=info.settings.map(v=>v.key)
    const extras=[...('profiles' in info&&info.profiles?['profile']:[]),...(info.kind==='sign'?['message']:[])]
    const ends=[...info.endsAvailable,...('terminals' in info&&info.terminals?['terminals']:[])]
    const id=variant.id===info.defaultVariant?'**`'+variant.id+'`**':'`'+variant.id+'`'
    const materials=info.materials.map(m=>info.shelfFinishes.some(k=>k===m)?m:'('+m+')')
    rows.push('| `'+f.kind+'` | `'+f.id+'` · '+id+' | '+materials.join(', ')+' | '+cell(keys)+' | '+cell(settings)+' | '+cell(extras)+' | '+info.motion+' · '+info.mounting+' | '+cell(ends)+' | '+info.anchorCount+' |')
  }
  verify('catalog.md',[
    '# Gadget coverage',
    '',
    'The workshop has '+kinds.length+' kinds, '+catalog.families.length+' families and '+rows.length+' presets. These give '+shelf+' shelf choices and '+all+' supported preset and finish combinations including the additional finishes in parentheses.',
    '',
    'Use `rg_describe_part` with the family and variant to fetch units, ranges, defaults, snap rules, behavior and signals. The default variant is bold. Values and settings go in separate objects. Additional fields belong directly on each part. Every part also supports a name, pose and material. Anchors are counted on the template. Recheck a placed part after changing its dimensions or connections.',
    '',
    '[Tool reference](reference.md) · [Round-trip coverage test](../../tests/webmcp-coverage.test.ts) · [Guide](../webmcp.md)',
    '',
    '| Kind | Family · variant | Finishes | Values | Settings | Extra fields | Motion · mounting | Ends or terminals | Anchors |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | ---: |',
    ...rows,
  ].join('\n'))
  tools.stop()
})
