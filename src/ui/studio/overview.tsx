import { useEffect, useRef } from 'react'
import { Camera, Focus, Frame, LocateFixed } from 'lucide-react'
import * as T from 'three/webgpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { dressThumbnail } from '../../art/studio'
import { blocked, obstacles } from '../../cinema/visibility'
import { takeAt } from '../../direction/time'
import { bounds } from '../../documents/placement'
import { playbackPoses } from '../../documents/recording'
import type { V3 } from '../../model'
import { Sculpture } from '../../viewport/sculpture'
import { framing } from '../../viewport/views'
import { IconButton, type Props } from '../common'
import { editablePose, fmt, shotAt } from './desk'

type Handle='eye'|'target'
type Drag={
  kind:Handle; plane:T.Plane; offset:T.Vector3; value:V3; time:number; revision:number
}
const vec=(v:V3)=>new T.Vector3(...v)
const point=(p:T.Vector3):V3=>[p.x,p.y,p.z]
const ink={eye:'#166d58',target:'#a35219',risk:'#c82719'}

/** A second, lightly lit view of the same sampled machinery. A separate
 * scene keeps rig overlays out of both the audience image and exports. */
export function Overview({s}:Props){
  const host=useRef<HTMLDivElement>(null)
  const film=useRef<HTMLCanvasElement>(null)
  const overlay=useRef<HTMLCanvasElement>(null)
  const eye=useRef<HTMLButtonElement>(null)
  const target=useRef<HTMLButtonElement>(null)
  const readout=useRef<HTMLSpanElement>(null)
  const actions=useRef<{fit:(span:boolean)=>void}>(undefined)
  const take=s.take!
  useEffect(()=>{
    const box=host.current!,canvas=film.current!,marks=overlay.current!,info=readout.current!
    const ctx=marks.getContext('2d')!
    const handles={eye:eye.current!,target:target.current!}
    const st=s.studio
    const model=new Sculpture()
    const scene=new T.Scene()
    const renderer=new T.WebGPURenderer({canvas,alpha:true,antialias:true,forceWebGL:s.stage?.backend==='WebGL 2'})
    const camera=new T.PerspectiveCamera(36,1,.0005,180)
    const control=new OrbitControls(camera,canvas)
    control.minDistance=.01;control.maxDistance=120
    control.maxPolarAngle=Math.PI*.499
    control.zoomToCursor=true
    const surface=take.machine.space==='room'?12:3
    const grid=new T.GridHelper(surface,60,0x806344,0x876f53)
    grid.material.transparent=true;grid.material.opacity=.23;grid.material.depthWrite=false
    scene.add(model.root,grid)
    const solids=obstacles(take)
    const poses=playbackPoses(take)
    let disposeLight:(()=>void)|undefined
    let disposed=false,ready=false,dirty=true,ticket=0,previous=-1
    let width=1,height=1,revision=-1,findings=st.findings
    let drag:Drag|undefined
    function fit(crop=false){
      if(!st.enabled)return
      const pose=st.pose(s.clock.time())
      const shape=crop?new T.Box3().setFromPoints([vec(pose.eye),vec(pose.target)]):bounds(take.machine.parts)
      if(!crop)for(const shot of st.plan.shots)for(const p of shot.frames)shape.expandByPoint(vec(p.eye)).expandByPoint(vec(p.target))
      const view=framing(shape,camera.aspect,[-.62,.75,1.15],36,crop?1.44:1.16)
      camera.position.fromArray(view.eye)
      control.target.fromArray(view.target)
      control.update();dirty=true
    }
    actions.current={fit}
    function resize(){
      width=Math.max(1,box.clientWidth);height=Math.max(1,box.clientHeight)
      camera.aspect=width/height
      camera.updateProjectionMatrix()
      const dpr=Math.min(window.devicePixelRatio,1.5)
      marks.width=Math.ceil(width*dpr);marks.height=Math.ceil(height*dpr)
      ctx.setTransform(dpr,0,0,dpr,0,0)
      if(ready){renderer.setPixelRatio(dpr);renderer.setSize(width,height,false)}
      dirty=true
    }
    const observer=new ResizeObserver(resize)
    observer.observe(box)
    function project(p:T.Vector3):[number,number]{
      const v=p.clone().project(camera)
      return [(v.x+1)*width/2,(1-v.y)*height/2]
    }
    function draw(time:number){
      const d=st.current
      const at=takeAt(d.timing,time)
      const active=shotAt(d,time)
      const fixed=d.setups[active].locked||st.previewing
      model.sample(poses,at)
      renderer.render(scene,camera)
      ctx.clearRect(0,0,width,height)
      ctx.lineJoin='round'
      const pose=editablePose(s,time)
      if(drag)pose[drag.kind]=drag.value
      const warning=st.findings.find(f=>f.severity==='warning'&&time>=f.t&&time<=f.end)
      const inside=pose.eye[1]<.002||blocked(solids,pose.eye,pose.eye)
      const body=vec(pose.eye)
      const aim=vec(pose.target)
      const facing=aim.clone().sub(body)
      const distance=facing.length()
      facing.normalize()
      const side=facing.clone().cross(new T.Vector3(0,1,0)).normalize()
      const top=side.clone().cross(facing)
      const extent=Math.max(distance*.5,Math.min(distance,pose.focus))
      const centre=body.clone().addScaledVector(facing,extent)
      const dy=Math.tan(pose.fov*Math.PI/360)*extent
      const corners=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([x,y])=>
        centre.clone().addScaledVector(side,x*dy*16/9).addScaledVector(top,y*dy))
      function stroke(path:T.Vector3[],color:string,weight:number,fill=false){
        ctx.beginPath()
        for(const [i,p] of path.entries())i?ctx.lineTo(...project(p)):ctx.moveTo(...project(p))
        if(fill){ctx.fillStyle=color+'16';ctx.fill()}
        ctx.strokeStyle='#fffcf2c2';ctx.lineWidth=weight+1.6;ctx.stroke()
        ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke()
      }
      for(const [i,shot] of st.plan.shots.entries()){
        const focus=i===active
        ctx.globalAlpha=focus?1:.42
        const k=Math.max(1,Math.floor(shot.frames.length/500))
        const points=shot.frames.filter((_,j)=>!(j%k)||j===shot.frames.length-1)
        stroke(points.map(p=>vec(p.eye)),ink.eye,focus?2.3:1.2)
        ctx.setLineDash([4,3])
        stroke(points.map(p=>vec(p.target)),ink.target,focus?1.8:1)
        ctx.setLineDash([])
        for(const key of d.setups[i].keys){
          for(const kind of ['eye','target'] as const){
            if(!key[kind])continue
            ctx.fillStyle=ink[kind];ctx.strokeStyle='#fff9ea';ctx.lineWidth=1.6
            ctx.beginPath();ctx.arc(...project(vec(key[kind])),4.5,0,Math.PI*2);ctx.fill();ctx.stroke()
          }
        }
      }
      ctx.globalAlpha=1
      const color=inside||warning?ink.risk:ink.eye
      stroke([...corners,corners[0]],color,1.25,true)
      for(const p of corners)stroke([body,p],color,.75)
      ctx.setLineDash([4,2]);stroke([body,aim],ink.target,1);ctx.setLineDash([])
      for(const kind of ['eye','target'] as const){
        const h=handles[kind]
        const [x,y]=project(vec(pose[kind]))
        h.style.transform='translate('+fmt(x-14)+'px,'+fmt(y-14)+'px)'
        h.disabled=fixed
      }
      info.dataset.risk=String(inside||!!warning)
      info.textContent=drag?drag.value.map(n=>Math.round(n*1000)).join(' · ')+' mm':
        inside?'Camera intersects the set':warning?warning.message:fixed?'View only':'Drag the camera or target to set a key'
    }
    function update(){
      if(disposed||!ready||!st.open||!st.enabled)return
      const now=s.clock.time()
      if(drag&&(drag.revision!==st.revision||drag.time!==now))drag=undefined
      if(!s.busy&&(dirty||findings!==st.findings||st.revision!==revision||Math.abs(now-previous)>.00001)){
        draw(now)
        previous=now;revision=st.revision;findings=st.findings;dirty=false
      }
      ticket=requestAnimationFrame(update)
    }
    control.addEventListener('change',()=>{dirty=true})
    function intersect(e:PointerEvent,plane:T.Plane) {
      const area=canvas.getBoundingClientRect()
      const pixel=new T.Vector2((e.clientX-area.left)*2/width-1,1-(e.clientY-area.top)*2/height)
      const ray=new T.Raycaster()
      ray.setFromCamera(pixel,camera)
      return ray.ray.intersectPlane(plane,new T.Vector3())
    }
    const controller=new AbortController()
    const options={signal:controller.signal}
    for(const kind of ['eye','target'] as const){
      const h=handles[kind]
      h.addEventListener('pointerdown',e=>{
        if(e.button!==0||s.busy||!ready||st.previewing||drag)return
        if(s.clock.playing)s.stop()
        const time=s.clock.time()
        const value=editablePose(s,time)[kind]
        const plane=new T.Plane()
        plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(plane.normal),vec(value))
        const hit=intersect(e,plane)
        if(!hit)return
        drag={kind,plane,offset:vec(value).sub(hit),value,time,revision:st.revision}
        h.setPointerCapture(e.pointerId)
      },options)
      h.addEventListener('pointermove',e=>{
        if(!drag||!h.hasPointerCapture(e.pointerId))return
        const hit=intersect(e,drag.plane)
        if(!hit)return
        const p=hit.add(drag.offset)
        if(kind==='eye')p.y=Math.max(.002,p.y)
        drag.value=point(p)
        dirty=true
      },options)
      h.addEventListener('pointerup',e=>{
        if(!drag||!h.hasPointerCapture(e.pointerId))return
        const {value,time,revision}=drag
        drag=undefined;dirty=true
        if(st.revision===revision&&s.clock.time()===time)st.apply({op:'key',at:time,key:{[kind]:value}})
      },options)
      h.addEventListener('lostpointercapture',()=>{drag=undefined;dirty=true},options)
      h.addEventListener('keydown',e=>{
        if(!e.key.startsWith('Arrow'))return
        e.preventDefault();e.stopPropagation()
        if(s.clock.playing)s.stop()
        const time=s.clock.time(),value=editablePose(s,time)[kind]
        const next=vec(value),step=(e.shiftKey?.01:.001)
        if(e.key==='ArrowLeft')next.x-=step
        if(e.key==='ArrowRight')next.x+=step
        if(e.key==='ArrowUp')next.y+=step
        if(e.key==='ArrowDown')next.y-=step
        st.apply({op:'key',at:time,key:{[kind]:point(next)}})
      },options)
    }
    void renderer.init().then(()=>{
      if(disposed){renderer.dispose();return}
      disposeLight=dressThumbnail(scene,renderer)
      model.update(take.machine.parts,[])
      ready=true;resize();fit();update()
    }).catch(error=>{if(!disposed)s.warn(error)})
    return ()=>{
      actions.current=undefined
      controller.abort();disposed=true
      observer.disconnect()
      cancelAnimationFrame(ticket)
      control.dispose()
      model.dispose();grid.dispose();disposeLight?.()
      if(ready)renderer.dispose()
    }
  },[s,take])
  return <section className="ds-overview" aria-label="3D camera overview">
    <div ref={host} className="ds-overview-stage">
      <canvas ref={film} aria-label="Navigate 3D overview"/>
      <canvas ref={overlay} aria-hidden="true"/>
      <button className="ds-handle ds-eye" title="Drag camera position" aria-label="Move camera" ref={eye}><Camera size={16}/></button>
      <button className="ds-handle ds-target" title="Drag look-at target" aria-label="Move target" ref={target}><Focus size={17}/></button>
    </div>
    <div className="ds-overview-caption">
      <span ref={readout}>Preparing view…</span>
      <IconButton label="Frame current camera" size={17} icon={LocateFixed} onClick={()=>actions.current?.fit(true)}/>
      <IconButton label="Fit camera path" size={17} icon={Frame} onClick={()=>actions.current?.fit(false)}/>
    </div>
  </section>
}
