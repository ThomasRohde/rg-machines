import { beforeAll,expect,it } from 'vitest'
import { Matrix4,Mesh,Vector3 } from 'three/webgpu'
import { retainPalette } from '../src/art/materials'
import { makeBody,disposeBody } from '../src/art/parts'
import { Sculpture } from '../src/viewport/sculpture'
import { bodies } from '../src/physics/layout'
import { part,machine } from '../src/collection/tools'
import { cues } from '../src/cinema/voices'
import { eyelets } from '../src/props/anchors'
import { backRadius,cradleEye,cradleSpread,horseScarf,pendulumArm } from '../src/props/toy-layout'
import { machineFrom } from '../src/documents/format'
import { simulate } from '../src/physics/simulate'
import { replay } from './catalog-check'

beforeAll(()=>retainPalette())

it('binds the top, rocker, reel and all five swinging balls at both pose rates',async()=>{
  const {scene,take,flex}=await replay(machine('Toys',[
    part('top','spinner',[-.275,0,-.136],{tune:{speed:-1800}}),
    part('horse','steed',[-.325,0,.176],{material:'walnut',tune:{lean:-18}}),
    part('yoyo','yo',[.266,0,-.136],{yaw:.61}),
    part('cradle','row',[.253,0,.155],{tune:{draw:76}}),
  ],1.5))
  expect(take.keys).toHaveLength(8)
  const signals=cues(take).map(c=>c.signal)
  expect(signals).toEqual(expect.arrayContaining(['top','horse','yoyo','cradle']))
  expect(scene.objects.filter(o=>o.sections?.some(s=>s.flex)).map(o=>o.key)).toEqual(['yo:base'])
  expect(flex).toHaveLength(4)
  expect(flex[0].some((x,i)=>x!==flex[1][i])).toBe(true)
  expect(scene.objects.find(o=>o.key==='steed:0')!.sections?.map(s=>s.finish))
    .toEqual(expect.arrayContaining(['walnut','teal','brassRim']))
},20000)

it('keeps the string seated on the spinning groove through a tilted rebound and after moving the stand',async()=>{
  const reel=part('yoyo','yo',[.048,.027,-.056])
  const {take}=await replay(machine('Knock',[
    reel,part('support','table',[0,0,0],{length:1.174,width:.347,height:.027}),
    part('bell','bell',[.051,.027,-.047],{length:.061}),
  ],2))
  const rig=new Sculpture()
  try{
    rig.update(take.machine.parts,[])
    const base=rig.root.children.find(g=>g.userData.key==='yo:base')!
    const bob=rig.root.children.find(g=>g.userData.key==='yo:0')!
    const cord=base.children.find(g=>!g.userData.rigid) as Mesh
    const points=cord.geometry.getAttribute('position')
    const center=(i:number)=>{
      const v=new Vector3()
      for(let j=0;j<10;j++)v.add(new Vector3().fromBufferAttribute(points,i+j))
      return v.divideScalar(10)
    }
    const error=()=>{
      const v=center(points.count-10).applyQuaternion(base.quaternion).add(base.position)
        .sub(bob.position).applyQuaternion(bob.quaternion.clone().invert())
      return Math.max(Math.abs(Math.hypot(v.x,v.y)-.00642),Math.abs(v.z))
    }
    const local=new Matrix4(),v=new Vector3()
    let worst=0,tilt=0,clearance=Infinity
    for(let i=0;i<=take.fps*take.duration*2;i++){
      rig.sample(take,i/(take.fps*2))
      worst=Math.max(worst,error())
      rig.root.updateMatrixWorld(true)
      local.copy(bob.matrixWorld).invert().multiply(base.matrixWorld)
      // Probe the actual tube, including every bevel contact during the
      // rebound. Test below and above the disc as well as past its edge.
      for(let j=0;j<points.count;j++){
        v.fromBufferAttribute(points,j).applyMatrix4(local)
        const x=Math.hypot(v.x,v.y)*2/reel.length,z=Math.abs(v.z)/reel.width
        if(x>=1||z>.5)continue
        const lip=x<=.77?.09:x<=.937?.09+.047*(x-.77)/.167:.137+.102*(x-.937)/.063
        const face=x<.566?.44:x<.69?.44+.05*(x-.566)/.124:x<.912?.49:
          x<.962?.482-.03*(x-.912)/.05:.452-.056*(x-.962)/.038
        clearance=Math.min(clearance,Math.max(lip-z,z-face))
      }
      tilt=Math.max(tilt,Math.hypot(bob.quaternion.x,bob.quaternion.y))
    }
    expect(tilt).toBeGreaterThan(.1)
    expect(clearance).toBeGreaterThan(-1e-5)
    expect(worst).toBeLessThan(2e-6)
    rig.update(take.machine.parts.map(p=>p.id==='yo'?{...p,pos:[.2,.15,.06],yaw:1.317}:p),[])
    expect(error()).toBeLessThan(2e-6)
  }finally{rig.dispose()}
},20000)

