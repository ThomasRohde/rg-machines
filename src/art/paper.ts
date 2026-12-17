import * as T from 'three/webgpu'
import type { Part } from '../model.ts'
import { sides,turn } from '../props/rig.ts'
import { bandSteps,blowerStock,flagStock,paperPoint,printBands,vaneAngle,wing } from '../props/wish-layout.ts'
import { type Build,front,right } from './craft.ts'
import { age,drive,own } from './detail.ts'
import { inlaid,type Plate } from './joinery.ts'
import { surface,type Surface } from './materials.ts'

export function wheel(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p,r=l*.5
  if(fixed){
    b.at([0,0,-w*.75],undefined,()=>{
      const y=h*.065
      b.turn([[0,0],[.564*w,0],[.609*w,y*.138],[.62*w,y*.433],
        [.601*w,y*.799],[.583*w,y*.922],[.53*w,y],[0,y]],'walnut',72)
      b.cylinder(w*.105,h-y,[0,(h+y)*.5,0],'maple',48)
      b.turn([[w*.184,y],[w*.188,y*1.355],[w*.154,y*1.424],[w*.132,y*1.96],
        [w*.107,y*2.02]],'brass')
    })
    b.at([0,h,0],front,()=>{
      b.turn([[0,-w*.946],[w*.118,-w*.927],[w*.152,-w*.894],
        [w*.152,-w*.625],[w*.108,-w*.604],[w*.08,-w*.604],[w*.08,0]],'brass')
      b.cylinder(w*.116,w*.121,[0,-w*.29,0],'bronze',48)
    })
    return
  }
  const pigment:Surface[]=p.material==='red'?['scarlet','sunflower','teal','cerulean','persimmon','lilac']:
    ['teal','sunflower','cerulean']
  for(let i=0;i<6;i++)b.at([0,0,0],turn(vaneAngle(i)),()=>{
    const rib=r*.046
    for(const s of sides){
      const {prism,t}=wing(p,s)
      const xyz:number[]=[],uv:number[]=[]
      // A shared crease on top of a timber rib. No interior wall on
      // the seam. The underside is real paper, including on the rear.
      for(const [a,c,d] of [[0,1,2],[5,4,3],[0,3,1],[1,3,4],[1,4,2],
        [2,4,5],[2,5,0],[0,5,3]]){
        if([a,c,d].every(k=>prism[k][1]===0))continue
        for(const k of [a,c,d]){
          const [x,y,z]=prism[k]
          xyz.push(x,y,z)
          uv.push(x/r,.5+y/r)
        }
      }
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geometry.computeVertexNormals()
      b.add(geometry,pigment[i%pigment.length])
      if(s>0)b.box([r*.717,rib,w*.073],[r*.523,0,-w*.0365-t*.586],'birch',Math.min(rib,w*.073)*.18)
    }
  })
  b.at([0,0,0],front,()=>{
    b.turn([[0,-w*.22],[r*.142,-w*.22],[r*.18,-w*.184],[r*.18,w*.186],
      [r*.159,w*.22],[0,w*.22]],'brass',64)
    b.screw([0,w*.22,0],r*.119,undefined,'brassRim')
  })
  // The second vane points straight up in the rest pose. The pin goes
  // through that spar and the brass eye spreads the load on its fold.
  b.at([0,r*.78,0],front,()=>{
    b.cylinder(l*.0275,w*.86,[0,w*.378,0],'brass',48)
    b.cylinder(l*.039,w*.052,[0,w*.014,0],'brassRim',48)
    b.ball(l*.044,[0,w*.823,0],'scarlet',48)
  })
}

export function flag(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const {stock:s,pole,finial,top}=flagStock(p)
  if(fixed){
    const bore=pole*1.081
    inlaid(b,[l,h*.17,w],[0,h*.085,0],'walnut',Math.min(h*.015,w*.08,l*.052),{
      top:face=>{
        face.circle(-l*.33,0,bore,56)
        for(const z of sides)face.screw(l*.347,w*.28*z,Math.min(w*.084,l*.057),'bronze')
      },
    })
    b.at([-l*.33,0,0],undefined,()=>{
      b.turn([[0,h*.005],[bore,h*.005],[bore,h*.53],[s*.222,h*.53],
        [s*.255,h*.512],[s*.255,h*.493],[s*.231,h*.487],
        [s*.231,h*.21],[s*.255,h*.193],[s*.255,h*.17],[bore,h*.17]].reverse() as [number,number][],'bronze',56)
      for(const y of [.233,.447])b.turn([[s*.229,h*(y-.016)],[s*.255,h*(y-.012)],
        [s*.255,h*(y+.012)],[s*.229,h*(y+.016)]],'brassRim',56)
    })
    return
  }
  b.cylinder(pole,top+h*.59,[0,(top-h*.59)*.5,0],'brass',48)
  b.ball(finial,[0,top,0],'brassRim')
  const span=l*.82-pole
  const paint=(reverse:boolean)=>(face:Plate)=>{
    // Inlay one checked field. Each square has one owner, with no
    // raised edges for the marble to roll through.
    const dx=span*.15,dy=h*.071
    for(let i=0;i<6;i++)for(let j=0;j<3;j++)if((i+j)%2===0)
      face.line((reverse?-1:1)*dx*(i-2.5),dy*(j-1),dx*.982,dy*.982,'parchment')
  }
  const shade=p.material==='red'?'scarlet':'teal'
  inlaid(b,[span,h*.24,w*.08],[pole+span*.5,h*.065,0],shade,
    Math.min(w*.011,h*.006,span*.011),{front:paint(false),back:paint(true)})
  for(const y of [-.028,.158])
    b.cylinder(pole*1.23,h*.037,[0,h*y,0],'brassRim',48)
}

