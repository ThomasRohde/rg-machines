import type { BodySpec,Part,V3 } from '../model.ts'
import type { Build } from './craft.ts'
import { Turning } from '../props/turning.ts'
import { finishTurning } from './turning.ts'
import { inlaid,type Plate } from './joinery.ts'
import { random } from './maps.ts'

import type { Surface } from './materials.ts'
import { add,cross,diff,times,unit } from '../props/skin.ts'
import { beater,ribLip,rimSectors,rimStock,wireGauge } from '../props/breakfast-layout.ts'

const zero:V3=[0,0,0],pi=Math.PI
type Pair=[number,number]

/** Air pockets are cavities. Their winding is opposite the outside of
 * the cube. Leave an uninterrupted skin, including at the round corners. */
export function inclusions(p:Part){
  const n=24,s=new Turning(n),d=p.length,rng=random(228)
  const cells:number[][]=[]
  for(let i=0;i<42;i++){
    const x=(rng()-.5)*.686,z=(rng()-.5)*.677,y=(rng()-.5)*.728
    const radius=.007+.042*rng()**3
    const height=radius*(.87+.61*rng()),reach=Math.max(height,radius)
    if(cells.some(([a,b,c,r])=>Math.hypot(a-x,b-y,c-z)<r+reach+.013))continue
    cells.push([x,y,z,reach])
    const ring=(j:number)=>{
      const a=pi*j/14
      if(j===0||j===14)return Array<number>(n).fill(s.point([x*d,(y+height*Math.cos(a))*d,z*d]))
      return Array.from({length:n},(_,k)=>{
        const b=2*pi*k/n,u=radius*Math.sin(a)
        return s.point([(x+u*Math.cos(b))*d,(y+height*Math.cos(a))*d,(z-u*Math.sin(b))*d])
      })
    }
    let prev=ring(0)
    for(let j=1;j<=14;j++){
      const row=ring(j)
      s.strip(prev,row,'iceAir')
      prev=row
    }
  }
  return {s,cells}
}

export function ice(b:Build,p:Part){
  const d=p.length
  if(p.material==='glass'){
    b.box([d,d,d],zero,'iceBlue',d*.11,9)
    finishTurning(b,inclusions(p).s)
    return
  }
  // An inset snow crystal identifies the opaque, painted variant.
  const flake=(q:Plate)=>{
    q.disk(0,0,.043*d,'icePrint',cut=>cut.disk(0,0,.021*d,'mirror'))
    for(let j=0;j<6;j++){
      const a=j*pi/3
      const ray=(r:number,w:number):Pair=>[d*(Math.cos(a)*r-Math.sin(a)*w),d*(Math.sin(a)*r+Math.cos(a)*w)]
      const side:Pair[]=[[.06,.009],[.136,.01],[.199,.071],[.222,.069],[.163,.009],[.249,.009]]
      q.insert([...side.map(([r,w])=>ray(r,w)),ray(.267,0),
        ...side.reverse().map(([r,w])=>ray(r,-w))],'icePrint')
      q.disk(...ray(.299,0),d*.012,'mirror',undefined,20)
    }
  }
  inlaid(b,[d,d,d],zero,'frost',d*.11,{top:flake,front:flake,right:flake},8)
}

/** A tube on a planar curve, with the plane normal as a stable
 * reference through each inflection. All bends share the contact path. */
export function whip(p:Part,i:number){
  const n=20,s=new Turning(n),wire=beater(p,i),d=wireGauge(p)
  const a=i*pi/3,u:V3=[-Math.sin(a),0,Math.cos(a)]
  let last=Array<number>(n).fill(s.point(wire[0]))
  for(const [j,point] of wire.entries()){
    const t=unit(diff(wire[Math.min(wire.length-1,j+1)],wire[Math.max(0,j-1)]))
    const v=cross(t,u)
    const row=Array.from({length:n},(_,k)=>{
      const angle=2*pi*k/n
      const dir=add(times(u,Math.cos(angle)),v,Math.sin(angle))
      return s.point(add(point,dir,d),k/n,j/(wire.length-1),dir)
    })
    s.strip(last,row,p.material)
    last=row
  }
  s.strip(last,Array<number>(n).fill(s.point(wire.at(-1)!)),p.material)
  return s
}

