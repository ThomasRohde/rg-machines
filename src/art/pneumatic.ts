import type { Part,V3 } from '../model.ts'
import { boltStock,cupCatch,cupStock,pumpCatch,throat } from '../props/wish-layout.ts'
import { rotateX,sides } from '../props/rig.ts'
import { type Build,right } from './craft.ts'
import { panel } from './detail.ts'
import { inlaid,type Plate } from './joinery.ts'

const pi=Math.PI

function stud(b:Build,pos:V3,r:number,side:number) {
  b.at(pos,rotateX(side*pi*.5),()=>{
    b.turn([[0,-r*.51],[r,-r*.42],[r,0],[r*.86,r*.23],[r*.53,r*.35],
      [r*.49,r*.48],[r*.61,r*.59],[r*.52,r*.71],[0,r*.78]],'brassRim')
  })
}

export function drawCup(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const {t,d,bottom}=cupStock(p)
  if(fixed){
    const foot=h*.07,post=l*.082
    inlaid(b,[l*.69,foot,w*1.35],[0,foot*.5,0],'walnut',Math.min(foot*.16,l*.017),{
      top:plate=>{
        for(const x of sides)for(const z of sides)
          plate.screw(x*l*.25,z*w*.52,Math.min(w*.05,l*.052),'bronze')
      },
    })
    for(const s of sides){
      const size=Math.min(post,w*.075)
      b.box([post,h-foot,w*.075],[0,(h+foot)*.5,s*w*.595],'brass',size*.18)
      b.box([post*1.52,size*1.25,w*.116],[0,foot+size*.612,s*w*.595],'bronze',size*.153)
      // Independent trunnions. A shaft across the trough obstructs the load.
      b.at([0,h,0],rotateX(pi*.5*s),()=>{
        b.cylinder(t,w*.17,[0,w*.585,0],'steel',48)
        b.cylinder(Math.max(t*1.45,post*.56),w*.087,[0,w*.595,0],'brass',56)
        b.cylinder(t*1.23,w*.0318,[0,w*.6541,0],'bronze',48)
        b.screw([0,w*.67,0],t*1.21,undefined,'brassRim')
      })
    }
    return
  }
  const shade=p.material==='red'?'scarlet':'maple'
  // Mortise the side panels into the sole and fit the folded brass edge
  // flush to the inside. Inset graduations cannot lift from the rim.
  const top=d*.39,cap=t*.88,high=top+bottom-t-cap
  const y=top-cap-high*.5
  const marks=(plate:Plate)=>{
    for(const s of sides)for(let i=0;i<5;i++){
      const length=(i%2?.103:.192)*high
      plate.line(l*(.179+i*.052)*s,high*.411-length*.5,l*.008,length,'parchment')
    }
  }
  b.box([l,t,w],[0,-bottom+t*.5,0],p.material==='red'?'red':'maple',t*.134)
  for(const s of sides){
    b.box([t,high+t*.156,w],[s*(l-t)*.5,y-t*.053,0],shade,t*.143)
    inlaid(b,[l-2*t+t*.12,high+t*.156,t],[0,y-t*.053,s*(w-t)*.5],shade,t*.11,
      s===1?{front:marks}:{back:marks})
    b.box([l,cap,w*.001+t],[0,top-cap*.5,s*(w-t)*.5],'brassRim',cap*.147)
    b.box([t,cap,w-2*t+t*.08],[s*(l-t)*.5,top-cap*.5,0],'brassRim',cap*.147)
    b.at([0,0,s*w*.5],rotateX(pi*.5*s),()=>{
      b.turn([[t,-t*.17],[t*1.47,-t*.17],[t*1.47,w*.02],[t*1.27,w*.036],[t*1.05,w*.036],
        [t*1.05,-t*.17]],'bronze')
    })
  }
  stud(b,cupCatch(p),Math.min(l*.024,t*.92),-1)
}

