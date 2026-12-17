import type { Part, Shape, V3 } from '../model.ts'
import type { Surface } from '../art/materials.ts'
import type { Section } from './skin.ts'
import { box } from './rig.ts'

/** One patch per join or change of finish. The collision mesh reuses
 * vertices across patches, while the timber keeps a crisp arris. */
export type Patch={points:V3[],indices:number[],uv:number[],coat:Surface}

class Blank {
  patches:Patch[]=[]
  vertices:number[]=[]
  indices:number[]=[]
  private keys=new Map<V3,number>()

  private add(patch:Patch){
    this.patches.push(patch)
    const keys=patch.points.map(p=>{
      if(!this.keys.has(p)){
        this.keys.set(p,this.vertices.length/3)
        this.vertices.push(...p)
      }
      return this.keys.get(p)!
    })
    for(const i of patch.indices)this.indices.push(keys[i])
  }

  strip(a:V3[],b:V3[],coat:Surface,closed=false){
    const points:V3[]=[],indices:number[]=[],uv:number[]=[]
    for(let i=0;i<a.length;i++){
      points.push(a[i],b[i])
      const u=i/(a.length-1)
      uv.push(u,0,u,1)
      if(!closed&&i===a.length-1)break
      const j=i*2,k=(i+1)%a.length*2
      indices.push(j,j+1,k,k,j+1,k+1)
    }
    this.add({points,indices,uv,coat})
  }

  cap(ring:V3[],coat:Surface){
    const center:V3=[0,0,0]
    for(const p of ring)for(let k=0;k<3;k++)center[k]+=p[k]/ring.length
    const indices:number[]=[],uv=[.5,.5]
    for(let i=0;i<ring.length;i++){
      indices.push(0,i+1,(i+1)%ring.length+1)
      const t=2*Math.PI*i/ring.length
      uv.push(.5+.5*Math.cos(t),.5+.5*Math.sin(t))
    }
    this.add({points:[center,...ring],indices,uv,coat})
  }
}

function fitted(s:Blank){
  return {patches:s.patches,vertices:s.vertices,indices:s.indices}
}

/** Turn the collars into the stock. Both diameters denote clear openings.
 * A parallel offset keeps even a shallow cone at constant metal thickness. */
export function spunFunnel(p:Part){
  const {height:h,length:l,width:w}=p,r=w/2,R=l/2,neck=h*.14
  const t=Math.min(.0045,w*.075,l*.034,h*.067)
  const n=Math.max(160,Math.ceil(Math.sqrt(R/.00006)*Math.PI))
  const a=Math.atan2(R-r,h-neck),dr=t*Math.cos(a),dy=t*Math.sin(a)
  const blank=new Blank(),metal=p.material==='steel'?'steel':'brass'
  const circle=(r:number,y:number):V3[]=>Array.from({length:n},(_,i)=>
    [r*Math.cos(2*Math.PI*i/n),y,-r*Math.sin(2*Math.PI*i/n)])
  const bottom=circle(r,0),throat=circle(r,neck),rim=circle(R,h)
  const rows=bottom.map((p,i)=>[p,throat[i],rim[i]])
  blank.strip(bottom,throat,metal,true)
  blank.strip(throat,rim,metal,true)
  let current=rim
  function go(x:number,y:number,coat:Surface){
    const next=circle(x,y)
    blank.strip(current,next,coat,true)
    current=next
  }
  go(R+t*1.53,h,'brassRim')
  for(let i=1;i<=8;i++){
    const u=i*Math.PI/8
    go(R+t*(1.53+.44*Math.sin(u)),h-t*.44*(1-Math.cos(u)),metal)
  }
  // Start the return below the rolled bead, clear of the inner surface.
  const taper=(u:number,coat:Surface)=>go(R+dr-(R-r)*u,h-dy-(h-neck)*u,coat)
  const v=t/(h-neck)
  taper(v*1.25,metal)
  taper(v*1.25+.026,metal)
  taper(v*1.25+.038,'brassRim')
  go(r+t,neck-t*Math.tan(a/2),metal)
  go(r+t*1.23,neck-.53*t,'bronze')
  go(r+t*1.23,neck-.76*t,'bronze')
  go(r+t,neck-.85*t,'brassRim')
  go(r+t,t*.64,metal)
  go(r+t*1.15,t*.49,metal)
  go(r+t*1.15,t*.15,'bronze')
  go(r+t,0,'brassRim')
  blank.strip(current,bottom,metal,true)
  return {...fitted(blank),rows,depths:[t,t]}
}

/** A pier replaces a patch of the soffit. Its crown shares every vertex
 * along that cut, including on a steep descent or a twisted bank. */
