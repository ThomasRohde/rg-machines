import {beforeAll,expect,it} from 'vitest'
import {Group,Mesh,Vector3} from 'three/webgpu'
import {Build,disposeGroup} from '../src/art/craft'
import {releaseDetails} from '../src/art/detail'
import {retainPalette} from '../src/art/materials'
import {drawStop} from '../src/art/rebound'
import {bodies} from '../src/physics/layout'
import {stopStock} from '../src/props/wire-layout'
import {basin} from '../src/art/water-pool'
import {part} from '../src/collection/tools'
import {turnedRim} from '../src/props/rig'
import {watertight} from './catalog-solids'

beforeAll(()=>retainPalette())

it('turns the coin through both poles and keeps a split flange sharp without collapsed wedges',()=>{
  const steps=112
  for(const bore of [0,.003]){
    const b=new Build()
    const stock=turnedRim(.038,.004,bore,.0004)
    b.turn(stock,'brass',steps)
    const group=b.finish('Stamped face')
    try{
      const g=(group.children[0] as Mesh).geometry
      const {position:p,normal,uv}=g.attributes,n=stock.length
      expect(p.count).toBe((steps+1)*n)
      expect(uv.count).toBe(p.count)
      expect(uv.getX(0)).toBe(0)
      expect(uv.getX(n*steps)).toBe(1)
      const id=g.getIndex()!
      const a=new Vector3(),u=new Vector3(),v=new Vector3()
      let area=Infinity,cap=0
      for(let j=0;j<id.count;j+=3){
        a.fromBufferAttribute(p,id.getX(j))
        u.fromBufferAttribute(p,id.getX(j+1)).sub(a)
        v.fromBufferAttribute(p,id.getX(j+2)).sub(a)
        area=Math.min(area,u.cross(v).length())
        if(u.x===0&&u.z===0)cap+=Math.abs(u.y)/2
      }
      expect(area).toBeGreaterThan(1e-14)
      expect(cap).toBeGreaterThan(.0016)
      if(bore){
        // The last two normals meet at the lip, not on a bevel.
        expect(normal.getY(n-3)).toBeCloseTo(1,6)
        expect(normal.getZ(n-2)).toBeCloseTo(-1,6)
      }else{
        expect(normal.getY(0)).toBeCloseTo(-1,6)
        expect(normal.getY(n-1)).toBeCloseTo(1,6)
      }
    }finally{disposeGroup(group)}
  }
})

it('meets the ferrule with a spherical bumper and a single smooth crown',()=>{
  const stop=part('doorstop','spring',[0,0,0])
  const b=new Build()
  const {arm,d}=stopStock(stop)
  drawStop(b,stop,bodies(stop).find(body=>body.motion!=='fixed')!)
  const group=b.finish('Stop')
  try{
    const g=(group.children.find(c=>c.name.endsWith('/rubber')) as Mesh).geometry
    const {position:p,normal}=g.attributes
    let low=Infinity,tilt=0,peak=0
    const spoke=new Vector3(),n=new Vector3()
    for(let i=0;i<p.count;i++){
      spoke.fromBufferAttribute(p,i)
      spoke.y-=arm
      low=Math.min(low,spoke.y)
      if(spoke.y>.27499*d)peak++
      tilt=Math.max(tilt,spoke.normalize().distanceTo(n.fromBufferAttribute(normal,i)))
    }
    expect(low).toBeCloseTo(-.172*d,7)
    expect(peak).toBeGreaterThan(0)
    expect(tilt).toBeLessThan(1e-5)
    expect(g.index!.count/3).toBe(72*(31*2-1))
  }finally{disposeGroup(group)}
})

it('keeps the active valve pool closed from the first wet ring through a full bowl and back',()=>{
  const host=new Group()
  const fill=basin(host,part('stopcock','tap',[0,0,0]))
  const layer=host.children[0]
  const g=(layer.children[0] as Mesh).geometry
  const indices=g.index!.array
  try{
    for(const level of [.0001,.02,.08,.23,.44,.74,.995,1,.46,0,.001]){
      fill(.36,level)
      expect(layer.visible).toEqual(level>0)
      if(level)watertight({vertices:g.attributes.position.array,indices})
    }
  }finally{releaseDetails(host)}
})
