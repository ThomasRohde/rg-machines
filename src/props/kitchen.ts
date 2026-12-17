import type { Part } from '../model.ts'
import { Turning } from './turning.ts'

const pi=Math.PI
type Pair=[number,number]

/** Two convex cuts meet just below the loaf's shoulders. Keep the
 * long sides parallel, including on the thinnest sandwich slice. */
export function slice(p:Part){
  const {height:h,length:d,width:w}=p
  const crown=.329,angle=Math.acos(.906)
  const right:Pair[]=[]
  for(let i=0;i<=10;i++){
    const a=pi*.5*i/10
    right.push([.383+.07*Math.sin(a),-.417-.083*Math.cos(a)])
  }
  const corner=right.length
  for(let i=-6;i<=20;i++){
    const a=i<0?angle*i/6:pi*.5*i/20
    right.push([Math.cos(a)*.5,crown+.171*Math.sin(a)])
  }
  const edge:Pair[]=[...right,...right.slice(0,-1).reverse().map(([x,y]):Pair=>[-x,y])]
  const crust=Math.min(d*.124,w*.017,h*.017)
  function rim(inset:number){
    return edge.map(([u,v]):Pair=>[u*(w-2*inset),v*(h-2*inset)])
  }
  const rows:{x:number,points:Pair[]}[]=[]
  for(const sign of [-1,1])for(let i=0;i<=5;i++){
    const a=(sign===1?i:5-i)*pi*.1
    rows.push({x:sign*(d*.5-crust*(1-Math.sin(a))),points:rim(crust*(1-Math.cos(a)))})
  }
  const face=edge.map(([u,v]):Pair=>[u*w*.887,v*h*.887])
  const cut=(top:boolean)=>{
    const points:number[]=[]
    for(const {x,points:ring} of rows)for(let i=0;i<ring.length;i++){
      const j=Math.min(i,ring.length-1-i)
      if(top?j<corner:j>corner)continue
      points.push(x,ring[i][1],-ring[i][0])
    }
    return new Float32Array(points)
  }
  return {rows,face,cut,waist:right[corner][1]*h}
}

const outside:Pair[]=[[.14,-.275],[.191,-.273],[.229,-.268],[.265,-.259],[.312,-.242],
  [.361,-.216],[.406,-.179],[.439,-.135],[.462,-.09],[.471,-.052],
  [.476,-.014],[.479,-.007],[.493,-.004],[.498,.001],[.5,.008],[.499,.016],[.495,.022],[.489,.025]]
const inside:Pair[]=[[.446,.025],[.442,.021],[.44,.012],[.435,-.033],[.422,-.078],
  [.398,-.118],[.366,-.151],[.332,-.174],[.301,-.189],[.265,-.198],
  [.222,-.204],[.161,-.205],[0,-.205]]

/** The small return below the rolled lip is concave. Test the actual
 * line segments, since their infinite tangent planes cut into the bowl. */
export const spoonFacets=outside.slice(0,15).map(([x,y],i)=>{
  const [a,b]=i?outside[i-1]:[0,-.275]
  const u=x-a,v=y-b
  return [a,b,u,v,1/(u*u+v*v)]
})

/** A very low pin can leave the heel clear at rest yet sweep the
 * table at the start of a swing. Limit travel at the first contact. */
export function spoonStop(p:Part){
  const clearance=p.height-.0001
  let limit=1.46
  for(const [r,h] of outside){
    const x=r*p.width,y=p.length-h*p.width
    const radius=Math.hypot(x,y)
    if(radius>clearance)limit=Math.min(limit,Math.atan2(x,y)-Math.acos(Math.max(0,clearance/radius)))
  }
  return Math.max(.001,limit)
}

export function spoonStock(p:Part){
  const w=p.width
  const shoulder=-p.length+.025*w
  const neck=-.052*w
  const span=neck-shoulder
  return {shoulder,neck,span,z:-.468*w,lower:shoulder+.29*span,upper:shoulder+.925*span}
}

/** Draw the shank directly out of the lip. The same closed skin is
 * used by the hinge collider. Three brass bands fasten the handle. */
export function servingSpoon(p:Part){
  const w=p.width,m=p.material,n=160
  const s=new Turning(n)
  const {shoulder,z,span,neck}=spoonStock(p)
  let row=s.row(0,-p.length-.275*w)
  for(const [r,y] of outside){
    const edge=s.row(r*w,y*w-p.length)
    s.strip(row,edge,m)
    row=edge
  }
  const rings=[row],start=n/4-4
  for(let i=1;i<=6;i++){
    const edge=s.row((.489-.043*i/6)*w,shoulder)
    s.strip(row,edge,m,j=>j>=start&&j<start+8)
    rings.push(edge)
    row=edge
  }
  for(const [r,y] of inside.slice(1)){
    const edge=s.row(r*w,y*w-p.length)
    s.strip(row,edge,m)
    row=edge
  }
  let cuff=s.edge(rings,start,8)
  const lathe=(t:number,a:number,d:number,coat:typeof m|'walnut'|'brassRim'|'bronze')=>{
    const row=cuff.map((_,i)=>{
      const theta=2*pi*(i+3)/cuff.length
      const soften=(x:number)=>Math.sign(x)*Math.sqrt(Math.abs(x))
      const x=w*a*soften(Math.cos(theta)),y=shoulder+span*t
      return s.point([x,y,z-w*d*soften(Math.sin(theta))],y/.64,(.068*w+x)/.16)
    })
    s.strip(cuff,row,coat)
    cuff=row
  }
  lathe(.012,.065,.021,m)
  lathe(.036,.054,.021,m)
  lathe(.062,.051,.021,m)
  lathe(.268,.048,.021,m)
  lathe(.281,.049,.022,m)
  lathe(.29,.057,.032,'bronze')
  lathe(.299,.06,.035,'brassRim')
  lathe(.328,.06,.035,'brassRim')
  lathe(.339,.061,.036,'bronze')
  lathe(.355,.064,.038,'walnut')
  lathe(.443,.068,.04,'walnut')
  lathe(.694,.065,.039,'walnut')
  lathe(.706,.065,.039,'brassRim')
  lathe(.855,.061,.036,'walnut')
  lathe(.876,.06,.035,'bronze')
  lathe(.904,.06,.035,'brassRim')
  lathe(.918,.056,.031,'bronze')
  lathe(.925,.045,.02,m)
  lathe(1,.044,.02,m)
  const cap=s.point([0,neck,z])
  for(let i=0;i<cuff.length;i++)s.triangle(cuff[i],cuff[(i+1)%cuff.length],cap,m)
  return s
}
