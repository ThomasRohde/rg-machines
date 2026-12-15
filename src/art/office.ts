import { LatheGeometry,Quaternion,Vector2,type Group } from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { pressStock,sectors } from '../props/pencil-layout.ts'
import { face,rotateX } from '../props/rig.ts'
import { drive,strand,tube } from './detail.ts'
import type { Build } from './craft.ts'
import { inlaid,type Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

const signs=[-1,1]
const pi=Math.PI

export function tape(b:Build,p:Part) {
  const {length:l,width:w}=p
  const r=l*.5,h=w*.5,inner=r*p.tune!.bore/100
  const n=sectors*4,red=p.material==='red',coat=red?'scarlet':'ivory'
  const core=inner+Math.min(l*.028,(r-inner)*.27)
  const lip=Math.min(w*.034,(r-core)*.08,l*.004)
  b.at([0,0,0],face,()=>{
    b.turn([[inner,h-lip],[inner,-h+lip]],'cord',n)
    for(const a of signs)b.at([0,0,0],rotateX(a<0?pi:0),()=>{
      // Match the flat annular bands at shared radii, with the turned
      // edge of the cardboard core returning down the inside.
      const band=(x:number,y:number,m:Surface)=>b.turn([[y,h],[x,h]],m,n)
      b.turn([[inner+lip,h],[inner+lip*.28,h-lip*.27],[inner,h-lip]],'parchment',n)
      band(inner+lip,core-lip,'cord')
      band(core-lip,core,'parchment')
      const pitch=(r-lip-core)/7
      for(let i=0;i<7;i++){
        const d=core+pitch*i
        band(d,d+pitch*.076,red?'red':'linen')
        band(d+pitch*.076,d+pitch,coat)
      }
      b.turn([[r,h-lip],[r-.076*lip,h-.617*lip],[r-.293*lip,h-.293*lip],
        [r-.617*lip,h-.076*lip],[r-lip,h]],coat,n)
    })
    // The seal replaces part of the outer wrap. Its corners never
    // catch the table, and it has no hidden layer underneath.
    const crown=(start:number,count:number,material:Surface,lo=-h+lip,hi=h-lip)=>{
      const step=2*pi/n
      b.add(new LatheGeometry([new Vector2(r,lo),new Vector2(r,hi)],count,
        start*step,count*step),material)
    }
    const start=77,wide=9
    crown(0,start,coat)
    crown(start+wide,n-start-wide,coat)
    crown(start,wide,'teal',-h+lip,-h*.83)
    crown(start,wide,'teal',h*.83,h-lip)
    const seam=(i:number,k:number,m:Surface)=>crown(start+i,k,m,-h*.83,h*.83)
    seam(0,2,'teal')
    seam(2,1,'parchment')
    seam(3,3,'teal')
    seam(6,1,'parchment')
    seam(7,2,'teal')
  })
}

/** A split stand reveals the moving point, which enters a blind hole
 * in the socket. Each change of finish occurs at a profile boundary. */
export function pen(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,material:m}=p
  const trim=m==='steel'?'brassRim':'satin'
  const turn=(coat:Surface,...points:[number,number][])=>b.turn(
    points.map(([r,y])=>[r*d,y*h]),coat,72)
  if(body.motion!=='fixed'){
    // Local to the moving cartridge. The button travels inside the
    // top collar, with the decorated cap clear even when latched.
    turn('soot',[0,-.85],[.014,-.849],[.043,-.817],[.043,-.10])
    turn('bronze',[.043,-.10],[.155,-.094],[.2,-.089],[.223,-.087])
    turn('scarlet',[.223,-.087],[.223,.022])
    turn(trim,[.223,.022],[.241,.022],[.247,.024],[.247,.029],[.235,.031],[.213,.031])
    turn('scarlet',[.213,.031],[.20,.033],[.158,.0338],[0,.034])
    return
  }
  turn('walnut',[0,0],[.461,0],[.488,.002],[.5,.008],[.5,.068],[.49,.075],[.465,.081],[.246,.081])
  turn(trim,[.246,.081],[.227,.081],[.225,.075],[.2,.075],[.19,.081],[.079,.081],[.064,.078])
  turn('ink',[.064,.078],[.064,.023],[0,.023])
  for(const a of signs)b.cylinder(d*.027,h*.096,[a*.157*d,h*.127,0],trim,36)
  turn(m,[.059,.14],[.192,.14],[.205,.144],[.219,.15],[.271,.192])
  turn(trim,[.271,.192],[.309,.192],[.325,.195],[.325,.199])
  // One continuous sleeve, with genuine recesses between the ribs.
  turn('rubber',[.325,.199],[.325,.208],[.311,.211])
  for(let i=0;i<12;i++){
    const y=.211+i*.026
    turn('ink',[.311,y],[.311,y+.014])
    turn('rubber',[.311,y+.014],[.324,y+.017],[.325,y+.023],[.311,y+.026])
  }
  turn(trim,[.311,.523],[.319,.526],[.319,.531],[.305,.534],[.28,.534])
  turn(m,[.28,.534],[.28,.856])
  turn(trim,[.28,.856],[.309,.858],[.309,.873],[.281,.875])
  turn(m,[.281,.875],[.281,.9])
  turn(trim,[.281,.9],[.285,.903],[.285,.909],[.276,.912],[.236,.912])
  turn('ink',[.236,.912],[.236,.778],[.059,.778],[.059,.14])
  const wire=Math.min(d*.038,h*.014)
  tube(b,[[0,h*.865,d*.27],[0,h*.867,d*.344],[0,h*.829,d*.389],
    [0,h*.662,d*.372],[0,h*.629,d*.333]],wire,'steel',42)
  b.ball(d*.055,[0,h*.629,d*.333],'satin',28)
}

