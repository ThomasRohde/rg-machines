// The original take belongs to the user. Run this extra diagnostic with
// a local copy, a film exported from that take, and a fresh Director film.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Mesh,Vector3} from 'three/webgpu'
import {midnightHash} from './listening/scenes.mjs'
import {cordSides,divisions} from '../src/art/cable-curve.ts'
import {readMovie} from '../src/documents/movie.ts'
import {jackDeck,jackSeat} from '../src/props/toy-layout.ts'
import {Sculpture} from '../src/viewport/sculpture.ts'
import {recordingInfo} from '../renderer/cli.ts'
import {compileScene} from '../renderer/scene.ts'

const [input,replay,fresh,...extra]=process.argv.slice(2)
if(!fresh||extra.length)throw Error('node scripts/check-midnight.mjs ORIGINAL.rgtake REPLAY.rgfilm FRESH.rgfilm')
const bytes=readFileSync(input)
assert.equal(createHash('sha256').update(bytes).digest('hex'),midnightHash)
const reference=await readMovie(bytes)
const older=await readMovie(readFileSync(replay))
const newer=await readMovie(readFileSync(fresh))
assert.deepEqual(recordingInfo(reference.take),{
  parts:11,tracks:17,signal:18,impact:20,bell:0,chime:0,roll:0,
})
assert.equal(reference.take.fps,60)
assert.equal(reference.take.duration,4.6)
assert.equal(reference.mix,undefined)
assert.deepEqual(older.take,reference.take)
assert.equal(newer.take.fps,240)
assert.deepEqual(newer.take.keys,reference.take.keys)
assert.deepEqual(newer.take.machine,reference.take.machine)
const triggers=t=>t.hits.filter(h=>h.type==='signal').map(h=>h.a)
assert.deepEqual(triggers(newer.take),triggers(reference.take))
for(const film of [older,newer]){
  assert.deepEqual(film.choices,{speed:1,camera:'Director',scenery:true,muted:false})
  assert.equal(film.mix.length,44+Math.ceil(48000*film.take.duration)*4)
  assert.deepEqual(film.shots.map(s=>s.label),reference.shots.map(s=>s.label))
  const {take}=film
  assert.equal(take.duration,reference.take.duration)
  const scene=compileScene(take,[2.65,0,take.duration,2.65])
  assert.deepEqual(scene.objects.filter(o=>o.index!==undefined).map(o=>o.key),take.keys)
  assert.ok(scene.objects.every(o=>!o.shapes.length&&o.sections?.length))
  const model=new Sculpture()
  try{
    model.update(take.machine.parts,[])
    console.log(take.fps+' Hz',recordingInfo(take),inspect(model,take))
  }finally{model.dispose()}
}

// Four samples per solver tick, even on the older 60 Hz recording. Test
// actual passenger vertices against the deck and a box enclosing the lid,
// including its underside medallion. The axle runs inside the pivot sleeve.
function inspect(model,take){
  const root=key=>model.root.children.find(n=>n.userData.key===key)
  const lid=root('jack:1'),plate=root('jack:2'),rider=root('jack:3')
  const jack=take.machine.parts.find(p=>p.id==='jack')
  const d=jack.length,deck=jackDeck(jack)+.004*d,pivot=jackSeat(jack)
  const coords=[],point=new Vector3()
  model.root.updateMatrixWorld(true)
  rider.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh))return
    const toBody=rider.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    const v=mesh.geometry.attributes.position
    for(let i=0;i<v.count;i++){
      point.fromBufferAttribute(v,i).applyMatrix4(toBody)
      coords.push(point.x,point.y,point.z)
    }
  })
  assert.ok(coords.length)
  const cables=take.machine.parts.filter(p=>p.kind==='cord').map(p=>{
    const mesh=root(p.id+':base').children.find(n=>n instanceof Mesh&&
      n.geometry.attributes.position.count===(divisions+1)*cordSides)
    return {p,mesh,centres:Array.from({length:divisions+1},()=>new Vector3())}
  })
  assert.equal(cables.length,2)
  let above=Infinity,cover=Infinity,slip=0,bow=0,lengthError=0
  const hz=take.hz*4
  for(let tick=0;tick<=Math.round(take.duration*hz);tick++){
    model.sample(take,tick/hz)
    model.root.updateMatrixWorld(true)
    const seat=plate.matrixWorld.clone().invert().multiply(rider.matrixWorld).elements
    slip=Math.max(slip,Math.hypot(seat[12],seat[13]-pivot,seat[14]))
    bow=Math.max(bow,Math.atan2(seat[1],seat[0]))
    const m=lid.matrixWorld.clone().invert().multiply(rider.matrixWorld).elements
    for(let i=0;i<coords.length;i+=3){
      const x=coords[i],y=coords[i+1],z=coords[i+2]
      above=Math.min(above,seat[1]*x+seat[5]*y+seat[9]*z+seat[13]-deck)
      const u=m[0]*x+m[4]*y+m[8]*z+m[12]
      const v=m[1]*x+m[5]*y+m[9]*z+m[13]
      const w=m[2]*x+m[6]*y+m[10]*z+m[14]
      cover=Math.min(cover,Math.max(Math.abs(v)-.06*d,Math.abs(w)-.533*d,u-.052*d,-u-.97*d))
    }
    for(const {p,mesh,centres} of cables){
      const v=mesh.geometry.attributes.position
      let length=0
      for(let i=0;i<=divisions;i++){
        const j=i*cordSides
        centres[i].fromBufferAttribute(v,j).add(point.fromBufferAttribute(v,j+cordSides/2))
          .multiplyScalar(.5).applyMatrix4(mesh.matrixWorld)
        if(i)length+=centres[i].distanceTo(centres[i-1])
      }
      for(const [i,e] of p.ends.entries()){
        point.fromArray(e.local).applyMatrix4(root(e.part+':'+e.body).matrixWorld)
        assert.ok(centres[i*divisions].distanceTo(point)<1e-6,'Detached cord '+p.id)
      }
      lengthError=Math.max(lengthError,Math.abs(length-Math.max(p.length,centres[0].distanceTo(centres[divisions]))))
    }
  }
  assert.ok(slip<.021*d&&above>.005&&cover>.0015&&bow>.55,'Jack clearance or incomplete bow')
  assert.ok(lengthError<1e-6,'Incorrect paid length')
  return {hz,vertices:coords.length/3,above,cover,slip,bowDegrees:bow*180/Math.PI,lengthError}
}
