import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, turn } from '../props/rig.ts'
import { add, railSections, skinFor, unit } from '../props/skin.ts'
import { Build, front } from './craft.ts'
import { age, drive, layer, ring, stock, tube } from './detail.ts'
import type { Surface } from './materials.ts'

// An unbroken strip from the same stations used to cook the collision mesh.
// A hard crease between strips keeps highlights sharp at the two rail edges.
export function strip(b:Build,a:V3[],d:V3[],m:Surface,closed=false){
  const n=a.length,positions:number[]=[],uv:number[]=[],triangles:number[]=[]
  for(let i=0;i<n;i++){
    positions.push(...a[i],...d[i])
    uv.push(i/(n-1),0,i/(n-1),1)
    if(i===n-1 && !closed)break
    const j=i*2,k=(i+1)%n*2
    triangles.push(j,j+1,k,k,j+1,k+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(triangles)
  geo.computeVertexNormals()
  b.add(geo,m)
}

function channel(b:Build,p:Part) {
  const {width:w,material:m}=p
  const path=railSections(p)
  const rows=skinFor(p).rows
  const face=(column:number)=>rows.map(r=>r[column])
  const wood=m==='red'?'scarlet':'maple',edge=m==='red'?'red':'walnut'
  const t=w*.074
  const rail=(column:number,across:number,up:number)=>path.map(({up:y,across:z},i)=>
    add(add(rows[i][column],z,across),y,up))
  // Glazed sides keep the entire roll visible, even against the back of a loop.
  const windows=p.kind==='loop'||p.kind==='spiral'
  strip(b,face(0),face(1),windows?'clear':edge)
  strip(b,face(1),face(2),wood)
  strip(b,face(2),face(3),windows?'clear':edge)
  const left=rail(1,-t,-t),right=rail(2,t,-t)
  const crownA=rail(0,-t,0),crownB=rail(3,t,0)
  strip(b,right,left,edge)
  if(windows) {
    strip(b,left,rail(1,-t,0),wood)
    strip(b,rail(2,t,0),right,wood)
    for(let i=0;i<path.length;i+=p.kind==='loop'?12:8){
      for(const side of [-1,1]){
        const [foot,crown]=side<0?[1,0]:[2,3]
        tube(b,[foot,crown].map(k=>add(rows[i][k],path[i].across,side*t*.55)),w*.016,'brass',7)
      }
    }
  } else {
    strip(b,left,crownA,wood)
    strip(b,crownB,right,wood)
  }
  strip(b,crownA,face(0),'brassRim')
  strip(b,face(3),crownB,'brassRim')
  // Narrow guide lines on the running surface also show the bank angle.
  for(const s of [-1,1]){
    const mark=(x:number)=>path.map(({point,up,across})=>add(add(point,across,s*w*x),up,.00068))
    strip(b,mark(s<0?.35:.32),mark(s<0?.32:.35),m==='red'?'parchment':'red')
  }
  for(const i of [0,path.length-1]){
    const cap=[rows[i][0],rows[i][1],rows[i][2],rows[i][3]]
    const back=[crownA[i],left[i],right[i],crownB[i]]
    strip(b,i?back:cap,i?cap:back,'brass')
  }
  if(p.kind==='spiral')for(let i=0;i<path.length-1;i+=22){
    const {point,across}=path[i]
    const below:V3=[point[0],point[1]-w*.148,point[2]]
    tube(b,[[0,below[1],0],add(below,across,w*.54),below],w*.061,'brass',10)
    b.cylinder(w*.332,w*.162,[0,below[1],0],'bronze')
  }
}

function dropTube(b:Build,p:Part){
  const {rows}=skinFor(p),l=p.length
  const inner=(k:number)=>rows.map(r=>r[k])
  const outer=(k:number)=>inner(k).map(q=>add(q,unit([q[0],0,q[2]]),Math.min(l*.045,.005)))
  strip(b,inner(0),inner(1),'clear',true)
  strip(b,outer(0),inner(0),'brass',true)
  strip(b,inner(1),outer(1),'brass',true)
  const trim=p.material==='steel'?'steel':'brass'
  ring(b,[0,p.height,0],l*.513,l*.019,trim,front)
  ring(b,[0,0,0],l*.538,l*.042,trim,front)
  for(const y of [.04,.96]){
    ring(b,[0,p.height*y,0],l*.521,l*.03,trim,front)
    b.cylinder(l*.027,p.height,[l*.499*(y>.5?1:-1),p.height*.5,0],trim)
  }
  for(let i=1;i<=9;i++)b.box([l*(i%5===0?.285:.114),l*.019,l*.038],[0,p.height*i/10,l*.51],i%5===0?'scarlet':'ivory',0)
}

export function drawTurns(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,height:h}=p
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'bank':case 'halfpipe':case 'funnel':
      for(const {points,indices,uv,coat} of skinFor(p).patches!){
        const geometry=new T.BufferGeometry()
        geometry.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3))
        geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
        geometry.setIndex(indices)
        geometry.computeVertexNormals()
        b.add(geometry,coat)
      }
      break
    case 'loop':case 'spiral':
      channel(b,p)
      stock(b,p,body,{skin:false,mast:'walnut',stanchion:'maple',plinth:'walnut'})
      if(p.kind==='loop'){
        // A radial scale down the back edge lets a builder read the point of departure.
        const arc=railSections(p)
        for(let i=64;i<208;i+=4){
          const {point,up,across}=arc[i]
          const at=add(add(point,up,-w*.057),across,-w*.538)
          b.at(at,turn((i-64)*Math.PI/72),()=>b.box([w*.048,w*(i%12?.123:.249),w*.026],[0,0,0],i%12?'brass':'scarlet',w*.007))
        }
      }
      break
    case 'tube':dropTube(b,p);break
    case 'stairs':
      stock(b,p,body,{stringer:'red'})
      for(const s of body.shapes) if(s.tag==='step') {
        b.box([s.size[0]*.15,.0012,w*.871],[s.pos[0]+s.size[0]*.425,s.size[1],0],'brass',0)
        b.screw([s.pos[0],s.size[1]*.5,w*.5],Math.min(w,s.size[0],s.size[1])*.107,front)
      }
      break
    case 'switchtrack':
      stock(b,p,body,{pin:'brass',cheek:'clear'})
      if(fixed) {
        b.screw([0,h,w*.602],w*.121,front)
        for(const x of [-.493,.493]) for(const z of [-.523,.523])
          b.box([l*.042,h*2,w*.082],[l*x,h,w*z],'brass',w*.03)
        b.box([w*.064,w*.244,.004],[l*.398,h-l*.089,w*.56],'scarlet')
      } else {
        b.at([0,0,0],body.shapes[0].rot,()=>{
          for(const x of [-.43,.43])b.box([l*.081,h*.118,w*.886],[l*x,0,0],x>0?'scarlet':'teal')
          b.box([l*.201,h*.082,.004],[l*.30,h*.028,w*.463],'brass')
        })
      }
      break
    case 'flap':
      stock(b,p,body,{pin:'steel',post:'walnut'})
      if(fixed){
        b.screw([0,h,w*.58],l*.075,front)
      }else {
        for(const a of [-1,1]) b.box([l*.088,h*.059,w*.843],[0,h*(-.45+a*.322),0],'brassRim')
        ring(b,[0,-h*.45,0],Math.min(h,w)*.209,w*.026,'ink',[0,.70710678,0,.70710678])
      }
      break
    case 'pegboard':
      stock(b,p,body,{clear:'clear',stud:'brass',edge:'maple'})
      for(const s of body.shapes)if(s.tag==='stud'){
        const [x,y]=s.pos
        b.at([x,y,w*.471],face,()=>b.cylinder(s.size[0]*.656,w*.06,[0,0,0],(x+y)*43%2>1?'scarlet':'teal'))
        b.screw([x,y,w*.503],s.size[0]*.33,front)
      }
      break
  }
}
export function playTurns(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion!=='fixed'||p.kind!=='switchtrack')return
  const w=p.width
  const pointer=layer(g,b=>{
    b.add(new T.ConeGeometry(w*.205,w*.57,3).rotateZ(-Math.PI/2).translate(w*.327,0,0),'scarlet')
    b.screw([0,0,w*.102],w*.118,front)
  })
  pointer.position.set(0,p.height,w*.64)
  drive(g,p,(part,_,take,t)=>{pointer.rotation.z=age(take,part,t)>=0?Math.PI:0})
}