function pier(blank:Blank,lo:V3[],hi:V3[],w:number,bounds:Shape[]){
  const crown=[...hi,...lo.slice().reverse()]
  const foot=(height:number)=>crown.map(([x,,z]):V3=>[x,height,z])
  const h=Math.min(w*.085,...crown.map(p=>p[1]*.55))
  const trim=foot(h),base=foot(h*.72),floor=foot(0)
  const last=hi.length-1
  const panels=(v:V3[])=>[[v.at(-1)!,v[0]],v.slice(0,last+1),v.slice(last,last+2),v.slice(last+1)]
  const levels=[crown,trim,base,floor].map(panels)
  for(let i=0;i<4;i++){
    blank.strip(levels[0][i],levels[1][i],'maple')
    blank.strip(levels[1][i],levels[2][i],'brass')
    blank.strip(levels[2][i],levels[3][i],'walnut')
  }
  // The footprint may bend around the corner. Close it in stations.
  blank.strip(floor.slice(0,last+1),floor.slice(last+1).reverse(),'walnut')
  const min:V3=[Infinity,0,Infinity],max:V3=[-Infinity,0,-Infinity]
  for(const p of crown)for(let k=0;k<3;k++){
    min[k]=Math.min(min[k],p[k])
    max[k]=Math.max(max[k],p[k])
  }
  bounds.push(box('skin',max.map((v,k)=>v-min[k]) as V3,max.map((v,k)=>(v+min[k])/2) as V3))
}

export function bentGuide(p:Part,path:Section[],bounds:Shape[]){
  const {width:w,material:m}=p,n=path.length-1,bank=p.kind==='bank',blank=new Blank()
  const loop=p.kind==='loop',spiral=p.kind==='spiral',glazed=loop||spiral
  const wood=m==='red'?'scarlet':'maple',edge=m==='red'?'red':'walnut'
  const line=m==='red'?'parchment':'red'
  const H=bank?.48:loop?.35:spiral?.69:Math.min(.35,Math.min(p.height,p.length/2)*.74/w)
  // Shrink the two radii of the inner ellipse independently. A normal
  // offset would fold back at the tight end of a deep or shallow valley.
  const rail=(width:number,height:number)=>path.map(({point,up,across},i):V3=>{
    const a=Math.PI*(i/n-.5)
    let y:V3=p.kind==='halfpipe'&&height>0?[-Math.sin(a),Math.cos(a),0]:up
    if(loop&&i<64&&height>0){
      // A very tall, short approach can turn faster than the rail offset.
      // Ease the walls upright before the join to avoid a folded crown.
      const shift=Math.min(up[0],-.68*point[0]/(H*w))
      y=[shift,Math.sqrt(Math.max(0,1-shift*shift)),0]
    }
    return point.map((v,k)=>v+w*(across[k]*width+y[k]*height)) as V3
  })
  const cross=[-.45,-.35,-.32,.32,.35,.45]
  const top=cross.map(x=>rail(x,0)),bottom=cross.map(x=>rail(x,-.074))
  const rows=path.map((_,i)=>[top[0][i],top[5][i]])
  const stations=bank?[3/22,.5,19/22]:[17/80,.5,63/80]
  // Geometry is also requested by the editor during an invalid resize.
  const width=Math.min(Math.floor(n*.09),Math.max(1,Math.round(n*w*.075/(bank?p.length*Math.PI/2:p.length*1.32))))
  const piers=loop?[2,20,40,58]:spiral?[]:stations.map(u=>Math.round(u*n))
  for(let k=0;k<5;k++){
    blank.strip(top[k],top[k+1],k===1||k===3?line:wood)
    if(k!==2)blank.strip(bottom[k+1],bottom[k],edge)
    else{
      let start=0
      for(const mid of piers){
        const half=loop?Math.min(mid===2?1:3,Math.max(1,Math.round(3*w/p.length))):width
        const left=mid-half,right=mid+half
        blank.strip(bottom[k+1].slice(start,left+1),bottom[k].slice(start,left+1),edge)
        pier(blank,bottom[k].slice(left,right+1),bottom[k+1].slice(left,right+1),w,bounds)
        start=right
      }
      blank.strip(bottom[k+1].slice(start),bottom[k].slice(start),edge)
    }
  }
  for(const end of [0,n]){
    const a=top.map(r=>r[end]),b=bottom.map(r=>r[end])
    blank.strip(end?b:a,end?a:b,'brass')
  }
  for(const side of [-1,1]){
    const k=side<0?0:5
    const skirt=glazed
      ?[top[k],rail(.45*side,.026),rail(.45*side,H-.019),rail(.459*side,H),
        rail(.51*side,H),rail(.524*side,H-.014),rail(.524*side,H-.019),rail(.524*side,.026),
        rail(.524*side,-.053),rail(.503*side,-.074),bottom[k]]
      :[top[k],rail(.45*side,H-.012),rail(.462*side,H),rail(.51*side,H),
        rail(.524*side,H-.014),rail(.524*side,-.053),rail(.503*side,-.074),bottom[k]]
    const coats:Surface[]=glazed
      ?[wood,'clear','brass','brassRim','brass','brass','clear',wood,edge,edge]
      :[edge,'brass','brassRim','brass',wood,edge,edge]
    for(let i=0;i<coats.length;i++){
      const [a,b]=side===1?[skirt[i],skirt[i+1]]:[skirt[i+1],skirt[i]]
      // Engrave the loop scale in the outer face. Each graduation
      // replaces a strip of stock and follows the lateral crossover.
      if(loop&&i===7&&side<0){
        let start=0
        for(let j=64;j<208;j+=4){
          blank.strip(a.slice(start,j+1),b.slice(start,j+1),wood)
          blank.strip(a.slice(j,j+2),b.slice(j,j+2),(j-64)%12?'brass':m==='red'?'parchment':'scarlet')
          start=j+1
        }
        blank.strip(a.slice(start),b.slice(start),wood)
      }else blank.strip(a,b,coats[i])
    }
    for(const end of [0,n]){
      const ring=skirt.map(r=>r[end])
      const reverse=end?side<0:side>0
      blank.cap(reverse?ring.reverse():ring,'brass')
    }
    const crown=rail(.45*side,H)
    rows.forEach((row,i)=>side<0?row.unshift(crown[i]):row.push(crown[i]))
  }
  return {...fitted(blank),rows,depths:[w*.074,w*.074,w*.074]}
}

