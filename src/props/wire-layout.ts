import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { ball, box, disc, face, rig, sides, turn } from './rig.ts'

export const hookHeight=(p:Part)=>p.height*1.72
export const ringHeight=(p:Part)=>p.height*.407
export const peakForce=(p:Part)=>Math.min(p.tune!.rate,.42*p.mass*240**2)*.304*p.height
export const springTop=(p:Part)=>p.height*(.94-p.tune!.preload*.01)
const stopDiameter=(p:Part)=>Math.min(p.length,.758*p.height)
export const pegPivot=(p:Part)=>Math.max(p.height*.108,stopDiameter(p)*.219)
export function stopStock(p:Part){
  const d=stopDiameter(p),pivot=pegPivot(p),arm=p.height-pivot
  const start=.176*d,end=arm-.256*d
  const turns=Math.max(6,Math.min(18,Math.round((end-start)/(.147*d))))
  const wire=Math.min(.034*d,(end-start)*.384/turns)
  return {d,pivot,arm,foot:pivot-.147*d,start,end,wire,turns,radius:.124*d}
}
export const springWire=(p:Part)=>Math.min(.037*p.length,.0131*p.height)
export function drumhead(p:Part){
  const d=p.length,h=p.height
  const band=Math.min(.023*d,.106*h),outer=.587*d,inside=.529*d
  const fillet=Math.min(.011*d,.63*band)
  const radius=(inside+outer)*.5
  const section:[number,number][]=[]
  // A rounded rectangular hoop with a clear inner wall for the lacing.
  for(let i=0;i<4;i++)for(let j=0;j<=4;j++){
    const a=(i-1+j/4)*Math.PI*.5
    section.push([(i<2?outer-fillet:inside+fillet)+fillet*Math.cos(a),
      h+(i===1||i===2?band-fillet:fillet-band)+fillet*Math.sin(a)])
  }
  return {band,outer,inside,radius,section,segments:144}
}

/** Ring collider uses the same swept section as the turned frame.
 * Close both seams without adding a disc across the opening. */
export function hoopSurface(p:Part){
  const {section,segments:n}=p.kind==='springscale'?dialBail(p):drumhead(p)
  const vertices:number[]=[],indices:number[]=[]
  for(const [j,[r,y]] of section.entries())for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n
    vertices.push(r*Math.sin(a),y,r*Math.cos(a))
    const row=(j+1)%section.length,next=(i+1)%n
    const u=j*n+i,v=j*n+next
    indices.push(u,v,row*n+i,v,row*n+next,row*n+i)
  }
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}
export const tapeLink=(p:Part,parts:ReadonlyMap<string,Part>)=>
  p.kind==='cord'&&!!p.ends?.some(e=>e?.body==='0'&&parts.get(e.part)?.kind==='measure')
export const swivelRadius=(p:Part)=>1.34*p.width
export const carriage=(p:Part)=>p.height*.66
/** Keep the same tab, guide centre and reach in recordings of every size.
 * The end stop always fits in front of the mouth, even on a wide case. */
export function tapeStock(p:Part){
  const h=p.height,w=p.width
  const depth=Math.min(.162*w,.122*h),tab=.658*w
  const slot=.605*h,thick=Math.min(w*.024,h*.026),blade=.462*w
  const end=carriage(p)-depth*.5,outlet=end-.006*h
  return {depth,tab,slot,thick,blade,end,outlet,lip:Math.min(depth*.204,h*.026)}
}
export const dialY=(p:Part)=>p.height-p.length*.51
export const dialStop=(p:Part)=>Math.min(.493*p.height,dialY(p)-.524*p.length)
export const dialTurn=(p:Part,y:number)=>
  (.5-Math.min(1,Math.max(0,(ringHeight(p)-y)/(p.height*.304))))*Math.PI*1.5

/** The fixed eye carries a mounting pin through its centre. Share
 * these radii with the spun ring. Only the metal blocks the pin. */
