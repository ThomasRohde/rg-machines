// Build-time helper. Use the actual target-filtered normal dependency graph.
// Keep the original copyright notices and include the source of MPL components.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here=dirname(fileURLToPath(import.meta.url))
const target=process.argv[2]
const packages=new Map()
for(const project of [here,join(here,'../../renderer/native'),join(here,'../../renderer/studio')]){
  function cargo(subcommand,options){
    return execFileSync('cargo',[subcommand,'--offline','--locked',...options],{
      cwd:project, encoding:'utf8', windowsHide:true, maxBuffer:16*1024*1024,
    })
  }
  const triplet='x86_64-pc-windows-msvc'
  const tree=new Set(cargo('tree',['--edges','normal','--target',triplet,'--prefix','none','--format','{p}|{l}'])
    .split(/\r?\n/).map(line=>line.split('|')[0]))
  const metadata=JSON.parse(cargo('metadata',['--format-version','1','--filter-platform',triplet]))
  for(const p of metadata.packages){
    const key=p.name+' v'+p.version
    if(p.source && tree.has(key))packages.set(key,p)
  }
}

const names=[...packages.keys()].sort()
const apache=readFileSync(join(dirname(packages.get(names.find(n=>n.startsWith('gpui-base v'))).manifest_path),'LICENSE-APACHE'),'utf8')
const texts=new Map()
function reference(s){
  const text=s.trim()
  if(!texts.has(text))texts.set(text,texts.size+1)
  return '['+texts.get(text)+']'
}
const result=['RG Render | Windows x64 | third-party Rust components',
  'License text references are listed after the component index.',
  'Source for each unmodified crate is available at its versioned URL.','']
for(const name of names){
  const p=packages.get(name)
  const base=dirname(p.manifest_path)
  const embedded=join(here,'notices',p.name+'.txt')
  const notices=[]
  for(const f of readdirSync(base,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    if(f.isFile() && /^(?:licen[cs]es?|notice|copyright|copying|unlicense)(?:[_.-].*)?$/i.test(f.name)){
      const s=readFileSync(join(base,f.name),'utf8')
      if(s.trim())notices.push(reference(s))
    }
  }
  if(existsSync(embedded))notices.push(reference(readFileSync(embedded,'utf8')))
  if(p.license?.includes('Apache-2.0') && (notices.length===0 || p.name==='gpui-kit-assets'))notices.push(reference(apache))
  if(!notices.length)throw Error('Missing license notice for '+name)
  result.push(name+' | '+p.license+' | '+notices.join(' '),
    'https://crates.io/crates/'+p.name+'/'+p.version)
  if(p.license==='MPL-2.0'){
    if(p.name!=='option-ext')throw Error('Include the source for '+name)
    const source=['Unmodified sources for '+name]
    for(const f of ['Cargo.toml.orig',...readdirSync(join(base,'src')).filter(f=>f.endsWith('.rs')).map(f=>'src/'+f)]){
      source.push('---- '+f+' ----',readFileSync(join(base,f),'utf8'))
    }
    writeFileSync(join(target,'option-ext-source.txt'),source.join('\n'),{flag:'wx'})
  }
}
for(const [text,n] of texts)result.push('','['+n+']',text)
writeFileSync(join(target,'Rust.txt'),result.join('\n')+'\n',{flag:'wx'})
console.log('Included '+packages.size+' third-party Rust components and their notices.')
