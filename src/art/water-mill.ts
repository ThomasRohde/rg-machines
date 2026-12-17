import type { BodySpec,Part } from '../model.ts'
import { face,rotateX,sides,turn } from '../props/rig.ts'
import { millRim } from '../props/water-forms.ts'
import { vanes } from '../props/water-layout.ts'
import type { Build } from './craft.ts'
import { inlaid,type Plate } from './joinery.ts'
import { finishTurning } from './turning.ts'

/** A supported shaft through two stationary journals. Keep wood, hub
 * and crank on separate lands along the spindle. */
export function wheel(b:Build,p:Part,body:BodySpec){
  const {length:d,width:w,material:m}=p
  if(body.motion==='fixed'){
    for(const {pos,size,tag} of body.shapes){
      const f=Math.min(...size)
      switch(tag){
        case 'pin':break // The axle turns with the paddles.
        case 'journal':{
          const flange=(v:Plate)=>v.disk(0,0,d*.055,'brassRim',q=>q.circle(0,0,d*.033,64),64)
          inlaid(b,size,pos,'bronze',f*.102,{front:flange,back:flange},3)
          b.at(pos,face,()=>b.turn([[d*.033,.09*w],[d*.033,-.09*w]],'steel',64))
          break
        }
        case 'shoe':{
          const r=Math.min(d*.021,w*.073)
          inlaid(b,size,pos,'walnut',f*.119,{top:plate=>{
            for(const a of sides)plate.screw(d*.164*a,0,r,'bronze')
          }},3)
          break
        }
        case 'post':
          b.box(size,pos,'maple',f*.159,3)
          break
        case 'sump':
        case 'nose':
        case 'spout':
          b.box(size,pos,'spunGold',f*.024)
          break
        case 'lowwall':{
          const rail=(plate:Plate)=>{
            plate.line(0,d*.011,d*1.128,d*.007,'brassRim')
            for(const a of sides)plate.screw(d*.509*a,-d*.007,d*.011)
          }
          inlaid(b,size,pos,'bronze',f*.083,pos[2]>0?{front:rail}:{back:rail})
          break
        }
        default:b.box(size,pos,tag==='lip'?'brass':'bronze',f*.061)
      }
    }
    return
  }
  b.at([0,0,0],face,()=>{
    b.cylinder(d*.032,w*1.818,[0,w*.009,0],'steel',64)
    // The thin relief inside the barrel is visible between its bushings.
    const r=d*.032
    b.turn([[r,-w*.637],[.091*d,-w*.637],[.105*d,-.61*w],[.1195*d,-.57*w],
      [.1195*d,-.54*w],[.111*d,-.472*w],[.111*d,.472*w],[.1195*d,.54*w],
      [.1195*d,.57*w],[.105*d,.61*w],[.091*d,w*.637],[r,w*.637]],'brass',80)
    for(const side of sides)b.at([0,0,0],side<0?rotateX(Math.PI):undefined,()=>{
      b.turn([[r,.87*w],[.048*d,.87*w],[.051*d,.883*w],[.051*d,.896*w],[r,.896*w]],'brassRim',64)
    })
  })
  for(const s of sides){
    finishTurning(b,millRim(p,s))
    // Flush shoulder screws locate the paddles on both hoops.
    for(let i=0;i<vanes;i++)b.at([0,0,0],turn(2*Math.PI*i/vanes),()=>{
      b.screw([.339*d,0,.55*w*s],Math.min(d*.014,w*.028),rotateX(s*Math.PI/2))
    })
  }
  for(const {tag,pos,size,rot} of body.shapes){
    const f=Math.min(...size)
    if(tag==='spoke'||tag==='bucket'){
      b.at(pos,rot,()=>b.box(size,[0,0,0],tag==='spoke'?'walnut':m,f*.116,3))
    }else if(tag==='tip'||tag==='marker'){
      // Fold the shoe over the end grain and rivet it through the blade.
      const colour=tag==='marker'?'scarlet':'brass'
      const tip=(plate:Plate)=>{
        for(const a of sides)plate.screw(a*.313*w,0,Math.min(.0082*d,.047*w),'bronze')
      }
      b.at(pos,rot,()=>inlaid(b,size,[0,0,0],colour,f*.125,{right:tip},3))
    }else if(tag==='crank'){
      inlaid(b,size,pos,'bronze',f*.15,{front:plate=>{
        plate.screw(-pos[0],0,d*.021,'steel')
        plate.line(-.022*d,0,d*.164,d*.008,'brassRim')
      }},4)
    }else if(tag==='stud'){
      b.at(pos,face,()=>b.cylinder(d*.0185,.077*w,[0,0,0],'brassRim',48))
    }
  }
}
