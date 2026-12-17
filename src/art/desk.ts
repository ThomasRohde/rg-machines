import type { BodySpec,Part } from '../model.ts'
import { clampJoint } from '../props/clamp.ts'
import { face,rotateX } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { tube } from './detail.ts'
import { inlaid,type Plate } from './joinery.ts'

const signs=[-1,1]
const side=(a:number)=>rotateX(a*Math.PI/2)

/** Two scales cut into the top faces with real two-millimetre divisions.
 * The half lap at the knuckle is clear even when folded all the way. */
export function ruler(b:Build,p:Part,body:BodySpec){
  const {length:l,width:w,height:h,material:m}=p
  const fixed=body.motion==='fixed'
  const blade=body.shapes[0],dir=fixed?-1:1
  const start=fixed?-l*.01:h*.47
  const end=l*.5,guard=h*.62
  const length=end-start-guard
  const center=(start+end-guard)/2
  const bevel=h*.104
  b.at(blade.pos,blade.rot,()=>b.at([-dir*(fixed?l*.245:l*.25),0,0],undefined,()=>{
    inlaid(b,[length,h,w],[dir*center,0,0],m,bevel,{
      top:plate=>{
        for(let i=1;i*.002<end-guard-h*.22;i++){
          const x=i*.002
          if(x<h*1.35)continue
          const major=i%10===0,mid=i%5===0
          const depth=w*(major?.49:mid?.34:.195)
          plate.line(dir*(x-center),-w*.41+depth/2,major?.00072:.00048,
            depth,major?'red':'ink')
          if(major)plate.line(dir*(x-center),w*.28,.0018,w*.128,'red')
        }
        plate.line(0,w*.382,length*.937,w*.012,'red')
      },
    })
    b.box([guard,h,w],[dir*(end-guard/2),0,0],'brass',bevel)
    if(!fixed){
      // A brass ferrule on the blade follows the axle. Its ends are
      // captured by the fixed cheek plates outside the wood.
      b.at([0,0,0],face,()=>b.cylinder(h*.478,w*.996,[0,0,0],'brass',56))
      b.box([h*.73,h*.77,w*.963],[h*.46,0,0],'brass',bevel)
    }
  }))
  if(!fixed)return
  b.at([0,h*1.53,0],face,()=>b.cylinder(h*.22,w+h*.69,[0,0,0],'bronze',48))
  for(const a of signs){
    const z=a*(w*.5+h*.155)
    const fixing=(plate:Plate)=>plate.screw(-a*h*.32,-h*.338,h*.17)
    inlaid(b,[h*1.34,h*1.346,h*.31],[-h*.351,h*.964,z],
      'brass',h*.061,a>0?{front:fixing}:{back:fixing})
    b.at([0,h*1.53,z],face,()=>b.cylinder(h*.481,h*.306,[0,0,0],'brass',52))
    b.screw([0,h*1.53,a*(w*.5+h*.344)],h*.326,side(a),'brassRim')
  }
}

export function clothespin(b:Build,p:Part,body:BodySpec){
  const {length:l,width:w,height:h,material:m}=p
  const {r,wire,span,gap,depth,post,toe,pivot,shoulder}=clampJoint(p)
  if(body.motion==='fixed'){
    b.box([l*.407+post,h*.105,w],[(post-l*.407)/2,h*.0525,0],m,h*.012)
    b.box([post*2,shoulder-h*.105,w],[0,(shoulder+h*.105)/2,0],m,r*.088)
    b.at([0,pivot,0],face,()=>{
      b.cylinder(r*.52,w*1.22,[0,0,0],'bronze',44)
      b.cylinder(r*.31,w*1.258,[0,0,0],'brassRim',44)
    })
    for(const a of signs){
      const z=a*w*.428
      b.box([r*.86,pivot-shoulder,w*.103],[0,(pivot+shoulder)/2,z],'bronze',r*.064)
      b.at([0,pivot,z],face,()=>b.cylinder(r*.65,w*.106,[0,0,0],'brass',40))
      b.screw([0,pivot,a*w*.621],r*.414,side(a),'steel')
    }
    // The leg clears the rear handle even at maximum travel and ends
    // in the square brass shoe pressed into the post.
    b.cylinder(wire,2.24*r,[-r,pivot-1.12*r,-span/2],'steel')
    b.ball(wire,[-r,pivot,-span/2],'steel',20)
    b.box([r*1.26-post,r*.51,wire*3.1],[-(post+r*1.18)/2,pivot-r*2.15,-span/2],'brass',wire*.47)
    return
  }
  for(const a of signs){
    const beam=l*.5-gap,z=a*w*.548
    inlaid(b,[beam,depth*2,w],[a*(gap+beam/2),0,0],m,Math.min(w*.078,depth*.23),a>0?{}:{
      top:plate=>{
        for(let i=0;i<7;i++)plate.line(beam*(-.428+i*.072),0,beam*.031,w*.77,
          m==='walnut'?'maple':'walnut')
      },
    })
    const fasten=(plate:Plate)=>{
      for(const k of signs)plate.screw(k*(gap+r*.62),0,Math.min(.24*r,depth*.54),'bronze')
    }
    inlaid(b,[2*gap+2.19*r,depth*1.51,w*.108],[0,0,z],'brass',
      Math.min(r*.098,w*.016),a>0?{front:fasten}:{back:fasten})
    b.at([0,0,z],face,()=>b.cylinder(.73*r,w*.114,[0,0,0],'brass',44))
  }
  // Flat-ended return leg, held against the jaw by a crimp.
  b.ball(wire,[0,r,span/2],'steel',20)
  tube(b,[[0,r,span/2],[gap,r,span/2],[gap+r*.49,r,span/2],
    [toe,depth+wire,span/2],[toe+.45*r,depth+wire,span/2]],wire,'steel',32)
  b.box([r*.48,2.62*wire,wire*3.36],[toe+r*.28,depth+1.31*wire,span/2],'brass',wire*.59)
  // Tongue fits into the handle and shoe. The rubber occupies the
  // final part of the grip's contact volume, including the bottom pad.
  const pad=h*.029
  b.box([l*.068,h*.79-depth,w*.98],[l*.448,-(h*.79+depth)/2+h*.008,0],m,r*.115)
  b.box([l*.114,h*.09-pad,w],[l*.422,-h*.811+pad/2,0],m,r*.099)
  b.box([l*.112,pad,w*.98],[l*.422,-h*.856+pad/2,0],'rubber',pad*.23)
}

