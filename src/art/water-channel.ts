import * as T from 'three/webgpu'
import type {Part, Take} from '../model.ts'
import { channel, ml, ride } from '../props/water-layout.ts'
import { jets } from './water-jet.ts'
import { layer } from './detail.ts'

const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

// Q = cross-section × speed. Use the same travel time as the gutter's
// transfer queue, including the entry point when fed part-way along.
export function filmDepth(width:number,speed:number,rate:number){
  return Math.min(width*.421,ml*rate/(speed*width*.83))
}

export function runningChannel(g:T.Group,p:Part){
  const n=48,m=12,w=p.width,travel=ride(p)
  const {long,y,pitch}=channel(p)
  const speed=long/travel
  const mesh=new T.PlaneGeometry(long,w,n,m).rotateX(-Math.PI/2)
  const sheet=layer(g,b=>b.add(mesh,'shallows'),true)
  sheet.position.y=y
  sheet.rotation.z=pitch
  const attr=mesh.getAttribute('position') as T.BufferAttribute
  attr.setUsage(T.DynamicDrawUsage)
  let cached:Take|undefined,exit=0
  const feeds:{rate:(t:number)=>number,start:number,delay:number,z:number,front:number}[]=[]
  return (take:Take|undefined,t:number,fill:number)=>{
    sheet.visible=false
    if(!take){cached=undefined;feeds.length=0;return}
    if(!fill)return
    if(cached!==take){
      cached=take
      feeds.length=0
      const routes=jets(take)
      exit=routes.get(p.id)?.start??0
      for(const {to,arm,offset,fall,rate,start:open} of routes.values()){
        if(to?.id!==p.id)continue
        const delay=Math.sqrt(2*fall/9.81),start=.5+arm/p.length
        const enter=open+delay
        const front=exit>enter && start<1?Math.min(travel,(exit-enter)/(1-start)):travel
        feeds.push({rate,start,delay,z:offset,front})
      }
    }
    for(let i=0;i<=n;i++){
      const u=i/n
      let flow=0,centre=0,reach=0
      for(const {rate,start,delay,z,front} of feeds){
        if(u<start)continue
        // Meet the recorded first release at the lower end. Subsequent
        // changes propagate along the measured transfer time.
        const lag=front+(travel-front)*clamp((t-exit)/(2*travel),0,1)
        const q=rate(t-delay-(u-start)*lag)
        flow+=q
        centre+=z*q
        reach+=(u-start)*long*q
      }
      const depth=filmDepth(w,speed,flow)
      if(flow){
        sheet.visible=true
        centre/=flow
        reach/=flow
      }
      const spread=clamp(.24+reach/w,.24,1)
      const width=w*.437*spread*Math.min(1,Math.sqrt(depth/(w*.055)))
      const offset=clamp(centre*(1-spread),width-w*.45,w*.45-width)
      const phase=(u-t/travel)*long/w
      for(let j=0;j<=m;j++){
        const s=2*j/m-1
        const crest=Math.sin(phase*14+s*3)*.06+Math.cos(phase*29-s*5)*.032
        const edge=Math.abs(s)**6
        const height=depth*(1+crest-edge*.94)
        attr.setXYZ(j*(n+1)+i,(u-.5)*long,w*.031+height,offset+s*width)
      }
    }
    if(!sheet.visible)return
    attr.needsUpdate=true
    mesh.computeVertexNormals()
  }
}
