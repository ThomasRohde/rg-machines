import { Quaternion,Vector3,type Group } from 'three/webgpu'
import type { Part,V3 } from '../model.ts'
import { type Build,front } from './craft.ts'
import type { Surface } from './materials.ts'
import { random } from './maps.ts'
import { rotateX,yaw } from '../props/rig.ts'
import { servingSpoon,slice,spoonStock } from '../props/kitchen.ts'
import { Turning } from '../props/turning.ts'
import { finishTurning } from './turning.ts'
import { Plate,inlaid } from './joinery.ts'
import { drive,strand } from './detail.ts'
import { carriageTop } from '../props/breakfast-layout.ts'

const pi=Math.PI
const zero:V3=[0,0,0]
type Pair=[number,number]

/** One continuous crust between the two cut faces. The toasted pits are
 * shallow depressions below the cutting plane, with no raised beads. */
export function bread(b:Build,p:Part){
  const {height:h,length:d,width:w}=p
  const brown=p.material==='walnut'
  const crust=brown?'toastDark':'crust'
  const crumb:Surface=brown?'crumbDark':'crumb'
  const {rows,face}=slice(p)
  const s=new Turning(face.length)
  const ring=(x:number,points:Pair[],side=false)=>points.map(([u,v])=>
    s.point([x,v,-u],.5+u/w+.093*x/d,.5+v/h+.076*x/d,side?[Math.sign(x),0,0]:undefined))
  let before=ring(-d/2,face,true)
  for(const {x,points} of rows){
    const row=ring(x,points,Math.abs(x)>=d/2-1e-10)
    s.strip(before,row,crust)
    before=row
  }
  s.strip(before,ring(d/2,face,true),crust)
  finishTurning(b,s)
  for(const side of [-1,1])b.at([side*d/2,0,0],yaw(side*pi/2),()=>{
    const plate=new Plate(b,0,0,face)
    const rng=random(657+side)
    const pores:number[][]=[],wells=new Turning(12)
    for(let i=0;i<91;i++){
      const u=(rng()-.5)*.732*w,v=(rng()-.5)*.779*h
      const r=(.0028+.011*rng()**2)*Math.min(h,w)
      if(v>.334*h&&Math.abs(u)>.303*w)continue
      if(pores.some(([x,y,a])=>Math.hypot(u-x,v-y)<r+a+.00011))continue
      pores.push([u,v,r])
      const phase=pi*rng(),ratio=.55+.43*rng()
      const rim:Pair[]=Array.from({length:12},(_,j)=>{
        const a=j*pi/6,k=r*(.769+rng()*.223),x=k*Math.cos(a),y=ratio*k*Math.sin(a)
        return [u+x*Math.cos(phase)-y*Math.sin(phase),v+x*Math.sin(phase)+y*Math.cos(phase)]
      })
      plate.cut(rim)
      const pit=(a:number,t:number)=>rim.map(([x,y])=>{
        x=u+a*(x-u)
        y=v+a*(y-v)
        return wells.point([x,y,t*r],.5+x/w,.5+y/h,a===1?[0,0,1]:undefined)
      })
      const mid=pit(.81,-.091)
      const base=wells.point([u,v,-r*.225],.5+u/w,.5+v/h)
      wells.strip(pit(1,0),mid,crumb)
      wells.strip(mid,mid.map(()=>base),rng()>.44?crust:crumb)
    }
    plate.flat(crumb,[w,h])
    finishTurning(b,wells)
  })
}

/** Stamped case and its liner. The thumb bar has a clear opening all
 * the way through both walls, including the end stops. */