export function drawBolt(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const {r,post,grip}=boltStock(p)
  if(fixed){
    const plate=h*.2,half=l*.0425,outer=r*1.29,bore=r*1.038
    inlaid(b,[l*.7,plate,w],[0,plate*.5,0],'walnut',Math.min(plate*.17,w*.075,l*.015),{
      top:face=>{
        for(const sign of sides)for(const j of sides)
          face.screw(l*.147*sign,w*.303*j,Math.min(w*.072,l*.036),'bronze')
      },
    })
    const line=(face:Plate)=>face.line(0,0,half*.48,h*.49,'brass')
    const bearing=(face:Plate)=>{face.circle(0,h*.01,outer,64)}
    for(const s of sides){
      const x=l*.24*s
      inlaid(b,[half*2,h*.7,w*.89],[x,h*.55,0],'bronze',Math.min(half*.24,r*.129),{
        left:bearing,right:bearing,front:line,back:line,
        top:face=>face.screw(0,0,Math.min(half*.68,w*.23),'brassRim'),
      })
      b.at([x,h*.56,0],right,()=>{
        b.turn([[outer,half],[outer,half*1.115],[bore,half*1.115],[bore,-half*1.115],
          [outer,-half*1.115],[outer,-half]],'brassRim',64)
      })
    }
    return
  }
  const a=l*.5,k=Math.min(r*.13,a*.025)
  b.at([0,0,0],right,()=>{
    b.turn([[0,-a],[r-k,-a],[r,-a+k],[r,a-k],[r-k,a],[0,a]],p.material,72)
  })
  b.cylinder(post,h*.47,[0,h*.23,0],'brass',40)
  const base=h*.455
  b.turn([[post,base],[grip*.86,base],[grip*.975,h*.471],[grip,h*.493],
    [grip,h*.598],[grip*.978,h*.623],[grip*.87,h*.645],[0,h*.645]],'ebony',64)
  inlaid(b,[grip*1.36,h*.029,grip*.25],[0,h*.637,0],'brassRim',grip*.014,{})
}

export function drawPump(b:Build,p:Part,fixed:boolean){
  const {length:l,height:h,width:w}=p
  const t=h*.115,r=throat(p),edge=Math.min(l*.021,t*.16,w*.04)
  if(!fixed){
    inlaid(b,[l,t,w],[0,0,0],p.material,edge,{
      top:face=>{
        for(const a of sides)for(const c of sides)
          face.screw(l*.405*a,w*.39*c,Math.min(w*.046,l*.042),'bronze')
      },
      front:face=>{for(const s of sides)face.line(s*l*.247,0,l*.378,t*.19,'brass')},
    })
    stud(b,pumpCatch(p),Math.min(l*.042,t*.367),1)
    return
  }
  b.box([l,t,w],[0,t*.5,0],p.material,edge)
  b.box([l*.12,h*.282,w*.42],[l*.44,h*.254,0],'bronze',Math.min(l*.01,w*.015,t*.107))
  b.at([l*.5,h*.32,0],right,()=>{
    const end=l*.24
    b.turn([[r*1.11,-l*.006],[r*1.11,end*.77],[r*1.07,end*.8],[r*1.07,end*.86]],'brass',64)
    b.turn([[r*1.07,end*.86],[r*1.18,end*.885],[r*1.18,end*.974],
      [r*1.13,end],[r,end]],'brassRim',64)
    b.turn([[r,end],[r,0],[0,0]],'soot',64)
  })
}

/** Connected folds of leather between the two boards. Heights are in
 * the open configuration. A single affine scale closes all five pleats. */
export function accordion(b:Build,{length:l,height:h,width:w}:Part){
  const n=7,span=h*.77,steps=4*(n+1)
  const ring=(u:number,y:number,offset:number):V3=>{
    const i=Math.round(u*steps)%steps,q=Math.floor(i/(n+1))
    const a=pi*.5*(q+(i%(n+1))/n),r=Math.min(l,w)*.062
    const x=(.367+.048*offset)*l-r,z=(.389+.076*offset)*w-r
    return [(q===0||q===3?x:-x)-l*.054+r*Math.cos(a),y*span,(q<2?-z:z)-r*Math.sin(a)]
  }
  const outline=[[0,0],[.072,.061],[.423,.949],[.474,1],[.526,1],[.577,.949],[.928,.061],[1,0]]
  for(let i=0;i<5;i++)for(let j=1;j<outline.length;j++){
    const [y0,r0]=outline[j-1],[y1,r1]=outline[j]
    const colour=j===4?'scarlet':j===1||j===7?'ebony':j===3||j===5?'red':'faded'
    panel(b,colour,(u,v)=>ring(u,(i+(v?y1:y0))/5,v?r1:r0),steps,1)
  }
}
