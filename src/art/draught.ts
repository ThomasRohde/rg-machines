import * as T from 'three/webgpu'
import type { Surface } from './materials.ts'
import type { BodySpec,Part } from '../model.ts'
import { across,face,sides,rotateX,turn } from '../props/rig.ts'
import { pipe,reedAngle,reedLength,reedPoint,sailSkin } from '../props/draught.ts'
import { bladeCount,sailDims,sailRadius,towStud,tyreOffset } from '../props/wind-layout.ts'
import type { Build } from './craft.ts'
import { drive,age,layer,ring } from './detail.ts'
import { finishTurning } from './turning.ts'
import { inlaid,type Plate } from './joinery.ts'

const zero:[number,number,number]=[0,0,0]
export function whistle(b:Build,p:Part){
  const {length:d,height:h,width:w}=p
  finishTurning(b,pipe(p))
  const r=d*.26,t=d*.069
  b.turn([[0,0],[r*.862,0],[r*.963,t*.089],[r,t*.28],[r,t*.64],[r*.975,t*.84],
    [r*.91,t*.976],[r*.88,t],[0,t]],'walnut',72)
  ring(b,[0,t*.41,0],.997*r,t*.045,'bronze',face,72)
  ring(b,[0,t,0],.74*r,t*.034,'brass',face,72)
  b.turn([[0,t*.92],[w*.32,t*.92],[w*.32,t+.068*w],[w*.267,t+w*.169],
    [.187*w,t+w*.201],[.152*w,t+w*.298],[.14*w,t+.317*w],[0,t+.317*w]],'brass')
  const a=t+.31*w,y=h-.607*w
  b.cylinder(w*.128,y-a,[0,(a+y)*.5,0],'bronze',48)
  // A socket beneath the pipe stops in the outer wall. Nothing crosses
  // the bore or the return behind the three drilled holes.
  b.turn([[0,y-w*.061],[w*.17,y-w*.061],[.18*w,y],[w*.163,y+.036*w],
    [.23*w,h-.44*w],[.224*w,h-.396*w],[0,h-.396*w]],'brass')
  ring(b,[0,y-w*.018,0],.172*w,w*.022,'brassRim',face)
  b.box([.023*d,.032*w,.502*w],[-.4785*d,h+.221*w,0],'bronze',Math.min(.008*w,.005*d))
  for(const z of sides)b.screw([-.4785*d,h+.237*w,z*w*.184],Math.min(.009*d,.042*w))
}

export function playWhistle(g:T.Group,p:Part){
  const w=p.width,l=reedLength(p)
  const blade=new T.BoxGeometry(l,.013*w,.363*w,22,1,1)
  layer(g,b=>b.add(blade,'brassRim'))
  const v=blade.getAttribute('position'),n=blade.getAttribute('normal')
  const rest=v.clone(),normals=n.clone()
  drive(g,p,(_,__,take,t)=>{
    const k=reedAngle(p,age(take,p,t))
    for(let i=0;i<v.count;i++){
      const u=rest.getX(i)/l+.5,angle=k*u,c=Math.cos(angle),s=Math.sin(angle)
      const [x,y]=reedPoint(p,k,u)
      v.setXYZ(i,x-rest.getY(i)*s,y+rest.getY(i)*c,rest.getZ(i))
      const a=normals.getX(i),b=normals.getY(i)
      n.setXYZ(i,a*c-b*s,b*c+a*s,normals.getZ(i))
    }
    v.needsUpdate=n.needsUpdate=true
    blade.computeBoundingSphere()
  })
}

export function louvres(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,f=.062*h
  if(body.motion==='fixed'){
    // The sill butts against the shoes. The cap rests on the jambs.
    for(const shape of body.shapes)b.box(shape.size,shape.pos,'walnut',Math.min(f*.091,d*.0055),3)
    const r=Math.min(d*.021,h*.061)
    for(const a of sides){
      for(const s of sides)b.screw([s*d*.214,f,a*d*.519],r)
      b.screw([0,h,a*d*.527],d*.016)
      for(const s of sides){
        const y=s===1?h-f*1.436:f*1.436
        b.box([d*.179,f*.562,d*.0535],[0,y,a*d*.527],'brass',Math.min(f*.115,d*.004))
        for(const z of sides)b.screw([z*d*.0895,y,a*d*.527],Math.min(d*.009,f*.17),z===1?across:turn(Math.PI/2))
      }
    }
    for(let i=0;i<bladeCount;i++){
      const z=d*((i+.5)/bladeCount-.5)
      ring(b,[0,h,z],.032*d,.003*d,'bronze',face)
      for(const y of [f,h-f])
        b.cylinder(.019*d,h*.0044,[0,y,z],'brass',40)
    }
    return
  }
  const [thick,l,span]=body.shapes[0].size
  const bevel=Math.min(thick*.204,l*.015),band=span-2.8*bevel
  const inlay=(plate:Plate)=>{
    // The inlays stay inside the diagonal of the louvre at every angle.
    for(const sign of sides){
      const y=l*.432*sign
      const r=band*.5,t=l*.0255
      plate.insert([[-r,y-t],[r,y-t],[r,y+t],[-r,y+t]],'brass',strap=>{
        for(const edge of sides)strap.disk(edge*band*.418,y,
          Math.min(l*.014,band*.022),'bronze',undefined,20)
      })
    }
    const ink=p.material==='red'?'parchment':'scarlet'
    plate.line(.317*band,0,.057*band,l*.784,ink)
    plate.line(.249*band,0,.013*band,l*.784,'brass')
  }
  inlaid(b,[thick,l,span],zero,p.material,bevel,{left:inlay,right:inlay},3)
  // Two real pins enter their bearings. Each index mark follows its
  // own shutter, including deflection after an external impact.
  b.cylinder(thick*.421,f*.51,[0,-l*.5,0],'bronze',40)
  b.cylinder(thick*.421,h*.5-l*.5+f*.052,[0,(h+l)*.25-f*.026,0],'bronze',40)
  b.screw([0,h*.5,0],.024*d)
}