/** A single bored cylinder with turned ferrules. The uprights and nine
 * scale marks replace arcs of the outside face, leaving the bore clear. */
export function graduatedTube(p:Part){
  const r=p.length/2,h=p.height,t=Math.min(.0045,r*.083,h*.052)
  const blank=new Blank(),n=160,ridge=1.61
  const rim=p.material==='steel'?'steel':'brass'
  const band=p.material==='steel'?'satin':'bronze'
  const arc=(radius:number,y:number):V3[]=>Array.from({length:n},(_,i)=>
    [radius*Math.cos(2*Math.PI*i/n),y,-radius*Math.sin(2*Math.PI*i/n)])
  const bottom=arc(r,0),top=arc(r,h)
  const cap=Math.min(h*.074,t*2.35)
  const low=arc(r,cap),high=arc(r,h-cap)
  const rows=bottom.map((pt,i)=>[pt,low[i],high[i],top[i]])
  blank.strip(bottom,top,'clear',true)
  function ferrule(inside:V3[],upper:boolean){
    let prev=inside
    function step(x:number,y:number,m:Surface){
      const next=arc(r+x*t,upper?h-y*cap:y*cap)
      blank.strip(upper?prev:next,upper?next:prev,m,true)
      prev=next
    }
    step(1.38,0,rim)
    step(ridge,.12,rim)
    step(ridge,.29,rim)
    step(1.43,.41,rim)
    step(1.27,.41,band)
    step(1.27,.63,band)
    step(1.48,.76,rim)
    step(1.48,.89,rim)
    step(1.31,1,rim)
    step(1,1,rim)
    return prev
  }
  let lower=ferrule(bottom,false)
  const arcSlice=(ring:V3[],start:number,end:number)=>Array.from({length:end-start+1},(_,i)=>ring[(i+start+n)%n])
  function span(upper:V3[],tick=0){
    function section(from:number,to:number,color:Surface){
      blank.strip(arcSlice(upper,from,to),arcSlice(lower,from,to),color)
    }
    const half=tick===5?7:3
    for(const i of [0,n/2]){
      section(i-1,i+1,rim)
      if(!tick||i===0)section(i+1,i+n/2-1,'clear')
      else{
        const at=i+n/4
        section(i+1,at-half,'clear')
        section(at-half,at+half,tick===5?'scarlet':'ivory')
        section(at+half,i+n/2-1,'clear')
      }
    }
    lower=upper
  }
  for(let i=1;i<=9;i++){
    const y=h*i/10,dy=Math.min(t*.22,h*.011)*(i===5?1.38:1)
    span(arc(r+t,y-dy))
    span(arc(r+t,y+dy),i)
  }
  span(ferrule(top,true))
  return {...fitted(blank),rows,depths:[t*ridge,t,t*ridge]}
}
