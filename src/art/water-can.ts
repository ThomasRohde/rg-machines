import type { BodySpec,Part,V3 } from '../model.ts'
import type { Group } from 'three/webgpu'
import { across,face,rotateX,sides } from '../props/rig.ts'
import { canAxis,canCentre,canEye,canHead,canLevel,canLiner,canRadius,canTubes } from '../props/water-layout.ts'
import { plumbing } from '../props/water-forms.ts'
import { reading } from '../props/water-recording.ts'
import { Turning } from '../props/turning.ts'
import type { Surface } from './materials.ts'
import type { Build } from './craft.ts'
import { inlaid } from './joinery.ts'
import { drive,ring } from './detail.ts'
import { finishTurning } from './turning.ts'
import { sheet } from './water-pool.ts'

const pi=Math.PI,tau=2*pi
const coat=(p:Part)=>p.material==='red'?'bunting':'porcelain'

/** One tin with two curved sight glasses, stamped graduations, and a
 * glazed fill cap. The wet face and dry face share both rolled edges. */
export function enamelCan(p:Part){
  const h=canHead(p),r=canRadius(p),m=coat(p),inner=canLiner(p)
  const s=new Turning(128)
  let last=s.row(0,-h*.5)
  const row=(radius:number,y:number,finish:Surface=m)=>{
    const a=s.row(r*radius,h*y)
    s.strip(last,a,finish)
    last=a
  }
  const window=(radius:number,to:number,step=-1)=>{
    const next=s.row(r*radius,h*to)
    for(let i=0;i<s.steps;i++){
      const side=i<64?i:127-i
      const rim=step===0||step===22||side===41||side===47
      const tick=step>0&&step<22&&step%2===1&&side<=(step%10===1?44:42)
      const band=side<41||side>47?m:rim||tick?'brass':'clear'
      const j=(i+1)%s.steps
      s.triangle(last[i],last[j],next[i],band)
      s.triangle(next[i],last[j],next[j],band)
    }
    last=next
  }
  row(.868,-.5)
  row(.944,-.5,'bronze')
  row(.968,-.498,'brass')
  row(.991,-.486,'brassRim')
  row(1,-.465,'brass')
  row(1,-.449,'brass')
  row(1,-.417)
  row(1,-.405,'brassRim')
  row(1,-.39)
  for(let i=0;i<23;i++){
    const t=i===22?.39:(Math.floor(i/2)-5)*.073+(i%2?.004:-.004)
    window(1,t,i)
  }
  row(1,.405)
  row(1,.417,'brassRim')
  row(1,.449)
  row(1,.465,'brass')
  row(.991,.486,'brass')
  row(.968,.498,'brassRim')
  row(.944,.5,'brass')
  row(.578,.5)
  row(.566,.504,'bronze')
  row(.551,.522,'brass')
  row(.545,.524,'brassRim')
  row(.501,.524,'brass')
  row(.492,.519,'bronze')
  row(.492,.5,'bronze')
  row(.476,.5,'clear')
  row(0,.5,'clear')
  last=s.row(0,inner.h*.5)
  row(.492,inner.h/(2*h),'clear')
  row(.943,inner.h/(2*h))
  row(.96,inner.h/(2*h))
  row(.96,.39)
  for(let i=22;i>=0;i--){
    const t=!i?-.39:(Math.floor((i-1)/2)-5)*.073+(i%2?-.004:.004)
    window(.96,t,i)
  }
  row(.96,-inner.h/(2*h))
  row(.943,-inner.h/(2*h))
  row(0,-inner.h/(2*h))
  return s
}

/** Fired daisy medallions, curved to the barrel. A flat coin pressed
 * against a cylinder used to stand clear at either side. */
