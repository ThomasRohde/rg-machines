import type { Q4, Shape, Take, V3 } from '../model.ts'
import { blocked, obstacles } from '../cinema/visibility.ts'
import { distance, mix, type Focus } from '../cinema/timeline.ts'
import { recordedBodies } from '../physics/layout.ts'
import { rearCut, sideCut } from '../physics/surfaces.ts'
import { diff, dot, rotated } from '../props/skin.ts'


const inverse=([x,y,z,w]:Q4):Q4=>[-x,-y,-z,w]

function solid(a:V3,b:V3,shape:Shape,pad:number) {
  let first=diff(a,shape.pos),last=diff(b,shape.pos)
  if(shape.rot){
    const inv=inverse(shape.rot)
    first=rotated(first,inv)
    last=rotated(last,inv)
  }
  let near=0,far=1
  for(let i=0;i<3;i++){
    const r=shape.size[i]*.5+pad
    const d=last[i]-first[i]
    if(Math.abs(d)<1e-10){
      if(Math.abs(first[i])>r)return false
    }else{
      const low=(-r-first[i])/d,high=(r-first[i])/d
      near=Math.max(near,Math.min(low,high))
      far=Math.min(far,Math.max(low,high))
      if(near>far)return false
    }
  }
  if(shape.type==='box')return true
  const delta=diff(last,first)
  if(shape.type==='cylinder')delta[1]=first[1]=0
  const along=Math.min(far,Math.max(near,-dot(first,delta)/(dot(delta,delta)||1)))
  const p=mix(first,shape.type==='cylinder'?[last[0],0,last[2]]:last,along)
  return dot(p,p)<=(.5*shape.size[0]+pad)**2
}

function scenery(room:boolean,p:V3) {
  // The workshop removes the near wall. Keep clear of the backs of the
  // cabinets, side walls, table deck and floor, including between keys.
  return p[1]<.012||p[2]<(room?rearCut+.05:-.46)||room&&Math.abs(p[0])>sideCut-.05
}

function prepare(take:Take) {
  const bodies=take.machine.parts.flatMap(p=>recordedBodies(p,take))
  // The axis-aligned bounds of a pitched board may contain the rider. Test
  // the board in its real local coordinates, retaining the existing triangle
  // surfaces for channels, guards and bells.
  const surfaces=new Set(take.machine.parts.filter(p=>
    ['loop','spiral','tube','funnel','bank','halfpipe','ramp','bell','lead'].includes(p.kind)).map(p=>p.id))
  const rotatedParts=new Set(bodies.filter(b=>b.motion==='fixed' && !surfaces.has(b.partId)&&
    (b.shapes.some(s=>s.rot)||b.rot[3]!==1)).map(b=>b.partId))
  const boxes=bodies.filter(b=>b.motion==='fixed'&&rotatedParts.has(b.partId))
  const all=obstacles(take)
  const fixed=all.filter(o=>!rotatedParts.has(o.id))
  const broad=all.filter(o=>rotatedParts.has(o.id))
  function statics(a:V3,b:V3,subject?:string){
    if(blocked(fixed,a,b,subject))return true
    if(!blocked(broad,a,b,subject))return false
    for(const box of boxes){
      if(box.partId===subject)continue
      const inv=inverse(box.rot)
      const x=rotated(diff(a,box.pos),inv),y=rotated(diff(b,box.pos),inv)
      for(const s of box.shapes) {
        if(subject!==undefined&&['clear','glass','wall','globe','sleeve'].includes(s.tag??''))continue
        if(solid(x,y,s,0))return true
      }
    }
    return false
  }
  const room=take.machine.space==='room'
  const moving=bodies.map(body=>({
    id:body.partId,index:take.keys.indexOf(body.key),shapes:body.shapes,
    radius:Math.max(...body.shapes.map(s=>Math.hypot(...s.pos)+.5*Math.hypot(...s.size))),
  })).filter(b=>b.index>=0&&b.shapes.length)
  const {fps,keys,samples}=take,stride=keys.length*7
  const last=Math.round(take.duration*fps)

  /** Transform the segment into each moving body's own space at both ends.
   * For path tests this accounts for relative motion even if the lens is
   * stationary and a moving part passes between two camera keys. */
  function dynamic(a:V3,b:V3,from:number,to:number,subject?:string){
    const k0=Math.min(last,Math.max(0,from*fps)),k1=Math.min(last,Math.max(0,to*fps))
    const i0=Math.floor(k0),i1=Math.floor(k1),u=k0-i0,v=k1-i1
    const pad=subject===undefined?.008:0
    for(const body of moving){
      if(body.id===subject)continue
      const ia=i0*stride+body.index*7,ib=i1*stride+body.index*7
      const ja=i0===last?ia:ia+stride,jb=i1===last?ib:ib+stride
      const radius=body.radius+pad
      const ax=a[0]-(samples[ia]+(samples[ja]-samples[ia])*u)
      const bx=b[0]-(samples[ib]+(samples[jb]-samples[ib])*v)
      if(Math.min(ax,bx)>radius||Math.max(ax,bx)<-radius)continue
      const ay=a[1]-(samples[ia+1]+(samples[ja+1]-samples[ia+1])*u)
      const by=b[1]-(samples[ib+1]+(samples[jb+1]-samples[ib+1])*v)
      if(Math.min(ay,by)>radius||Math.max(ay,by)<-radius)continue
      const az=a[2]-(samples[ia+2]+(samples[ja+2]-samples[ia+2])*u)
      const bz=b[2]-(samples[ib+2]+(samples[jb+2]-samples[ib+2])*v)
      if(Math.min(az,bz)>radius||Math.max(az,bz)<-radius)continue
      const x=u<.5?ia:ja,y=v<.5?ib:jb
      const start=rotated([ax,ay,az],[-samples[x+3],-samples[x+4],-samples[x+5],samples[x+6]])
      const end=rotated([bx,by,bz],[-samples[y+3],-samples[y+4],-samples[y+5],samples[y+6]])
      for(const shape of body.shapes) {
        if(subject!==undefined&&shape.tag==='clear')continue
        if(solid(start,end,shape,pad))return true
      }
    }
    return false
  }
  const ceiling=Math.max(.35,...all.map(f=>f.max[1]),...take.machine.parts.map(p=>p.pos[1]+p.height))+.2
  return {
    ceiling,room,
    /** Positive result means the eye collides. Unlike a sightline, a
     * transparent guard is solid for the camera body. */
    collision(a:V3,b:V3,from:number,to:number) {
      return scenery(room,a)||scenery(room,b)||statics(a,b)||dynamic(a,b,from,to)
    },
    occluded(eye:V3,point:Focus,at:number) {
      const r=Math.min(.012,point.radius*.21)
      const end=mix(point.p,eye,Math.min(.5,r/(distance(point.p,eye)||1)))
      return statics(eye,end,point.subject)||dynamic(eye,end,at,at,point.subject)
    }
  }
}

export type Scene = ReturnType<typeof prepare>
const cache=new WeakMap<Take,Scene>()
export function sceneFor(take:Take){
  let scene=cache.get(take)
  if(!scene){scene=prepare(take);cache.set(take,scene)}
  return scene
}
