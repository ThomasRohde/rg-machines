import {describe,expect,it} from 'vitest'
import {mkdirSync,mkdtempSync,copyFileSync,rmSync,readdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'

const pack=readFileSync('scripts/package-rg-render.ps1','utf8')
const native=pack.split('if ($WithNative) {')[1].split('if ($Examples)')[0]
const list=native.split('foreach ($relative in @(')[1].split(')) {')[0]
const allowed=[...list.matchAll(/'([^']+)'/g)].map(m=>m[1])
const root='renderer/native'

describe('Windows source package',()=>{
  // Exercise the real isolated file tree and process startup even when
  // a local movie render is using the disk and CPU.
  it('loads the shared scene, film and Studio modules outside the browser checkout',{timeout:30000},async()=>{
    const dir=mkdtempSync(join(tmpdir(),'RG isolated package '))
    try {
      const manifest='renderer/shared-sources.json'
      const sources:string[]=JSON.parse(readFileSync(manifest,'utf8'))
      sources.push('renderer/audio.ts','renderer/platform.ts')
      expect(new Set(sources).size).toBe(sources.length)
      expect(pack).toContain(manifest)
      for (const file of [...sources,'renderer/scene.ts','renderer/mesh.ts']) {
        expect(file).toMatch(/^(src|renderer)\/([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.ts$/)
        const dest=join(dir,file)
        mkdirSync(dirname(dest),{recursive:true})
        copyFileSync(file,dest)
      }
      const three:string[]=JSON.parse(readFileSync('renderer/three-runtime.json','utf8'))
      for(const name of three) {
        const file=join('node_modules','three',name)
        mkdirSync(dirname(join(dir,file)),{recursive:true})
        copyFileSync(file,join(dir,file))
      }
      const code=[
        "import './src/documents/movie.ts'",
        "import './src/cinema/voices.ts'",
        "import './renderer/scene.ts'",
        "import './renderer/audio.ts'",
      ].join('\n')
      execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:dir,windowsHide:true})
      // Check real binary output, including lights, a flexible comb,
      // sliding jingles, a porous surface and the legacy archive reader.
      const {simulate}=await import('../src/physics/simulate')
      const {part,machine}=await import('../src/collection/tools')
      const {makeFilm}=await import('../src/documents/movie')
      const {takeFile}=await import('../src/documents/format')
      const {filmPlan}=await import('../src/cinema/filmPlan')
      const take=await simulate(machine('Package check',[
        part('musicbox','score',[-.27,0,0],{tune:{latch:0,turns:2}}),
        part('candle','candle',[-.05,0,0]),
        part('tambourine','ring',[.13,0,0]),
        part('toast','toast',[.32,.08,0]),
      ],2))
      const plan=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:true})
      const film=join(dir,'example.rgfilm'),raw=join(dir,'example.rgtake')
      writeFileSync(film,new Uint8Array(await (await makeFilm(take,plan)).arrayBuffer()))
      const directed=join(dir,'directed.rgfilm')
      const shot=plan.shots[0],end=take.duration*2
      const edit={...plan,shots:[{...shot,t:0,end,frames:shot.frames.map((f,i)=>({...f,fov:i?35:34}))}],
        timing:{duration:end,sound:'Natural' as const,spans:[{start:0,end,from:0,to:take.duration}]}}
      writeFileSync(directed,new Uint8Array(await (await makeFilm(take,edit)).arrayBuffer()))
      writeFileSync(raw,new Uint8Array(await (await takeFile(take)).arrayBuffer()))
      const report=execFileSync(process.execPath,['scripts/check-catalog-package.mjs',
        dir,'examples/Breakfast Bell.rgfilm',film,directed,raw],{windowsHide:true,encoding:'utf8'})
      for(const key of ['motion','mesh','flex','lights','grain','sound'])
        expect(report).toMatch(new RegExp(key+'=[1-9]'))
    } finally { rmSync(dir,{recursive:true,force:true}) }
  })

  it('includes the locked Studio worker, acoustic profiles and regression sources',()=>{
    const studio=pack.split('if ($WithStudio) {')[0].split('foreach ($relative in @(').at(-1)!.split(')) {')[0]
    const shipped=[...studio.matchAll(/'([^']+)'/g)].map(m=>m[1]).filter(file=>!file.endsWith('.md'))
    const expected=['Cargo.lock','Cargo.toml','bodies.tsv','materials.tsv','coverage.json']
    for(const dir of ['src','tests']){
      for(const path of readdirSync(join('renderer/studio',dir),{recursive:true,encoding:'utf8'})){
        if(/\.(rs|tsv)$/.test(path))expected.push(dir+'/'+path.replaceAll('\\','/'))
      }
    }
    expect(shipped.sort()).toEqual(expected.sort())
    expect(pack).toContain("'renderer/audio.ts'")
    expect(pack).toContain("'renderer/clock.rs'")
    expect(pack).toContain("'renderer/studio/target/release/rg-studio.exe'")
  })

  it('ships every Rust, CUDA and bridge source needed by a clean build and its tests',()=>{
    const expected=['Cargo.lock','Cargo.toml','build.rs','energy.rs']
    for(const dir of ['src','shaders','bridge','kernels','examples']){
      const files=readdirSync(join(root,dir),{recursive:true,encoding:'utf8'})
      for(const path of files)if(/\.(?:rs|cu|h|cpp|toml)$/.test(path)){
        const name=dir+'/'+path.replaceAll('\\','/')
        if(!name.split('/').includes('target'))expected.push(name)
      }
    }
    const buildFiles=allowed.filter(file=>!file.endsWith('.md'))
    expect(buildFiles.sort()).toEqual(expected.sort())
    for(const file of allowed)expect(statSync(join(root,file)).isFile()).toBe(true)
  })

  it('keeps build outputs, local recordings and downloaded dependencies outside the source list',()=>{
    expect(new Set(allowed).size).toBe(allowed.length)
    for(const file of allowed){
      expect(file).toMatch(/^[a-zA-Z0-9_/-]+\.(?:toml|lock|rs|h|cpp|cu|md)$/)
      expect(file).not.toMatch(/^(?:\/|output\/|target\/|node_modules\/)/)
    }
    for(const check of ['setup-rg-native.ps1','verify-native.mjs','check-native-programs.mjs'])
      expect(native).toContain("'scripts/"+check+"'")
    expect(pack.split('if ($WithNative) {')[0]).toContain("'renderer/native-options.ts'")
  })
})
