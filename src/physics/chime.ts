import type { Part, Shape, V3 } from '../model.ts'

// A calibrated free bar approximation. With the same alloy and section,
// flexural pitch scales with thickness and inverse span squared. The steel
// blank is thinner for the same nominal pitch. The stand is clamped.
export const concertSpan=.14
export const spanFor=(semitonesFromA5:number)=>concertSpan*2**(-semitonesFromA5/24)
export function barFrequency(p:Part) {
  return Math.max(70,Math.min(3500,880*(concertSpan/p.width)**2*(p.height/.028)))
}
export function chimeShapes(p:Part):Shape[] {
  const {length:x,height:h,width:z}=p
  const thickness=h*(p.material==='steel'?.118:.175)
  const base=h*.52, pad=h-base-thickness
  const box=(tag:string,size:V3,pos:V3):Shape=>({type:'box',tag,size,pos})
  return [
    box('soundbox',[x*.75,base,z*.89],[0,base/2,0]),
    ...[-1,1].map(side=>box('felt',[x*.6,pad,z*.052],[0,base+pad/2,side*z*.276])),
    box('tonebar',[x,thickness,z],[0,h-thickness/2,0]),
  ]
}

export function onToneBar(p:Part,point:V3) {
  const bar=chimeShapes(p).at(-1)!
  const dx=point[0]-p.pos[0], dz=point[2]-p.pos[2], c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const local=[c*dx-s*dz,point[1]-p.pos[1],s*dx+c*dz]
  return local.every((v,i)=>Math.abs(v-bar.pos[i])<=bar.size[i]/2+.002)
}

// Radius and height as fractions of the outside diameter. Interpolate
// between measured sections with monotone slopes, keeping a continuous
// highlight from the lip all the way to the button.
const stations=[
  [.462,.251],[.455,.29],[.45,.336],[.439,.388],[.42,.438],
  [.393,.483],[.354,.521],[.304,.553],[.243,.577],[.177,.594],
  [.122,.6],[.093,.602],
]
function shell() {
  const slopes=stations.map(([r,y],i)=>{
    if(i===0)return -.18
    if(i===stations.length-1)return -16
    const a=stations[i-1],b=stations[i+1]
    const m=(r-a[0])/(y-a[1]),n=(b[0]-r)/(b[1]-y)
    return 2*m*n/(m+n)
  })
  const points:[number,number][]=[]
  for(let i=1;i<stations.length;i++){
    const [r,y]=stations[i-1],[r1,y1]=stations[i],dy=y1-y
    for(let j=0;j<5;j++){
      const t=j/5
      const x=r+(r1-r)*(3-2*t)*t*t+t*(1-t)*dy*((1-t)*slopes[i-1]-t*slopes[i])
      points.push([x,y+t*dy])
    }
  }
  points.push([.093,.602])
  return points
}
export const bellShell=shell()
export const bellEdge:[number,number][][]=[
  [[.372,.18],[.4,.18],[.46,.18],[.475,.183],[.484,.187],[.492,.193]],
  [[.492,.193],[.497,.199],[.499,.205],[.5,.211]],
  [[.5,.211],[.5,.216],[.498,.231],[.495,.235],[.487,.24],[.47,.245]],
]

// A fixed surface can use the turned shell itself. A convex approximation
// can lose the curvature near the crown when a small ball grazes it.
export function bellSurface(d:number,center:number){
  const vertices:number[]=[],indices:number[]=[]
  const n=72
  const curve=[...bellEdge[0],...bellEdge[1].slice(1),...bellEdge[2].slice(1),
    ...bellShell.filter((_,i)=>i%2===0||i===bellShell.length-1)]
  for(const [j,[r,y]] of curve.entries())for(let i=0;i<n;++i){
    const a=2*Math.PI*i/n
    vertices.push(d*r*Math.cos(a),d*y-center,d*r*Math.sin(a))
    if(j){
      const k=j*n+i,next=j*n+(i+1)%n
      indices.push(k-n,k,next,next,next-n,k-n)
    }
  }
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}
