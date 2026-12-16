import type {Group} from 'three/webgpu'
import type {Part,Take,V3} from '../model.ts'
import {Turning} from '../props/turning.ts'
import {scrubHeight,spongeEdge,stride,waterHz,wetEdge} from '../props/water-layout.ts'
import {reading} from '../props/water-recording.ts'
import type {Build} from './craft.ts'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {random} from './maps.ts'
import {splitFinish} from './split-finish.ts'
import {jets} from './water-jet.ts'

// Project along a body diagonal. The three principal axes have the
// same scale and a shared corner always gets the same texel, including
// the round-over where the sponge turns from one face onto another.
function grain([d,h,w]:V3){
  const pitch=Math.max(.147,(d+.5*(h+w))*1.29,(h+w)*1.12)
  return (x:number,y:number,z:number):[number,number]=>[
    .5+(x+.5*(y-z))/pitch,.5+Math.sqrt(.75)*(y+z)/pitch,
  ]
}

export function scourer(b:Build,p:Part){
  const h=scrubHeight(p),size:V3=[p.length,h,p.width]
  const g=new RoundedBoxGeometry(...size,4,wetEdge(p,'backing'))
  const uv=g.getAttribute('uv'),point=g.getAttribute('position'),map=grain(size)
  for(let i=0;i<uv.count;i++)uv.setXY(i,...map(point.getX(i),point.getY(i),point.getZ(i)))
  b.add(g.translate(0,h*.5,0),'scour')
}

/** A rounded block with inset cells on five faces. Construct the rim and
 * the bottom of each cell in the same patch as its neighbours. Only the
 * scourer closes the flat joint on the underside. */
export function foamSkin(p:Part){
  const foot=scrubHeight(p),edge=spongeEdge(p)
  const d=p.length,w=p.width,h=p.height-foot
  const size=[d,h,w],map=grain([d,h,w]),half=size.map(n=>n*.5-edge)
  const randomCell=random(714),s=new Turning(12)
  const spacing=Math.max(.0061,Math.sqrt((d*w+2*(d+w)*h)/730))
  const grid=half.map(v=>{
    const n=Math.max(2,Math.round(v*2/spacing))
    const corner=Array.from({length:5},(_,i)=>v+edge*(1-i*.2))
    return [...corner.map(u=>-u),...Array.from({length:n+1},(_,i)=>v*(2*i/n-1)),...corner.reverse()]
  })
  for(let side=0;side<6;side++){
    const axis=Math.floor(side/2),sign=side%2?1:-1
    const u=(axis+(sign===1?1:2))%3,v=(axis+(sign===1?2:1))%3
    const face=size[axis]*.5*sign,X=grid[u],Y=grid[v]
    const point=(x:number,y:number,depth=0,du=0,dv=0)=>{
      const pos:V3=[0,0,0],normal:V3=[0,0,0]
      pos[u]=x
      pos[v]=y
      pos[axis]=face
      for(let k=0;k<3;k++){
        const inner=Math.max(-half[k],Math.min(half[k],pos[k]))
        normal[k]=pos[k]-inner
        pos[k]=inner
      }
      const scale=(edge-depth)/Math.hypot(...normal)
      for(let k=0;k<3;k++)pos[k]+=normal[k]*scale
      const uv=map(...pos)
      pos[1]+=foot+h*.5
      normal[u]+=du*edge
      normal[v]+=dv*edge
      const length=Math.hypot(...normal)
      for(let k=0;k<3;k++)normal[k]/=length
      return s.point(pos,...uv,normal)
    }
    const rows=Y.map(y=>X.map(x=>point(x,y)))
    for(let i=0;i<X.length-1;i++)for(let j=0;j<Y.length-1;j++){
      const corners=[rows[j][i],rows[j][i+1],rows[j+1][i+1],rows[j+1][i]]
      const flat=i>=5&&j>=5&&i<X.length-6&&j<Y.length-6
      if(flat&&axis===1&&sign<0)continue
      const [a,b,c,e]=corners
      if(!flat||randomCell()>.23+p.tune!.porosity*.0045){
        s.triangle(a,b,c,'crumb')
        s.triangle(a,c,e,'crumb')
        continue
      }
      const dx=X[i+1]-X[i],dy=Y[j+1]-Y[j]
      const x=X[i]+dx*(.33+.34*randomCell()),y=Y[j]+dy*(.33+.34*randomCell())
      const radius=Math.min(dx,dy)*(.093+.179*randomCell()**2)
      const depth=radius*(.37+.45*randomCell()),dish=point(x,y,depth)
      const aspect=.63+randomCell()*.37
      const rim:number[]=[],pit:number[]=[]
      for(let k=0;k<12;k++){
        const angle=Math.PI*(k/6-2/3)
        const u=Math.cos(angle),v=Math.sin(angle)
        const r=radius*(.85+.22*randomCell())
        rim.push(point(x+r*u,y+r*v*aspect,0,-u*.18,-v*.18))
        pit.push(point(x+r*u*.61,y+r*v*aspect*.61,depth*.76,-u*1.29,-v*1.29))
      }
      for(let k=0;k<12;k++){
        const next=(k+1)%12,corner=Math.floor((k+2)/3)%4
        const base=corners[corner]
        if(k%3===1)s.triangle(corners[(corner+3)%4],base,rim[k],'crumb')
        s.triangle(base,rim[next],rim[k],'crumb')
        s.triangle(rim[k],rim[next],pit[k],'crumb')
        s.triangle(rim[next],pit[next],pit[k],'crumb')
        s.triangle(pit[k],pit[next],dish,'crumb')
      }
    }
  }
  return s
}

