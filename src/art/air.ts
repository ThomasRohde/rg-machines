import type { BodySpec,Part,V3 } from '../model.ts'
import { across,face,rotateX,sides,turn,yaw } from '../props/rig.ts'
import { bladePitch,bunting,compassScale,feather,forkSpan,grille,rotor,sockArm } from '../props/air.ts'
import type { Pair } from '../props/indexing.ts'
import type { Build } from './craft.ts'
import { ring } from './detail.ts'
import { milled } from './gears.ts'
import { inlaid } from './joinery.ts'
import type { Surface } from './materials.ts'
import { finishTurning } from './turning.ts'

const zero:V3=[0,0,0],quarter=Math.PI/2,side=yaw(quarter)
const profile=(b:Build,d:number,rows:Pair[],m:Surface,n=64)=>
  b.turn(rows.map(([x,y])=>[d*x,d*y]),m,n)

function foot(b:Build,d:number,h:number,m:Surface){
  const r=d*.5
  b.turn([[0,0],[r*.89,0],[r*.952,h*.074],[r*.987,h*.188],[r,h*.31],
    [r,h*.699],[r*.991,h*.772],[r*.966,h*.874],[r*.935,h*.952],[r*.888,h],[0,h]],m,80)
  ring(b,[0,h*.414,0],r,h*.055,'brass',face,80)
}

export function turbine(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h}=p,m=p.material==='red'?'scarlet':'steel'
  if(body.motion!=='fixed'){
    finishTurning(b,rotor(p))
    b.at(zero,side,()=>{
      for(let j=0;j<4;j++)b.at(zero,turn(j*quarter),()=>{
        b.at(zero,yaw(-bladePitch),()=>b.screw([0,d*.134,d*.006],d*.019,face))
      })
      ring(b,[0,0,d*.054],d*.094,d*.004,'bronze',undefined,64)
    })
    return
  }
  finishTurning(b,grille(p))
  b.at([-d*.164,0,0],undefined,()=>foot(b,d*.672,d*.095,m))
  for(const a of sides)b.screw([-d*.164,d*.095,d*.232*a],d*.031)
  b.at([-d*.205,0,0],undefined,()=>{
    profile(b,d,[[0,.094],[.09,.094],[.087,.108],[.075,.114],[.067,.132],[.061,.193],[0,.193]],'brass')
    b.cylinder(d*.039,h-.401*d,[0,(h-.044*d)*.5,0],'bronze',44)
    profile(b,d,[[0,.173],[.057,.173],[.061,.19],[.058,.214],[.052,.23],[.046,.237],[0,.237]],m)
    ring(b,[0,.213*d,0],.057*d,.005*d,'brassRim',face)
    b.at([0,h,0],undefined,()=>{
      profile(b,d,[[0,-.246],[.047,-.246],[.053,-.235],[.055,-.215],[.065,-.191],
        [.077,-.174],[.084,-.151],[0,-.151]],m)
      ring(b,[0,-.225*d,0],.054*d,.006*d,'brassRim',face)
    })
  })
  b.at([0,h,0],across,()=>{
    profile(b,d,[[0,-.402],[.092,-.402],[.128,-.39],[.156,-.373],[.169,-.355],
      [.1725,-.333],[.1725,-.124],[.171,-.113],[.164,-.104],[.145,-.097],[.087,-.093],[0,-.093]],m,80)
    for(const x of [-.314,-.269,-.224,-.134])
      ring(b,[0,d*x,0],d*.1725,d*.0055,'brass',face,80)
    b.cylinder(.029*d,.068*d,[0,-.081*d,0],'steel',40)
    ring(b,[0,-.402*d,0],.079*d,.007*d,'brass',face,64)
    ring(b,[0,.16*d,0],.1*d,.006*d,'brassRim',face,64)
    ring(b,[0,.166*d,0],.07*d,.003*d,'bronze',face,56)
    b.screw([0,.169*d,0],.039*d)
    b.screw([0,-.402*d,0],.035*d,rotateX(Math.PI))
  })
}

