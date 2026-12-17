import * as T from 'three/webgpu'
import type {Part,Take} from '../model.ts'
import {cup,pool} from '../props/water-forms.ts'
import {channel,lip,tankDepth,tankFloor,tray} from '../props/water-layout.ts'
import {reading} from '../props/water-recording.ts'
import {surface} from './materials.ts'
import {layer,particles} from './detail.ts'
import {jets,trayArrival} from './water-jet.ts'

export function liquidMesh(g:T.Group,coat:'water'|'shallows'|'cascade',count:number,indices:number[]){
  const mesh=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  mesh.setAttribute('position',position)
  mesh.setIndex(indices)
  const group=layer(g,b=>b.add(mesh,coat),true)
  group.children[0].frustumCulled=false
  group.visible=false
  return {position,group,show:(visible:boolean)=>{
    group.visible=visible
    if(visible){
      position.needsUpdate=true
      mesh.computeVertexNormals()
    }
  }}
}

/** One closed volume with a fine upper surface, a matching underside
 * and split edge normals. Keep the topology identical whenever the
 * leading edge advances or a falling stream changes direction. */
export function sheet(g:T.Group,coat:'water'|'shallows',n:number,m:number){
  const faces:number[]=[],count=(n+1)*(m+1)
  const index=(i:number,j:number)=>i*(m+1)+j
  const rim:number[]=[]
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const a=index(i,j),b=index(i+1,j),c=a+1,d=b+1
    faces.push(a,c,b,c,d,b,a+count,b+count,c+count,c+count,b+count,d+count)
  }
  // A corner belongs to two different walls. Sharing a normal there
  // would bend the reflection across a right angle and can leave a
  // narrow end of a tipped pool with an undefined split normal.
  const side=(steps:number,id:(i:number)=>number)=>{
    for(let i=0;i<=steps;i++){
      const a=count*2+rim.length*2
      rim.push(id(i))
      if(i<steps)faces.push(a,a+1,a+2,a+1,a+3,a+2)
    }
  }
  side(m,j=>index(0,j))
  side(n,i=>index(i,m))
  side(m,j=>index(n,m-j))
  side(n,i=>index(n-i,0))
  const {position,group,show}=liquidMesh(g,coat,2*(count+rim.length),faces)
  return {
    group,
    set(i:number,j:number,x:number,low:number,high:number,z:number){
      const k=index(i,j)
      position.setXYZ(k,x,high,z)
      position.setXYZ(k+count,x,low,z)
    },
    finish(wet:boolean){
      if(wet)for(const [k,id] of rim.entries()){
        position.copyAt(count*2+k*2,position,id)
        position.copyAt(count*2+k*2+1,position,id+count)
      }
      show(wet)
    },
  }
}

export function reservoir(g:T.Group,p:Part){
  const dx=p.length*.5-lip(p)-.00012,dz=p.width*.5-lip(p)-.00012
  const n=Math.min(60,Math.max(20,Math.ceil(dx/.0025)))
  const m=Math.min(44,Math.max(16,Math.ceil(dz/.0025)))
  const {set,finish}=sheet(g,'water',n,m)
  const f=tankFloor(p),depth=tankDepth(p)
  return (take:Take|undefined,t:number,fill:number)=>{
    if(!fill)return finish(false)
    const rise=depth*fill,scale=Math.min(.0019,.016*p.height,rise*.23)
    const movement=reading(take,p.id,t,1)
    const incoming=take?Array.from(jets(take).values()).filter(r=>r.to?.id===p.id)
      .map(r=>({x:r.arm,z:r.offset,power:Math.min(1,r.rate(t-Math.sqrt(2*r.fall/9.81))/460)})):[]
    const bottom=f+Math.min(.000087,rise*.15)
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      const x=dx*(i*2/n-1),z=dz*(j*2/m-1)
      const edge=Math.min(dx-Math.abs(x),dz-Math.abs(z))
      let crest=.38*Math.exp(-edge*440)
      if(movement>0)crest+=Math.min(movement/740,1)*.112*Math.sin(77*x+12*t)*Math.sin(113*z-9*t)
      for(const src of incoming){
        const r=Math.hypot(x-src.x,z-src.z)
        crest+=src.power*(.94*Math.sin(194*r-37*t)*Math.exp(-r*22)-.89*Math.exp(-r*r*6800))
      }
      set(i,j,x,bottom,Math.max(bottom+rise*.04,f+rise+scale*crest),z)
    }
    finish(true)
  }
}

