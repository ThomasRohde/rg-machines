import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {Build,disposeGroup} from '../src/art/craft'
import {Plate} from '../src/art/joinery'
import {letter} from '../src/art/lettering'
import {retainPalette} from '../src/art/materials'

beforeAll(()=>retainPalette())

function typeset(char:string,half:0|1|-1=0,sign=1){
  const b=new Build(),card=new Plate(b,.05,.06)
  letter(card,char,0,0,.07*sign,.1*sign,'warmWhite','midnight',half)
  card.flat('midnight')
  const g=b.finish('press')
  let area=0,ink=0,back=0,wrongSide=0
  try{
    const a=new Vector3(),u=new Vector3(),v=new Vector3()
    for(const m of g.children)if(m instanceof Mesh){
      const {attributes:{position},index}=m.geometry
      const at=(i:number)=>index?index.getX(i):i
      for(let i=0;i<(index?.count??position.count);i+=3){
        a.fromBufferAttribute(position,at(i))
        u.fromBufferAttribute(position,at(i+1))
        v.fromBufferAttribute(position,at(i+2))
        const type=m.material.name==='warmWhite'
        if(type)for(const p of [a,u,v])wrongSide=Math.max(wrongSide,-sign*half*p.y)
        const face=u.sub(a).cross(v.sub(a)).z*.5
        area+=Math.abs(face)
        back+=Math.max(0,-face)
        if(type)ink+=face
      }
    }
    expect(back).toBeLessThan(1e-10)
    expect(area,char).toBeCloseTo(.012,8)
    expect(wrongSide).toBeLessThan(1e-9)
    return ink
  }finally{disposeGroup(g)}
}

it('keeps the holes, punctuation and separate strokes through a two-sided split',()=>{
  for(const char of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?.-* '){
    const ink=typeset(char)
    expect(ink>0,char).toBe(char!==' ')
    const base=typeset(char,-1)
    if(char==='-')expect(base).toBeCloseTo(ink,9)
    expect(typeset(char,-1,-1),char).toBeCloseTo(base,9)
    expect(typeset(char,1)+base,char).toBeCloseTo(ink,8)
  }
})