it('seats both rockers on their rolling arc and keeps the bridle below the muzzle',()=>{
  for(const length of [.093,.186,.465]){
    const p=part('horse','pony',[0,0,0],{length})
    const body=makeBody(p,bodies(p)[0])
    try{
      const eye=eyelets(p).find(e=>e.label==='Bridle')!.eye
      expect(eye.local).toEqual(horseScarf(p))
      expect(eye.local[1]+backRadius(p)).toBeLessThan(length*.499)
      const runner=body.children.find(m=>m instanceof Mesh&&m.material.name==='bunting') as Mesh
      const v=runner.geometry.getAttribute('position')
      for(let tilt=-18;tilt<=18;tilt+=2){
        const a=tilt*Math.PI/180
        let min=Infinity
        for(let i=0;i<v.count;i++)
          min=Math.min(min,v.getX(i)*Math.sin(a)+v.getY(i)*Math.cos(a)+backRadius(p))
        expect(Math.abs(min)).toBeLessThan(.0001)
      }
    }finally{disposeBody(body)}
  }
})

it('allows a full cradle swing between the posts, with each suspension pivot on its axis',()=>{
  for(const [length,height] of [[.0145,.0795],[.029,.159],[.0725,.221],[.0725,.3975]]){
    const p=part('cradle','rack',[0,0,0],{length,height,tune:{draw:76}})
    const [frame,...arms]=bodies(p)
    expect(cradleSpread(p)-.00475-length/2).toBeGreaterThan(.0009)
    expect(height-pendulumArm(p)-length/2).toBeGreaterThan(frame.shapes[0].size[1])
    for(const arm of arms){
      const [ball,...strings]=arm.shapes
      for(const line of strings){
        const end=new Vector3(...line.pos).multiplyScalar(2).sub(new Vector3(...ball.pos))
        expect(Math.hypot(end.x,end.y)).toBeLessThan(1e-8)
        expect(Math.abs(end.z)).toBeCloseTo(cradleEye(p),7)
        expect(cradleSpread(p)-Math.abs(end.z)).toBeGreaterThan(.005)
      }
    }
  }
})

it('allows the displayed maximum and the previous binary boundary without admitting larger stock',()=>{
  const read=(length:number)=>machineFrom(machine('Limits',[part('horse','steed',[0,0,0],{length})]))
  for(const length of [.465,.186*2.5])expect(read(length).parts[0].length).toBe(length)
  expect(()=>read(.465001)).toThrow(/invalid length/)
})

it('keeps spinning points and rims above the room floor, including tall and flat tops',async()=>{
  const tops=[
    part('top','standard',[-2,0,0]),
    part('top','tall',[0,0,0],{length:.031,height:.1975,tune:{lean:32,speed:1800}}),
    part('top','shallow',[2,0,0],{length:.155,height:.0395,tune:{lean:0,speed:80}}),
  ]
  const t=await simulate(machine('Contact',tops,1.8,'room'))
  const s=t.solverSamples!
  for(const [i,p] of tops.entries()){
    let minTip=1,minRim=1
    const r=p.length*.5
    for(let j=i*7;j<s.length;j+=21){
      const up=1-2*(s[j+3]**2+s[j+5]**2)
      const horizontal=Math.sqrt(Math.max(0,1-up*up))
      minTip=Math.min(minTip,s[j+1]-r*.082)
      minRim=Math.min(minRim,s[j+1]+up*p.height*.574-horizontal*r-Math.min(r*.025,p.height*.016))
    }
    expect(minTip).toBeGreaterThan(-.000002)
    expect(minRim).toBeGreaterThan(-.000002)
  }
  // An overhead shelf must not capture a top on the floor below it.
  const shelf=part('support','shelf',[-2,.29,0],{length:.4,width:.32,height:.035})
  const below=await simulate(machine('Below',[tops[0],shelf],.5,'room'))
  expect(below.samples.at(-6)!).toBeLessThan(.01)
})