function daisy(b:Build,p:Part,sign:number){
  const s=new Turning(72),r=canRadius(p),m=coat(p)
  const size=Math.min(r*.364,canHead(p)*.313)
  const spot=(x:number,y:number,lift:number):V3=>{
    const u=(x*size+.059*r)/r,v=r+lift*size
    return [v*Math.sin(u),y*size,sign*v*Math.cos(u)]
  }
  let last=Array<number>(s.steps).fill(s.point(spot(0,0,.097)))
  const band=(d:number,depth:number,finish:Surface)=>{
    const next=Array.from({length:s.steps},(_,i)=>{
      const a=i*tau/s.steps*sign
      return s.point(spot(d*Math.cos(a),d*Math.sin(a),depth))
    })
    s.strip(next,last,finish)
    last=next
  }
  band(.172,.084,'sunflower')
  band(.232,.047,'spunGold')
  band(.248,.028,'bronze')
  band(.798,.028,m)
  band(.833,.046,'brass')
  band(.927,.046,'brassRim')
  band(.978,.036,'brass')
  band(1,.012,'bronze')
  band(1,-.023,'bronze')
  for(let i=0;i<8;i++){
    const a=tau*i/8,ca=Math.cos(a),sa=Math.sin(a)
    const petal=(u:number,v:number,z:number)=>s.point(spot(ca*u-sa*v,sa*u+ca*v,z))
    let outer=Array<number>(24).fill(petal(.544,0,.092))
    for(let j=1;j<=6;j++){
      const l=j*pi/12,q=Math.sin(l)
      const row=Array.from({length:24},(_,k)=>{
        const t=k*tau/24*sign
        return petal(.544+.238*q*Math.cos(t),.149*q*Math.sin(t),.026+.066*Math.cos(l))
      })
      s.strip(row,outer,'sailcloth')
      outer=row
    }
  }
  finishTurning(b,s)
}

/** A hollow spindle feeds a stationary bottom nozzle. The supply
 * swivels around the cross-bore. The outlet stays over the receiver
 * throughout the stroke, even when the pump is back-driven. */
function stand(b:Build,p:Part,body:BodySpec,g:number){
  const [x,h]=canAxis(p),w=p.width
  const axle=Math.min(.049*w,1.34*g),badge=Math.min(.079*w,.112*h)
  for(const s of body.shapes){
    const {size,pos}=s
    if(s.tag==='shoe')inlaid(b,size,pos,'walnut',Math.min(...size)*.145,{
      top:plate=>{for(const a of sides)plate.screw(size[0]*.357*a,0,Math.min(.039*w,size[0]*.072),'brass')},
    },3)
    if(s.tag==='post')b.box(size,pos,'brass',Math.min(...size)*.129,3)
  }
  b.at([x,h,0],face,()=>{
    b.cylinder(2*g,4.8*g,[0,0,0],'brass',80)
    for(const a of sides){
      const high=.666*w
      b.cylinder(axle,high-2.4*g,[0,a*(high+2.4*g)/2,0],'steel',64)
      b.cylinder(1.81*g,.66*g,[0,a*2.73*g,0],'bronze',64)
      b.cylinder(1.68*g,.28*g,[0,a*3.2*g,0],'brassRim',64)
      b.cylinder(badge,.104*w,[0,a*.614*w,0],'bronze',64)
      b.screw([0,a*high,0],badge*.892,a<0?rotateX(pi):undefined,'brassRim')
    }
  })
  b.at([x,h,0],undefined,()=>{
    const profile:[number,number][]=[[.827,-1.69],[.827,-3.11],[.87,-3.2],[1.347,-3.2],
      [1.43,-3.12],[1.43,-2.9],[1.34,-2.83],[1.19,-2.76],[1.19,-1.68]]
    b.turn(profile.map(([r,y])=>[r*g,y*g]),'spunGold',72)
    b.cylinder(.828*g,.17*g,[0,-2.02*g,0],'ink',48)
    ring(b,[0,-2.46*g,0],1.19*g,.065*g,'bronze',face,64)
  })
}

