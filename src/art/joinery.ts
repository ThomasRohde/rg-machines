import { Path,Shape,ShapeGeometry,type BufferGeometry } from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Q4,V3 } from '../model.ts'
import { type Build,finishBox,front } from './craft.ts'
import type { Surface } from './materials.ts'

type Pair=[number,number]
type Side='left'|'right'|'top'|'bottom'|'front'|'back'
const q=Math.SQRT1_2
const sides:Record<Side,[number,Q4]>={
  right:[0,[0,q,0,q]],left:[1,[0,-q,0,q]],top:[2,[-q,0,0,q]],
  bottom:[3,[q,0,0,q]],front:[4,[0,0,0,1]],back:[5,[0,1,0,0]],
}
function polygon<T extends Path>(p:T,points:Pair[]){
  p.moveTo(...points[0])
  for(const point of points.slice(1))p.lineTo(...point)
  p.closePath()
  return p
}

export class Plate {
  private surface:Shape
  private b:Build
  constructor(b:Build,x:number,y:number,outline?:Pair[]) {
    this.b=b
    this.surface=polygon(new Shape(),outline??[[-x,-y],[-x,y],[x,y],[x,-y]])
  }

  circle(x:number,y:number,r:number,n=48){
    const points:Pair[]=Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n
      return [x+r*Math.cos(a),y+r*Math.sin(a)]
    })
    this.surface.holes.push(polygon(new Path(),points))
    return points
  }

  /** Nest cut-outs in one plane. Children inherit the panel coordinates. */
  disk(x:number,y:number,r:number,coat:Surface,decorate?:(p:Plate)=>void,n=48){
    const patch=new Plate(this.b,0,0,this.circle(x,y,r,n))
    decorate?.(patch)
    patch.flat(coat)
  }

  flat(coat:Surface,scale:Pair=[.64,.16]){
    const face=new ShapeGeometry(this.surface)
    const uv=face.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/scale[0],.5+uv.getY(i)/scale[1])
    this.b.add(face,coat)
  }

  line(x:number,y:number,width:number,height:number,coat:Surface,lean=0){
    const a=width/2,d=height/2,s=lean/2
    this.insert([[x-a-s,y-d],[x+a-s,y-d],[x+a+s,y+d],[x-a+s,y+d]],coat)
  }

  cut(edge:Pair[]){
    this.surface.holes.push(polygon(new Path(),edge))
  }

  insert(edge:Pair[],coat:Surface,decorate?:(p:Plate)=>void){
    this.cut(edge)
    const panel=new Plate(this.b,0,0,edge)
    decorate?.(panel)
    panel.flat(coat)
  }

  pip(x:number,y:number,r:number,coat:Surface){
    this.circle(x,y,r,24)
    // Filled dish with a burnished rim, entirely below the striking face.
    this.b.at([x,y,0],front,()=>this.b.turn([[r,0],[r*.92,-r*.006],
      [r*.82,-r*.057],[r*.54,-r*.087],[0,-r*.102]],coat,24))
  }

  screw(x:number,y:number,r:number,washer?:Surface){
    let edge=this.circle(x,y,r,40)
    if(washer){
      const ring=polygon(new Shape(),edge)
      r*=.72
      edge=edge.map(([a,b])=>[x+(a-x)*.72,y+(b-y)*.72])
      ring.holes.push(polygon(new Path(),edge))
      this.b.add(new ShapeGeometry(ring),washer)
    }
    const head=polygon(new Shape(),edge)
    const slot:Pair[]=[[-.69,-.102],[.69,-.102],[.69,.102],[-.69,.102]]
    const cuts=slot.map(([u,v]):Pair=>[x+r*(.8*u-.6*v),y+r*(.6*u+.8*v)])
    head.holes.push(polygon(new Path(),cuts))
    this.b.add(new ShapeGeometry(head),'brassRim')
    this.b.add(new ShapeGeometry(polygon(new Shape(),cuts)),'soot')
  }

  finish(coat:Surface,w:number,h:number,stock:BufferGeometry,start:number){
    const face=new ShapeGeometry(this.surface)
    const uv=face.getAttribute('uv')
    // Continue the stock grain across the rounded edge. Reuse the UVs
    // of the removed quad, including the swap on vertical stock.
    const corners=stock.getAttribute('uv')
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i)/w+.5,v=.5-uv.getY(i)/h
      const mix=(a:number,b:number,c:number)=>a+(b-a)*v+(c-a)*u
      uv.setXY(i,mix(corners.getX(start),corners.getX(start+1),corners.getX(start+2)),
        mix(corners.getY(start),corners.getY(start+1),corners.getY(start+2)))
    }
    this.b.add(face,coat)
  }
}

/** Replace the central flat patch of each decorated face, retaining the
 * rolled edges. Insertions share a boundary with the wood. No decals,
 * protruding fasteners or second surfaces in the contact plane. */
export function inlaid(b:Build,size:V3,pos:V3,coat:Surface,r:number,
    faces:Partial<Record<Side,(face:Plate)=>void>>,segments=2,open?:'left'|'right'|'both',shift=0){
  const g=finishBox(new RoundedBoxGeometry(...size,segments,r),size,shift)
  const count=g.getAttribute('position').count
  const keep=Array.from({length:count},(_,i)=>i)
  const [l,h,d]=size
  for(const key of Object.keys(faces) as Side[]){
    const [side,rot]=sides[key],axis=Math.floor(side/2)
    const center=[...pos] as V3
    center[axis]+=size[axis]*(side%2?-.5:.5)
    const start=count/6*(side+.5)-3
    const w=(axis===0?d:l)-2*r,height=(axis===1?d:h)-2*r
    b.at(center,rot,()=>{
      const face=new Plate(b,w/2,height/2)
      faces[key]!(face)
      face.finish(coat,w,height,g,start)
    })
    // RoundedBox uses six equal, odd grids. Remove the centre quad.
    keep.fill(-1,start,start+6)
  }
  // A run of adjoining bands can share the same rolled cross-section.
  // Leave the central strips and omit the returns at the cut ends.
  if(open){
    const xyz=g.getAttribute('position')
    for(let i=0;i<count;i+=3){
      const x=xyz.getX(i),y=xyz.getX(i+1),z=xyz.getX(i+2)
      if(open!=='right'&&Math.max(x,y,z)<0||open!=='left'&&Math.min(x,y,z)>0)keep.fill(-1,i,i+3)
    }
  }
  g.setIndex(keep.filter(i=>i>=0))
  b.add(g.translate(...pos),coat)
}
