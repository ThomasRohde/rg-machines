import type { Group } from 'three/webgpu'
import { drive,layer } from './detail.ts'
import type { Part,V3 } from '../model.ts'
import { clapperStock,studRadius } from '../props/curtain-layout.ts'
import { face,rotateX,sides } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { inlaid,type Plate } from './joinery.ts'
import { letter } from './lettering.ts'

/** Inset the ruling as one connected grid. The white dividers and dark
 * fields share their edges, including at the four crossings. */
function chalk(f:Plate,d:number,h:number){
  const u=Math.min(.076*d,.15*h),height=Math.min(.223*h,u*1.6)
  const pitch=Math.min(.099*d,height*.92)
  for(const [i,c] of [...'TAKE 01'].entries())
    letter(f,c,(i-3)*pitch,h*.261,u,height,'warmWhite','midnight')
  for(const s of sides){
    const r=Math.min(d*.033,h*.067)
    f.disk(s*.398*d,h*.261,r,'brass',q=>{
      q.disk(s*.398*d,h*.261,r*.84,'green',a=>
        letter(a,'*',s*.398*d,h*.261,r*1.04,r*1.37,'brassRim','green'))
    })
  }
  const grid=(x:number,y:number):[number,number]=>[x*d,y*h]
  const line=Math.min(.005*d,.012*h),l=.427*d,b=-.344*h,t=.085*h
  f.insert([grid(-.427,-.344),grid(.427,-.344),grid(.427,.085),grid(-.427,.085)],'warmWhite',q=>{
    for(const i of [-1,0,1])for(const j of [0,1]){
      const x=i*l*2/3,y=b+(t-b)*j*.5
      const w=l/3-line*.5
      const a=i===-1?-l+line:x-w,z=i===1?l-line:x+w
      const low=y+(j?.5:1)*line,high=y+(t-b)*.5-(j?1:.5)*line
      q.insert([[a,low],[z,low],[z,high],[a,high]],'midnight')
    }
  })
}

export function slate(b:Build,p:Part,fixed:boolean){
  const {length:d,height:h,width:w,material:m}=p
  const {lip,heel,span}=clapperStock(p)
  const stripe=(side:number)=>(f:Plate)=>{
    // The points of each chevron meet at the same x on the two rails.
    const lean=Math.min(.055*d,lip*1.27),height=lip*1.714
    const centre=fixed?0:.02*d
    for(let i=0;i<6;i++)f.line(side*((i*.133-.311)*d-centre),0,.067*d,
      height,'warmWhite',side*(fixed?-lean:lean))
    f.line(side*(d*.456-centre),0,d*.029,height,m)
  }
  const cut=Math.min(lip*.109,.0013)
  if(!fixed){
    // No square corner behind the pin. The heel fits between the cheeks
    // and cannot enter the striking rail, even at full lift.
    b.at([0,0,0],face,()=>b.cylinder(heel,.0205,[0,0,0],'brass',56))
    inlaid(b,[span,lip*2,.021],[span*.5,0,0],'soot',cut,{
      front:stripe(1),back:stripe(-1),
    },3)
    return
  }
  inlaid(b,[d,lip*2,.021],[0,h-2*lip,0],'soot',cut,{
    front:stripe(1),back:stripe(-1),
  },3)
  const height=h-3*lip-.009
  const X=d*.472,Y=height*.454
  inlaid(b,[d,height,.016],[0,.009+height*.5,0],m,.00131,{
    front:f=>f.insert([[-X,-Y],[X,-Y],[X,Y],[-X,Y]],'midnight',q=>chalk(q,d,height)),
    back:f=>{
      for(const s of sides)for(const a of sides)
        f.screw(d*.423*s,height*.325*a,Math.min(.017*d,.046*height),'bronze')
      const r=Math.min(.133*d,.272*height)
      f.disk(0,0,r,'brass',q=>q.disk(0,0,r*.947,'green',a=>{
        for(const [i,c] of [...'RG'].entries())letter(a,c,(i-.5)*r*.745,0,r*.618,r*.934,'brassRim','green')
      }))
    },
  },3)
  inlaid(b,[d,.009,w],[0,.0045,0],'ebony',.00145,{
    top:f=>{
      for(const s of sides)for(const a of sides)f.screw(.415*d*s,a*.0176,.00216,'bronze')
    },
  },3)

  const x=-.46*d
  b.at([x,h,0],face,()=>b.cylinder(heel*.646,.026,[0,0,0],'bronze',56))
  const low=h-2.883*lip,high=h+heel
  b.at([x,h-lip*2,0],face,()=>b.cylinder(heel*.756,.0225,[0,0,0],'brass',40))
  for(const s of sides){
    const end=(f:Plate)=>{
      f.screw(0,(high-low)*.5-heel,heel*.705,'bronze')
      f.screw(0,h-lip*2-(high+low)*.5,heel*.536,'brass')
    }
    inlaid(b,[heel*2,high-low,.0032],[x,(high+low)*.5,s*.0126],
      'green',Math.min(heel*.217,.00145),s>0?{front:end}:{back:end},4)
  }
}

/** A removable turned shank keeps even the largest crimp outside
 * the timber. Its ball centre is also the physical point of pull. */
export function grips(g:Group,p:Part){
  const pair=new Map<number,Group>()
  drive(g,p,()=>{
    const eyes:V3[]=g.userData.grips??[]
    for(const [side,bolt] of pair)if(!eyes.some(v=>v[2]===side))bolt.removeFromParent()
    for(const eye of eyes){
      const z=eye[2],bolt=pair.get(z)
      if(bolt){
        if(!bolt.parent)g.add(bolt)
        continue
      }
      const stud=layer(g,b=>b.at(eye,z>0?face:rotateX(-Math.PI*.5),()=>{
        b.turn([[0,-.0126],[.0036,-.0126],[.0036,-.01148],[.00311,-.011],
          [.00222,-.01082],[.00222,-.00358],[.00271,-.00327],[.00271,-.0024],[0,-.0024]],'brass',48)
        b.ball(studRadius,[0,0,0],'steel',40)
      }))
      pair.set(z,stud)
      for(const m of stud.children)m.userData.rigid=true
    }
  })
}
