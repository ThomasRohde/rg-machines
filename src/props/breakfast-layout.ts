import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { box, circle, disc, face, rig, rotateX, sides, yaw } from './rig.ts'
import { diff, unit, cross, frame, between } from './skin.ts'

export function ovoid(p:Part) {
  const shape:[number,number][]=[]
  const n=24,k=p.tune!.taper*.01
  for(let i=0;i<=n;i++){
    const u=-Math.cos(i*Math.PI/n)
    shape.push([Math.sin(i*Math.PI/n)*(1-u*k),u*p.length*.5])
  }
  const max=Math.max(...shape.map(r=>r[0]))
  return shape.map(([r,x]):[number,number]=>[p.height*.5*r/max,x])
}
export function eggPoints(p:Part){
  const vertices:number[]=[]
  for(const [r,x] of ovoid(p)){
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12
      vertices.push(x,r*Math.sin(a),r*Math.cos(a))
    }
  }
  return new Float32Array(vertices)
}
export const carriageTop=(p:Part)=>p.height*(.926-p.tune!.preload*.01)
export const bowlY=(p:Part)=>p.height-p.length
export const grip=(p:Part)=>Math.min(.052*p.length,.078*p.height)
export function handle(p:Part) {
  const l=p.length,h=p.height
  return Array.from({length:15},(_,i):V3=>{
    const a=1.69*(i/7-1)
    return [l*(.54+.225*Math.cos(a)),h*.53+h*.313*Math.sin(a),0]
  })
}
export function segment(tag:string,from:V3,to:V3,r:number,fraction=1){
  const u=unit(diff(to,from)),v=unit(cross(u,Math.abs(u[2])>.94?[1,0,0]:[0,0,1]))
  return disc(tag,r*2,Math.hypot(...diff(to,from)),between(from,to,.5),frame(v,u,cross(v,u)),fraction)
}
export function beater(p:Part,i:number) {
  const l=p.length,w=p.width
  const a=i*Math.PI/3
  return Array.from({length:17},(_,j):V3=>{
    const b=Math.PI*j/8
    const r=w*.465*Math.sin(b)*(.73+.27*Math.sin(b*.5))
    return [r*Math.cos(a),-l*Math.sin(b*.5),r*Math.sin(a)]
  })
}
const walls=(tag:string,r:number,t:number,y:number,h:number,n:number,fraction=1)=>circle(n,a=>
  box(tag,[t,h,2*r*Math.tan(Math.PI/n)],[r*Math.cos(a),y,r*Math.sin(a)],yaw(-a),fraction))
export const lidHeight=(p:Part)=>p.length*(Math.sin(p.angle)*.5+Math.abs(Math.cos(p.angle))*.044)
export function breakfastLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind) {
    case 'egg':
      return [free([0,h*.5,0],[box('ovoid',[l,h,h],[0,0,0])])]
    case 'rollingpin':
      return [free([0,l*.5,0],[disc('roller',l,w,[0,0,0],face,12),
        ...sides.map(a=>disc('handle',l*.428,w*.217,[0,0,a*w*.606],face))])]
    case 'toaster':{
      const sill=h*.076,t=l*.297
      const shapes:Shape[]=[box('tray',[l,sill,w],[0,sill*.5,0])]
      for(const a of sides){
        shapes.push(box('flank',[t,h-sill,w],[a*(l-t)*.5,(h+sill)*.5,0]),
          box('side',[l-2*t,h-sill,w*.088],[0,(h+sill)*.5,w*.456*a]))
      }
      return [base(...shapes),slide([0,carriageTop(p)-h*.025,0],[0,1,0],
        [h*.135-carriageTop(p),h*.926-carriageTop(p)],
        [box('carrier',[l*.366,h*.05,w*.793],[0,0,0])])]
    }
    case 'toast':{
      return [free([0,h*.5,0],[box('crumb',[l,h*.854,w*.921],[0,-h*.073,0],undefined,5),
        box('crust',[l,h*.196,w],[0,h*.396,0])])]
    }
    case 'ladle':{
      const rail=w*.071
      return [base(box('leg',[w*.122,h,w*.128],[0,h*.5,-w*.793]),
          box('foot',[w*.79,h*.038,w*.485],[0,h*.019,-w*.793]),
          disc('hook',rail,w*.862,[0,h,-w*.424],face)),
        hinge([0,h,0],[box('stem',[w*.109,l,w*.048],[0,-l*.5,-w*.422],undefined,5),
          disc('well',w*.711,w*.066,[0,-l-w*.242,0],undefined,6),
          ...walls('bowl',w*.385,w*.166,-l-w*.097,w*.24,16)],[-1.46,1.46])]
    }
    case 'lid':{
      const tilt=rotateX(p.angle),z=(y:number):V3=>[0,y*Math.cos(p.angle),y*Math.sin(p.angle)]
      return [free([0,lidHeight(p),0],[
        disc('rim',l,l*.088,[0,0,0],tilt,7),
        disc('dome',l*.823,l*.063,z(l*.067),tilt,4),
        disc('button',l*.173,l*.117,z(l*.142),tilt,1),
      ])]
    }
    case 'whisk':{
      const shapes:Shape[]=[]
      for(let j=0;j<3;j++){
        const wire=beater(p,j)
        for(let i=1;i<wire.length;i++)shapes.push(segment('hoop',wire[i-1],wire[i],w*.022))
      }
      return [base(disc('socket',w*.264,l*.51,[0,h+l*.255,0]),
        disc('leg',w*.121,h+l*.337,[0,(h+l*.337)*.5,-w*.884]),
        box('arm',[w*.141,l*.051,w*.885],[0,h+l*.337,-w*.4425]),
        disc('foot',w*.697,l*.077,[0,l*.0385,-w*.884])),
        hinge([0,h,0],shapes,undefined,0,[0,1,0])]
    }
    case 'spinner': {
      const t=l*.027
      const shapes=[disc('pan',l,h*.07,[0,h*.035,0],undefined,10),
        ...walls('slat',l*.484,t,h*.438,h*.838,32),
        ...circle(4,a=>box('fin',[l*.23,h*.17,l*.021],[l*.29*Math.cos(a),h*.134,l*.29*Math.sin(a)],yaw(-a)))]
      return [base(disc('foot',l*.79,h*.112,[0,h*.056,0])),
        hinge([0,h*.119,0],shapes,undefined,0,[0,1,0])]
    }
    case 'ice': return [free([0,l*.5,0],[box('ice',[l,l,l],[0,0,0])])]
    case 'mug':{
      const t=l*.055,path=handle(p)
      const shapes:Shape[]=[disc('sole',l*.977,h*.094,[0,h*.047,0],undefined,11),
        ...walls('cup',l*.471,t,h*.54,h*.92,28)]
      for(let j=0;j<path.length-1;j++){
        const fix=(q:V3):V3=>[q[0],q[1]-h*.5,q[2]]
        shapes.push(segment('ear',fix(path[j]),fix(path[j+1]),grip(p),.27))
      }
      for(const s of shapes)if(s.tag!=='ear')s.pos[1]-=h*.5
      return [free([0,h*.5,0],shapes)]
    }
    default:throw Error('Missing kitchen shape')
  }
}
