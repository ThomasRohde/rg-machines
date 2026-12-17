import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { box, circle, disc, face, rig, rotateX, sides, yaw } from './rig.ts'
import { diff, unit, cross, frame, between } from './skin.ts'
import { spoonStock,spoonStop } from './kitchen.ts'
import { cupSectors,grip,handle,lidHeight } from './crockery.ts'
export { grip,handle,lidHeight }

export function eggSurface(p:Part) {
  const k=p.tune!.taper*.01
  // Exact maximum of sin(a)(1+k cos(a)), even between sample rings.
  const peak=2*k/(1+Math.sqrt(1+8*k*k))
  const scale=p.height*.5/(Math.sqrt(1-peak*peak)*(1+k*peak))
  return (a:number)=>{
    const c=Math.cos(a),s=Math.sin(a)
    return {x:-c*p.length*.5,r:scale*s*(1+c*k),dx:s*p.length*.5,dr:scale*(c+k*(2*c*c-1))}
  }
}
export function ovoid(p:Part,n=24) {
  const shell=eggSurface(p)
  return Array.from({length:n+1},(_,i):[number,number]=>{
    const {x,r}=shell(Math.PI*i/n)
    return [r,x]
  })
}
export function eggPoints(p:Part){
  const vertices:number[]=[]
  for(const [r,x] of ovoid(p,40)){
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24
      vertices.push(x,r*Math.sin(a),r*Math.cos(a))
    }
  }
  return new Float32Array(vertices)
}
export const carriageTop=(p:Part)=>p.height*(.926-p.tune!.preload*.01)
export const bowlY=(p:Part)=>p.height-p.length
export function segment(tag:string,from:V3,to:V3,r:number,fraction=1){
  const u=unit(diff(to,from)),v=unit(cross(u,Math.abs(u[2])>.94?[1,0,0]:[0,0,1]))
  return disc(tag,r*2,Math.hypot(...diff(to,from)),between(from,to,.5),frame(v,u,cross(v,u)),fraction)
}
export const wireGauge=(p:Part)=>Math.min(.0185*p.width,.021*p.length)

/** Six separate sockets in the ferrule and three nested bends. The
 * short length of straight wire above the bend is pressed into the plug. */
export function beater(p:Part,i:number) {
  const l=p.length,w=p.width
  const a=i*Math.PI/3
  const depth=l*.931-i*3.18*wireGauge(p)
  // Concentrate additional samples where a narrow loop folds back.
  const n=80
  return Array.from({length:n+1},(_,j):V3=>{
    const t=j*Math.PI/n
    const b=t+Math.max(0,.35-w/l)*Math.sin(2*t)
    const r=w*(.447*Math.sin(2*b)*(.713+.287*Math.sin(b))+.076*Math.cos(b))
    return [r*Math.cos(a),-l*.052-depth*Math.sin(b),r*Math.sin(a)]
  })
}

export const ribLip=(p:Part)=>Math.min(.004*p.length,.014*p.height)
export const rimRadius=(p:Part)=>Math.min(.008*p.length,.018*p.height)
export const rimSectors=32

/** A section through a moulded band, in local coordinates about its
 * middle. Sweep the very same profile for the finish and contact hull. */
export function rimStock(p:Part,upper:boolean){
  const l=p.length,h=p.height*(upper?.109:.074),r=rimRadius(p)
  const min=l*.462,max=l*.5
  const outline:[number,number][]=[]
  for(let i=0;i<4;i++){
    const x=i<2?max-r:min+r,y=(i===1||i===2?1:-1)*(.5*h-r)
    for(let j=0;j<=4;j++){
      const a=Math.PI*.5*(i-1+j/4)
      outline.push([x+r*Math.cos(a),y+r*Math.sin(a)])
    }
  }
  return {outline,h,mid:(min+max)*.5,depth:max-min,center:upper?.881*p.height-.5*h:.07*p.height+.5*h}
}

