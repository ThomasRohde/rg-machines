import type { BodySpec, Eyelet, Part, V3 } from '../model.ts'
import { across, box, disc, face, localPoint, rig, sides } from './rig.ts'

export const device=(p:Part)=>['battery','reed','pad','lamp','motor','coil','solenoid','buzzer','curtains','spotlight','sign'].includes(p.kind)
export const electrical=(p:Part)=>device(p)||p.kind==='lead'
export const post=(i:number):V3=>[i?.026:-.026,.028,.034]
export const terminal=(p:Part,i:number):Eyelet=>({part:p.id,body:'base',local:post(i)})
export const pin=(e:Eyelet)=>e.local[0]>0?1:0
export const names=['A (+)','B (−)']
export function validPin(p:Part,e:Eyelet){
  return device(p) && e.body==='base' && post(pin(e)).every((n,i)=>Math.abs(n-e.local[i])<1e-7)
}
export function reach(p:Part,parts:Part[]){
  const points=p.ends!.map(end=>{
    if(!end)return
    const part=parts.find(t=>t.id===end.part)
    if(part && validPin(part,end))return localPoint(part,end.local)
  })
  const [a,b]=points
  return a && b?Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]):undefined
}

export const padStroke=.006
export const traveller=(p:Part)=>Math.min(.046,p.length*.284)
export const leverRadius=(p:Part)=>p.length*.437
export const crankEye=(p:Part):V3=>[0,-leverRadius(p),.083]
export const sensor:V3=[0,.031,-.009]
export const motorGain=(p:Part)=>p.tune!.ratio*.011

// Curve in the lead's local frame. The first harmonic takes up slack,
// the second separates crossing leads. Short leads end in free space.
export function bends(p:Part,length:number,dz:number,loose:boolean):[V3,V3]{
  const arc=Math.min(.325,Math.sqrt(Math.max(0,p.length**2-length**2))*.404)
  if(loose)return [[0,0,arc*.393],[0,0,arc*.456]]
  const red=p.material==='red'
  const rise:V3=Math.abs(dz)>length*.67?[arc*.403,arc*.912,0]:[0,arc*(red?.67:.287),arc*(red?.726:.955)]
  return [rise,[0,0,arc*.092]]
}

export function powerLayout(p:Part):BodySpec[]{
  const {length:d,width:w,height:h}=p
  const {base,free,hinge,slide}=rig(p)
  if(p.kind==='lead')return [base(box('flex',[d,h,w],[0,h*.5,0]))]
  if(p.kind==='magnet')return [free([0,h*.5,0],[box('bar',[d,h,w],[0,0,0])])]
  const mount=base(box('base',[d,.012,w],[0,.006,0]),...[0,1].map(i=>{
    const [x,,z]=post(i)
    return disc('terminal',.014,.016,[x,.02,z])
  }))
  const top=mount.shapes
  switch(p.kind){
    case 'reed':
      top.push(disc('glass',.014,d*.688,sensor,across),
        ...sides.map(s=>box('ear',[d*.074,.026,.017],[d*.382*s,.025,-.009])))
      break
    case 'battery':
      for(let i=0;i<3;i++)top.push(disc('cell',.017,d*.782,[0,.027,-.03+i*.018],across))
      top.push(...sides.map(s=>box('clamp',[d*.084,.028,.055],[s*d*.43,.026,-.012])),
        box('switch',[.026,.022,.015],[0,.023,.032]))
      break
    case 'lamp':
      top.push(disc('holder',.046,h-.076,[0,(h-.076)*.5+.012,-.01]),
        {type:'sphere',tag:'globe',size:[.061,.061,.061],pos:[0,h-.0305,-.01]})
      break
    case 'coil':
      top.push(disc('core',.025,d*.996,[0,.037,-.011],across),
        disc('spool',.046,d*.722,[0,.037,-.011],across))
      break
    case 'buzzer':
      top.push(disc('case',.062,.037,[0,.0305,-.011]))
      break
    case 'pad':
      return [mount,slide([0,h-.006,-.011],[0,-1,0],[0,.0095],[
        box('key',[d*.899,.012,.058],[0,0,0])])]
    case 'solenoid':{
      const k=traveller(p)
      top.push(disc('coil',.044,d*.619,[-d*.096,.036,-.012],across))
      return [mount,slide([0,.036,-.012],[1,0,0],[0,k],[
        disc('shaft',.014,d*.839,[-d*.017,0,0],across),
        disc('pusher',.032,d*.068,[d*.433,0,0],across)])]
    }
    case 'motor':{
      const r=leverRadius(p)
      top.push(box('stand',[.037,h,.022],[0,h*.5,-.026]),
        disc('case',.061,.051,[0,h,-.017],face),
        disc('axle',.012,.041,[0,h,.024],face))
      return [mount,hinge([0,h,0],[
        disc('rotor',d,.012,[0,0,.048],face,7),
        disc('pin',.012,.035,[0,-r,.067],face,.139),
      ])]
    }
    default:throw Error('Missing electrical device')
  }
  return [mount]
}