export function basin(g:T.Group,p:Part){
  const n=72,layers=10
  const faces:number[]=[]
  const rim=cup.length-1,rows=rim+layers
  for(let i=0;i<rows-1;i++)for(let j=0;j<n;j++){
    const a=i*n+j,b=i*n+(j+1)%n
    faces.push(a,b,a+n,b,b+n,a+n)
  }
  const bedCentre=n*rows,centre=bedCentre+1,last=(rows-1)*n
  for(let j=0;j<n;j++){
    const next=(j+1)%n
    faces.push(bedCentre,next,j,last+j,last+next,centre)
  }
  const {position,show}=liquidMesh(g,'water',centre+1,faces)
  return (t:number,fill:number)=>{
    if(!fill)return show(false)
    const {radius,height}=pool(fill),d=p.length,h=p.height
    const level=height*h,bed=cup[0][1]*h
    const margin=Math.min(.00018,d*.0019),R=radius*d-margin
    if(level<=bed)return show(false)
    position.setXYZ(bedCentre,0,bed,0)
    position.setXYZ(centre,0,level,0)
    // Keep every submerged bend in the spun profile. Distribute unused
    // rings along the wetted wall so that even a shallow pool has no
    // folded faces where the wall meets the surface.
    const wall=cup.filter(([,y],i)=>i<rim&&(!i||y<height-1e-5))
    wall.push([radius,height])
    while(wall.length<=rim){
      let longest=0,at=0
      for(let i=1;i<wall.length;i++){
        const span=wall[i][1]-wall[i-1][1]
        if(span>longest){longest=span;at=i}
      }
      const [a,y]=wall[at-1],[b,z]=wall[at]
      wall.splice(at,0,[(a+b)/2,(y+z)/2])
    }
    for(let i=0;i<rows;i++){
      const u=Math.max(0,i-rim)/layers
      const r=i<rim?wall[i][0]*d-margin:R*(1-u)
      const y=i<rim?wall[i][1]*h:level
      for(let j=0;j<n;j++){
        const a=2*Math.PI*j/n
        const rise=Math.min(.0009,(level-bed)*.13)*u*(1-u)*(1+Math.cos(3*a+17*t-r*335))
        position.setXYZ(n*i+j,r*Math.cos(a),y+rise,-r*Math.sin(a))
      }
    }
    show(true)
  }
}

// A raised meniscus folds over the rim before separating into drops.
// Keep the occupied arc local to the feed on a pitched gutter.
function brim(g:T.Group,p:Part){
  const drain=p.kind==='drain'
  const n=32,m=16,channels=p.kind==='stopcock'?5:drain?3:1
  const indices:number[]=[]
  for(let k=0;k<channels;k++)for(let i=0;i<m;i++)for(let j=0;j<n;j++){
    const a=(k*(m+1)+i)*n+j,b=a-j+(j+1)%n
    indices.push(a,b,a+n,b,b+n,a+n)
  }
  const {position,show}=liquidMesh(g,'water',(m+1)*n*channels,indices)
  const {length:d,width:w,height:h}=p
  const mill=p.kind==='waterwheel'
  const slope=channel(p),tap=p.kind==='stopcock',trough=p.kind==='gutter'
  return (rate:number,t:number,arm?:number,offset?:number)=>{
    if(!rate)return show(false)
    const volume=Math.min(1,Math.sqrt(rate/680))
    const r=Math.min(.0022,(tap?d:trough?w:h)*.031)*volume
    const width=(drain?.017*d:tap?.12*d:trough?.201*w:.134*d)*(.35+.65*volume)
    const sign=(offset??0)<0?-1:1
    for(let k=0;k<channels;k++)for(let i=0;i<=m;i++){
      const u=i/m,angle=Math.PI*u
      const drop=Math.max(0,u-.648)**2
      const c=Math.cos(angle),s=Math.sin(angle)
      const reach=tap?d*.495:mill?w*.556:w*.5
      const edge=drain?.091*w:tap?.056*d:mill?.11*w:trough?.142*w:lip(p)*1.32
      const height=drain?h*.005:tap?h*.015:mill?.012*d:trough?w*.105:h-tankFloor(p)-tankDepth(p)
      for(let j=0;j<n;j++){
        const a=j*2*Math.PI/n
        const across=Math.cos(a),phase=t*17+k*2.39
        const local=Math.min(1,u*8)*(1-u**9)*(.78+.18*Math.cos(4*a+phase*1.41-u*6))
        const size=r*local
        const spread=width*across*(.864+.128*Math.cos(phase-u*5.73))*(1-u**8*.14)
        const side=reach-edge*c-size*c*Math.sin(a)
        // Thin out into uneven fingers. Opposite sides meet along the
        // same moving edge, without a sharp point in the middle.
        const fingers=.67+.17*Math.sin(6*across+phase)+.27*Math.cos(9*across-phase*.73)
        let y=height*Math.min(0,(u-(drain?.127:.28))*4.7)+r*1.2*s+size*Math.sin(a)*s-drop*fingers*(.056+.114*volume)
        let x:number,z:number
        if(tap){
          const bearing=2*Math.PI*k/channels+.283+spread/reach
          x=side*Math.cos(bearing)
          if(drain&&y<0)y=Math.max(y,-(h+Math.max(0,p.pos[1]))*.995)
          y+=h
          z=side*Math.sin(bearing)
        }else if(mill){
          x=d*millSpill(arm)+spread
          y+=h+d*millWall
          z=sign*side
        }else if(trough){
          const at=clampFeed((arm??0)+.162*w+spread,d)
          const high=slope.wall+w*.064
          x=at-high*Math.sin(slope.pitch)
          y+=slope.y+at*Math.tan(slope.pitch)+high*Math.cos(slope.pitch)
          z=sign*side
        }else{
          x=d*(drain?.081*(k+.5):.177)+spread
          y+=h
          z=side
        }
        // Keep the outside of each ring facing away from the liquid.
        const index=(mill||trough)&&sign<0||tap?(n-j)%n:j
        position.setXYZ((k*(m+1)+i)*n+index,x,y,z)
      }
    }
    show(true)
  }
}
// Spill from the low rail on the feed side, clear of the bearing stand.
const millWall=tray.floor+tray.base+.058
const millSpill=(arm=0)=>arm<0?-.248:.248
const clampFeed=(x:number,d:number)=>Math.max(-d*.49,Math.min(d*.49,x))

