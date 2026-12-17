import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {Turning} from './turning.ts'

type Coat=Surface|((i:number)=>[boolean,Surface,Surface])
type Course=[number,number,Coat?]
const tau=Math.PI*2

function metal(p:Part){
  const brass=p.material==='brass'
  return {face:brass?'spunGold':'satin',line:brass?'bronze':'brass',bright:brass?'brassRim':'steel'} as const
}

/** One continuous profile from the underside up to the lip and back in.
 * The engraved marks replace the corresponding patches of metal, so the
 * playing surface stays smooth. Use the same triangles for contact. */
function turned(p:Part,profile:Course[],n:number){
  const s=new Turning(n),{face}=metal(p)
  let a:number[]|undefined
  for(const [r,y,m=face] of profile){
    const row=s.row(r*p.length,y)
    if(a){
      if(typeof m==='string')s.strip(a,row,m)
      else for(let i=0;i<n;i++){
        const j=(i+1)%n
        const [diagonal,lower,upper]=m(i)
        if(diagonal){
          s.triangle(a[i],a[j],row[j],lower)
          s.triangle(row[i],a[i],row[j],upper)
        }else{
          s.triangle(a[i],a[j],row[i],lower)
          s.triangle(row[i],a[j],row[j],upper)
        }
      }
    }
    a=row
  }
  return s
}

export const cushion=(p:Part)=>Math.min(p.height*.147,p.length*.099)
export function bronzeBowl(p:Part){
  const h=p.height,foot=cushion(p),{line,bright}=metal(p)
  const y=(level:number)=>foot+(h-foot)*level
  const path:Course[]=[
    [0,0],[.263,0,'rubber'],[.288,0,'bunting'],[.305,foot*.09,'bunting'],
    [.324,foot*.284,'bunting'],[.332,foot*.427,'bunting'],[.332,foot*.536,'scarlet'],
    [.324,foot*.766,'bunting'],[.307,foot*.926,'bunting'],[.286,foot,'bunting'],
    [.312,foot,line],[.345,y(.014),line],[.373,y(.048)],[.398,y(.093)],
    [.425,y(.158)],[.45,y(.244)],[.469,y(.34)],[.482,y(.431)],
    [.489,y(.525)],[.49,y(.536),line],[.491,y(.556)],[.4915,y(.564),line],
  ]
  // Chased diamonds with a central lozenge. The pattern wraps exactly
  // sixteen times and stays inside its rail on a shallow or tall bowl.
  const ink=(r:number)=>r>=4&&r<5?line:r<2?'bronze':r<3?bright:metal(p).face
  for(let i=0;i<12;i++){
    const u=(i+1)/12
    path.push([.4915+.0085*(1-(1-u)**2),y(.564+.268*u),j=>{
      const a=i-5.5,b=j%12-5.5,r=Math.abs(a)+Math.abs(b),side=Math.sign(a)*.5
      return [a*b<0,ink(r-side),ink(r+side)]
    }])
  }
  path.push([.5,y(.848)],[.4998,y(.857),line],[.499,y(.886)],[.4984,y(.899),line],
    [.497,y(.931)],[.494,y(.966)],[.49,y(.987),bright],[.484,h,bright],
    [.475,h,bright],[.469,y(.993),bright],[.465,y(.977)],[.464,y(.956)],
    [.466,y(.881)],[.466,y(.766)],[.46,y(.644)],[.449,y(.526)],
    [.431,y(.425)],[.41,y(.337)],[.383,y(.268)],[.349,y(.212)],[.31,y(.176)])
  for(const r of [.273,.257,.246,.197,.16,.119,.113,.096,.088,.055,.029,0]){
    const m=r===.246||r===.113||r===.088?line:undefined
    path.push([r,y(.1+.79*r*r),m])
  }
  return turned(p,path,192)
}

export function cymbalSkin(p:Part){
  const {line,bright}=metal(p)
  const outline:Course[]=[
    [0,-.041],[.012,-.039,line],[.023,-.034,line],[.031,-.026,line],
    [.046,-.026,'rubber'],[.05,-.022,'rubber'],[.05,-.012,'rubber'],
    [.074,-.012],[.107,-.016],[.149,-.029],[.196,-.042],[.267,-.051],
    [.41,-.059],[.485,-.062],[.495,-.062],[.499,-.06,bright],
    [.5,-.057,bright],[.499,-.054,bright],[.496,-.052,bright],
  ]
  // Turn narrow concentric grooves into the upper surface. The outline
  // remains a single sheet even under the grazing light of the studio.
  for(const r of [.49,.482,.478,.472,.467,.459,.454,.427,.423,.389,.385,
    .376,.372,.313,.309,.28,.276,.261,.257,.228,.224,.205,.201,.172,.168]){
    const coat=[.478,.467,.454,.423,.385,.372,.309,.276,.257,.224,.201,.168].includes(r)?line:undefined
    const u=(.496-r)/.328
    outline.push([r,-.052+.015*u+.029*u*u,coat])
  }
  outline.push([.142,.001],[.117,.012],[.102,.024],[.091,.036],[.078,.044],
    [.064,.047],[.048,.047,bright],[.048,.054,'rubber'],[.046,.06,'rubber'],
    [.041,.062,'rubber'],[.036,.062,'rubber'],[.036,.066,line],[.032,.07,'steel'],
    [.021,.075,'steel'],[.011,.076,'steel'],[.008,.076,line],[0,.076,'satin'])
  return turned(p,outline.map(([r,y,m])=>[r,y*p.length,m]),144)
}