export function can(b:Build,p:Part,body:BodySpec){
  const {grip:G,bar,post,side,spout,gauge,back,rear}=canTubes(p)
  if(body.motion==='fixed')return stand(b,p,body,gauge)
  const [x,eye]=canEye(p),y=canCentre(p)[1],h=canHead(p)
  b.at([x,y,0],undefined,()=>{
    finishTurning(b,enamelCan(p))
    for(const a of sides)daisy(b,p,a)
  })
  finishTurning(b,plumbing(spout,gauge,gauge*.828,coat(p),'bronze'))
  finishTurning(b,plumbing(back,rear,rear*.673,coat(p),'bronze'))
  for(const a of sides){
    const u=x+side*a,low=y+h*.5
    b.cylinder(post,bar-low,[u,(bar+low)*.5,0],'brass',40)
    b.cylinder(post*1.76,post*.56,[u,low+post*.28,0],'bronze',40)
    b.cylinder(post*1.38,post*.5,[u,low+post*.81,0],'brassRim',40)
    // The full-diameter shoulder is the contact edge when the
    // handle meets a stop. Turn the button outside that shoulder.
    b.at([u,bar,0],across,()=>{
      const pin:[number,number][]=[[0,-.89],[.72,-.89],[.86,-.81],[.923,-.7],
        [.989,-.564],[1,-.449],[1,-.0024],[.999,0],[.914,.091],[.851,.206],
        [.756,.326],[.623,.454],[.464,.547],[.263,.611],[0,.625]]
      if(a<0)pin.reverse()
      b.turn(pin.map(([r,y])=>[r*G,y*a*G]),'spunGold',64)
    })
  }
  b.at([x,bar,0],across,()=>{
    b.cylinder(post,side*2,[0,0,0],'brass',40)
    const length=.784*side
    b.turn([[0,-length],[G*.739,-length],[G*.855,-length*.94],[G,-length*.736],
      [G,length*.736],[G*.855,length*.94],[G*.739,length],[0,length]],'walnut',64)
    for(const a of sides)b.cylinder(G*.834,.073*length,[0,a*length,0],'brass',56)
    b.cylinder(1.06*G,1.06*G,[0,0,0],'bronze',64)
  })
  b.cylinder(G*.39,G,[x,bar+1.395*G,0],'bronze',40)
  ring(b,[x,eye,0],G*.722,G*.189,'brass',undefined,56)
}

export function canWater(group:Group,p:Part){
  const [x]=canEye(p),y=canCentre(p)[1],{r,h}=canLiner(p)
  const n=96
  const liquid=sheet(group,'water',n,2)
  drive(group,p,(_,__,take,t)=>{
    const fill=take?reading(take,p.id,t):p.tune!.fill*.01
    if(!fill)return liquid.finish(false)
    // Project gravity into the hinge plane. Yaw does not affect the
    // level. The second radial row keeps the top flat across the bore.
    const q=group.quaternion
    const a=2*(q.x*q.y+q.w*q.z),c=1-2*(q.x*q.x+q.z*q.z)
    const level=canLevel(p,fill,c)
    const radius=r*.9992,bottom=-h*.4996,top=-bottom
    const edge=(height:number)=>Math.max(-radius,Math.min(radius,(level-height*c)/a))
    const [left,right]=Math.abs(a)<1e-8?[-radius,radius]:
      a>0?[-radius,edge(bottom)]:[edge(bottom),radius]
    const seam=Math.abs(a)<1e-8?0:edge(top)
    const angle=(v:number)=>Math.asin(v/radius)
    // End the grid a fraction of one station inside the tank. At
    // either pole the chord otherwise shrinks to a point, and at
    // the dry edge the top and bottom meet. Those folded faces spoil
    // neighbouring split normals when Cycles deforms the water.
    const inset=(angle(right)-angle(left))/(n*12)
    const first=angle(left)+inset,last=angle(right)-inset
    if(last<=first)return liquid.finish(false)
    const crease=angle(seam)
    const split=Math.abs(a)>1e-8&&crease>first+inset&&crease<last-inset?
      Math.max(1,Math.min(n-1,Math.round(n*(crease-first)/(last-first)))):0
    for(let i=0;i<=n;i++){
      const u=split?(i<=split?first+(crease-first)*i/split:
        crease+(last-crease)*(i-split)/(n-split)):first+(last-first)*i/n
      const dx=radius*Math.sin(u),z=radius*Math.cos(u)
      const high=Math.min(top,Math.max(bottom,(level-a*dx)/Math.max(c,.001)))
      for(let j=0;j<=2;j++)liquid.set(i,j,x+dx,y+bottom,y+high,(j-1)*z)
    }
    liquid.finish(true)
  })
}
