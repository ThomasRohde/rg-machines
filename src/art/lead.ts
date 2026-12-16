import * as T from 'three/webgpu'
import type { Part } from '../model.ts'
import { dressLeads,leadSteps,plugPitch,plugRadius,type LeadRoute } from '../props/lead.ts'
import { powerAt } from '../props/power-recording.ts'
import { drive,layer,strand } from './detail.ts'

const up=new T.Vector3(0,1,0)

/** A right-angle stackable banana plug. Both ends have a real 4 mm
 * shank, a matching socket on the back and an insulated cable gland. */
export function jumper(g:T.Group,p:Part){
  const coat=p.material==='red'?'scarlet':'rubber'
  const r=p.width*.5,n=leadSteps(p)
  const path=strand(g,coat,n,14)
  const clips=[0,1].map(()=>layer(g,b=>{
    b.at([0,-plugPitch*.5,0],undefined,()=>{
      b.turn([[0,-.00464],[.0014,-.00464],[.0018,-.00432],[.00192,-.00385],
        [.001985,-.0024],[.00191,-.00059],[.00191,0],[.0031,0],[.00336,.00016],
        [.00336,.00082]],'brassRim',36)
      b.turn([[.00336,.00082],[.00469,.00082],[.00512,.00107],[plugRadius,.00166],
        [plugRadius,.01082],[.00525,.01136],[.00486,.01181],[.00312,.01181]],coat,40)
      b.turn([[.00312,.01181],[.00312,.01231],[.00283,plugPitch],[.00243,plugPitch],
        [.00212,.0123],[.00212,plugPitch-.0052],[0,plugPitch-.0052]],'brass',40)
    })
  }))
  const boot=Math.min(.015,p.length*.44)
  const glands=clips.map(()=>strand(g,coat,24,16))
  g.traverse(node=>{if(node instanceof T.Mesh)node.userData.rigid=true})
  const spark=layer(g,b=>b.ball(r*1.46,[0,0,0],'flame',24),true)
  const line=Array.from({length:n+1},()=>new T.Vector3())
  const inverse=new T.Quaternion(),axis=new T.Vector3()
  function along(v:T.Vector3,u:number){
    const t=Math.max(0,Math.min(n,u*n)),a=Math.min(n-1,Math.floor(t))
    v.lerpVectors(line[a],line[a+1],t-a)
  }
  let previous:LeadRoute|undefined
  drive(g,p,(part,_,take,t)=>{
    const route:LeadRoute=g.userData.lead??dressLeads([part]).get(part.id)!
    if(route!==previous){
      previous=route
      inverse.copy(g.quaternion).invert()
      line.forEach((v,i)=>v.fromArray(route.points[i]).sub(g.position).applyQuaternion(inverse))
      path(r,along)
      clips.forEach((clip,i)=>{
        clip.position.copy(line[i?n:0])
        if(route.pinned[i])clip.quaternion.identity()
        else{
          axis.subVectors(line[i?n-1:1],clip.position)
          axis.set(-axis.z,0,axis.x).normalize()
          clip.quaternion.setFromUnitVectors(up,axis)
        }
        // The soft relief follows the curve itself, including on tight bends.
        glands[i](u=>{
          const sleeve=(1-u)*Math.min(.0019,.0051-r)
          return r-.00006+sleeve*(1-.18*Math.cos(8*Math.PI*u))
        },(v,u)=>{
          const k=(.0028+u*(boot-.0028))/p.length
          along(v,i?1-k:k)
        })
      })
    }
    const current=powerAt(take,part.id,t,1)
    spark.visible=!!current&&route.pinned.every(Boolean)
    if(spark.visible){
      const margin=boot/part.length
      const u=margin+((t*1.23)%1)*(1-2*margin)
      along(spark.position,current>0?u:1-u)
    }
  })
}
