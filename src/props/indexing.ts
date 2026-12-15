import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {quarter,tau} from './gearing.ts'
import {Turning} from './turning.ts'

export const intermittent=(p:Part)=>p.kind==='ratchet'||p.kind==='escapement'||p.kind==='geneva'
export type Pair=[number,number]
export function rotatePair([x,y]:Pair,a:number):Pair{
  return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
}

/** The pivot is half a diameter left of centre. Cut the flank by
 * sweeping the actual toe about that pivot in wheel coordinates. */
export function clickAngle(phase:number){
  const u=phase-Math.floor(phase)
  return .081*Math.min(u/.84,1,(1-u)/.105)
}
export const beak:Pair[]=[[.697,-.278],[.775,-.166],[.736,-.166]]
export function toeAt(turn:number,local:Pair=beak[0]):Pair{
  const [x,y]=rotatePair(local,turn)
  return [x-.5,y+.67]
}
export function ratchetProfile(n:number){
  const pitch=tau/n
  const phases=[...Array.from({length:24},(_,j)=>j*.84/24),.84,.8675,
    ...Array.from({length:10},(_,j)=>.895+j*.0105)]
  return Array.from({length:n},(_,i)=>phases.map(u=>{
    const [x,y]=toeAt(clickAngle(u))
    return {a:Math.atan2(y,x)-pitch*(i+u),r:Math.hypot(x,y)-.00046}
  })).flat().reverse()
}

/** At rest the nearest pin is half a pitch short of the entry pallet.
 * The two locking arcs are concentric with the pendulum pivot. One
 * catches the outside of a pin, the other catches the inside. */
export function deadbeat(n:number){
  const pitch=tau/n,r=.449,h=.799,pin=.009
  const spread=(Math.round(n*.32-.5)+.5)*pitch
  const first=(Math.PI-spread)/2
  const pins=Array.from({length:n},(_,i)=>first+pitch*(i-.5))
  const pallets=[1,-1].map(side=>{
    const x=side*r*Math.cos(first),y=r*Math.sin(first)-h
    const radius=Math.hypot(x,y)-side*(pin+.00036)
    const base=Math.atan2(y,x)
    const inside=radius-(side>0?.015:0)
    // The relieved exit edge is clear at rest. The first advance
    // must release the exit pin before the entry pin can land.
    const start=base-(side>0?.313:-.021)
    return {base,start,end:start+.314,inside,outside:inside+.015,side}
  })
  return {pins,pallets,r,h,pin}
}

