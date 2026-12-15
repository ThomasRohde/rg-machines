import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, rotateX, sides, yaw, rollingLip, turnedRim } from '../props/rig.ts'
import { porcelain,saucepan } from '../props/crockery.ts'
import { Turning } from '../props/turning.ts'
import { finishTurning } from './turning.ts'
import { beater, eggSurface } from '../props/breakfast-layout.ts'
import { bread,ladle,oven,playOven } from './bakery.ts'
import { Build } from './craft.ts'
import { random } from './maps.ts'
import { ring, stock, tube } from './detail.ts'

const pi=Math.PI
const zero:V3=[0,0,0]

/** A freckle is a cell of the shell. Its boundary follows the meridian
 * and the same analytic normals as the unmarked areas. */
export function speckled(p:Part){
  const n=96,m=54,s=new Turning(n),shell=eggSurface(p)
  const point=(u:number,v:number)=>{
    const a=2*pi*u/n,ca=Math.cos(a),sa=Math.sin(a)
    const {x,r,dx,dr}=shell(pi*v/m)
    const d=Math.hypot(dx,dr)
    return s.point([x,-r*ca,-r*sa],u/n,v/m,[-dr/d,-dx*ca/d,-dx*sa/d])
  }
  const rings=Array.from({length:m+1},(_,v)=>v===0||v===m
    ?Array<number>(n).fill(point(0,v)):Array.from({length:n},(_,u)=>point(u,v)))
  const shellCoat=p.material==='maple'?'eggshell':'parchment'
  const small=p.length<.043,spot=small?'toastDark':p.material==='maple'?'crust':'sand'
  const rng=random(535),cut=new Set<number>()
  for(let j=3;j<m-3;j+=3)for(let i=0;i<n;i+=3){
    if(rng()>(small?.213:.112))continue
    for(let k=j;k<j+3;k++)for(let q=i;q<i+3;q++)cut.add(k*n+q)
    const edge=s.edge(rings.slice(j,j+4),i,3)
    const u=i+1.5+(rng()-.5)*.51,v=j+1.5+(rng()-.5)*.51
    const {r,dx,dr}=shell(pi*v/m)
    const du=r*2*pi/n,dv=Math.hypot(dx,dr)*pi/m
    const radius=Math.min(.91*du,.91*dv,p.height*(.003+rng()*(small?.017:.007)))
    const round=.67+.33*rng()
    // Ease the square cells into ellipses before the painted edge.
    // A long egg near the tip can have a 20:1 ratio in parameter space.
    const rx=radius/du,ry=round*radius/dv
    const radii=edge.map(()=>.89+.11*rng())
    const arc=(k:number,r:number,x:number,y:number)=>{
      const a=2*pi*k/edge.length-pi*.75
      return point(u+r*x*Math.cos(a),v+r*y*Math.sin(a))
    }
    const levels=Math.max(0,Math.ceil(Math.log2(Math.max(rx/ry,ry/rx)/1.8)))
    const expand=1+levels*.065
    const x=expand*Math.max(rx,ry*.56),y=expand*Math.max(ry,rx*.56)
    const ring=(x:number,y:number)=>radii.flatMap((r,k)=>[
      arc(k,r,x,y),arc(k+.5,(r+radii[(k+1)%edge.length])*.5,x,y),
    ])
    let marks=ring(x,y)
    for(let k=0;k<edge.length;k++){
      const q=(k+1)%edge.length,half=marks[2*k+1]
      s.triangle(edge[k],edge[q],half,shellCoat)
      s.triangle(edge[k],half,marks[2*k],shellCoat)
      s.triangle(marks[2*q],half,edge[q],shellCoat)
    }
    for(let k=1;k<=levels;k++){
      const next=ring(x*(rx/x)**(k/levels),y*(ry/y)**(k/levels))
      s.strip(marks,next,shellCoat)
      marks=next
    }
    s.strip(marks,Array<number>(marks.length).fill(point(u,v)),spot)
  }
  for(let j=0;j<m;j++)s.strip(rings[j],rings[j+1],shellCoat,i=>cut.has(j*n+i))
  return s
}