export function whisk(b:Build,p:Part,fixed:boolean){
  const {height:h,length:l,width:w,material:m}=p
  if(fixed){
    b.at([0,0,-.884*w],undefined,()=>{
      b.turn([[0,0],[.313*w,0],[.333*w,.004*l],[.3485*w,.014*l],
        [.3485*w,.041*l],[.346*w,.047*l],[.319*w,.067*l],[.302*w,.073*l],
        [.269*w,.077*l],[0,.077*l]],'walnut',96)
      b.cylinder(.349*w,.009*l,[0,.027*l,0],'brassRim',96)
      b.turn([[.161*w,.077*l],[.161*w,.083*l],[.146*w,.092*l],[.113*w,.094*l],
        [.094*w,.099*l],[.071*w,.119*l],[.07*w,.138*l],[.06*w,.139*l],
        [.06*w,h+.281*l],[.073*w,h+.288*l],[.073*w,h+.309*l],[.061*w,h+.32*l],[0,h+.32*l]],'brass',64)
    })
    const lip=Math.min(w*.013,l*.012)
    b.box([.141*w,.051*l,.953*w],[0,h+.337*l,-.478*w],'brass',lip,5)
    b.screw([0,h+.3625*l,-.884*w],Math.min(.051*w,.037*l),undefined,'steel')
    b.at([0,h,0],undefined,()=>{
      const profile=(path:Pair[],coat:Surface)=>b.turn(path.map(([r,y])=>[w*r,l*y]),coat,88)
      profile([[.059,.024],[.059,0],[.123,0],[.137,.006],[.141,.017],[.141,.059],[.131,.064]],'brass')
      profile([[.131,.064],[.116,.076],[.108,.091],[.107,.11],[.112,.149],
        [.129,.22],[.132,.262],[.132,.427],[.127,.442]],'walnut')
      profile([[.127,.442],[.143,.45],[.143,.478],[.136,.484],[.116,.487]],'brass')
      profile([[.116,.487],[.104,.5],[.083,.507],[.054,.51],[0,.51]],'walnut')
      for(const y of [.265,.283])b.cylinder(.1326*w,.005*l,[0,y*l,0],'brassRim',80)
      b.screw([0,.51*l,0],Math.min(.049*w,.028*l))
    })
    return
  }
  // The stationary socket runs on a narrower axle with clearance
  // above the plug. The sweep of the wires never reaches the post.
  b.turn([[0,-l*.068],[w*.113,-l*.068],[w*.121,-l*.066],[w*.126,-l*.061],
    [w*.126,-l*.015],[w*.124,-l*.011],[w*.117,-l*.006],[w*.051,-l*.006],
    [w*.051,l*.024],[0,l*.024]],m,96)
  b.cylinder(.1267*w,l*.006,[0,-l*.053,0],m==='brass'?'steel':'brassRim',96)
  b.box([w*.027,l*.031,w*.013],[0,-l*.031,w*.124],'scarlet',Math.min(w*.004,l*.003),3)
  for(let i=0;i<3;i++)finishTurning(b,whip(p,i))
}

export function handrail(p:Part,upper:boolean){
  const n=rimSectors*6,s=new Turning(n),{outline,center}=rimStock(p,upper)
  const surface=p.material==='red'?'scarlet':'jade'
  const rows=outline.map(([r,h])=>s.row(r,h+center))
  const band=outline[4][1]
  const stripe=[.36,.56].map(k=>s.row(.5*p.length,center+band*(1-2*k)))
  for(let i=0;i<rows.length;i++){
    const a=rows[i],b=rows[(i+1)%rows.length]
    if(i===4){
      const [x,y]=stripe
      s.strip(a,x,upper?surface:'ivory')
      s.strip(x,y,upper?'ivory':surface)
      s.strip(y,b,upper?surface:'ivory')
    }else s.strip(a,b,upper?surface:'ivory')
  }
  return s
}

export function spinner(b:Build,p:Part,body:BodySpec){
  const {length:l,height:h}=p
  const shade=p.material==='red'?'scarlet':'jade'
  const turn=(path:Pair[],coat:Surface)=>b.turn(path.map(([r,y])=>[l*r,h*y]),coat,192)
  if(body.motion==='fixed'){
    turn([[0,0],[.367,0],[.376,.007],[.38,.014],[.38,.041],[.376,.046]],'rubber')
    turn([[.376,.046],[.389,.046],[.394,.053],[.395,.064],
      [.395,.086],[.393,.094],[.387,.102],[.38,.104],[.148,.104]],'satin')
    turn([[.148,.104],[.142,.112],[.091,.112],[.082,.107],[.074,.107],
      [.074,.122],[0,.122]],'brass')
    return
  }
  turn([[0,0],[.484,0],[.491,.003],[.496,.01],[.499,.018],[.5,.03],[.5,.065],
    [.498,.07],[.493,.07],[.46,.07],[.067,.07]],'ivory')
  turn([[.067,.07],[.064,.078],[.064,.218],[.062,.236],[.059,.25],
    [.054,.26],[.046,.268],[.029,.268]],shade)
  turn([[.029,.268],[0,.268]],'brassRim')
  b.screw([0,.268*h,0],Math.min(.026*l,.024*h),undefined,'steel')
  for(const upper of [false,true])finishTurning(b,handrail(p,upper))
  let slat=0
  for(const s of body.shapes){
    if(s.tag!=='slat'&&s.tag!=='fin')continue
    const stripe=s.tag==='slat'&&slat++!==3
    b.at(s.pos,s.rot,()=>b.box(s.size,zero,stripe?'ivory':shade,ribLip(p),4))
  }
}