// The two bushings lie on the same axial land. Leave a real passage
// between the front and back faces for each sling.
const ringCount=144,holes=[60,84],eyeRadius=.404
export const eyeSpacing=eyeRadius*.5
export const eyeHeight=.643-eyeRadius*Math.cos(Math.PI/6)
export function gongSkin(p:Part){
  const d=p.length,n=ringCount,{face,line,bright}=metal(p),s=new Turning(n)
  let a=s.row(0,-d*.083)
  const add=(r:number,y:number,m:Surface=face,cut=false)=>{
    const row=s.row(r*d,y*d)
    s.strip(a,row,m,cut?i=>holes.some(k=>i>=k-3&&i<k+3):undefined)
    a=row
    return row
  }
  add(.03,-.08)
  add(.057,-.072)
  add(.083,-.057)
  add(.101,-.041)
  add(.116,-.032)
  add(.131,-.029,line)
  add(.157,-.027)
  add(.163,-.026,line)
  add(.239,-.022)
  add(.297,-.019)
  add(.308,-.018,line)
  for(const r of [.326,.343]){
    const row=s.row(r*d,-.017*d)
    for(let i=0;i<n;i++){
      const j=(i+1)%n,mark=i%6===0&&(r===.343||i%18===0)
      s.triangle(a[i],a[j],row[i],mark?line:face)
      s.triangle(row[i],a[j],row[j],mark?line:face)
    }
    a=row
  }
  add(.351,-.017)
  const front=[add(.356,-.017,line)]
  for(let i=1;i<=6;i++)front.push(add(.356+i*.016,-.017,face,true))
  add(.461,-.017,line)
  add(.476,-.014)
  add(.487,-.008)
  add(.495,.003,bright)
  add(.499,.016,bright)
  add(.5,.041,line)
  add(.498,.049,bright)
  add(.494,.053,bright)
  add(.482,.053,line)
  add(.478,.05,line)
  add(.476,.04)
  add(.471,.021)
  add(.466,.013)
  const back=[add(.452,.007)]
  for(let i=1;i<=6;i++)back.unshift(add(.452-i*.016,.007,face,true))
  add(.35,.007,line)
  add(.283,.006)
  add(.248,.006,line)
  add(.167,.005)
  add(.131,.001)
  add(.112,-.007)
  add(.086,-.026)
  add(.068,-.04)
  add(.043,-.049)
  add(.023,-.053)
  add(0,-.054)
  for(const i of holes){
    const lower=s.edge(front,i-3,6)
    const upper=s.edge(back,i-3,6)
    const u=tau*i/n,x=d*eyeRadius*Math.cos(u),z=-d*eyeRadius*Math.sin(u)
    const bore=(r:number,y:number)=>lower.map((_,k)=>{
      const a=u+Math.PI-tau*(k-3)/lower.length
      return s.point([x+r*d*Math.cos(a),y*d,z-r*d*Math.sin(a)])
    })
    let last=lower
    for(const [r,y,m] of [[.038,-.017,face],[.033,-.022,bright],[.023,-.022,line],
      [.02,-.018,bright],[.02,.009,line],[.023,.013,line],[.033,.013,bright],
      [.038,.007,line]] as const){
      const row=bore(r,y)
      s.strip(last,row,m)
      last=row
    }
    s.strip(last,upper,face)
  }
  // The axis is X. The hinge is at the suspension rail, not the boss.
  for(let i=0;i<s.vertices.length;i+=3){
    const x=s.vertices[i]
    s.vertices[i]=s.vertices[i+1]
    s.vertices[i+1]=-x-.643*d
  }
  return s
}

interface Station {x:number;y:number;angle:number}

/** Circular rod bent through tangent arcs. A closed run makes a sling.
 * The open run has rounded, polished ends on both sides of the gap. */
