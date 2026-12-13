import { expect, it } from 'vitest'
import { Editor } from './editor'
import { makePart } from '../physics/layout'
import { breakfast } from '../physics/examples'
import { simulate } from '../physics/simulate'
import { checkedTake, machineFrom, designLink, readLink } from './format'
import { placementProblem } from './placement'

it('clears the unsaved marker on undo or redo to the last saved revision', () => {
  const editor = new Editor(breakfast())
  editor.select(editor.doc.parts.find(p=>p.kind==='lever')!.id)
  editor.remove()
  expect(editor.hasChanges).toBe(true)
  editor.undo()
  expect(editor.hasChanges).toBe(false)
  editor.shift([.001,0,0])
  editor.markSaved()
  const saved = editor.doc
  // Two quick nudges should never merge across a save.
  editor.shift([.001,0,0])
  editor.undo()
  expect(editor.doc).toBe(saved)
  expect(editor.hasChanges).toBe(false)
  editor.undo()
  expect(editor.hasChanges).toBe(true)
  editor.redo()
  expect(editor.hasChanges).toBe(false)
})

it('protects an unsaved draft even after undoing every new change', () => {
  const editor = new Editor(breakfast(),true)
  editor.select(editor.doc.parts[0].id)
  editor.remove()
  editor.undo()
  expect(editor.hasChanges).toBe(true)
  editor.markSaved()
  expect(editor.hasChanges).toBe(false)
})

it('appends, groups, shifts and undoes without mutating earlier revisions', () => {
  const editor = new Editor({version:1,name:'Study',space:'room',parts:[],views:[],duration:4})
  editor.add('weight',makePart('weight','first'))
  editor.add('weight',{...makePart('weight','second'),pos:[0,0,.1]})
  const from = editor.doc
  editor.select('first',true)
  editor.group()
  editor.select('second')
  expect(editor.ids).toEqual(['first','second'])
  editor.shift([0.001,0,0])
  expect(from.parts[0].pos[0]).toBe(0)
  expect(editor.doc.parts[1].pos[0]).toBe(0.001)
  editor.undo()
  expect(editor.doc.parts[1].pos[0]).toBe(0)
  editor.redo()
  editor.duplicate()
  expect(editor.doc.parts.length).toBe(4)
  editor.remove()
  editor.undo()
  expect(editor.ids.length).toBe(2)
  editor.undo()
  editor.undo()
  editor.undo()
  expect(editor.doc).toBe(from)
})
it('offers a free marble when automatic seating is turned off',()=>{
  const e=new Editor({version:1,name:'Free',space:'table',parts:[],views:[],duration:4})
  e.add('ramp')
  e.add('marble',undefined,[.2,0,.1],false)
  expect(e.primary!.pos).toEqual([.2,0,.1])
})
it('can build a physical chain from the plain shelf', async () => {
  const e = new Editor({version:1,name:'Fresh start',space:'table',parts:[],views:[],duration:4})
  e.add('ramp')
  e.add('marble')
  e.add('domino')
  e.add('bell')
  const document = machineFrom(e.doc)
  const copy = await readLink(new URL(await designLink(document,'http://localhost/')).hash)
  expect(copy).toEqual(document)
  const take = await simulate(copy)
  expect(checkedTake(take,take.samples).keys.length).toBe(9)
  expect(take.hits.some(h=>h.type==='bell' && [h.a,h.b].includes(document.parts[2].id))).toBe(true)
  e.select(document.parts[2].id)
  e.remove()
  const interrupted = await simulate(e.doc)
  expect(interrupted.hits.some(h=>h.type==='bell')).toBe(false)
})
it('recognizes the breakfast machine at rest', () => {
  const doc = machineFrom(breakfast())
  expect(placementProblem(doc.parts)).toBeUndefined()
})

it('reseats an existing marble when the track profile changes and rotates a group as one',()=>{
  const e = new Editor({version:1,name:'Study',space:'table',parts:[],views:[],duration:4})
  e.add('ramp')
  e.add('marble')
  const [ramp,ball]=e.doc.parts
  e.select(ramp.id)
  e.modify(ramp,{height:.16})
  expect(e.doc.parts[1].pos[1]).toBeGreaterThan(ball.pos[1])
  e.seatMarble(e.primary!)
  expect(e.doc.parts.length).toBe(2)
  expect(e.primary?.id).toBe(ball.id)
  e.select(ramp.id,true)
  e.group()
  const before=e.doc
  e.modify(e.primary!,{yaw:Math.PI/2})
  expect(e.doc.parts[1].pos[2]).toBeGreaterThan(.1)
  expect(e.doc.parts[1].yaw).toBeCloseTo(Math.PI/2)
  expect(placementProblem(e.doc.parts)).toBeUndefined()
  e.undo()
  expect(e.doc).toBe(before)
})

it('prefers a copy on the board to a clear position over the edge',()=>{
  const e = new Editor({version:1,name:'Study',space:'table',parts:[],views:[],duration:4})
  const base=makePart('support','leg')
  e.add('support',{...base,pos:[0,0,.192]})
  e.duplicate()
  expect(e.primary!.pos[2]).toBeLessThan(.192)
  expect(e.primary!.pos[1]).toBe(0)
  expect(placementProblem(e.doc.parts)).toBeUndefined()
})
it('duplicates both ways around occupied space and preserves the preview result on reload',()=>{
  const editor = new Editor({version:1,name:'Study',space:'table',parts:[],views:[],duration:4})
  editor.add('marble')
  const original=editor.primary!
  for(let n=0;n<6;n++){
    editor.select(original.id)
    editor.duplicate()
    expect(placementProblem(editor.doc.parts)).toBeUndefined()
    expect(placementProblem(structuredClone(editor.doc).parts)).toBeUndefined()
  }
  expect(new Set(editor.doc.parts.map(p=>p.name)).size).toBe(7)
})
