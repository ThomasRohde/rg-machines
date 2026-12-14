import {describe,expect,it} from 'vitest'
import {readdirSync,readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'

const pack=readFileSync('scripts/package-rg-render.ps1','utf8')
const native=pack.split('if ($WithNative) {')[1].split('if ($Examples)')[0]
const list=native.split('foreach ($relative in @(')[1].split(')) {')[0]
const allowed=[...list.matchAll(/'([^']+)'/g)].map(m=>m[1])
const root='renderer/native'

describe('Windows source package',()=>{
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
