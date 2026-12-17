// Feed the production Blender importer one unexpanded prototype at a
// time. A triangle collapsed on the axis of a turning can corrupt
// neighbouring corner normals even if the triangle itself never renders.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {closeSync,openSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {workshopMeshes} from '../renderer/mesh.ts'

function writeShelf(fd,{take},rows){
  const keys=new Map(rows.map(r=>[r.id,r.key]))
  const written=new Set(),base=[],motion=[]
  const sections=workshopMeshes(take,new Set(keys.keys()),[0],(kind,bytes)=>{
    if(kind==='mesh')base.push(bytes)
    if(kind==='flex')motion.push(bytes)
  })
  let mesh=0,flex=0
  for(const [body,pieces] of sections){
    const key=keys.get(body.split(':')[0])
    assert(key,'Unbound section '+body)
    for(const piece of pieces){
      let {vertices,triangles}=piece
      const {finish,topology,instances}=piece
      const pose=piece.flex?motion[flex++]:null
      let coords,indices
      if(topology){
        ;[vertices,triangles]=topology[0]
        if(!triangles)continue
        coords=pose.subarray(0,8*vertices)
        indices=new Uint32Array(pose.buffer,pose.byteOffset+32*vertices,3*triangles)
      }else{
        const prototype=base[mesh++]
        indices=base[mesh++]
        coords=pose&&!instances?pose:prototype
      }
      assert.equal(coords.length,8*vertices)
      assert.equal(indices.length,3*triangles)
      if(!coords.some(x=>x))continue // hidden until the effect starts
      writeFileSync(fd,JSON.stringify({key,body,finish,vertices,triangles})+'\n')
      writeFileSync(fd,coords)
      writeFileSync(fd,indices)
      written.add(key)
    }
  }
  assert.equal(mesh,base.length)
  assert.equal(flex,motion.length)
  assert.deepEqual(written,new Set(keys.values()))
}

export async function checkNormals(root,records,movie){
  const path=join(root,randomUUID()+'.mesh')
  const fd=openSync(path,'wx')
  try{
    try{
      for(const row of records)writeShelf(fd,await movie(row),row.rows)
    }finally{closeSync(fd)}
    execFileSync(process.env.RG_BLENDER||'blender',['-b','--factory-startup','--python-exit-code','1',
      '--python','scripts/check-cycles-normals.py','--',path],{stdio:'inherit',windowsHide:true})
  }finally{unlinkSync(path)}
}