export function dialBail(p:Part){
  const l=p.length
  const inner=.074*l,outer=.112*l,half=.025*l
  const section:[number,number][]=[
    [inner,-.014*l],[.081*l,-half],[.099*l,-half],[outer,-.013*l],
    [outer,.014*l],[.101*l,half],[.081*l,half],[inner,.015*l],
  ]
  return {y:dialY(p)+.638*l,inner,outer,half,section,segments:72}
}
// The editor tests the ring in short sectors. The contact solver
// uses the full surface, including its rim.
function dialMount(p:Part){
  const {y,inner,outer,half}=dialBail(p)
  const n=24,r=(inner+outer)*.5
  const neck=disc('neck',.088*p.length,.071*p.length,[0,dialY(p)+.5165*p.length,0])
  return [neck,...Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n
    return box('bail',[outer-inner,2*outer*Math.tan(Math.PI/n),2*half],
      [r*Math.cos(a),y+r*Math.sin(a),0],turn(a))
  })]
}

export const wheel=(p:Part)=>p.width*.43
export const cordRadius=(p:Part)=>Math.min(.024*p.width,.00182)
export const returnHeight=(p:Part)=>wheel(p)*1.46
/** The compact foot sits directly on the top of a turned weight.
 * A swivel through its centre, side or base needs a longer shank.
 * Leave room for the far corner even as the weight turns over.
 * Keep the force and the saved eye at the requested local point. */
export function blockShank(p:Part,load?:Pick<Part,'kind'|'height'|'length'>){
  const e=p.ends?.[1]
  if(!e||e.body!=='0'||load?.kind!=='weight')return 0
  const [x,y,z]=e.local,r=load.length*.5,h=load.height*.5
  const radial=Math.hypot(x,z)
  if(radial>r+1e-6||y>=h-1e-6||y< -h-1e-6)return 0
  return Math.hypot(r+radial,h+Math.abs(y))+.001
}
export const drumInertia=(p:Part)=>p.mass*.5*(.69*(wheel(p)-cordRadius(p))**2+.31*(p.width*.5)**2)
export const drumStops=(p:Part)=>{
  const r=wheel(p)
  return [Math.max(-3.5*2*Math.PI,(Math.min(p.length,.61*p.width)-p.length)/r),3.25*2*Math.PI]
}
export const drumLead=(p:Part,turn:number)=>Math.max(-.202*p.width,Math.min(.202*p.width,
  turn*cordRadius(p)*2.19/(2*Math.PI)))
