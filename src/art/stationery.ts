import { CylinderGeometry } from 'three/webgpu'
import type {Part} from '../model.ts'
import {bookStock,ferrule,hexSide,nib,rubber} from '../props/pencil-layout.ts'
import {face,rotateX,yaw} from '../props/rig.ts'
import type {Build} from './craft.ts'
import {inlaid,Plate} from './joinery.ts'
import type {Surface} from './materials.ts'

const pi=Math.PI
const sides=[-1,1]

/** The six printed flats and the crimped ferrule share one profile. */
export function pencil(b:Build,p:Part) {
  const r=p.length/2,w=p.width,h=r*hexSide
  const paint=p.material==='red'?'scarlet':'sunflower'
  b.at([0,0,0],face,()=>{
    const hex=(radius:number):[number,number][]=>Array.from({length:6},(_,i)=>
      [radius*Math.cos(i*pi/3),radius*Math.sin(i*pi/3)])
    const taper=(a:number,y0:number,c:number,y1:number,m:Surface)=>{
      const g=new CylinderGeometry(c*r,a*r,(y1-y0)*w,6,1,true,pi/6).toNonIndexed()
      g.computeVertexNormals()
      b.add(g.translate(0,(y0+y1)*w/2,0),m)
    }
    taper(.036,-.5,.22,-.486,'soot')
    taper(.22,-.486,1,nib,'birch')
    b.at([0,-w/2,0],face,()=>new Plate(b,0,0,hex(.036*r)).flat('soot'))
    for(let i=0;i<6;i++)b.at([0,(nib+ferrule)*w/2,0],yaw(i*pi/3),()=>{
      b.at([0,0,h],undefined,()=>{
        const side=new Plate(b,r/2,(ferrule-nib)*w/2)
        if(i%2===0){
          side.line(0,-.045*w,r*.16,.536*w,'parchment')
          for(let j=0;j<3;j++)side.line(0,(.273+j*.03)*w,r*.38,.012*w,'brassRim')
        }
        side.flat(paint)
      })
    })
    // The crimp and eraser continue the same six striking faces.
    // A round end bearing on the bed changes the release on a steep book.
    const d=rubber-ferrule
    let edge=ferrule
    for(const a of [.056,.172,.75,.866]){
      const z=ferrule+d*a
      taper(1,edge,1,z,'brass')
      taper(1,z,.98,z+d*.016,'bronze')
      taper(.98,z+d*.016,.98,z+d*.051,'brassRim')
      taper(.98,z+d*.051,1,z+d*.074,'brassRim')
      edge=z+d*.074
    }
    taper(1,edge,1,rubber,'brass')
    const lip=Math.min(.09*r/w,.013)
    taper(1,rubber,1,.5-lip,'persimmon')
    taper(1,.5-lip,.985,.5-.45*lip,'persimmon')
    taper(.985,.5-.45*lip,.936,.5,'persimmon')
    b.at([0,w/2,0],rotateX(-pi/2),()=>new Plate(b,0,0,hex(.936*r)).flat('persimmon'))
  })
}

/** A thin paper jacket fits over two exposed rubber ends. The printed
 * bars follow its proportions, even on a short, exceptionally wide block. */
export function eraser(b:Build,p:Part) {
  const {length:l,height:h,width:w}=p
  const t=Math.min(l,h,w)
  const coat=p.material==='ivory'?'wax':'rubber'
  const fold=t*.052,skin=t*.012
  b.box([l,h-2*skin,w-2*skin],[0,0,0],coat,t*.145,5)
  const border=(plate:Plate,span:number)=>{
    for(const k of sides)plate.line(k*l*.223,0,l*.027,(span-2*fold)*.956,'parchment')
  }
  const face=(plate:Plate)=>{
    border(plate,h)
    plate.line(0,0,.248*l,h*.149,'parchment')
  }
  inlaid(b,[l*.556,h,w],[l*.051,0,0],'cerulean',fold,{
    top:plate=>{
      border(plate,w)
      for(const i of [-1,0,1])plate.line(i*.103*l,0,l*.052,w*.63,i?'parchment':'sunflower',.103*l)
    },
    bottom:plate=>border(plate,w),front:face,back:face,
  })
}

/** Ink is cut into a planar page. Concentric printing uses nested
 * holes, including dots set between neighbouring orbit lines. */
function print(plate:Plate,length:number,width:number,sign:number){
  const u=length*.5,v=width*.5
  const x=u*.411,y=0,r=Math.min(u*.391,v*.686)
  for(let i=0;i<9;i++){
    const run=u*(.492+.285*Math.abs(Math.sin(i*3.76)))
    plate.line(-u*.888+run*.5,(i-4.6)*v*.163,run,v*.029,'cord')
  }
  plate.line(-u*.585,v*.789,u*.60,v*.064,'red')
  const orbit=(p:Plate,i:number)=>{
    const radius=r*(.31+.23*i)
    p.disk(x,y,radius,'teal',rim=>{
      rim.disk(x,y,radius-r*.026,'parchment',paper=>{
        const angle=i*2.35+sign*.73,d=radius-r*.11
        paper.disk(x+d*Math.cos(angle),y+d*Math.sin(angle),r*.052,'red')
        if(i)orbit(paper,i-1)
        else paper.disk(x,y,r*.09,'sunflower')
      },80)
    },80)
  }
  orbit(plate,3)
  for(const a of sides)plate.line(.41*u,a*v*.813,.741*u,v*.014,'cord')
}

export function hardback(b:Build,p:Part) {
  const {length:l,height:h,width:w,material:m}=p
  const {cover,pages,level,rot}=bookStock(p)
  b.at([0,level,0],rot,()=>{
    b.box(cover.size,[0,(-h+cover.size[1])/2,0],m,Math.min(.00035,h*.03),4)
    const pageW=pages.size[2]/2-.012*w,pageL=pages.size[0]
    // A cloth hinge runs under the red ribbon, between the two page stacks.
    b.box([.98*l,.771*h,.024*w],[0,.0755*h,0],m,Math.min(w*.003,h*.03))
    for(const a of sides){
      const z=a*(pageW*.5+.012*w)
      for(let j=0;j<5;j++){
        const d=h*.152
        b.box([pageL*(j%2?.998:1),d,pageW],[0,-.31*h+(j+.5)*d,z],j%2?'linen':'parchment',
          Math.min(h*.013,w*.003),2)
      }
      const radius=Math.min(.012*h,.003*w)
      inlaid(b,[pageL,h*.05,pageW],[0,h*.475,z],'parchment',radius,{
        top:plate=>print(plate,pageL-radius*2,pageW-radius*2,a),
      })
    }
    b.box([l*.657,h*.035,w*.022],[l*.169,h*.4785,0],'scarlet',Math.min(h*.006,w*.002))
    b.box([l*.008,h*.27,w*.022],[l*.4935,h*.326,0],'red',Math.min(h*.009,w*.002))
  })
}