function roundStock(p:Part,path:Station[],radius:number,z?:number){
  const n=28,s=new Turning(n),d=p.length,loop=z!==undefined
  const orient=(x:number,y:number,w:number):V3=>loop?[x,y,w]:[-w,y,x]
  const coat=metal(p)
  let first:number[]|undefined,last:number[]|undefined
  function section({x,y,angle}:Station,r:number,side:number,m:Surface){
    const c=Math.cos(angle),t=Math.sin(angle)
    const row=Array.from({length:r===0?1:n},(_,i)=>{
      const u=i*tau/n,a=Math.cos(u),b=Math.sin(u)
      const normal=orient(side*c-r*t*a,side*t+r*c*a,r*b)
      const ctr=orient(x,y,z??0)
      return s.point(ctr.map((v,k)=>(v+radius*normal[k])*d) as V3,i/n,y,normal)
    })
    if(r===0){row.length=n;row.fill(row[0])}
    if(last)s.strip(last,row,m)
    first??=row
    last=row
  }
  if(!loop){
    section(path[0],0,-1,coat.bright)
    for(let i=1;i<8;i++)section(path[0],Math.sin(i*tau/32),-Math.cos(i*tau/32),coat.bright)
  }
  for(const a of path)section(a,1,0,loop?'bunting':coat.face)
  if(loop)s.strip(last!,first!,'bunting')
  else{
    for(let i=7;i>0;i--)section(path.at(-1)!,Math.sin(i*tau/32),Math.cos(i*tau/32),coat.bright)
    section(path.at(-1)!,0,1,coat.bright)
  }
  return s
}

function arc(cx:number,cy:number,r:number,a:number,b:number,n=20):Station[]{
  return Array.from({length:n+1},(_,i)=>{
    const u=a+(b-a)*i/n
    return {x:cx+r*Math.cos(u),y:cy+r*Math.sin(u),angle:u+Math.sign(b-a)*tau/4}
  })
}

const incline=Math.atan2(.784,.466),bend=.069
export const apex=-.093-bend*(1/Math.cos(incline)-1)
const wire=.029
function bent(){
  const r=.069,b=.466-r*Math.tan((Math.PI-incline)/2)
  const start={x:-.303,y:-.877,angle:0}
  const corner=arc(b,-.877+r,r,-tau/4,tau/4-incline)
  const top=arc(0,apex-bend,bend,tau/4-incline,tau/4+incline)
  const end={x:-.38,y:-.093-.38*Math.tan(incline),angle:Math.PI+incline}
  return {start,corner,top,end}
}

export function triangleSkin(p:Part){
  const {start,corner,top,end}=bent()
  return roundStock(p,[start,...corner,...top,end],wire)
}

/** A conservative placement envelope around each bend and tangent.
 * Only these very small regions need the full contact test. */
export function triangleBounds(d:number){
  const {start,corner,top,end}=bent()
  return [[start,corner[0]],corner,[corner.at(-1)!,top[0]],top,[top.at(-1)!,end]].map(span=>{
    const extent=(axis:'x'|'y')=>{
      const values=span.map(a=>a[axis])
      const lo=Math.min(...values)-wire,hi=Math.max(...values)+wire
      return {at:d*(lo+hi)/2,size:d*(hi-lo)}
    }
    const y=extent('y'),z=extent('x')
    return {size:[2*d*wire,y.size,z.size] as V3,pos:[0,y.at,z.at] as V3}
  })
}

export function slings(p:Part){
  if(p.kind==='triangle'){
    // Both straight legs are common tangents to the unequal bights.
    const a=Math.asin(.018/-apex)
    return [roundStock(p,[
      ...arc(0,0,.018,a,Math.PI-a),
      ...arc(0,apex,.036,Math.PI-a,tau+a),
    ],.007,0)]
  }
  // Support the gong against the *upper* edge of each hole. Include
  // the small chord allowance for the bore's 24-sided cross section.
  const seat=-eyeHeight+.013925
  const path=[
    ...arc(0,0,.017,0,Math.PI),
    {x:-.064,y:-.142,angle:-1.7},
    ...arc(-.037,seat+.037,.037,Math.PI,tau*.75),
    ...arc(.047,seat+.037,.037,-tau/4,0),
    {x:.075,y:-.148,angle:1.75},
  ]
  return [-eyeSpacing,eyeSpacing].map(z=>roundStock(p,path,.006,z))
}

export function isPlayingBody(p:Part,fixed:boolean){
  return fixed?p.kind==='singingbowl':p.kind==='gong'||p.kind==='triangle'||p.kind==='cymbal'
}

export function playingSkin(p:Part){
  switch(p.kind){
    case 'gong':return gongSkin(p)
    case 'triangle':return triangleSkin(p)
    case 'singingbowl':return bronzeBowl(p)
    case 'cymbal':return cymbalSkin(p)
  }
}