/** Initial dampness rises from the backing. Fresh water spreads from
 * the points where the recorded jets strike the pad. The same fill
 * always gives the same capillary front, also on a reverse seek. */
export function absorb(g:Group,p:Part){
  const skin=foamSkin(p),red=p.material==='red'
  const split=splitFinish(g,skin,red?'wetRed':'wetGold',red?'cochineal':'saffron')
  const field=new Float32Array(skin.vertices.length/3)
  const foot=scrubHeight(p),height=p.height-foot,initial=p.tune!.fill*.01
  let source:Take|undefined,previous=-1,first=Infinity
  return (take:Take|undefined,t:number,fill:number)=>{
    if(source!==take||previous<0){
      source=take
      // A closed outlet still has a route. Use recorded discharge to
      // distinguish it from a working tap. Each later jet starts a fresh
      // patch at the fill the first jets had already produced on arrival.
      const feeds=take?Array.from(jets(take).values()).flatMap(r=>{
        if(r.to?.id!==p.id)return []
        const rows=take.water?.levels.find(l=>l.id===r.source.id)?.rows
        const i=rows?.findIndex((q,k)=>k%stride===1&&q>0)??-1
        if(i<0)return []
        const start=Math.max(r.start,(Math.floor(i/stride)-1)/waterHz)
        const arrival=start+Math.sqrt(2*r.fall/9.81)
        return [{arm:r.arm,offset:r.offset,arrival,base:initial}]
      }):[]
      first=Math.min(...feeds.map(r=>r.arrival))
      for(const r of feeds)if(r.arrival>first)r.base=Math.max(initial,reading(take,p.id,r.arrival))
      for(let i=0;i<field.length;i++){
        const x=skin.vertices[3*i],z=skin.vertices[3*i+2],y=(skin.vertices[3*i+1]-foot)/height
        const wick=.023*Math.sin(175*x+68*z)*Math.cos(167*z-95*y*height)+.014*Math.cos(533*z+410*x+107*y)
        let threshold=y-wick
        if(threshold>initial&&feeds.length){
          threshold=1
          for(const {arm,offset,base} of feeds){
            const dx=(x-arm)/(p.length*.5+Math.abs(arm)),dz=(z-offset)/(p.width*.5+Math.abs(offset))
            const distance=Math.hypot(dx,dz,(1-y)*1.05)
            threshold=Math.min(threshold,base+(1-base)*Math.min(.999,Math.max(.0001,distance*.57+wick)))
          }
        }
        field[i]=Math.max(.00001,Math.min(.99999,threshold))
      }
      previous=-1
    }
    const value=t<first?initial:fill
    if(value===previous)return
    split(field,value)
    previous=value
  }
}
