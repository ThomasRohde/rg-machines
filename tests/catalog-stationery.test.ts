import {readFileSync} from 'node:fs'
import {beforeAll,expect,it} from 'vitest'
import {Mesh,Quaternion,Vector3} from 'three/webgpu'
import type {Part} from '../src/model'
import {retainPalette} from '../src/art/materials'
import {makeBody,disposeBody} from '../src/art/parts'
import {part,machine} from '../src/collection/tools'
import {balanced} from '../src/collection/pencil'
import {bodies} from '../src/physics/layout'
import {bookStock,ferrule,hexSide,nib,rubber} from '../src/props/pencil-layout'
import {connection,overlap} from '../src/documents/placement'
import {cues} from '../src/cinema/voices'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

function vertices(p:Part,visit:(v:Vector3,finish:string)=>void){
  const body=makeBody(p,bodies(p)[0])
  try{
    const v=new Vector3()
    for(const node of body.children)if(node instanceof Mesh){
      const array=node.geometry.getAttribute('position')
      for(let i=0;i<array.count;i++)visit(v.fromBufferAttribute(array,i),node.material.name)
    }
  }finally{disposeBody(body)}
}

it('records and directs the complete public Rolling Chime, including the tuned strike',async()=>{
  const {scene,take}=await replay(JSON.parse(readFileSync('examples/rolling-chime.rg.json','utf8')))
  const [bed,drum,tiles,bar]=take.machine.parts
  expect(scene.objects.every(o=>o.sections?.length)).toBe(true)
  expect(take.keys).toHaveLength(9)
  for(const [a,b] of [[bed,drum],[drum,tiles],[tiles,bar]])
    expect(take.hits.some(h=>[h.a,h.b].includes(a.id)&&[h.a,h.b].includes(b.id))).toBe(true)
  expect(cues(take).find(c=>c.kind==='chime')!.start).toBeCloseTo(242/240,6)
})

it('keeps the inlaid end marks and turned bands on the physical drum',()=>{
  for(const [length,width] of [[.03,.03],[.052,.044],[.064,.013],[.018,.097]]){
    const p=part('roller','drum',[0,0,0],{length,width})
    let radius=0,z=0,marks=0
    vertices(p,(v,m)=>{
      radius=Math.max(radius,Math.hypot(v.x,v.y))
      z=Math.max(z,Math.abs(v.z))
      if(m==='brassRim' && Math.abs(v.z)>.49*width)marks++
    })
    expect(radius).toBeCloseTo(length/2,7)
    expect(z).toBeCloseTo(width/2,7)
    expect(marks).toBeGreaterThan(20)
  }
})

it('fits print, crimp and eraser within each of the six load-bearing faces',()=>{
  for(const [length,width] of [[.008,.3625],[.016,.145],[.04,.0725]]){
    const p=part('pencil','lead',[0,0,0],{length,width})
    let extreme=0,paint=-1,cap=1,tip=1
    vertices(p,(v,m)=>{
      for(let i=0;i<3;i++){
        const a=i*Math.PI/3
        extreme=Math.max(extreme,Math.abs(v.y*Math.cos(a)-v.x*Math.sin(a)))
      }
      if(m==='scarlet')paint=Math.max(paint,v.z/width)
      if(m==='persimmon')cap=Math.min(cap,v.z/width)
      if(m==='birch')tip=Math.min(tip,v.z/width)
    })
    expect(bodies(p)[0].pos[1]).toBeCloseTo(extreme,7)
    expect(extreme).toBeCloseTo(length*hexSide/2,7)
    expect(paint).toBeCloseTo(ferrule,6)
    expect(cap).toBeCloseTo(rubber,6)
    expect(tip).toBeLessThan(nib)
  }
})

