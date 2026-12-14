import type { BodySpec, Part, Shape } from '../model.ts'
import { box, disc, face, localPoint, rig, sides, turn } from './rig.ts'
import { add, diff, railSections, sampleRail, skinFor } from './skin.ts'

export const isRail=(p:Part)=>['loop','halfpipe','bank','spiral'].includes(p.kind)
export const railStart=(p:Part)=>p.kind==='loop'?5/209:p.kind==='halfpipe'?.175:.026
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
    if(i>=0)moved.push({...ball,pos:railPosition(after,ball.length,before.kind==='loop'?i/(sections.length-1):undefined)})
  }
  return moved
}
export const stepped=(p:Part)=>Math.round(p.tune!.steps)
export const tilt=.312
const switchWall=(p:Part,a:number)=>box('cheek',[p.length*1.03,p.height*2,p.width*.09],[0,p.height,a*p.width*.51])

export function turnsLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,hinge}=rig(p)
  switch(p.kind) {
    case 'loop':case 'halfpipe':case 'spiral':case 'bank':{
      const path=railSections(p)
      const shapes:Shape[]=[...skinFor(p).bounds]
      if(p.kind==='loop'){
        const t=w*.21
        for(const i of [1,20,40,58]){
          const [x,y,z]=path[i].point
          const tall=Math.max(w*.04,y-w*.15)
          shapes.push(box('stanchion',[w*.21,tall,w*.58],[x,tall*.5,z]))
        }
        shapes.push(box('plinth',[l*.87,t*.7,w*3.1],[l*.32,t*.35,0]))
      }
      if(p.kind==='spiral')shapes.push(disc('mast',w*.44,h,[0,h*.5,0]))
      if(p.kind==='bank'||p.kind==='halfpipe'){
        const indices=p.kind==='bank'?[3,19]:[17,40,63]
        for(const i of indices){
          const [x,y,z]=path[i].point
          const tall=y-w*.10
          shapes.push(box('stanchion',[w*.124,tall,w*.38],[x,tall*.5,z]))
        }
      }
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
