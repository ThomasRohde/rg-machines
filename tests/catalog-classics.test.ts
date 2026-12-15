import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {makeBody,disposeBody} from '../src/art/parts'
import {dominoFaces,pips} from '../src/art/profiles'
import {bodies,placeOnRamp} from '../src/physics/layout'
import {part,machine} from '../src/collection/tools'
import {filmGeometry} from '../src/documents/filmSupport'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

it.each([[.085,.069,false],[.037,.081,true]] as const)(
  'follows a rolling marble through eight tiles to a %s kg weight',async(mass,height,topples)=>{
    const ramp=part('ramp','r',[-.27,0,0],{profile:'straight',bend:0,height:.10,length:.38})
    const {scene,take}=await replay(machine('Last domino',[
      ramp,part('marble','m',placeOnRamp(ramp,.036)),
      part('domino','row',[-.041,0,0],{count:8,material:'walnut'}),
      part('weight','w',[.246,0,0],{length:.032,height,mass}),
      part('support','ledge',[.154,0,.26],{length:.28,width:.12,height:.045}),
      part('weight','drop',[.298,.162,.26],{length:.035,height:.048,mass:.22,material:'steel'}),
    ],2))
    expect(scene.objects[1].sections!.map(s=>s.finish)).toEqual(['glass','cobalt','aqua','milk'])
    for(const [a,b] of [['m','row'],['row','w'],['ledge','drop']])
      expect(take.hits.some(h=>[h.a,h.b].includes(a)&&[h.a,h.b].includes(b))).toBe(true)
    for(let i=0;i<8;i++){
      const piece=scene.objects[i+2]
      const {top,bottom}=dominoFaces(i)
      expect(piece.dots).toEqual([pips[bottom],pips[top]])
      expect(piece.sections!.map(s=>s.finish)).toEqual(['linen','walnut'])
    }
    const last=take.samples.slice(-7*take.keys.length)
    const i=take.keys.indexOf('w:0')*7
    const vertical=1-2*(last[i+3]**2+last[i+5]**2)
    expect(vertical).toBeCloseTo(topples?0:1,1)
    expect(Math.abs(last[i+1]-(topples?.016:height/2))).toBeLessThan(.002)
    expect(last.at(-6)).toBeLessThan(0)
  })

it('lands on either side of the handle and preserves the crown height on a v1 film',async()=>{
  const {scene,take}=await replay(machine('Shoulders',[
    part('weight','base',[0,0,0],{length:.08,height:.102,mass:1.04}),
    part('marble','left',[.026,.108,0],{length:.012,mass:.002,material:'red',bounce:0}),
    part('marble','top',[0,.109,0],{length:.014,mass:.003,material:'steel',bounce:0}),
    part('marble','right',[-.026,.115,0],{length:.012,mass:.002,material:'maple',bounce:0}),
  ],1.5))
  expect(filmGeometry(take.machine)).toBe(1)
  const profiles=scene.objects[0].profiles
  for(let i=1;i<profiles.length;i++)expect(profiles[i-1].points.at(-1)).toEqual(profiles[i].points[0])
  const final=take.samples.slice(-28)
  // Check every solver step, including the first contact before rebound.
  const s=take.samples
  for(const [j,dy] of [[8,.102*.315+.006],[15,.102*.5+.007],[22,.102*.315+.006]]){
    let penetration=0
    for(let i=0;i<s.length;i+=28)penetration=Math.max(penetration,s[i+1]+dy-s[i+j])
    expect(penetration).toBeLessThan(.00035)
    expect(Math.abs(final[j]-final[1]-dy)).toBeLessThan(.00035)
  }
})

it('closes the multicolour ribbon inside its sphere with matching oriented edges',()=>{
  const p=part('marble','core',[0,0,0])
  const root=makeBody(p,bodies(p)[0])
  const edges=new Map<string,number>()
  let r=0
  try{
    for(const m of root.children)if(m instanceof Mesh && m.material.name!=='Marble glass'){
      const v=m.geometry.getAttribute('position'),ix=m.geometry.index!
      const names=Array.from({length:v.count},(_,i)=>{
        const vertex=new Vector3().fromBufferAttribute(v,i)
        r=Math.max(r,vertex.length())
        return vertex.toArray().join(',')
      })
      for(let j=0;j<ix.count;j++){
        const a=names[ix.getX(j)],b=names[ix.getX(j%3===2?j-2:j+1)]
        const key=a<b?a+'/'+b:b+'/'+a
        edges.set(key,(edges.get(key)??0)+(a<b?1:-1))
      }
    }
    expect(edges.size).toBeGreaterThan(5000)
    expect([...edges.values()].every(n=>n===0)).toBe(true)
    expect(r).toBeGreaterThan(.475*p.length)
    expect(r).toBeLessThan(.49*p.length)
  }finally{disposeBody(root)}
})

it('keeps pips, brass slots and tails inside their stock, even on thin plates',()=>{
  for(const p of [
    part('support','shelf',[0,0,0],{length:.65,height:.05,width:.24}),
    part('support','wall',[0,0,0],{length:.064,width:.285,height:1.05}),
    part('domino','tile',[0,0,0],{height:.048,width:.06,length:.006}),
  ]){
    const body=bodies(p)[0],root=makeBody(p,body)
    const {size,pos}=body.shapes[0]
    const center=new Vector3(...pos)
    let excess=-Infinity
    try{
      for(const m of root.children)if(m instanceof Mesh){
        const v=m.geometry.getAttribute('position')
        for(let i=0;i<v.count;i++){
          const xyz=new Vector3().fromBufferAttribute(v,i).sub(center).toArray()
          for(let k=0;k<3;k++)excess=Math.max(excess,Math.abs(xyz[k])-.5*size[k])
        }
      }
      expect(excess).toBeCloseTo(0,6)
    }finally{disposeBody(root)}
  }
})
