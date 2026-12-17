import { beforeAll,expect,it } from 'vitest'
import { Mesh,Quaternion,Vector3 } from 'three/webgpu'
import { retainPalette } from '../src/art/materials'
import { makeBody,disposeBody } from '../src/art/parts'
import { bodies,rampPath,rampSection,rampTenon } from '../src/physics/layout'
import { part,machine,onTrack } from '../src/collection/tools'
import { Editor } from '../src/documents/editor'
import { connection,overlap } from '../src/documents/placement'
import { filmGeometry } from '../src/documents/filmSupport'
import { replay } from './catalog-check'

beforeAll(()=>retainPalette())
const line=(width:number)=>part('ramp','line',[0,0,0],{width,profile:'straight',bend:0,height:.096,length:.51})

it.each(['spool','coin','rollingpin'] as const)('seats, edits and films the %s striking a domino',async kind=>{
  const track=line(kind==='rollingpin'?.54:.08)
  const object=part(kind,'axle',[0,0,0],kind==='coin'?{width:.009}:{})
  const fit=connection(object,track)!
  expect(fit.problem).toBeUndefined()
  expect(overlap(fit.part,track)).toBe(false)
  expect(connection(object,{...track,width:object.width*(kind==='rollingpin'?1.5:1)})?.problem).toContain('wide')
  const editor=new Editor(machine('Stock',[track,fit.part],1.5))
  expect(()=>editor.modify(track,{profile:undefined})).toThrow(/straight/)
  expect(()=>editor.modify(track,{width:object.width})).toThrow(/wide/)
  editor.modify(track,{height:.125})
  expect(editor.doc.parts[1].pos).toEqual(connection(object,editor.doc.parts[0])!.part.pos)
  const {scene,take}=await replay(machine('Downhill',[track,fit.part,part('domino','row',[.338,0,0],{count:3})],1.8))
  expect(filmGeometry(take.machine)).toBe(2)
  expect(scene.objects[0].sections!.find(s=>s.finish===track.material)!.triangles).toBeGreaterThan(1000)
  expect(scene.objects[1].sections!.length).toBeGreaterThan(2)
  expect(take.hits.some(h=>h.type==='roll'&&[h.a,h.b].includes('axle'))).toBe(true)
  expect(take.hits.some(h=>[h.a,h.b].includes('axle')&&[h.a,h.b].includes('row'))).toBe(true)
  expect(take.samples.at(-6)!).toBeLessThan(.02)
})

it('shares the swept channel on existing v1 designs in both directions',async()=>{
  for(const bend of [.04,-.04,.14,-.14]){
    const track=part('ramp','curve',[0,0,0],Math.abs(bend)<.1?{bend}:
      {profile:'switchback',bend,length:.42,height:.25,material:'walnut'})
    const {take,scene}=await replay(machine('Hairpin',[track,onTrack(track)],2.2))
    expect(filmGeometry(take.machine)).toBe(1)
    expect(scene.contract).toBe('rg-scene/2')
    expect(scene.objects[0].sections?.some(s=>s.finish===track.material)).toBe(true)
    expect(take.samples.at(-7)!).toBeGreaterThan(.21)
  }
},20000)

it('keeps post heads inside the pitched board at broad and steep settings',()=>{
  for(const [width,height,length] of [[.45,.255,.36],[.54,.127,.51],[.062,.13,.38],[.131,.134,.38],[.486,.12,1.04],[.058,.086,.234]]){
    const p={...line(width),height,length}
    const start=new Vector3(...rampPath(p)[0])
    const up=new Vector3(height,length,0).normalize()
    const posts=bodies(p)[0].shapes.filter(s=>s.tag==='pillar')
    expect(posts.length).toBeGreaterThan(1)
    for(const s of posts)for(const side of [-.5,.5]){
      const tenon=rampTenon(s,rampSection(p).thickness)
      const head=new Vector3(s.size[0]*side,s.size[1]*.5+tenon,0)
        .applyQuaternion(new Quaternion(...(s.rot??[0,0,0,1]))).add(new Vector3(...s.pos))
      const depth=-head.sub(start).dot(up)/rampSection(p).thickness
      expect(depth).toBeGreaterThan(tenon ? .199 : .55)
      expect(depth).toBeLessThan(tenon ? 1 : .961)
    }
  }
})

it('keeps relief, labels, winding, handles and bevels inside the nominal rolling envelope',()=>{
  for(const [kind,d,w] of [
    ['coin',.095,.001],['coin',.019,.012],['spool',.11,.024],['spool',.022,.12],
    ['rollingpin',.031,.705],['rollingpin',.155,.141],
  ] as const){
    const p=part(kind,'rim',[0,0,0],{length:d,width:w})
    const root=makeBody(p,bodies(p)[0])
    try{
      let inner=Infinity,outer=0,end=0
      for(const mesh of root.children)if(mesh instanceof Mesh){
        const points=mesh.geometry.getAttribute('position')
        for(let i=0;i<points.count;i++){
          const r=Math.hypot(points.getX(i),points.getY(i))
          inner=Math.min(inner,r)
          outer=Math.max(outer,r)
          end=Math.max(end,Math.abs(points.getZ(i)))
        }
      }
      expect(outer).toBeGreaterThan(d*.499)
      expect(outer).toBeLessThanOrEqual(d*.500001)
      expect(end).toBeLessThanOrEqual(w*(kind==='rollingpin'?.71451:.50001))
      if(kind==='spool')expect(inner).toBeCloseTo(d*.082,7)
    }finally{disposeBody(root)}
  }
})