export function stapler(b:Build,p:Part,body:BodySpec){
  const {length:l,width:w,height:h}=p
  const {depth:d,axle,sole,anvil,head,track,nose,seat,spring}=pressStock(p)
  if(body.motion==='fixed'){
    const pad=d*.046
    b.box([l*.982,pad,w*.966],[0,pad/2,0],'rubber',pad*.39)
    b.box([l,sole-pad,w],[0,(pad+sole)/2,0],'ebony',Math.min(d*.038,w*.105),4)
    for(const a of signs){
      const z=a*w*.4395
      const fix=(plate:Plate)=>plate.screw(0,-d*.181,Math.min(l*.041,d*.085),'bronze')
      inlaid(b,[l*.146,h-sole,w*.121],[axle,(h+sole)/2,z],
        'satin',Math.min(w*.031,d*.062),a>0?{front:fix}:{back:fix})
      b.at([axle,h,z],face,()=>b.cylinder(d*.146,w*.137,[0,0,0],'steel',48))
      b.screw([axle,h,a*w*.508],Math.min(d*.113,w*.104),rotateX(a*pi/2),'brassRim')
    }
    b.at([axle,h,0],face,()=>b.cylinder(d*.09,w*.988,[0,0,0],'bronze',52))
    const [x,y,z]=body.shapes.at(-1)!.pos
    inlaid(b,[l*.163,anvil-sole,w*.82],[x,y,z],'steel',Math.min(w*.031,d*.014),{
      top:plate=>{
        for(const a of signs){
          plate.line(0,w*.156*a,l*.018,w*.231,'soot',a*l*.026)
          plate.screw(-l*.052*a,0,Math.min(l*.012,w*.059))
        }
      },
    })
    b.cylinder(spring*1.29,d*.033,[axle+seat,sole+d*.0165,0],'bronze',44)
    return
  }
  b.at(head.pos,head.rot,()=>{
    const r=Math.min(d*.148,w*.193)
    inlaid(b,head.size,[0,0,0],p.material==='red'?'scarlet':'steel',r,{
      top:plate=>{
        plate.insert([[-.064*l,-.147*w],[.303*l,-.147*w],[.303*l,.147*w],[-.064*l,.147*w]],'ebony',grip=>{
          for(let i=0;i<5;i++)grip.line(l*(.03+.043*i),0,l*.009,w*.151,'brassRim',l*.012)
        })
      },
    })
  })
  b.at(track.pos,track.rot,()=>{
    const guide=(plate:Plate)=>plate.line(0,0,l*.542,d*.022,'ink')
    inlaid(b,track.size,[0,0,0],'satin',d*.018,{front:guide,back:guide})
    b.cylinder(spring*1.29,d*.032,[seat-l*.457,-d*.074,0],'bronze',44)
  })
  b.at(nose.pos,nose.rot,()=>{
    const lip=d*.048
    b.box([l*.078,nose.size[1]-lip,w*.61],[0,lip/2,0],'satin',Math.min(l*.008,d*.021))
    b.box([l*.076,lip,w*.598],[0,(lip-nose.size[1])/2,0],'steel',Math.min(l*.006,d*.009))
  })
}

/** Interpolate between the two seats in the base frame. The top seat
 * moves with the arm, so a partially pressed stapler also bends the coil. */
export function pressSpring(g:Group,p:Part){
  const {depth,axle,seat,open,spring,sole}=pressStock(p)
  const wire=strand(g,'steel',160,10)
  const relative=new Quaternion()
  drive(g,p,(part,groups)=>{
    const arm=groups.get(part.id+':0')
    if(arm)relative.copy(g.quaternion).invert().multiply(arm.quaternion)
    const a=open+(arm?2*Math.atan2(relative.z,relative.w):0)
    const c=Math.cos(a),s=Math.sin(a)
    const bottom=sole-part.height+depth*.026,top=-.372*depth
    wire(spring*.124,(out,u)=>{
      const r=seat+spring*Math.cos(12*pi*u)
      out.set(axle+r+u*(r*(c-1)-top*s),
        part.height+bottom+u*(r*s+top*c-bottom),spring*Math.sin(12*pi*u))
    })
  })
}