export function sock(b:Build,p:Part,body:BodySpec){
  if(body.motion!=='fixed'){
    finishTurning(b,bunting(p))
    return
  }
  const {length:d,height:h,width:w}=p,arm=sockArm(p),reach=w*forkSpan
  b.at([-arm,0,0],undefined,()=>{
    foot(b,d*.467,d*.06,'maple')
    ring(b,[0,d*.06,0],d*.174,d*.008,'brass',face,68)
    const cap=Math.min(.047*d,.21*w)
    b.cylinder(d*.026,h-d*.054-cap*.55,[0,(h+d*.054-cap*.55)*.5,0],'bronze',40)
    profile(b,d,[[0,.059],[.056,.059],[.052,.078],[.041,.086],[.035,.112],[0,.112]],'brass')
    b.ball(cap,[0,h,0],'brass')
    b.at([0,h,0],face,()=>b.cylinder(.032*w,reach*2,zero,'brass'))
  })
  // Both arms stay outside the hoop through its entire quarter turn.
  b.at([0,h,0],face,()=>b.cylinder(.017*w,w*1.325,zero,'steel'))
  for(const a of sides){
    b.at([0,h,reach*a],rotateX(a*quarter),()=>{
      b.cylinder(.067*w,w*.112,zero,'bronze',40)
      b.screw([0,w*.056,0],.05*w)
      b.at([-arm*.5,0,0],across,()=>b.cylinder(.032*w,arm,zero,'brass'))
      b.ball(w*.054,[-arm,0,0],'brass')
    })
  }
}

// Inlay a complete outline for each character. There are no crossing
// strokes, exposed rail ends or decals on the lacquer.
const letters:Pair[][]=[
  [[4,5],[-4,5],[-4,-.78],[2.5,-.78],[2.5,-3.5],[-4,-3.5],[-4,-5],[4,-5],[4,.78],[-2.5,.78],[-2.5,3.5],[4,3.5]],
  [[4,5],[-4,5],[-4,-5],[4,-5],[4,-3.5],[-2.4,-3.5],[-2.4,-.77],[2.75,-.77],[2.75,.77],[-2.4,.77],[-2.4,3.5],[4,3.5]],
  [[-4,-5],[-4,5],[-2.45,5],[2.45,-2],[2.45,5],[4,5],[4,-5],[2.45,-5],[-2.45,2],[-2.45,-5]],
  [[-4.93,5],[-3.4,5],[-2.21,-2],[0,2.1],[2.21,-2],[3.4,5],[4.93,5],[3.12,-5],[1.76,-5],[0,-1.23],[-1.76,-5],[-3.12,-5]],
]

export function vane(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material,s=d*compassScale(p)
  if(body.motion==='fixed'){
    foot(b,d*.457,d*.066,'walnut')
    ring(b,[0,d*.066,0],d*.177,d*.009,m,face,64)
    b.cylinder(d*.023,h-d*.06-s*.069,[0,(h+d*.06-s*.069)*.5,0],'bronze',44)
    profile(b,d,[[0,.064],[.052,.064],[.046,.079],[.033,.087],[.029,.095],[0,.095]],m)
    b.cylinder(d*.043,s*.068,[0,h-.23*s,0],m,40)
    b.cylinder(d*.035,s*.053,[0,h-.091*s,0],m,40)
    b.cylinder(d*.012,s*.053,[0,h-.067*s,0],'steel')
    for(let i=0;i<4;i++)b.at([0,h-.23*s,0],yaw(i*quarter),()=>{
      b.at([0,0,d*.141],face,()=>b.cylinder(s*.009,d*.212,zero,m))
      inlaid(b,[d*.14,s*.151,d*.022],[0,0,d*.254],'green',s*.009,{
        front:plate=>{
          plate.insert(letters[i].map(([x,y])=>[x*Math.sqrt(s*d)*.0096,y*s*.0096]),'warmWhite')
          for(const a of sides)plate.disk(d*.055*a,0,.0036*s,'brassRim',undefined,12)
        },
      })
    })
    return
  }
  b.at(zero,across,()=>b.cylinder(d*.0105,d*.775,zero,m))
  b.cylinder(d*.051,s*.112,zero,'brass',48)
  b.screw([0,s*.056,0],d*.029)
  milled(b,feather(p,true))
  milled(b,feather(p,false))
  // Feather ribs stop inside the two trailing corners and forward notch.
  for(const a of sides)for(const z of sides)for(const x of [.302,.348,.394]){
    const angle=Math.atan2(a*.087*s,-.052*d)
    b.at([d*x,a*s*.065,z*d*.014],turn(angle),()=>
      b.box([Math.hypot(.052*d,.087*s),.009*s,.005*d],zero,'bronze',.0014*d))
  }
}
