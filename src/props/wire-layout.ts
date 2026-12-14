import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { ball, box, disc, face, rig, sides } from './rig.ts'

export const hookHeight=(p:Part)=>p.height*1.72
export const ringHeight=(p:Part)=>p.height*.407
export const peakForce=(p:Part)=>Math.min(p.tune!.rate,.42*p.mass*240**2)*.304*p.height
export const springTop=(p:Part)=>p.height*(.94-p.tune!.preload*.01)
export const pegPivot=(p:Part)=>p.height*.108
export const carriage=(p:Part)=>p.height*.66
export const wheel=(p:Part)=>p.width*.43
export const fixedPath=(p:Part)=>Math.PI*wheel(p)*(p.kind==='drum'?0:p.kind==='tackle'?2:1)
export const looseCable=(p:Part,i:number):V3=>{
  const r=wheel(p),isBlock=p.kind==='tackle'
  const drop=Math.min(p.height*.72,Math.max(r*1.8,p.length-fixedPath(p))/(isBlock?3:p.kind==='drum'?1:2))
  return [i===0?-r:isBlock?2*r:r,p.height-drop,0]
}
export const basketEye=(p:Part):V3=>[0,hookHeight(p)-p.height*.5,0]
export function wireLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind){
    case 'cord':return [base(box('flex',[l,w,w],[0,w*.5,0]))]
    case 'pulley':case 'drum':case 'tackle':{
      const r=wheel(p),drum=p.kind==='drum',tackle=p.kind==='tackle'
      const x=tackle?1.5*r:0
      const shapes:Shape[]=[box('foot',[r*2.08,w*.13,r*1.32],[x,w*.065,-w*.914]),
        box('post',[w*.228,h,w*.223],[x,h*.5,-w*.93]),
        box('carrier',[tackle?r*3.47:w*.29,w*.242,w*.2],[x,h,-w*.93]),
        disc('axle',w*.118,w*1.28,[0,h,-w*.357],face)]
      if(tackle)shapes.push(disc('tie',w*.18,w*1.08,[3*r,h,-w*.44],face))
      if(drum)return [base(...shapes),hinge([0,h,0],[disc('reel',r*2,w*.56,[0,0,0],face)])]
      return [base(...shapes,disc('wheel',w,w*.258,[0,h,0],face))]
    }
    case 'basket':{
      const d=Math.min(l,w,h)*.081
      return [free([0,h*.5,0],[box('floor',[l,d,w],[0,(d-h)*.5,0],undefined,8),
        ...sides.flatMap(a=>[
          box('slats',[l,h-d,d],[0,d*.5,a*(w-d)*.5],undefined,3),
          box('end',[d,h-d,w-2*d],[a*(l-d)*.5,d*.5,0],undefined,2),
          box('strap',[d,h*.85,d],[a*(l-d)*.5,h*.786,0],undefined,.25)]),
        box('handle',[l,d,d],basketEye(p),undefined,.45)])]
    }
    case 'measure':
      return [base(box('case',[h*1.1,h,w],[0,h*.5,0])),
        slide([carriage(p)+l,h*.259,0],[1,0,0],[-l,0],[box('stop',[w*.162,h*.426,w*.658],[0,0,0])])]
    case 'trampoline':case 'spring':{
      const mat=p.kind==='trampoline',t=mat?l*.026:h*.098,level=mat?h:springTop(p)
      const foot=mat?
        Array.from({length:6},(_,i)=>disc('leg',l*.065,h,[Math.cos(i*Math.PI/3)*l*.545,h*.5,Math.sin(i*Math.PI/3)*l*.545])):
        [disc('seat',l,h*.137,[0,h*.0685,0])]
      return [base(...foot),slide([0,level,0],[0,1,0],mat?[-.71*h,.031*h]:[.4*h-level,.94*h-level],
        [disc('cap',l,t,[0,0,0])])]
    }
    case 'springscale':
      return [base(disc('dial',l,l*.53,[0,h-l*.57,0],face),
        box('tube',[l*.274,h*.43,l*.273],[0,h*.71,0])),
        slide([0,ringHeight(p),0],[0,1,0],[-h*.304,0],[disc('rod',l*.097,h*.447,[0,h*.2235,0]),
          disc('eye',l*.28,l*.102,[0,0,0],face)])]
    case 'doorstop':{
      const y=pegPivot(p)
      return [base(disc('socket',l,y,[0,y*.5,0])),
        hinge([0,y,0],[disc('flexion',l*.32,h*.8,[0,h*.4,0],undefined,.18),
          ball('cap',l*.55,[0,h-y,0])],[-1.16,1.16])]
    }
    default:throw Error('Missing cable mechanism')
  }
}