export function pencilcase(b:Build,p:Part,body:BodySpec){
  const {length:l,width:w,height:h,material:m}=p
  const t=Math.min(l,w,h)*.094,x=l*.5,y=h+t*.5
  const end=w*.5-t
  if(body.motion==='fixed'){
    // Rebate the floor into the ends and the sides. The felt liner is
    // level with the physical floor at t, including at the low gate.
    b.box([l,t*.78,w],[0,t*.39,0],m,t*.14)
    b.box([l-2*t,t*.22,w-2*t],[0,t*.89,0],'teal',t*.06)
    b.box([t,h*.39-t*.78,2*end],[-x+t*.5,h*.195+t*.39,0],m,t*.094)
    b.box([t,h-t*1.12,2*end],[x-t*.5,(h+t*.44)/2,0],m,t*.081)
    for(const a of signs){
      const fix=(plate:Plate)=>{
        for(const k of signs)plate.screw(l*.404*k,-h*.19,t*.60,'bronze')
        plate.line(0,h*.296,l*.838,t*.111,'brassRim')
      }
      const z=a*(w-t)*.5
      inlaid(b,[l,h-t*1.12,t],[0,(h+t*.44)/2,z],m,t*.112,a>0?{front:fix}:{back:fix})
      b.box([l-t*.82,t*.34,t],[-t*.41,h-t*.17,z],'brass',t*.08)
    }
    inlaid(b,[t*.172,h*.21,w*.339],[-x-t*.073,h*.211,0],'brass',t*.062,{
      left:plate=>{for(const a of signs)plate.screw(w*.11*a,0,t*.412)},
    })
    b.at([x,y,0],face,()=>b.cylinder(t*.342,w*1.024,[0,0,0],'bronze',52))
    // Alternating fixed and moving knuckles on a common through pin.
    for(const z of [-.4,0,.4]){
      b.box([t*.54,t*.738,w*.082],[x-t*.356,h-t*.134,w*z],'brass',t*.098)
      b.at([x,y,w*z],face,()=>b.cylinder(t*.652,w*.095,[0,0,0],'brassRim',52))
    }
    return
  }
  const lid=body.shapes[0]
  b.at(lid.pos,lid.rot,()=>{
    const len=l-.745*t
    inlaid(b,[len,t,w],[-.3725*t,0,0],m==='red'?'scarlet':m,t*.169,{
      top:plate=>{
        const a=len*.435,c=w*.42,border=t*.22
        plate.insert([[-a,-c],[a,-c],[a,c],[-a,c]],'brassRim',rim=>{
          const x=a-border,y=c-border
          rim.insert([[-x,-y],[x,-y],[x,y],[-x,y]],m==='red'?'scarlet':m,field=>{
            const u=len*.244,v=w*.145
            field.insert([[-u,-v],[u,-v],[u,v],[-u,v]],'parchment',paper=>{
              for(let i=0;i<3;i++)paper.line(u*(-.24+.12*i),v*(1-i)*.438,
                u*(1.008+.24*i),v*.096,i===0?'red':'cord')
            })
          })
        })
      },
      bottom:plate=>{
        const r=Math.min(w,len)*.061
        plate.disk(0,0,r,'brass',badge=>badge.disk(0,0,r*.81,'teal',disk=>{
          disk.insert([[0,r*.6],[r*.488,0],[0,-r*.6],[-r*.488,0]],'brassRim')
        }))
        for(const a of signs)plate.line(-len*.422,a*(w*.5-t*.52),len*.072,t*.476,'brass')
      },
    })
    for(const a of signs){
      b.at([x,0,w*a*.202],face,()=>b.cylinder(t*.648,w*.289,[0,0,0],'brass',52))
      b.box([t*.71,t*.684,w*.235],[x-t*.637,0,w*a*.202],'brass',t*.12)
    }
  })
}
