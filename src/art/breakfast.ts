import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, rotateX, sides, turn, yaw, rollingLip, turnedRim } from '../props/rig.ts'
import { porcelain,saucepan } from '../props/crockery.ts'
import { Turning } from '../props/turning.ts'
import { finishTurning } from './turning.ts'
import { beater, eggSurface, carriageTop } from '../props/breakfast-layout.ts'
import { Build, front } from './craft.ts'
import { random } from './maps.ts'
import { drive, layer, ring, stock, tube } from './detail.ts'
import type { Surface } from './materials.ts'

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

function bread(b:Build,p:Part) {
  const {length:l,height:h,width:w}=p
  const brown=p.material==='walnut'
  const crust=brown?'toastDark':'crust'
  const face:Surface=brown?'crumbDark':'crumb'
  for(const inside of [false,true]){
    const a=inside?.881:.981,depth=l*(inside?1:.962),lip=Math.min(l*.084,h*.011,w*.011)
    const shape=new T.Shape()
    const x=(u:number)=>w*u*a,y=(u:number)=>h*u*a
    shape.moveTo(x(-.374),y(-.5))
    shape.quadraticCurveTo(x(-.461),y(-.5),x(-.461),y(-.411))
    shape.lineTo(x(-.456),y(.268))
    shape.bezierCurveTo(x(-.539),y(.34),x(-.519),y(.512),0,y(.495))
    shape.bezierCurveTo(x(.458),y(.517),x(.56),y(.365),x(.458),y(.266))
    shape.lineTo(x(.46),y(-.422))
    shape.quadraticCurveTo(x(.455),y(-.5),x(.37),y(-.5))
    shape.closePath()
    const g=new T.ExtrudeGeometry(shape,{depth:depth-2*lip,bevelSegments:2,bevelSize:lip,
      bevelThickness:lip,curveSegments:9}).translate(0,0,-depth/2+lip).rotateY(pi/2)
    const pos=g.attributes.position
    for(let i=0;i<pos.count;i++)g.attributes.uv.setXY(i,.5+pos.getZ(i)/w,.5+pos.getY(i)/h)
    b.add(g,inside?face:crust)
  }
  // Tiny toasted pores, shallow enough to keep the silhouette clean.
  for(let i=1;i<=86;i++) {
    const u=(i*.618034)%1-.5,v=(i*.419641)%1-.5
    const r=(.003+.009*(.5+.5*Math.sin(i*37)))*Math.min(h,w)
    b.ball(r,[l*.499*(i%2?1:-1),h*v*.74,w*u*.721],i%4>1?crust:'parchment',6)
  }
}

function oven(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const enamel=p.material==='red'?'scarlet':'ivory'
  const t=l*.297,r=Math.min(t*.41,h*.086,w*.091)
  if(!fixed){
    b.box([l*.361,h*.049,w*.791],zero,'steel',r*.132)
    for(let i=-3;i<=3;i++)b.box([l*.337,h*.006,w*.011],[0,h*.025,i*w*.097],'bronze',r*.018)
    b.box([l*.06,h*.031,w*.196],[0,0,w*.479],'steel',r*.087)
    b.box([l*.435,h*.065,w*.12],[0,0,w*.555],'rubber',r*.31)
    b.box([l*.304,h*.038,w*.04],[0,0,w*.607],'brass',r*.15)
    return
  }
  b.box([l*.973,h*.077,w*.962],[0,h*.0385,0],'rubber',r*.31)
  b.box([l*.995,h*.049,w*.985],[0,h*.083,0],'steel',r*.32)
  for(const a of sides){
    const x=a*(l-t)*.5
    b.box([t,h*.913,w],[x,h*.535,0],enamel,r,6)
    b.box([l*.014,h*.864,w*.815],[a*l*.205,h*.527,0],'soot',0)
    for(let i=-5;i<=5;i++)
      b.box([l*.012,h*.793,w*.012],[a*l*.194,h*.52,i*w*.063],'steel',r*.039)
    b.box([t*.816,h*.033,w*.894],[a*l*.313,h*.985,0],'steel',r*.21)
    b.box([l*.132,h*.856,w*.089],[a*l*.137,h*.527,w*.455],enamel,r*.24)
    b.box([l*.179,h*.861,w*.093],[a*l*.138,h*.526,w*.45],'steel',r*.15)
    for(let j=0;j<3;j++)
      b.box([l*.012,h*.016,w*(.59-j*.114)],[a*l*.5,h*(.243+j*.033),0],'steel',r*.052)
    b.at([a*l*.5,h*.659,0],turn(-a*pi/2),()=>{
      b.cylinder(r*.82,r*.14,zero,'brass')
      b.cylinder(r*.68,r*.18,zero,'forest')
      for(let i=-1;i<=1;i++)b.box([r*.094,r*.2,r*(.58-.18*Math.abs(i))],[r*i*.241,0,0],'warmWhite',r*.02)
    })
  }
  b.box([l*.415,h*.916,w*.088],[0,h*.534,-w*.456],enamel,r*.23)
  b.box([l*.421,h*.91,w*.016],[0,h*.538,w*.421],'soot',0)
  for(const a of sides)b.box([l*.476,h*.035,w*.07],[0,h*.984,a*w*.438],'steel',r*.19)
  for(let i=0;i<7;i++)b.box([l*(i%3?.07:.112),h*.008,w*.019],[-l*.16,h*(.204+.106*i),w*.497],'rubber',0)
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
    case 'ladle':{
      if(fixed){
        stock(b,p,body,{leg:'walnut',foot:'walnut',hook:'brass'})
        b.screw([0,h,w*.007],w*.071,front,'brassRim')
        b.box([w*.133,h*.054,w*.144],[0,h*.905,-w*.793],'brass',w*.01)
        break
      }
      b.at([0,-l,0],undefined,()=>{
        b.turn([[0,-.275],[.242,-.275],[.328,-.252],[.401,-.205],[.458,-.096],[.477,.024],
          [.444,.024],[.413,-.084],[.362,-.164],[.278,-.199],[0,-.205]].map(([r,y])=>[w*r,w*y]),m)
        ring(b,[0,w*.017,0],w*.461,w*.012,m,face)
      })
      b.box([w*.109,l*1.022-w*.061,w*.048],[0,-l*.511-w*.0305,-w*.422],m,w*.024)
      b.box([w*.122,l*.497,w*.073],[0,-l*.338,-w*.422],'walnut',w*.031)
      for(const u of [.131,.54,.902])b.screw([0,-l*u,-w*.389],w*.027,front)
      ring(b,[0,0,-w*.422],w*.06,w*.022,m)
      break
    }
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
  const {height:h,length:l,width:w}=p
  const indicator=layer(g,b=>b.box([l*.051,h*.031,w*.012],zero,'scarlet',w*.003))
  drive(g,p,(_part,groups)=>{
    const moving=groups.get(p.id+':0')
    const y=moving?moving.position.y-p.pos[1]:carriageTop(p)-h*.025
    indicator.position.set(-l*.095,y,w*.508)
  })
}