export const basketStock=(p:Part)=>{
  const unit=Math.min(p.length,p.width,p.height)
  return {d:unit*.081,base:unit*.165}
}
export const fixedPath=(p:Part)=>Math.PI*wheel(p)*(p.kind==='drum'?0:p.kind==='tackle'?2:1)
export const looseCable=(p:Part,i:number,spin=0):V3=>{
  const r=wheel(p)
  if(p.kind==='pulley'){
    const drop=Math.max(4*cordRadius(p),(p.length-fixedPath(p))*.5)
    return [i===0?-r:r,Math.max(1.45*cordRadius(p)-p.pos[1],p.height-drop),0]
  }
  const floor=1.45*cordRadius(p)-p.pos[1]
  if(p.kind==='drum')return [-r,Math.max(floor,p.height-p.length-r*spin),drumLead(p,-spin)]
  const paid=p.length-fixedPath(p),arm=returnHeight(p)
  const travel=Math.max(p.width*.62,Math.min(p.height-floor-arm,paid/3))
  return i===0?[-r,Math.max(floor,p.height-Math.max(p.width*.32,paid-2*travel)),0]:
    [2*r,Math.max(floor,p.height-travel-arm),0]
}
export const basketEye=(p:Part):V3=>[0,hookHeight(p)-p.height*.5,0]
export function wireLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind){
    case 'cord':return [base(box('flex',[l,w,w],[0,w*.5,0]))]
    case 'pulley':case 'drum':case 'tackle':{
      const R=wheel(p),drum=p.kind==='drum',tackle=p.kind==='tackle'
      const x=tackle?1.5*R:0,bore=drum?w*.232:cordRadius(p)*1.32
      const outer=w*(drum?.313:.129),end=w*(drum?.384:.2)
      const shapes:Shape[]=[box('foot',[R*2.08,w*.13,R*1.32],[x,w*.065,-w*.914]),
        box('post',[w*.228,h-w*.251,w*.223],[x,h*.5+.0045*w,-w*.93]),
        box('carrier',[tackle?3*R+w*.29:w*.29,w*.242,w*.2],[x,h,-w*.93]),
        disc('axle',w*.118,.83*w+end,[0,h,(end-.83*w)*.5],face)]
      if(tackle)shapes.push(disc('tie',w*.18,w*.93,[3*R,h,-w*.365],face))
      const reel=[
        disc('groove',2*(R-cordRadius(p)),2*bore,[0,drum?0:h,0],face,.69),
        ...sides.map(a=>disc('rim',w,outer-bore,[0,drum?0:h,a*(outer+bore)*.5],face,.155))]
      if(drum)return [base(...shapes),hinge([0,h,0],reel)]
      return [base(...shapes,...reel)]
    }
    case 'basket':{
      const {d,base}=basketStock(p),y=basketEye(p)[1],span=y-.5*(h+d)
      return [free([0,h*.5,0],[box('floor',[l,base,w],[0,(base-h)*.5,0],undefined,8),
        ...sides.flatMap(a=>[
          box('slats',[l,h-base,d],[0,base*.5,a*(w-d)*.5],undefined,3),
          box('end',[d,h-base,w-2*d],[a*(l-d)*.5,base*.5,0],undefined,2),
          box('strap',[d,span,d],[a*(l-d)*.5,(h+span)*.5,0],undefined,.25)]),
        box('handle',[l,d,d],basketEye(p),undefined,.425),
        ball('ferrule',1.72*d,basketEye(p),.025)])]
    }
    case 'measure':{
      const {tab,depth,slot,outlet,thick,blade}=tapeStock(p)
      return [base(box('case',[h*1.1,h,w],[0,h*.5,0]),
        box('outlet',[outlet-h*.55,thick+.112*h,blade+.098*w],[(outlet+h*.55)*.5,slot,0])),
        slide([carriage(p)+l,h*.259,0],[1,0,0],[-l,0],
          [box('stop',[depth,h*.641,tab],[0,h*.1075,0])])]
    }
    case 'trampoline':case 'spring':{
      const mat=p.kind==='trampoline',t=mat?l*.026:h*.098,level=mat?h:springTop(p)
      const frame=drumhead(p),leg=h-frame.band
      const foot=mat?
        Array.from({length:6},(_,i)=>disc('leg',l*.054,leg,
          [Math.cos(i*Math.PI/3)*frame.radius,leg*.5,Math.sin(i*Math.PI/3)*frame.radius])):
        [disc('seat',l,h*.137,[0,h*.0685,0])]
      return [base(...foot),slide([0,level,0],[0,1,0],mat?[-.71*h,.031*h]:[.4*h-level,.94*h-level],
        [disc('cap',l,t,[0,0,0])])]
    }
    case 'springscale':{
      const bottom=dialStop(p),y=dialY(p),span=y-bottom
      return [base(disc('dial',l,l*.53,[0,y,0],face),
        disc('tube',l*.263,span,[0,bottom+span*.5,0]),
        ...dialMount(p)),
        slide([0,ringHeight(p),0],[0,1,0],[-h*.304,0],
          [disc('rod',l*.082,h*.447-l*.103,[0,h*.2235+l*.0515,0]),
           box('clevis',[l*.26,l*.157,l*.087],[0,l*.034,0])])]
    }
    case 'doorstop':{
      const {pivot,d,arm,foot}=stopStock(p)
      const length=arm-.19*d
      return [base(disc('socket',l,foot,[0,foot*.5,0]),disc('pin',d*.117,d*.493,[0,pivot,0],face)),
        hinge([0,pivot,0],[disc('flexion',d*.316,length,[0,length*.5,0],undefined,.18),
          ball('cap',d*.55,[0,arm,0])],[-1.16,1.16])]
    }
    default:throw Error('Missing cable mechanism')
  }
}