export function oven(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const paint=p.material==='red'?'scarlet':'ivory'
  if(!fixed){
    inlaid(b,[.366*l,.05*h,.793*w],zero,'satin',Math.min(h*.008,l*.009,w*.006),{
      top:q=>{
        for(let i=-3;i<=3;i++)q.line(0,i*w*.097,l*.313,w*.012,'bronze')
        for(const a of [-1,1])q.screw(0,w*a*.346,Math.min(w*.024,l*.04))
      },
    })
    b.box([l*.052,h*.028,w*.139],[0,0,w*.464],'satin',Math.min(h*.004,w*.005,l*.007))
    inlaid(b,[l*.431,h*.074,w*.118],[0,0,w*.592],'rubber',Math.min(.018*h,.024*w,.047*l),{
      front:q=>{
        q.line(.037*l,0,.199*l,.019*h,'brassRim')
        q.insert([[-.141*l,0],[-.086*l,.013*h],[-.086*l,-.013*h]],'scarlet')
      },
    })
    return
  }
  const r=Math.min(l*.137,w*.09,h*.128)
  const lip=Math.min(h*.023,r*.35,.016*w)
  const ir=Math.min(.004*l,.004*w)
  const lo=.061*h,hi=.953*h,L=.5*l,W=.5*w
  const n=12,steps=4*(n+1)
  const s=new Turning(steps)
  let current:number[]=[]
  function band(x:number,y:number,z:number,radius:number,coat:Surface,
    omit:number[]=[],angle=0,inward=false){
    const row:number[]=[]
    for(let i=0;i<4;i++)for(let j=0;j<=n;j++){
      const a=pi*.5*(i+j/n),u=Math.cos(a),v=-Math.sin(a)
      const dx=(i===0||i===3?1:-1)*(x-radius)+radius*u
      const dz=(i>=2?1:-1)*(z-radius)+radius*v
      const d=(inward?-1:1)*Math.cos(angle)
      row.push(s.point([dx,y,dz],(i+j/n)/4,y/h,[u*d,Math.sin(angle),v*d]))
    }
    if(current.length)s.strip(current,row,coat,i=>omit.includes(i))
    current=row
    return row.map(i=>[s.vertices[i*3],-s.vertices[i*3+2]] as Pair)
  }
  const bottom=band(L-lip,0,W-lip,r-lip,'rubber',[],-pi*.5)
  for(let i=1;i<=5;i++){
    const a=pi*.1*(i-5),d=lip*(1-Math.cos(a))
    band(L-d,lip*(1+Math.sin(a)),W-d,r-d,'rubber',[],a)
  }
  band(L,.045*h,W,r,'rubber')
  band(L,lo,W,r,'steel')
  const front=3*(n+1)-1
  band(L,hi,W,r,paint,[front,front-(n+1),steps-1])
  band(L,h-lip,W,r,paint)
  for(let i=1;i<=6;i++){
    const a=pi*i/12,d=lip*(1-Math.cos(a))
    band(L-d,h-lip*(1-Math.sin(a)),W-d,r-d,paint,[],a)
  }
  band(L-.077*l,h,W-.048*w,Math.max(ir,r*.46),'steel',[],pi/2)
  const side=.203*l,depth=.412*w,roll=Math.min(l*.018,w*.012,h*.017)
  for(let i=0;i<=6;i++){
    const a=pi*(6-i)/12,d=roll*(1-Math.cos(a))
    band(side+d,h-roll*(1-Math.sin(a)),depth+d,ir+d,'steel',[],a,true)
  }
  band(side,hi,depth,ir,'steel',[],0,true)
  const floor=.019*h
  band(side,lo,depth,ir,'soot',[front,front-(n+1),steps-1],0,true)
  const tray=band(side,floor,depth,ir,'soot',[],0,true)
  finishTurning(b,s)
  b.at(zero,rotateX(pi/2),()=>new Plate(b,0,0,bottom).flat('rubber'))
  b.at([0,floor,0],rotateX(-pi/2),()=>new Plate(b,0,0,tray).flat('soot'))
  const aperture:Pair[]=[[-.044*l,.088*h],[.044*l,.088*h],[.044*l,.924*h],[-.044*l,.924*h]]
  const panel=(a:number)=>new Plate(b,0,0,[[-a,lo],[a,lo],[a,hi],[-a,hi]])
  b.at([0,0,W],undefined,()=>{
    const q=panel(L-r)
    q.cut(aperture)
    for(let i=0;i<=8;i++){
      const y=(.11+.791*i/8)*h
      const long=i%4===0
      q.line(-(long?.202:.176)*l,y,(long?.139:.087)*l,.011*h,'bronze')
    }
    for(const a of [-1,1])q.line(a*l*.062,.506*h,l*.013,.858*h,'steel')
    q.flat(paint)
  })
  b.at([0,0,depth],yaw(pi),()=>{
    const q=panel(side-ir)
    q.cut(aperture)
    q.flat('soot')
  })
  const port=new Turning(4)
  const edge=(z:number)=>aperture.map(([x,y])=>port.point([x,y,z]))
  port.strip(edge(W),edge(depth),'steel')
  finishTurning(b,port)
  for(const a of [-1,1]){
    b.at([a*L,0,0],yaw(a*pi*.5),()=>{
      const q=panel(W-r),badge=Math.min(.115*w,.114*h,.172*l)
      q.disk(0,h*.652,badge,'brassRim',ring=>ring.disk(0,h*.652,.823*badge,'forest',mark=>{
        for(const i of [-1,0,1])mark.line(i*.307*badge,h*.652,.124*badge,badge*(1-.316*Math.abs(i)),'warmWhite',.092*badge)
      }))
      for(let j=0;j<3;j++)q.line(0,h*(.243+j*.033),w*(.59-j*.114),h*.013,'steel')
      q.flat(paint)
    })
    b.at([a*side,0,0],yaw(-a*pi*.5),()=>{
      const q=panel(depth-ir)
      for(let j=-5;j<=5;j++)q.line(w*.066*j,h*.527,w*.012,h*.76,'satin')
      q.flat('soot')
    })
  }
}