export function laceWheel(p:Part){
  const d=p.length,click=p.kind==='ratchet',n=p.tune!.teeth
  const contour=click?ratchetProfile(n):deadbeat(n).pins.flatMap(a=>
    [[-.5,.389],[-.377,.389],[-.272,.396],[-.191,.469],[-.165,.476],
     [0,.48],[.165,.476],[.191,.469],[.272,.396],[.377,.389]].map(([u,r])=>({a:a+u*tau/n,r})))
  const count=140,coat=p.material,half=click?.056:.038
  const out=new Turning(count)
  const point=(a:number,r:number,z:number)=>out.point([d*r*Math.cos(a),d*r*Math.sin(a),d*z],r*Math.cos(a),r*Math.sin(a))
  const start=contour[0].a
  const ring=(r:number,z:number)=>Array.from({length:count},(_,i)=>point(start+i*tau/count,r,z))
  const angular=(side:number)=>{
    const rim=contour.map(({a,r})=>point(a,r,side*(half-.0025)))
    const land=contour.map(({a,r})=>point(a,r-.0035,side*half))
    const row=contour.map(({a})=>point(a,.373,side*half))
    const inner=ring(.338,side*half)
    const band=(a:number[],b:number[])=>out.strip(side<0?a:b,side<0?b:a,coat)
    band(land,rim)
    band(row,land)
    let i=0,j=0
    const len=row.length
    while(i<len||j<count){
      const a=row[i%len],b=inner[j%count]
      if(j===count||i<len&&(i+1===len?tau:contour[i+1].a-start)<=(j+1)*tau/count){
        const c=row[++i%len]
        out.triangle(a,side<0?b:c,side<0?c:b,coat)
      }else{
        const c=inner[++j%count]
        out.triangle(a,side<0?b:c,side<0?c:b,coat)
      }
    }
    const bead=ring(.324,side*half),shoulder=ring(.318,side*(half-.004))
    out.strip(side<0?bead:inner,side<0?inner:bead,'bronze')
    band(shoulder,bead)
    const wing=ring(.318,side*.025)
    band(wing,shoulder)
    const core=ring(.105,side*.025)
    const base=ring(.105,side*.082),cap=ring(.088,side*.097)
    band(base,core)
    out.strip(side<0?cap:base,side<0?base:cap,'bronze')
    band(Array(count).fill(point(0,0,.097*side)),cap)
    return {rim,wing,core}
  }
  const lo=angular(-1),hi=angular(1),gap=(i:number)=>i%28>=6
  out.strip(lo.rim,hi.rim,coat)
  out.strip(hi.wing,hi.core,coat,gap)
  out.strip(lo.core,lo.wing,coat,gap)
  out.strip(hi.wing,lo.wing,coat,i=>!gap(i))
  out.strip(lo.core,hi.core,coat,i=>!gap(i))
  for(let i=0;i<count;i+=28)for(const j of [i,i+6]){
    const [a,b,c,e]=[lo.wing[j],lo.core[j],hi.core[j],hi.wing[j]]
    if(i===j){out.triangle(a,e,b,coat);out.triangle(b,e,c,coat)}
    else{out.triangle(a,b,e,coat);out.triangle(b,c,e,coat)}
  }
  return out
}

/** A cut prism in the wheel plane. Ear clipping keeps deep re-entrant
 * slots open on both faces. All edges share vertices with their returns. */
export function cutBlank(path:Pair[],low:number,high:number,d:number,coat:Surface,
    vertical=false,flank:Surface=coat) {
  const shape=new Turning(path.length)
  const plane=(z:number)=>path.map(([x,y])=>{
    const v:V3=vertical?[x,z,-y]:[x,y,z]
    return shape.point([v[0]*d,v[1]*d,v[2]*d],x,y)
  })
  const bottom=plane(low),top=plane(high)
  shape.strip(bottom,top,flank)
  const cross=(a:number,b:number,c:number)=>{
    const [x,y]=path[a],[u,v]=path[b],[s,t]=path[c]
    return (u-x)*(t-y)-(v-y)*(s-x)
  }
  const left=path.map((_,i)=>i)
  while(left.length>2){
    const i=left.findIndex((b,j)=>{
      const a=left.at(j-1)!,c=left[(j+1)%left.length]
      if(cross(a,b,c)<1e-12)return false
      return !left.some(k=>k!==b&&k!==a&&k!==c&&cross(a,b,k)>=-1e-12&&
        cross(b,c,k)>=-1e-12&&cross(c,a,k)>=-1e-12)
    })
    if(i<0)throw Error('Invalid milled contour')
    const a=left.at(i-1)!,b=left[i],c=left[(i+1)%left.length]
    shape.triangle(top[a],top[b],top[c],coat)
    shape.triangle(bottom[c],bottom[b],bottom[a],coat)
    left.splice(i,1)
  }
  return shape
}

export function palletEdges(p:Part){
  return deadbeat(p.tune!.teeth).pallets.map(({start,end,inside,outside,side})=>{
    const edge=(r:number)=>Array.from({length:37},(_,i)=>{
      // Relieve only the last few degrees of the locking face. On a
      // 60 Hz preview the pin can advance while the anchor is still
      // clearing the corner, particularly on a short pendulum.
      const distance=side>0?36-i:i
      const face=side>0?outside:inside
      const relief=r===face?.0017*Math.max(0,1-distance/3):0
      return rotatePair([r-side*relief,0],start+(end-start)*i/36)
    })
    return [...edge(outside),...edge(inside).reverse()]
  })
}

/** A pin on a circular carrier meets straight, parallel slot flanks.
 * The radiused root clears the pin even at the middle of the stroke. */