/** Spherical tread gives one well-defined point of rolling contact
 * regardless of heading. The grooves are cut below that envelope. */
function wheel(b:Build,p:Part,z:number){
  const r=sailRadius(p),hub=p.material==='red'?'scarlet':'ivory'
  b.at([0,0,z*tyreOffset(p)],rotateX(z*Math.PI*.5),()=>{
    const lathe=(rows:[number,number][],m:Surface)=>b.turn(rows.map(([x,y])=>[x*r,y*r]),m,72)
    const tread:Array<[number,number]>=[[.388,-.86]]
    for(let i=-43;i<=43;i++){
      const v=i/50,j=Math.abs(i)
      tread.push([Math.sqrt(1-v*v)-(j===9||j===17?.014:0),v])
    }
    tread.push([.388,.86],[.388,-.86])
    lathe(tread,'rubber')
    lathe([[0,-.902],[.33,-.902],[.386,-.887],[.414,-.82],[.414,.819],
      [.461,.848],[.481,.868],[.446,.898],[.401,.908],[.362,.896],
      [.348,.875],[0,.875]],hub)
    ring(b,[0,.901*r,0],.387*r,.019*r,'brassRim',face)
    ring(b,[0,-.881*r,0],.231*r,.033*r,'brass',face)
    b.screw([0,.875*r,0],r*.209)
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      b.cylinder(r*.032,r*.024,[r*.284*Math.cos(a),r*.875,r*.284*Math.sin(a)],'bronze',18)
    }
  })
}

export function landYacht(b:Build,p:Part,body:BodySpec){
  const {height:h,length:d,width:w}=p,r=sailRadius(p)
  if(!body.frame){
    b.at(zero,face,()=>b.cylinder(r*.109,2*tyreOffset(p),zero,'steel',40))
    for(const z of sides)wheel(b,p,z)
    return
  }
  const {bottom,top,x,yard,radius}=sailDims(p)
  const deck=body.shapes[0],post=body.shapes[1]
  const edge=Math.min(.012*d,.045*w)
  inlaid(b,deck.size,deck.pos,'walnut',edge,{
    top:plate=>{
      for(const z of sides)plate.line(0,z*.319*w,.895*d,w*.012,'maple')
    },
  },4)
  const topOfDeck=deck.pos[1]+.5*deck.size[1]
  for(const s of sides){
    const spindle=s*d*.337,bush=Math.min(w*.43,w*.388+.14*r)
    b.at([spindle,r,0],face,()=>{
      b.turn([[.014*d,-bush],[.028*d,-bush],[.033*d,-bush*.913],[.039*d,-bush*.849],
        [.039*d,bush*.849],[.033*d,bush*.913],[.028*d,bush],[.014*d,bush],[.014*d,-bush]],'bronze')
    })
    // Press-fit bushings, centred exactly on the two recorded axles.
    for(const z of sides){
      ring(b,[spindle,r,z*bush],.022*d,Math.min(.004*d,w*.018),'brass')
      b.screw([spindle,topOfDeck,z*w*.208],Math.min(.026*d,w*.062))
    }
  }
  const hook=towStud(p)
  b.at(hook,across,()=>b.cylinder(.014*d,.051*d,[0,-.026*d,0],'bronze'))
  b.ball(.021*d,hook,'brass')
  b.cylinder(post.size[0]*.5,post.size[1],post.pos,'brass',44)
  const step=Math.min(d*.067,w*.269)
  b.turn([[0,.23*d],[step,.23*d],[step,.252*d],[step*.88,d*.266],[.023*d,d*.273],[0,d*.273]],'bronze')
  ring(b,[0,d*.246,0],step,.003*d,'brassRim',face)
  b.ball(.028*d,[0,h,0],'brass')
  // Each crossbar has a brass socket on the mast. The rollers slide
  // together along these bars as the square sail is taken in.
  for(const y of [bottom,top]){
    b.cylinder(.021*d,.039*d,[0,y,0],'bronze',44)
    b.at([x*.5,y,0],across,()=>b.cylinder(radius*.83,x,zero,'brass'))
    b.at([x,y,0],face,()=>{
      b.cylinder(radius,yard,zero,'maple',40)
      for(const z of sides)b.ball(radius*1.16,[0,z*yard*.5,0],'brass',24)
    })
  }
  finishTurning(b,sailSkin(p))
}
