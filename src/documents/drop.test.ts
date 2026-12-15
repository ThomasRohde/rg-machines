import { expect, it } from 'vitest'
import type { Kind, Machine, Part, V3 } from '../model'
import { catalog } from '../catalog/inventory'
import { cascade } from '../collection/water'
import { breakfast, room } from '../physics/examples'
import { makePart, rampSection, worldPoint } from '../physics/layout'
import { dropToSurface } from './drop'
import { Editor } from './editor'
import { Insertion } from './insert'
import { minimumOriginY, openMounts, placementProblem, translate, volume } from './placement'

const machine=(parts:Part[],space:Machine['space']='table'):Machine=>
  ({version:1,name:'Drop study',space,parts,views:[],duration:3})
const part=(kind:Kind,pos:V3,patch:Partial<Part>={}):Part=>({...makePart(kind,kind),pos,...patch})
function drop(moving:Part,others:Part[]=[],space:Machine['space']='table') {
  const doc=machine([...others,moving],space)
  const result=dropToSurface(doc,[moving])
  if ('problem' in result) throw new Error(moving.name+': '+result.problem)
  const [p]=result.parts
  expect(p).toEqual({...moving,pos:[moving.pos[0],p.pos[1],moving.pos[2]]})
  expect(placementProblem([...others,p],undefined,space)).toBeUndefined()
  expect(dropToSurface(doc,[p])).toHaveProperty('problem')
  return p
}

it('drops vertically onto the board, the lower bench, the floor or the room without grid rounding',()=>{
  const block=part('weight',[.1379365296556,.702,.093],{yaw:.832})
  expect(drop(block).pos[1]).toBe(0)
  expect(drop(part('weight',[.74,.102,.127])).pos[1]).toBe(-.0335)
  expect(drop(part('weight',[.74,-.01,.127])).pos[1]).toBe(-.0335)
  expect(drop(part('weight',[2,1.53,.1])).pos[1]).toBe(-.845)
  expect(drop(part('weight',[2,1.53,.1]),[],'room').pos[1]).toBe(0)
  // The foot reaches over the board although the origin is off its edge.
  const stand=drop(part('support',[.681,.27,.12]))
  expect(stand.pos[1]).toBe(0)
  expect(openMounts(machine([stand]))).toEqual([])
  // Both feet of the wide trolley straddle the board and sit on the bench.
  const trolley=catalog.sample(catalog.choose('trolley','delivery'))
  expect(drop(translate([trolley],[0,.41,0])[0]).pos[1]).toBe(-.0335)
})

it('stops at the first shelf it can reach, even across a large gap or with another shelf overhead',()=>{
  const shelf=part('support',[0,.47034,0],{height:.001,yaw:.673})
  const above=part('support',[0,1.8,0],{id:'upper'})
  const below=part('support',[0,.14,0],{id:'lower'})
  const p=part('marble',worldPoint(shelf,[.075,.94,0]))
  expect(drop(p,[above,below,shelf]).pos[1]).toBe(.47134)
  expect(drop(part('domino',[0,54,0]),[shelf]).pos[1]).toBe(.47134)
  expect(drop(part('weight',[.1,.94,.1]),[shelf]).pos[1]).toBe(0)
  expect(drop(part('support',[.24,.39,0],{id:'other'}),[below]).pos[1]).toBe(0)
})

it('lands on a sloping bed at the chosen point and respects curved contact at edges',()=>{
  const ramp=part('ramp',[0,0,0],{profile:'straight',bend:0,yaw:.59})
  for (const kind of ['marble','roller'] as const) {
    const p=part(kind,worldPoint(ramp,[.053,.52,0]),{yaw:ramp.yaw})
    const bed=rampSection(ramp).thickness+ramp.height*(.5-.053/ramp.length)
    const y=bed+p.length*.5*(Math.hypot(1,ramp.height/ramp.length)-1)
    expect(drop(p,[ramp]).pos[1]).toBeCloseTo(y,8)
  }
  const ball=part('marble',[.132,.44,0],{length:.04})
  const edge=part('support',[0,0,0])
  expect(drop(ball,[edge]).pos[1]).toBeCloseTo(edge.height-.004,8)
  const second=part('marble',[.108,0,0],{id:'second',length:.04})
  expect(drop(ball,[second]).pos[1]).toBeCloseTo(.032,8)
})

it('uses the entire domino row and ignores empty spaces between pieces',()=>{
  const row=part('domino',[-.08,.57,0],{spacing:.04,count:4,yaw:Math.PI/2})
  const post=part('support',[-.08,0,-.12],{length:.025,width:.012})
  expect(drop(row,[post]).pos[1]).toBe(post.height)
  expect(drop(row,[{...post,pos:[-.08,0,-.10]}]).pos[1]).toBe(0)
})