export function starPath(n:number){
  const pitch=tau/n,run=Math.sin(Math.PI/n)
  const root=1-run,r=Math.cos(Math.PI/n)-.008,w=.0245
  const path:Pair[]=[]
  for(let i=0;i<n;i++){
    const a=Math.PI+(i+.5)*pitch
    const put=(x:number,y:number)=>path.push(rotatePair([x,y],a))
    put(r-.041,-w)
    for(let j=0;j<=24;j++){
      const t=Math.PI*j/24
      put(root-w*Math.sin(t),-w*Math.cos(t))
    }
    put(r-.041,w)
    put(r-.006,w+.005)
    put(r,w+.015)
    for(let j=0;j<=36;j++){
      const u=j/36,t=.088+(pitch-.176)*u
      const rim=r*(1-.234*Math.sin(Math.PI*u)**.91)
      put(Math.cos(t)*rim,Math.sin(t)*rim)
    }
    for(const [x,y] of [[r,-w-.015],[r-.006,-w-.005]])put(...rotatePair([x,y],pitch))
  }
  return path
}

export function indexingStar(p:Part){
  const coat=p.material==='red'?'scarlet':'steel'
  return cutBlank(starPath(p.tune!.slots),.286,.342,p.length,coat,true,'brass')
}

/** Continuous guide surfaces. Use the same planes and circular edges on
 * the race, the discharge and the transparent anti-lift plate. */
export function sector(d:number,center:V3,inner:number,outer:number,low:number,high:number,
    start:number,span:number,coat:Surface){
  const full=span>=tau-1e-10
  const n=Math.ceil(span/tau*224),s=new Turning(n)
  const row=(r:number,h:number)=>Array.from({length:full?n:n+1},(_,i)=>{
    const a=start+span*i/n,x=r*Math.cos(a),z=-r*Math.sin(a)
    return s.point([center[0]+x*d,center[1]+h*d,center[2]+z*d],x,z)
  })
  const edge=[row(outer,low),row(outer,high),row(inner,high),row(inner,low)]
  for(let i=0;i<4;i++)s.strip(edge[i],edge[(i+1)%4],coat,j=>!full&&j===n)
  if(!full)for(const j of [0,n]){
    const [a,b,c,e]=edge.map(ids=>ids[j])
    if(j){s.triangle(a,c,b,coat);s.triangle(a,e,c,coat)}
    else{s.triangle(a,b,c,coat);s.triangle(a,c,e,coat)}
  }
  return s
}

export function raceway(p:Part,tag:string){
  const d=p.length,slot=tau/p.tune!.slots,gap=Math.asin(.142/1.065)
  const center:V3=[.5*d,p.height,0]
  if(tag==='shelf')return sector(d,center,.901,1.228,-.17,-.109,-slot+gap,tau-2*gap,'maple')
  if(tag==='rim')return sector(d,center,1.2215,1.2565,-.137,.127,0,tau,'brass')
  if(tag==='keeper')return sector(d,center,1.217,1.249,.126,.153,.126,tau-.252,'clear')
  if(tag.startsWith('pocket-')){
    const i=Number(tag.slice(7))
    return sector(d,[0,0,0],.923,1.2085,-.1075,.1075,slot*i+gap,slot-2*gap,'teal')
  }
}

/** A floating pin bush takes up play in old recordings. A turn and the
 * interpolated carousel are not necessarily at the same phase between
 * two recorded poses. Preserve both axes and guide the pin in its slot. */
export function drivePin(angle:number,rotor:number,n:number){
  const r=Math.sin(Math.PI/n)
  const [u,v]=rotatePair([-r,0],angle)
  const delta=n*(rotor-quarter(angle,n).position)
  const reach=Math.cos(Math.PI/n)
  const seated=Math.min(1,Math.max(0,(reach+.081-Math.hypot(u-1,v))/.052))
  const [x,y]=rotatePair([u-1,v],seated*Math.atan2(Math.sin(delta),Math.cos(delta))/n)
  return [x+1,y] as Pair
}