/** Two captive return springs follow the recorded carrier, including
 * an old take with a slight sideways drift along the guide. */
export function playOven(g:Group,p:Part){
  const {length:l,height:h,width:w}=p
  const r=Math.min(.0033*h,.009*l,.008*w)
  const radius=Math.min(.109*l,.116*w)
  const coils=[-1,1].map(a=>({coil:strand(g,'satin',216,8),z:a*w*.207}))
  const local=new Vector3(),rot=new Quaternion(),inv=new Quaternion(),q=new Vector3()
  drive(g,p,(part,groups)=>{
    const moving=groups.get(part.id+':0')
    if(moving){
      local.copy(moving.position).sub(g.position).applyQuaternion(inv.copy(g.quaternion).invert())
      rot.copy(moving.quaternion).premultiply(inv)
    }else{
      local.set(0,carriageTop(part)-h*.025,0)
      rot.identity()
    }
    for(const {coil,z} of coils){
      q.set(radius,-.025*h+r,z).applyQuaternion(rot).add(local)
      coil(r,(v,u)=>{
        const a=u*pi*12
        v.set(radius*Math.cos(a)+(q.x-radius)*u,.019*h-r+(q.y-.019*h+r)*u,z+radius*Math.sin(a)+(q.z-z)*u)
      })
    }
  })
}

/** A short projecting axle leaves the mouth open from above. Its front
 * and back shoulders retain the drilled eye without clamping it. */
export function ladle(b:Build,p:Part,fixed:boolean){
  const w=p.width,h=p.height,{z}=spoonStock(p)
  if(fixed){
    const base=h*.038,post=-.793*w,trim=Math.min(.016*w,.29*base)
    inlaid(b,[.79*w,base,.485*w],[0,base*.5,post],'walnut',trim,{
      top:q=>{
        for(const a of [-1,1])for(const c of [-1,1])q.screw(w*a*.308,w*c*.165,w*.035,'brass')
        for(const c of [-1,1])q.line(0,w*c*.211,w*.593,.008*w,'brass')
      },
    })
    b.box([.122*w,h-base,.128*w],[0,(h+base)/2,post],'walnut',.011*w)
    const foot=Math.min(.11*w,.055*h)
    b.box([.155*w,foot,.154*w],[0,base+foot*.5,post],'brass',Math.min(foot*.16,.01*w))
    // The top ferrule houses the axle in the wooden standard.
    b.box([.154*w,.181*w,.16*w],[0,h-.006*w,post],'brass',.029*w,5)
    b.at([0,h,0],front,()=>{
      b.turn([[0,-.741*w],[.0355*w,-.741*w],[.0355*w,z+.075*w],[0,z+.075*w]],'satin',64)
      const stop:Pair[]=[[.0355,-.096],[.061,-.096],[.068,-.087],[.068,-.063],[.059,-.058],[.0355,-.058]]
      b.turn(stop.map(([r,y])=>[w*r,z+w*y]),'bronze',64)
      b.turn([[.0355*w,z+.058*w],[.062*w,z+.058*w],[.07*w,z+.064*w],[.07*w,z+.076*w],
        [.057*w,z+.083*w],[0,z+.083*w]],'brass',64)
    })
    b.screw([0,h,z+.083*w],w*.043,front,'brassRim')
    b.screw([0,h,post-.08*w],w*.046,rotateX(-pi/2),'satin')
    return
  }
  finishTurning(b,servingSpoon(p))
  b.at([0,0,z],front,()=>{
    const profile:Pair[]=[[.038,-.05],[.066,-.05],[.077,-.044],[.081,-.035],[.081,.035],
      [.077,.044],[.066,.05],[.038,.05],[.038,-.05]]
    b.turn(profile.map(([r,y])=>[r*w,y*w]),p.material,80)
  })
}
