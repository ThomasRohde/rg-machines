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
  return {...fitted(blank),rows,t}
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
  const wood=m==='red'?'scarlet':'maple',edge=m==='red'?'red':'walnut'
  const line=m==='red'?'parchment':'red'
  const H=bank?.48:Math.min(.35,Math.min(p.height,p.length/2)*.74/w)
  // Shrink the two radii of the inner ellipse independently. A normal
  // offset would fold back at the tight end of a deep or shallow valley.
  const rail=(width:number,height:number)=>path.map(({point,up,across},i):V3=>{
    const a=Math.PI*(i/n-.5)
    const y:V3=!bank&&height>0?[-Math.sin(a),Math.cos(a),0]:up
    return point.map((v,k)=>v+w*(across[k]*width+y[k]*height)) as V3
  })
  const cross=[-.45,-.35,-.32,.32,.35,.45]
  const top=cross.map(x=>rail(x,0)),bottom=cross.map(x=>rail(x,-.074))
  const rows=path.map((_,i)=>[top[0][i],top[5][i]])
  const stations=bank?[3/22,.5,19/22]:[17/80,.5,63/80]
  // Geometry is also requested by the editor during an invalid resize.
  const width=Math.min(Math.floor(n*.09),Math.max(1,Math.round(n*w*.075/(bank?p.length*Math.PI/2:p.length*1.32))))
  const piers=stations.map(u=>Math.round(u*n))
  for(let k=0;k<5;k++){
    blank.strip(top[k],top[k+1],k===1||k===3?line:wood)
    if(k!==2)blank.strip(bottom[k+1],bottom[k],edge)
    else{
      let start=0
      for(const mid of piers){
        const left=mid-width,right=mid+width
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
    const skirt=[top[k],rail(.45*side,H-.012),rail(.462*side,H),rail(.51*side,H),
      rail(.524*side,H-.014),rail(.524*side,-.053),rail(.503*side,-.074),bottom[k]]
    const coats:Surface[]=[edge,'brass','brassRim','brass',wood,edge,edge]
    for(let i=0;i<coats.length;i++){
      const [a,b]=[skirt[i],skirt[i+1]]
      blank.strip(side===1?a:b,side===1?b:a,coats[i])
    }
    for(const end of [0,n]){
      const ring=skirt.map(r=>r[end])
      const reverse=end?side<0:side>0
      blank.cap(reverse?ring.reverse():ring,'brass')
    }
    const crown=rail(.45*side,H)
    rows.forEach((row,i)=>side<0?row.unshift(crown[i]):row.push(crown[i]))
  }
  return {...fitted(blank),rows,t:w*.074}
}
