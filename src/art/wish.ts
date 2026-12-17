import * as T from 'three/webgpu'
import type { BodySpec, Eyelet, Part } from '../model.ts'
import { mountedEye } from '../props/cables.ts'
import { rotateX, turnedRim } from '../props/rig.ts'
import { Build, front } from './craft.ts'
import { plinth } from './contact.ts'
import { cableCurve,divisions } from './cable-curve.ts'
import { drawBolt,drawPump,drawCup,accordion } from './pneumatic.ts'
import { flag,mouthpiece,playBlower,wheel } from './paper.ts'
import { drive, layer, ring, strand } from './detail.ts'
import { candle,drum,kindle,shower } from './celebration.ts'

const pi=Math.PI

// Model the outer winding as a continuous helical relief. A sparse tube
// around a smooth cylinder cuts chords through the yarn, leaving only
// isolated flecks visible. The closed seam here shares the same normals.
function winding(l:number,w:number){
  const n=80,turns=Math.max(16,Math.min(60,Math.round(22*w/l))),rows=turns*8
  const span=w*.84,depth=Math.min(l*.009,span/turns*.23)
  const points:number[]=[],normals:number[]=[],uv:number[]=[],index:number[]=[]
  for(let i=0;i<=rows;i++)for(let j=0;j<=n;j++){
    const a=2*pi*j/n,c=Math.cos(a),s=Math.sin(a),phase=2*pi*turns*i/rows-a
    const radius=l*.385-depth*(1+Math.cos(phase))
    const slope=depth*Math.sin(phase)
    points.push(radius*s,(i/rows-.5)*span,radius*c)
    normals.push(...new T.Vector3(s+slope*c/radius,-slope*2*pi*turns/span,c-slope*s/radius).normalize().toArray())
    uv.push(j/n,i/rows)
    if(i&&j){
      const k=i*(n+1)+j
      index.push(k-n-2,k-n-1,k-1,k-1,k-n-1,k)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  return geo
}

export function drawWish(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,material:m}=p
  const fixed=body.motion==='fixed'
  switch(p.kind) {
    case 'candle':return candle(b,p)
    case 'cup':return drawCup(b,p,fixed)
    case 'band': break
    case 'bellows':return drawPump(b,p,fixed)
    case 'pinwheel':return wheel(b,p,fixed)
    case 'bolt':return drawBolt(b,p,fixed)
    case 'spool':
      b.at([0,0,0],front,()=>{
        const bore=l*.082,inset=Math.min(w*.013,l*.012)
        b.add(winding(l,w),m==='red'?'scarlet':'linen')
        // One bored spindle, turned lips and recessed paper labels.
        b.turn([[bore,w*.418],[bore,-w*.418],[l*.172,-w*.418],[l*.172,w*.418],[bore,w*.418]],'walnut',72)
        for(const sign of [-1,1]) {
          b.at([0,sign*w*.459,0],rotateX(sign<0?pi:0),()=>{
            b.turn(turnedRim(l,w*.082,bore,inset),'maple',96)
            const y=w*.041-inset
            b.turn([[l*.111,y-.14*inset],[l*.31,y-.14*inset],[l*.31,y+.25*inset],
              [l*.111,y+.25*inset],[l*.111,y-.14*inset]],'parchment',80)
            ring(b,[0,y+.25*inset,0],l*.27,inset*.41,'red',front,88)
            b.cylinder(l*.031,inset*.4,[0,y+.36*inset,l*.192],'red',28)
          })
        }
      })
      break
    case 'blower':return mouthpiece(b,p)
    case 'flag':return flag(b,p,fixed)
    case 'confetti':return drum(b,p)
  }
}

export function ribbonEnds(g:T.Group,groups:Map<string,T.Group>,p:Part) {
  const local=(e:Eyelet|null|undefined,i:number)=>{
    const target=e && groups.get(e.part+':'+e.body)
    return target ? new T.Vector3(...mountedEye(target.userData.eyeOwner,e!,target.userData.routing)).applyQuaternion(target.quaternion).add(target.position)
      .sub(g.position).applyQuaternion(g.quaternion.clone().invert()) : new T.Vector3((i-.5)*p.length,p.height*.5,0)
  }
  return [local(p.ends?.[0],0),local(p.ends?.[1],1)]
}

const turnSteps=16,half=divisions+turnSteps

/** One continuous loop, with rounded returns. An eye gathers each strand
 * into the ferrule. Facing studs leave a narrow vertical gap for the two
 * runs, even when the pump is down and the cup swings past it. */
export function elasticCurve(){
  const path=Array.from({length:half*2},()=>new T.Vector3())
  const centre=cableCurve()
  const across=new T.Vector3(),axis=new T.Vector3(),tangent=new T.Vector3()
  return (a:T.Vector3,b:T.Vector3,p:Part,floor:number,guide?:T.Vector3)=>{
    const d=a.distanceTo(b),l=p.length
    const stretch=Math.sqrt(l/Math.max(l,d))
    const r=Math.min(p.height*.38,p.width*.184,l*.122)*stretch
    const wide=Math.min(p.width*.5*stretch-r,l*.31)
    axis.subVectors(b,a).normalize()
    if(!d)axis.set(1,0,0)
    const normal=guide??axis
    across.set(-normal.z,0,normal.x)
    if(across.lengthSq()<1e-10)across.set(1,0,0)
    across.normalize()
    const widths=[0,1].map(i=>p.ends?.[i]?r*1.14:wide)
    const inset=widths.map((w,i)=>p.ends?.[i]?r*2.35:w+r)
    const factor=Math.min(1,d*.96/(inset[0]+inset[1]))
    const delta=guide??axis
    const start=a.clone().addScaledVector(delta,inset[0]*factor)
    const end=b.clone().addScaledVector(delta,-inset[1]*factor)
    const line=centre(start,end,Math.max(0,l-d),1,floor+r,guide)
    for(let i=0;i<=divisions;i++){
      const u=i/divisions
      const w=wide-(wide-widths[0])*(1-u)**6-(wide-widths[1])*u**6
      path[i].copy(line[i]).addScaledVector(across,w)
      path[half+divisions-i].copy(line[i]).addScaledVector(across,-w)
    }
    for(const k of [0,1]){
      const at=k?0:divisions
      const origin=line[at]
      tangent.subVectors(origin,line[k?1:divisions-1])
      tangent.addScaledVector(across,-tangent.dot(across))
      if(tangent.lengthSq()<1e-12)tangent.copy(delta).multiplyScalar(k?-1:1)
      tangent.normalize()
      const width=widths[1-k]
      for(let j=1;j<turnSteps;j++){
        const angle=pi*j/turnSteps
        path[k*half+divisions+j].copy(origin)
          .addScaledVector(across,(k?-1:1)*width*Math.cos(angle))
          .addScaledVector(tangent,width*Math.sin(angle))
      }
    }
    return {path,r}
  }
}

function rubber(g:T.Group,p:Part){
  const band=strand(g,p.material==='red'?'scarlet':'rubber',2*half,12,true)
  const curve=elasticCurve()
  const knots=[0,1].map(()=>layer(g,b=>b.ball(.00294,[0,0,0],'brassRim',28)))
  drive(g,p,(part,groups)=>{
    const [a,b]=ribbonEnds(g,groups,part)
    const normals=part.ends!.map(e=>{
      if(!e?.local[2])return
      const target=groups.get(e.part+':'+e.body)
      if(!target)return
      const n=new T.Vector3(0,0,Math.sign(e.local[2])).applyQuaternion(target.quaternion)
      if(Math.abs(n.y)<.001)return n.setY(0).normalize().applyQuaternion(g.quaternion.clone().invert())
    })
    const [u,v]=normals
    const guide=u&&v&&u.dot(v)<-.999&&b.clone().sub(a).dot(u)>.006?u:undefined
    const {path,r}=curve(a,b,part,-g.position.y,guide)
    if(a.distanceTo(b)<part.length){
      const offset=new T.Vector3(),v=new T.Vector3()
      for(const end of part.ends!){
        const base=end&&groups.get(end.part+':base')
        const foot=base&&plinth(base)
        if(!foot || !base)continue
        const local=base.quaternion.clone().invert()
        offset.subVectors(g.position,base.position).applyQuaternion(local)
        const q=local.multiply(g.quaternion)
        const top=foot.pos[1]+foot.size[1]/2-offset.y+r
        if(top>Math.min(a.y,b.y))continue
        for(const x of path){
          if(x.y>=top)continue
          v.copy(x).applyQuaternion(q).add(offset)
          const gap=Math.max(0,Math.abs(v.x-foot.pos[0])-foot.size[0]/2-r,
            Math.abs(v.z-foot.pos[2])-foot.size[2]/2-r)
          x.y=Math.max(x.y,top-gap)
        }
      }
    }
    band(r,(point,f)=>point.copy(path[Math.round(f*2*half)]))
    knots.forEach((k,i)=>{k.visible=Boolean(part.ends?.[i]);k.position.copy(i?b:a)})
  })
}

export function playWish(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion!=='fixed') return
  const h=p.height
  if(p.kind==='band')rubber(g,p)
  if(p.kind==='bellows'){
    const pleats=layer(g,b=>accordion(b,p))
    pleats.position.y=h*.115
    drive(g,p,(part,groups)=>{
      const top=groups.get(part.id+':0')
      pleats.scale.y=top?Math.max(.22,(top.position.y-g.position.y-h*.1725)/(h*.77)):1
    })
  }
  if(p.kind==='candle')kindle(g,p)
  if(p.kind==='blower')playBlower(g,p)
  if(p.kind==='confetti')shower(g,p)
}