it('keeps the print flush at both extremes of page slope and wrapper proportions',()=>{
  for(const angle of [-1.15,0,1.15]){
    const p=part('book','atlas',[0,0,0],angle<0?{angle,length:.141,height:.012,width:.44}:
      {angle,length:.705,width:.088,height:.06})
    const {rot,level}=bookStock(p),q=new Quaternion(...rot).invert()
    const offset=new Vector3(0,level,0)
    let top=-Infinity,edge=0,ink=0,error=0
    vertices(p,(v,m)=>{
      v.sub(offset).applyQuaternion(q)
      top=Math.max(top,v.y)
      edge=Math.max(edge,Math.abs(v.x)/p.length,Math.abs(v.z)/p.width)
      if(m==='teal'||m==='sunflower'||m==='cord'){
        ink++
        error=Math.max(error,Math.abs(v.y-p.height/2))
      }
    })
    expect(top).toBeCloseTo(p.height/2,7)
    expect(edge).toBeCloseTo(.5,6)
    expect(ink).toBeGreaterThan(100)
    expect(error).toBeLessThan(5e-8)
  }
  for(const [length,height,width] of [[.026,.033,.063],[.023,.0425,.065],[.115,.0085,.013]]){
    const p=part('eraser','brake',[0,0,0],{length,height,width})
    let outer=0,print=0
    vertices(p,(v,m)=>{
      outer=Math.max(outer,Math.abs(v.x)/length,Math.abs(v.y)/height,Math.abs(v.z)/width)
      if(m==='parchment'||m==='sunflower')print=Math.max(print,Math.abs(v.x/length-.051))
    })
    expect(outer).toBeCloseTo(.5,6)
    expect(print).toBeGreaterThan(.2)
    expect(print).toBeLessThan(.25)
  }
})

it('balances the pencil by its actual centre on books facing either way',()=>{
  for(const angle of [-1.15,-.58,0,.58,1.15]){
    const book=part('book','atlas',[0,0,0],{angle,yaw:.33})
    const p=connection(part('pencil','lead',[0,0,0]),book)!.part
    const centre=new Vector3(...bodies(p)[0].pos)
    const normal=new Vector3(0,1,0).applyQuaternion(new Quaternion(...bookStock(book).rot))
    normal.applyQuaternion(new Quaternion(...bodies(book)[0].rot))
    const offset=centre.sub(new Vector3(0,bookStock(book).level,0)).dot(normal)
    expect(offset).toBeCloseTo(book.height/2+p.length/2+.0005,8)
    expect(overlap(book,p)).toBe(false)
  }
})

it('captures a pencil tumbling down the page and pushing a rubber stop',async()=>{
  const slope=part('book','slope',[-.107,.018,0],{angle:-.68,width:.17})
  const {take,scene}=await replay(machine('Atlas',[
    part('support','base',[-.018,0,0],{length:.075,height:.018,width:.139}),
    slope,part('pencil','lead',balanced(slope,.018,.142),{length:.018}),
    part('eraser','brake',[.079,0,0],{length:.042,height:.028,width:.06,mass:.009}),
  ],1.6))
  expect(scene.objects.every(o=>o.sections?.length)).toBe(true)
  expect(take.keys).toEqual(['lead:0','brake:0'])
  expect(take.hits.some(h=>h.a==='lead'&&h.b==='brake')).toBe(true)
  expect(take.samples.at(-7)).toBeGreaterThan(.081)
  expect(take.samples.at(-14)).toBeGreaterThan(.035)
  expect(Math.max(...take.samples.filter((_,i)=>i%14===5).map(Math.abs))).toBeGreaterThan(.9)
})

it('lands beyond the page on the board, including after reloading the film',async()=>{
  const book=part('book','atlas',[0,0,0],{angle:0,length:.654,height:.06,width:.35})
  const {take}=await replay(machine('Overhang',[book,
    part('marble','red',[.325,.078,.08],{length:.006,material:'red',bounce:0}),
    part('marble','blue',[.313,.078,.11],{length:.008,material:'steel',bounce:0}),
  ],1))
  expect(take.samples.at(-13)).toBeCloseTo(bookStock(book).cover.size[1]+.003,3)
  expect(take.samples.at(-6)).toBeCloseTo(book.height+.004,3)
})
