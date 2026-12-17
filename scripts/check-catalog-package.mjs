// Compare an extracted CLI or Desktop Runtime to this checkout. Only use
// trusted local builds: both module trees are executed in the same process.
// Inputs are data files and are never evaluated as modules.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,basename} from 'node:path'
import {pathToFileURL} from 'node:url'

const [directory,...inputs]=process.argv.slice(2)
if(!directory||!inputs.length)
  throw Error('node scripts/check-catalog-package.mjs RUNTIME FILM_OR_TAKE ...')

async function compiler(root){
  const module=path=>import(pathToFileURL(resolve(root,path)).href)
  const {readMovie}=await module('src/documents/movie.ts')
  const {compileScene}=await module('renderer/scene.ts')
  return async bytes=>{
    const {take,mix,...movie}=await readMovie(bytes)
    const {duration,machine,keys,samples,solverSamples,...recording}=take
    const streams=new Map()
    function add(name,data){
      if(!streams.has(name))streams.set(name,{hash:createHash('sha256'),bytes:0})
      const stream=streams.get(name)
      stream.hash.update(data)
      stream.bytes+=data.byteLength
    }
    // Include repeated times, a backwards seek and both ends of the recording.
    const scene=compileScene(take,[duration*.48,duration,0,duration*.48],add)
    add('motion',samples)
    if(solverSamples)add('dense',solverSamples)
    if(mix)add('sound',mix)
    const info=JSON.stringify({machine,recording,scene,movie},(_,v)=>{
      if(!ArrayBuffer.isView(v))return v
      return {type:v.constructor.name,size:v.byteLength,sha256:createHash('sha256').update(v).digest('hex')}
    })
    add('metadata',Buffer.from(info))
    return Object.fromEntries([...streams].map(([key,{hash,bytes}])=>
      [key,{bytes,sha256:hash.digest('hex')}]))
  }
}

const root=realpathSync(resolve(import.meta.dirname,'..'))
const runtime=realpathSync(directory)
assert.notEqual(root,runtime,'Expected an isolated runtime')
const source=await compiler(root),packaged=await compiler(runtime)
for(const name of inputs){
  const bytes=readFileSync(name)
  const expected=await source(bytes),received=await packaged(bytes)
  assert.deepEqual(received,expected,basename(name))
  console.log(basename(name),Object.entries(received).map(([k,v])=>k+'='+v.bytes).join(' '))
}
