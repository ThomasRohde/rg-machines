import type { BodySpec, Part, Shape } from '../model.ts'
import { box, disc, face, localPoint, rig, sides, turn } from './rig.ts'
import { add, diff, frame, railSections, sampleRail, skinFor } from './skin.ts'

export const isRail=(p:Part)=>['loop','halfpipe','bank','spiral'].includes(p.kind)
export const railStart=(p:Part)=>p.kind==='loop'?5/209:p.kind==='halfpipe'?.175:p.kind==='bank'?1/22:.026
export function railPosition(rail:Part,d:number,u=railStart(rail)) {
  const pos=localPoint(rail,sampleRail(rail,u,d/2))
  pos[1]-=d/2
  return pos
}
/** Preserve multiple exact starts on the run-in. Hand-positioned objects stay put. */
export function moveStarts(before:Part,after:Part,parts:Part[]) {
  const sections=railSections(before)
  const starts=before.kind==='loop'?sections.slice(0,64):[sections[Math.round(railStart(before)*(sections.length-1))]]
  const moved:Part[]=[]
  for(const ball of parts)if(ball.kind==='marble'){
    const r=ball.length/2,centre=add(ball.pos,[0,r,0])
    const i=starts.findIndex(({point,up})=>Math.hypot(...diff(centre,localPoint(before,add(point,up,r+.0007))))<1e-7)
    const onSlope=(before.kind==='bank'||before.kind==='spiral')&&Math.hypot(...diff(ball.pos,railPosition(before,ball.length)))<1e-7
    if(i>=0||onSlope)moved.push({...ball,pos:railPosition(after,ball.length,before.kind==='loop'?i/(sections.length-1):undefined)})
  }
  return moved
}
export const stepped=(p:Part)=>Math.round(p.tune!.steps)
export const tilt=.312
const switchWall=(p:Part,a:number)=>box('cheek',[p.length*1.03,p.height*2,p.width*.09],[0,p.height,a*p.width*.51])

/** Keep the socket and the shoulder of each spoke inside the timber
 * instead of running a curved rod through the transparent side wall. */
export function spiralStand(p:Part){
  const {length:l,height:h,width:w}=p,r=l/2
  const path=railSections(p),segments=path.length-1
  const pitch=h/(2*Math.PI*p.tune!.turns)
  const room=Math.max(w*.105,r-w*(.524*Math.cos(.105)+.69*Math.sin(.105)+.036))
  const collar=Math.min(room,w*.316),mast=Math.min(collar*.81,w*.219)
  const top=h+w*.289
  const supports=[disc('mast',mast*2,top,[0,top*.5,0])]
  for(let i=0;i<segments;i+=22){
    const {point:[x,y,z]}=path[i]
    const u=x/r,v=z/r
    const radius=Math.min(.024*w,.029*w/Math.hypot(1,pitch/Math.max(.001,r-.524*w)))
    const end=Math.max(mast*1.1,r-w*.48)
    const start=collar*.885,mid=(end+start)/2
    const at=y-w*(.503*Math.sin(.105)+.036*Math.cos(.105))
    supports.push(disc('socket',collar*2,w*.124,[0,at,0]))
    supports.push(disc('spoke',radius*2,end-start,[mid*u,at,mid*v],frame([v,0,-u],[u,0,v],[0,-1,0])))
  }
  supports.push(disc('cap',collar*1.96,w*.048,[0,top-w*.019,0]))
  return supports
}

export function turnsLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,hinge}=rig(p)
  switch(p.kind) {
    case 'loop':case 'halfpipe':case 'spiral':case 'bank':{
      const shapes:Shape[]=[...skinFor(p).bounds]
      if(p.kind==='loop'){
        const t=w*(.21-.074)
        shapes.push(box('plinth',[l*.87,t,w*3.1],[l*.32,t*.5,0]))
      }
      if(p.kind==='spiral')shapes.push(...spiralStand(p))
      return [base(...shapes)]
    }
    case 'tube':case 'funnel':return [base(...skinFor(p).bounds)]
    case 'stairs':{
      const n=stepped(p),d=l/n
      const shapes:Shape[]=[]
      for(let i=0;i<n;i++){
        const tall=h*(n-i)/n,x=d*(i+.5)-l*.5
        shapes.push(box('step',[d,tall,w],[x,tall*.5,0]))
        for(const a of sides)shapes.push(box('stringer',[d,w*.38,w*.067],[x,tall+w*.19,w*.465*a]))
      }
      return [base(...shapes)]
    }
    case 'pegboard': {
      const n=Math.round(p.tune!.rows),spacing=l/5
      const shapes:Shape[]=[box('backboard',[l,h,w*.14],[0,h*.5,-w*.53]),
        box('clear',[l,h,w*.068],[0,h*.5,w*.496])]
      for(const a of sides)shapes.push(box('edge',[l*.036,h,w],[l*.482*a,h*.5,0]))
      for(let j=0;j<n;j++){
        for(let i=0;i<4-j%2;i++)shapes.push(disc('stud',Math.min(spacing,h/n)*.235,w*.926,
          [spacing*(i-1.5+(j%2)*.5),h*(1-(j+.76)/(n+.56)),0],face))
      }
      return [base(...shapes)]
    }
    case 'flap':{
      return [base(...sides.map(a=>box('post',[l*.19,h,w*.093],[0,h*.5,a*w*.501])),
        disc('pin',h*.065,w*1.16,[0,h,0],face)),
        hinge([0,h,0],[box('flap',[l*.081,h*.907,w*.833],[0,-h*.46,0])],[0,1.58])]
    }
    case 'switchtrack':
      return [base(...sides.map(a=>switchWall(p,a)),
          disc('pin',w*.152,w*1.19,[0,h,0],face)),
        hinge([0,h,0],[box('switch',[l,h*.113,w*.871],[0,0,0],turn(-tilt))],[0,tilt*2])]
    default:throw Error('Missing track shape '+p.kind)
  }
}