export function mouthpiece(b:Build,p:Part){
  const {length:l,height:h,width:w}=p
  const shade=p.material==='red'?'scarlet':'teal'
  inlaid(b,[l*.35,h*.12,w],[0,h*.06,0],'maple',Math.min(h*.016,w*.065),{
    top:plate=>{for(const s of sides)plate.screw(l*.111*s,0,Math.min(w*.073,l*.033),'bronze')},
  })
  b.cylinder(w*.11,h*.88-w*.261,[0,h*.56-w*.1305,0],'brass',40)
  b.turn([[w*.164,h*.12],[w*.164,h*.153],[w*.135,h*.166],[w*.11,h*.189]],'bronze')
  b.at([0,h,0],right,()=>{
    b.turn([[w*.16,-l*.28],[w*.26,-l*.28],[w*.29,-l*.261],
      [w*.29,l*.098],[w*.23,l*.127],[0,l*.127]],shade,64)
    b.turn([[0,-l*.18],[w*.16,-l*.18],[w*.16,-l*.28]],'soot',64)
    for(const x of [-.209,.067])
      b.turn([[w*.289,l*(x-.027)],[w*.31,l*(x-.021)],[w*.31,l*(x+.021)],
        [w*.289,l*(x+.027)]],'sunflower',64)
  })
  const thickness=blowerStock(p,0).thickness
  inlaid(b,[l*.032,w*.275,w*.98],[l*.124,h,0],shade,Math.min(w*.015,l*.004),{
    right:plate=>plate.line(0,0,w*.925,thickness*1.113,'soot'),
  })
}

type Roll=ReturnType<typeof blowerStock>

/** Two surfaces retain the same indexed cross-sections while the roll
 * opens and rewinds. Split normals at the cut edges of the paper. */
export function playBlower(g:T.Group,p:Part){
  const stripes=printBands,steps=bandSteps
  const sections=[0,1].map(parity=>{
    const ids=Array.from({length:stripes},(_,i)=>i).filter(i=>i%2===parity)
    const geo=new T.BufferGeometry()
    const pos=new T.BufferAttribute(new Float32Array(ids.length*(steps+1)*8*3),3).setUsage(T.DynamicDrawUsage)
    const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
    const indices:number[]=[]
    for(const [j,id] of ids.entries()){
      const first=j*(steps+1)*8,last=first+steps*8
      for(let i=0;i<=steps;i++){
        for(let side=0;side<4;side++){
          const k=first+i*8+2*side
          uv.setXY(k,(id+i/steps)/stripes,0)
          uv.setXY(k+1,(id+i/steps)/stripes,1)
          if(i<steps)indices.push(k,k+8,k+1,k+1,k+8,k+9)
        }
      }
      if(!id)indices.push(first,first+2,first+4,first,first+4,first+6)
      if(id===stripes-1)indices.push(last,last+4,last+2,last,last+6,last+4)
    }
    geo.setIndex(indices)
    geo.setAttribute('position',pos)
    geo.setAttribute('uv',uv)
    const mesh=new T.Mesh(geo,surface(!parity?'sunflower':p.material==='red'?'scarlet':'teal'))
    mesh.castShadow=mesh.receiveShadow=true
    g.add(mesh)
    own(g,()=>geo.dispose())
    return (roll:Roll)=>{
      let k=0
      for(const id of ids)for(let i=0;i<=steps;i++){
        const s=(id+i/steps)*roll.total/stripes
        const [x,y]=paperPoint(roll,s,roll.thickness*.5)
        const [a,b]=paperPoint(roll,s,-roll.thickness*.5)
        const z=roll.width*.5
        pos.setXYZ(k++,x,p.height+y,z)
        pos.setXYZ(k++,x,p.height+y,-z)
        pos.setXYZ(k++,x,p.height+y,-z)
        pos.setXYZ(k++,a,p.height+b,-z)
        pos.setXYZ(k++,a,p.height+b,-z)
        pos.setXYZ(k++,a,p.height+b,z)
        pos.setXYZ(k++,a,p.height+b,z)
        pos.setXYZ(k++,x,p.height+y,z)
      }
      pos.needsUpdate=true
      geo.computeVertexNormals()
      geo.computeBoundingBox()
      geo.computeBoundingSphere()
    }
  })
  let last=-1
  drive(g,p,(part,_,take,t)=>{
    const roll=blowerStock(part,age(take,part,t))
    if(roll.flat===last)return
    for(const update of sections)update(roll)
    last=roll.flat
  })
}
