import {expect,it,vi} from 'vitest'
import {machine,part} from '../src/collection/tools'
import {splitFinish} from '../src/art/split-finish'
import {Turning} from '../src/props/turning'
import {simulate} from '../src/physics/simulate'
import {Sculpture} from '../src/viewport/sculpture'
import {workshopMeshes} from '../renderer/mesh'

it('partitions a porous skin without duplicate faces or sliding UVs on a reverse seek',async()=>{
  const take=await simulate(machine('Paint',[part('tank','frame',[0,0,0])],1))
  const panel=new Turning(4)
  for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])panel.point([x,y,0],x*.5,y*.25,[0,0,1])
  panel.triangle(0,1,2,'crumb')
  panel.triangle(2,3,0,'crumb')
  const field=new Float32Array([0,1,1,0])
  const sample=Sculpture.prototype.sample
  let split:ReturnType<typeof splitFinish>|undefined
  const spy=vi.spyOn(Sculpture.prototype,'sample').mockImplementation(function(this:Sculpture,take,t){
    sample.call(this,take,t)
    split??=splitFinish(this.root.children[0] as import('three/webgpu').Group,panel,'crumb','buoy')
    split(field,t)
  })
  const times=[0,.234,1,.5,.234,0,1]
  const frames:Float32Array[]=[],grain:number[]=[]
  try{
    const sections=workshopMeshes(take,new Set(['frame']),times,(type,data)=>{
      if(type==='flex')frames.push(data as Float32Array)
      if(type==='grain')grain.push(data.byteLength)
    }).get('frame:base')!.filter(s=>s.flex)
    expect(grain).toEqual([256*256*4])
    const layers=sections.filter(s=>s.topology&&s.porous)
    expect(layers.map(s=>s.finish)).toEqual(['crumb','buoy'])
    for(const [side,s] of layers.entries()){
      const at=(i:number)=>frames[i*sections.length+sections.indexOf(s)]
      expect(Buffer.from(at(1).buffer).equals(Buffer.from(at(4).buffer))).toBe(true)
      for(const [i,t] of times.entries()){
        const [n,m]=s.topology![i],p=at(i)
        const faces=new Uint32Array(p.buffer,32*n)
        expect(faces).toHaveLength(3*m)
        expect(faces.every(k=>k<n)).toBe(true)
        for(let v=0;v<n*8;v+=8){
          expect(p[v+5]).toBe(1)
          expect(p[v+6]).toBe(p[v]*.5)
          expect(p[v+7]).toBe(p[v+1]*.25)
        }
        let area=0
        for(let f=0;f<3*m;f+=3){
          const a=faces[f]*8,b=faces[f+1]*8,c=faces[f+2]*8
          const twice=(p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1])
          expect(twice).toBeGreaterThan(0)
          area+=twice*.5
        }
        expect(area).toBeCloseTo(side?1-t:t,6)
      }
    }
  }finally{spy.mockRestore()}
})