it('reseats the bells on their rotated plinths and the water wheel on its narrow stand',()=>{
  for (const [doc,id] of [[breakfast(),'bell'],[room(),'bell'],[cascade(),'mill']] as const) {
    const e=new Editor(doc)
    e.select(id)
    const start=e.primary!
    e.shift([0,.01,0])
    expect(openMounts(e.doc)).toContain(e.primary)
    expect(e.drop()).toMatchObject({distance:.01})
    expect(e.primary!.pos[1]).toBeCloseTo(start.pos[1],10)
    expect(openMounts(e.doc)).toEqual([])
    expect(placementProblem(e.doc.parts,undefined,doc.space)).toBeUndefined()
    e.undo()
    expect(e.primary!.pos[1]).toBeCloseTo(start.pos[1]+.01,10)
  }
})

it('drops a round foot past a corner and seats a marble and another foot on the button',()=>{
  const base=part('bell',[0,0,0],{length:.12,yaw:.61})
  const lifted=part('bell',[0,.36,0],{length:.09,yaw:-.29,id:'other'})
  const corner=part('support',[.05,0,.05],{length:.02,width:.02,height:.21})
  expect(drop(lifted,[corner]).pos[1]).toBe(0)
  expect(drop(lifted,[base]).pos[1]).toBeCloseTo(.12*.72,9)
  const bead=part('marble',[0,.31,0],{length:.017})
  expect(drop(bead,[base]).pos[1]).toBeCloseTo(.12*.72,9)
})

it('drops a group by one shared distance and preserves undo, redo, selection and the original poses',()=>{
  const a=part('support',[-.12,.36,0],{group:'Pair'})
  const b=part('marble',[.14,.42,0],{group:'Pair'})
  const base=part('support',[.14,0,0],{height:.18,id:'base'})
  const doc=machine([a,b,base])
  const e=new Editor(doc)
  e.select(a.id)
  const ids=e.ids
  expect(e.landing).toMatchObject({distance:.24})
  e.drop()
  const after=e.doc
  expect(e.doc.parts).toEqual([...translate([a,b],[0,-.24,0]),base])
  expect(e.doc.parts[2]).toBe(base)
  expect(e.drop()).toHaveProperty('problem')
  expect(e.doc).toBe(after)
  e.undo()
  expect(e.doc).toBe(doc)
  expect(e.ids).toEqual(ids)
  expect(e.hasChanges).toBe(false)
  expect(e.canUndo).toBe(false)
  e.redo()
  expect(e.doc).toBe(after)
  e.select(a.id,false,true)
  e.drop()
  expect(e.primary!.pos[1]).toBe(0)
  expect(e.doc.parts[1].pos[1]).toBe(.18)
})

it('leaves a blocked, off-stage or attached selection and its history unchanged',()=>{
  const base=part('support',[0,0,0])
  const immersed=part('weight',[0,.05,0])
  const outside=part('marble',[5,.63,.1])
  const cord=part('cord',[.3,.52,0],{ends:[{part:base.id,body:'base',local:[0,.08,0]},null]})
  const doc=machine([base,immersed,outside,cord])
  const e=new Editor(doc)
  for (const p of [undefined,base,immersed,outside,cord]) {
    e.select(p?.id)
    expect(e.drop()).toHaveProperty('problem')
    expect(e.doc).toBe(doc)
    expect(e.canUndo).toBe(false)
  }
  const shelf=part('support',[0,.4,0])
  const stuck=part('marble',[0,.41,0])
  expect(dropToSurface(machine([shelf]),[stuck])).toMatchObject({problem:expect.stringContaining('overlaps')})
})

it('lowers only the insertion preview, keeps its finish choice and resets on a new point',()=>{
  const doc=machine([])
  const trial=new Insertion(catalog,doc,undefined,[0,0,0],true,catalog.choose('marble'))
  trial.point({surface:[.023,.387,.01]})
  const before=trial.plan!.part
  expect(trial.drop()).toBeUndefined()
  expect(trial.plan!.part).toEqual({...before,pos:[.023,0,.01]})
  expect(trial.ready).toBe(true)
  trial.configure({...trial.choice!,finish:'steel'})
  expect(trial.plan!.part.pos[1]).toBe(0)
  expect(trial.plan!.part.material).toBe('steel')
  trial.point({surface:[.057,.128,.26]})
  expect(trial.plan!.part.pos[1]).toBe(.128)
  expect(doc.parts).toHaveLength(0)
})

it('seats every catalogue preset on a clear flat base, including mechanisms with an offset origin',()=>{
  for (const family of catalog.families) for (const variant of family.variants) {
    const recipe=catalog.sample(catalog.choose(family.id,variant.id))
    const [lifted]=translate([recipe],[0,.41,0])
    const p=drop(lifted,[],'room')
    expect(volume(p).aabb.min.y,family.id+'/'+variant.id).toBeCloseTo(0,8)
    expect(p.pos[1]).toBeCloseTo(minimumOriginY('room',p),8)
    expect(openMounts(machine([p],'room')).map(m=>m.name)).toEqual([])
  }
  const plinth=part('support',[0,0,0],{length:.5,width:.3})
  for (const kind of ['springscale','siphon','screw','lid'] as const) {
    const p=drop(part(kind,[0,.4,0]),[plinth])
    expect(volume(p).aabb.min.y).toBeCloseTo(plinth.height,8)
    expect(openMounts(machine([plinth,p])).map(m=>m.name)).toEqual([])
  }
})