/** Trace the spill from the wet lip, then let each droplet finish its
 * flight even if the flow stops while it is in the air. */
export function overflow(g:T.Group,p:Part){
  const n=48,d=p.length,w=p.width,h=p.height
  const mill=p.kind==='waterwheel'
  const crest=['tank','stopcock','gutter','waterwheel','drain'].includes(p.kind)?brim(g,p):undefined
  const drops=particles(g,new T.SphereGeometry(1,12,8),n,['foam'])
  drops.material=surface('cascade')
  drops.instanceColor=null
  const matrix=new T.Matrix4()
  const {pitch,y,wall}=channel(p)
  return (take:Take|undefined,t:number)=>{
    drops.visible=false
    if(!take){crest?.(0,t);return}
    drops.count=0
    const startAt=mill?trayArrival(take,p):0
    const inlets=mill||p.kind==='gutter'?Array.from(jets(take).values()).filter(r=>r.to?.id===p.id):[]
    crest?.(t<startAt?0:reading(take,p.id,t,2),t,inlets[0]?.arm,inlets[0]?.offset)
    for(let i=0;i<n;i++){
      const period=.188+.086*Math.sin(i*12.67)**2
      const age=(t+i*.04367)%period
      const start=t-age,q=reading(take,p.id,start,2)
      if(start<startAt||!q||q<(i%12)*8)continue
      const a=i*2.39+Math.floor((t+i*.04367)/period)*1.13
      const u=Math.sin(a)
      const r=Math.min(.0022,.00052+q*.0000023)*(.87+.25*Math.sin(a*7))
      const reach=r+age*(.068+.147*Math.cos(2.07*a)**2)
      let x:number,top:number,z:number
      if(mill){
        const feed=inlets[0]
        x=d*(millSpill(feed?.arm)+u*.121)
        top=h+d*millWall
        z=(w*.581+reach)*(feed?.offset<0?-1:1)
      }else if(p.kind==='gutter'){
        const feed=inlets[i%inlets.length]
        if(!feed)continue
        const at=clampFeed(feed.arm+.162*(1+u)*w,d)
        const height=wall+.064*w
        x=at-height*Math.sin(pitch)
        top=y+at*Math.tan(pitch)+height*Math.cos(pitch)
        z=(w*.507+reach)*(feed.offset<0?-1:1)
      }else if(p.kind==='stopcock'){
        const radius=d*.533+reach,bearing=2*Math.PI*i/5+.283+.186*u
        x=radius*Math.cos(bearing)
        top=h
        z=radius*Math.sin(bearing)
      }else{
        x=d*(p.kind==='drain'?.081*(i%3+.5)+u*.013:.177+u*.121)
        top=h
        z=w*.5+reach+(p.kind==='tank'?lip(p):0)
      }
      const v=top+age*(.096+.045*Math.sin(5*a)-4.905*age)
      const long=Math.min(3,1+age*12)*r
      if(v<long)continue
      drops.setMatrixAt(drops.count++,matrix.makeScale(r,long,r).setPosition(x,v,z))
    }
    drops.visible=drops.count>0
    if(drops.visible)drops.instanceMatrix.needsUpdate=true
  }
}
