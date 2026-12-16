import type { Eyelet, Part, Q4, V3 } from '../model'
import { bodies } from '../physics/layout'
import { device, crankEye, names, post } from './power-layout'
import { duckEye, horseScarf, rungSpacing } from './toy-layout'
import { liftEye, mast,towStud } from './wind-layout'
import { basketEye, looseCable, tapeStock } from './wire-layout'
import { cupCatch,pumpCatch } from './wish-layout'
import { mountedEye } from './cables'
import { towRing } from './curtain-layout'
import { canEye,millEye } from './water-layout'
import { localPoint } from './rig'

export function rotated([x,y,z]:V3,[u,v,w,q]:Q4):V3 {
  const a=2*(v*z-w*y),b=2*(w*x-u*z),c=2*(u*y-v*x)
  return [x+q*a+v*c-w*b,y+q*b+w*a-u*c,z+q*c+u*b-v*a]
}
export const pointAt=(pos:V3,rot:Q4,local:V3):V3=>{
  const [x,y,z]=rotated(local,rot)
  return [pos[0]+x,pos[1]+y,pos[2]+z]
}
export function looseEnd(p:Part,i:number) {
  if(p.kind==='drum'||p.kind==='pulley'||p.kind==='tackle')return localPoint(p,looseCable(p,i))
  return localPoint(p,[(i-.5)*p.length,p.kind==='cord'?p.width*.745:p.height*.5,0])
}
export function span(p:Part,parts:Part[]):[V3,V3] {
  const position=(i:number)=>{
    const anchor=p.ends?.[i]
    const target=anchor && parts.find(q=>q.id===anchor.part)
    const body=target && bodies(target).find(b=>b.key===anchor!.part+':'+anchor!.body)
    return body ? pointAt(body.pos,body.rot,mountedEye(target,anchor!)):looseEnd(p,i)
  }
  return [position(0),position(1)]
}

export function eyelets(part:Part) {
  const points:{label:string,eye:Eyelet}[]=[]
  for(const body of bodies(part)) {
    const key=body.key.split(':').at(-1)!
    const add=(label:string,local:V3)=>points.push({label,eye:{part:part.id,body:key,local}})
    if(key==='base' && device(part))names.forEach((s,i)=>add(s,post(i)))
    if(part.kind==='curtains' && key!=='base')
      add('Leading edge',[(key==='0'?1:-1)*(.041*part.length-.004),part.height*(.273-.5),-.004])
    if(part.kind==='rack' && key==='1')add('Rack tip',[part.tune!.run*.0005+.415*part.length,0,0])
    if(part.kind==='trolley' && key==='0')add('Tow ring',towRing(part).eye)
    if(part.kind==='lift' && key==='0')add('Platform',[0,.009,0])
    if((part.kind==='trapdoor'||part.kind==='drawbridge') && key==='0')add('Tip',[part.length,.006,0])
    if(part.kind==='stage' && key==='0')add('Rim',[part.length*.47,part.height*.173,0])
    if(part.kind==='clapper' && key==='0')add('Grip',[part.length*.45,0,0])
    if(part.kind==='motor' && key==='0')add('Crank pin',crankEye(part))
    if(part.kind==='magnet')add('Eye',[0,part.height*.5,0])
    if(part.kind==='solenoid' && key==='0')add('Tip',[part.length*.467,0,0])
    if(part.kind==='duck' && key==='0')add('Tow ring',duckEye)
    if(part.kind==='locomotive' && key==='0')add('Coupling',[-.079,.027,0])
    if(part.kind==='horse')add('Bridle',horseScarf(part))
    if(part.kind==='jackbox' && key==='1')add('Lid',[-part.length*.94,0,-part.length*.397])
    if(part.kind==='ladder' && key==='0'){
      const d=rungSpacing(part)*.745,a=part.tune!.lean*Math.PI/180
      add('First tile',[-d*Math.sin(a),d*Math.cos(a),0])
    }
    if(part.kind==='waterwheel' && key==='0')add('Crank pin',millEye(part))
    if(part.kind==='wateringcan' && key==='0')add('Handle',canEye(part))
    if(part.kind==='cork')add('Top',[0,part.height*.5,0])
    if(part.kind==='cup' && key==='0')add('Side stud',cupCatch(part))
    if(part.kind==='bellows' && key==='0')add('Press stud',pumpCatch(part))
    if(part.kind==='bolt' && key==='0')add('Tip',[part.length*.475,0,0])
    if(part.kind==='parachute')add('Loop',[0,liftEye(part),0])
    if(part.kind==='sailcart' && key==='0'){
      add('Tow point',towStud(part))
      add('Mast',mast(part))
    }
    if(part.kind==='balloon')add('Knot',[0,-part.length*.519,0])
    if(part.kind==='springscale' && key==='0')add('Hook',[0,0,0])
    if(part.kind==='measure' && key==='0')add('Tab',[tapeStock(part).depth*.5,0,0])
    if(part.kind==='mug')add('Handle',[part.length*.765,part.height*.03,0])
    if(part.kind==='ladle' && key==='0')add('Bowl',[part.width*.5,-part.length+.008*part.width,0])
    if(part.kind==='basket')add('Handle',basketEye(part))
    if(part.kind==='domino') {
      add('Tile '+(Number(key)+1),[0,part.height*.38,0])
      continue
    }
    const movable=body.motion!=='fixed'
    const prefix=movable?'':'Base · '
    const corners=body.shapes.flatMap(s=>[-1,1].flatMap(x=>[-1,1].flatMap(y=>
      [-1,1].map(z=>pointAt(s.pos,s.rot??[0,0,0,1],[x*s.size[0]/2,y*s.size[1]/2,z*s.size[2]/2])))))
    const min=(i:number)=>Math.min(...corners.map(v=>v[i]))
    const max=(i:number)=>Math.max(...corners.map(v=>v[i]))
    const [x,y,z]=[0,1,2].map(i=>(min(i)+max(i))*.5)
    add(prefix+'Centre',[x,y,z])
    add(prefix+'Left',[min(0),y,z])
    add(prefix+'Right',[max(0),y,z])
    add(prefix+'Top',[x,max(1),z])
    add(prefix+'Bottom',[x,min(1),z])
    add(prefix+'Front',[x,y,max(2)])
    add(prefix+'Back',[x,y,min(2)])
  }
  return points.sort((a,b)=>Number(a.eye.body==='base')-Number(b.eye.body==='base'))
}