export function drawBreakfast(b:Build,p:Part,body:BodySpec) {
  const {length:l,height:h,width:w,material:m}=p
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'toaster':oven(b,p,fixed);break
    case 'toast':bread(b,p);break
    case 'egg':finishTurning(b,speckled(p));break
    case 'rollingpin':{
      b.at(zero,face,()=>{
        const outline=turnedRim(l,w),half=outline.length/2
        const barrel=w*.5-rollingLip(l,w),r=Math.min(l*.005,w*.0038)
        // Cut the inlay into the barrel itself. A torus sits proud of the
        // rolling face and breaks contact at the two burn lines.
        b.turn(outline.slice(0,half),m,96)
        b.turn(outline.slice(half),m,96)
        b.turn([[l*.5,-barrel+7*r],[l*.5,barrel-7*r]],m,96)
        for(const a of sides)b.at([0,a*w*.5,0],rotateX(a<0?pi:0),()=>{
          const edge=barrel-w*.5
          for(const [from,to,coat] of [[7,5.2,'bronze'],[5.2,3.2,m],[3.2,1.6,'bronze'],[1.6,0,m]] as const)
            b.turn([[l*.5,edge-from*r],[l*.5,edge-to*r]],coat,96)
          b.cylinder(l*.14,w*.034,[0,w*.014,0],'brass',64)
          b.cylinder(l*.161,w*.007,[0,w*.014,0],'brassRim',64)
          b.turn([[0,w*.023],[l*.094,w*.023],[l*.166,w*.031],[l*.2,w*.037],[l*.214,w*.047],
            [l*.199,w*.057],[l*.175,w*.068],[l*.151,w*.102],[l*.15,w*.133],[l*.164,w*.161],
            [l*.203,w*.18],[l*.21,w*.188],[l*.205,w*.194],[l*.18,w*.201],[l*.089,w*.205],[0,w*.205]],
            m==='maple'?'walnut':'maple',72)
          b.screw([0,w*.205,0],Math.min(l*.058,w*.022))
        })
      })
      break
    }
    case 'ladle':ladle(b,p,fixed);break
    case 'lid':b.at(zero,rotateX(p.angle),()=>finishTurning(b,saucepan(p)));break
    case 'whisk':
      if(fixed) {
        stock(b,p,body,{socket:'walnut',leg:'brass',arm:'brass',foot:'walnut'})
        for(const y of [.033,.43])b.cylinder(w*.144,l*.057,[0,h+y*l,0],'brass')
        b.screw([0,h+l*.51,0],.073*w)
      } else {
        for(let i=0;i<3;i++)tube(b,beater(p,i),w*.022,m,48)
        b.cylinder(w*.116,l*.079,[0,-l*.033,0],m)
        b.box([w*.019,l*.052,w*.016],[0,-l*.032,w*.116],'scarlet')
      }
      break
    case 'spinner': {
      const shade=m==='red'?'scarlet':'jade'
      if(fixed){
        b.cylinder(l*.395,h*.112,[0,h*.056,0],'rubber')
        b.cylinder(l*.406,h*.054,[0,h*.076,0],'steel')
        b.cylinder(l*.081,h*.038,[0,h*.103,0],'brass')
        break
      }
      stock(b,p,body,{pan:'ivory',slat:false,fin:shade})
      for(let j=0;j<32;j++)b.at(zero,yaw(j*pi/16),()=>
        b.box([l*.027,h*.813,l*.061],[l*.484,h*.455,0],j===3?shade:'ivory',l*.01,1))
      for(const y of [.102,.79,.852])ring(b,[0,h*y,0],l*.483,Math.min(l*.021,h*.041),y<.83?'ivory':shade,face)
      b.cylinder(l*.064,h*.208,[0,h*.165,0],shade)
      b.screw([0,h*.269,0],l*.042)
      break
    }
    case 'ice':{
      const clear=m==='glass'
      b.box([l,l,l],zero,clear?'iceBlue':'frost',l*.11,5)
      if(clear)for(let i=1;i<=13;i++)b.ball(l*(.043+.018*Math.sin(i)),
        [l*.319*Math.sin(i*17),l*.249*Math.cos(i*13),l*.277*Math.sin(i*7)],'frost',8)
      break
    }
    case 'mug':finishTurning(b,porcelain(p));break
  }
}

export function playBreakfast(g:T.Group,p:Part,body:BodySpec) {
  if(p.kind!=='toaster'||body.motion!=='fixed')return
  playOven(g,p)
}