export function rimHull(p:Part,upper:boolean){
  const {outline,mid}=rimStock(p,upper)
  const v:number[]=[]
  for(let i=-3;i<=3;i++){
    const a=i*Math.PI/(3*rimSectors)
    for(const [x,y] of outline)v.push(x*Math.cos(a)-mid,y,x*Math.sin(a))
  }
  return new Float32Array(v)
}
const walls=(tag:string,r:number,t:number,y:number,h:number,n:number,fraction=1)=>circle(n,a=>
  box(tag,[t,h,2*r*Math.tan(Math.PI/n)],[r*Math.cos(a),y,r*Math.sin(a)],yaw(-a),fraction))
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
      const sill=h*.019,t=l*.297
      const shapes:Shape[]=[box('tray',[l,sill,w],[0,sill*.5,0]),
        box('back',[l*.406,h-sill,w*.088],[0,(h+sill)*.5,-w*.456]),
        box('stop',[l*.088,h*.069,w*.088],[0,h*.0535,w*.456]),
        box('stop',[l*.088,h*.076,w*.088],[0,h*.962,w*.456])]
      for(const a of sides){
        shapes.push(box('flank',[t,h-sill,w],[a*(l-t)*.5,(h+sill)*.5,0]),
          box('side',[l*.159,h-sill,w*.088],[a*l*.1235,(h+sill)*.5,w*.456]))
      }
      return [base(...shapes),slide([0,carriageTop(p)-h*.025,0],[0,1,0],
        [h*.135-carriageTop(p),h*.926-carriageTop(p)],[
          box('carrier',[l*.366,h*.05,w*.793],[0,0,0],undefined,8),
          box('thumb',[l*.052,h*.028,w*.139],[0,0,w*.464],undefined,.26),
          box('paddle',[l*.431,h*.074,w*.118],[0,0,w*.592]),
        ])]
    }
    case 'toast':{
      return [free([0,h*.5,0],[box('crumb',[l,h*.757,w*.906],[0,-h*.1215,0],undefined,5),
        box('crust',[l,h*.247,w],[0,h*.3765,0])])]
    }
    case 'ladle':{
      const {z,lower,upper}=spoonStock(p),stop=spoonStop(p)
      return [base(box('leg',[w*.122,h,w*.128],[0,h*.5,-w*.793]),
          box('foot',[w*.79,h*.038,w*.485],[0,h*.019,-w*.793]),
          box('cap',[w*.154,w*.181,w*.16],[0,h-.006*w,-w*.793]),
          disc('hook',w*.071,w*.475,[0,h,-w*.618],face)),
        hinge([0,h,0],[disc('well',w*.711,w*.066,[0,-l-w*.242,0],undefined,6),
          ...walls('bowl',w*.398,w*.204,-l-w*.097,w*.244,24),
          box('stem',[w*.109,l,w*.044],[0,-l*.5,z],undefined,5),
          box('handle',[w*.136,upper-lower,w*.08],[0,(upper+lower)*.5,z],undefined,0),
          disc('eye',w*.162,w*.1,[0,0,z],face,1)],[-stop,stop])]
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
      const shapes:Shape[]=[disc('plug',w*.252,l*.062,[0,-.037*l,0],undefined,8)]
      for(let j=0;j<3;j++){
        const wire=beater(p,j)
        for(let i=1;i<wire.length;i++)shapes.push(segment('hoop',wire[i-1],wire[i],wireGauge(p)))
      }
      return [base(disc('socket',w*.264,l*.51,[0,h+l*.255,0]),
        disc('leg',w*.121,h+l*.337,[0,(h+l*.337)*.5,-w*.884]),
        box('arm',[w*.141,l*.051,w*.885],[0,h+l*.337,-w*.4425]),
        disc('foot',w*.697,l*.077,[0,l*.0385,-w*.884])),
        hinge([0,h,0],shapes,undefined,0,[0,1,0])]
    }
    case 'spinner': {
      const bands=[false,true].flatMap(upper=>{
        const {mid,h,center,depth}=rimStock(p,upper)
        return circle(rimSectors,a=>box(upper?'upper':'lower',[depth,h,2*mid*Math.tan(Math.PI/rimSectors)],
          [mid*Math.cos(a),center,mid*Math.sin(a)],yaw(-a),.367))
      })
      const shapes=[disc('pan',l,h*.07,[0,h*.035,0],undefined,27),
        disc('boss',.128*l,.198*h,[0,h*.169,0],undefined,4),...bands,
        ...circle(32,a=>box('slat',[l*.027,h*.655,l*.061],[l*.482*Math.cos(a),h*.458,l*.482*Math.sin(a)],yaw(-a))),
        ...circle(4,a=>box('fin',[l*.23,h*.149,l*.021],[l*.29*Math.cos(a),h*.1445,l*.29*Math.sin(a)],yaw(-a)))]
      return [base(disc('foot',l*.79,h*.112,[0,h*.056,0])),
        hinge([0,h*.119,0],shapes,undefined,0,[0,1,0])]
    }
    case 'ice': return [free([0,l*.5,0],[box('ice',[l,l,l],[0,0,0])])]
    case 'mug':{
      const path=handle(p),n=cupSectors(p)
      const shapes:Shape[]=[disc('sole',l*.604,h*.063,[0,h*.0625,0],undefined,8*n/64),
        disc('foot',l,h*.157,[0,h*.0785,0],undefined,0),
        ...walls('cup',l*.472,l*.056,h*.5785,h*.843,n)]
      for(let j=0;j<path.length-1;j++){
        const fix=(q:V3):V3=>[q[0],q[1]-h*.5,q[2]]
        shapes.push(segment('ear',fix(path[j]),fix(path[j+1]),grip(p),.27*n/64))
      }
      for(const s of shapes)if(s.tag!=='ear')s.pos[1]-=h*.5
      return [free([0,h*.5,0],shapes)]
    }
    default:throw Error('Missing kitchen shape')
  }
}
