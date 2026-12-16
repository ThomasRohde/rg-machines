import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { face, rotateX, sides, yaw } from '../props/rig.ts'
import { auger, canAxis, canCentre, canHead, canRadius, canTubes, channel, lip,
  port, ride, scrubHeight, spongeEdge, tankDepth, tankFloor } from '../props/water-layout.ts'
import { bowlRadius, corkEdge, plug, pool } from '../props/water-forms.ts'
import { basin, overflow, reservoir } from './water-pool.ts'
import { reading } from '../props/water-recording.ts'
import { river,tank,tap } from './water-fittings.ts'
import { Build } from './craft.ts'
import { surface } from './materials.ts'
import { millWater } from './water-wheel.ts'
import { siphon,siphonFlow } from './water-siphon.ts'
import { absorb,scourer } from './water-sponge.ts'
import { drain,grateEntry,sump } from './water-drain.ts'
import { wheel } from './water-mill.ts'
import { finishTurning } from './turning.ts'
import { filmDepth, runningChannel } from './water-channel.ts'
import { aperture, freeFall, jets, jetRadius } from './water-jet.ts'
import { drive, layer, panel, particles, ring, stock, tube } from './detail.ts'
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const enamel=(p:Part)=>p.material==='red'?'bunting':'porcelain'

function spiral(b:Build,p:Part,body:BodySpec){
  const m=p.material,w=p.width
  const {s,orient,hub}=auger(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{inlet:'bronze',sleeve:'clear'})
    b.at(hub,orient,()=>{
      for(const f of [-.47,-.417,.415,.47])ring(b,[0,s*f,0],w*.502,w*.039,m,face)
      for(const a of sides)b.cylinder(w*.017,s*.924,[w*.49*a,0,0],'bronze')
      b.cylinder(w*.493,w*.32,[0,s*.498,0],'bronze')
      b.cylinder(w*.371,w*.453,[0,s*.501,0],'teal')
    })
    return
  }
  b.at(zero,orient,()=>{
    b.cylinder(w*.163,s*1.11,zero,'bronze')
    const point=(u:number,v:number):V3=>{
      const a=-tau*3*u,r=w*(.149+v*.296)
      return [r*Math.sin(a),s*(u-.5),r*Math.cos(a)]
    }
    panel(b,m,point,116,2)
    panel(b,m,(u,v)=>point(u,1-v),116,2)
    tube(b,Array.from({length:104},(_,i)=>point(i/103,1)),w*.019,'brassRim',112)
    const cap=s*.56
    b.cylinder(w*.272,w*.169,[0,cap,0],'brass',20)
    b.box([w*.382,w*.171,w*.094],[w*.219,cap,0],'scarlet')
    b.screw([0,cap+w*.08,0],w*.149,undefined,'steel')
  })
}

function can(b:Build,p:Part,body:BodySpec){
  const h=p.height,w=p.width,m=enamel(p),[x]=canAxis(p),[cx,cy]=canCentre(p)
  const r=canRadius(p),size=canHead(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{shoe:'walnut',post:'brass',spindle:'steel'})
    for(const a of sides){
      b.screw([x,h,a*w*.67],w*.073,rotateX(a*pi*.5))
      for(const s of sides)b.screw([x+p.length*(s*.161-.056),h*.05,a*w*.614],w*.038)
    }
    return
  }
  const neck=cx-x
  const {grip,back,spout}=canTubes(p)
  b.at([neck,cy,0],undefined,()=>{
    b.turn([[0,-size*.5],[r*.941,-size*.5],[r,-size*.449],[r,size*.446],[r*.899,size*.498],
      [r*.418,size*.498],[r*.391,size*.463],[r*.847,size*.445],[r*.942,size*.391],
      [r*.945,-size*.402],[0,-size*.433]],m,52)
    for(const a of [-.42,-.364,.363,.449])ring(b,[0,size*a,0],r,r*.022,'brass',face)
    ring(b,[0,size*.491,0],r*.431,r*.036,'bronze',face)
    for(const a of sides){
      const z=a*r
      b.at([0,0,z],rotateX(pi*.5*a),()=>{
        b.cylinder(r*.372,r*.05,zero,'brass')
        b.cylinder(r*.298,r*.06,zero,m)
        for(let i=0;i<7;i++)b.at(zero,yaw(tau*i/7),()=>b.ball(r*.061,[0,r*.023,r*.181],'sailcloth',12))
        b.ball(r*.083,[0,r*.039,0],'sunflower')
      })
    }
  })
  tube(b,grip,r*.073,'brass')
  tube(b,grip.slice(1,4),r*.104,'walnut')
  tube(b,back,r*.081,m)
  tube(b,spout,w*.059,m)
  b.turn([[0,-w*.027],[w*.141,-w*.016],[w*.124,w*.047],[w*.061,w*.076],[0,w*.081]],'brass')
  ring(b,[0,-w*.016,0],w*.136,w*.011,'bronze',face)
  for(let i=0;i<8;i++)b.at(zero,yaw(tau*i/8),()=>b.ball(w*.009,[0,-w*.021,w*.079],'ink',10))
}

export function drawWater(b:Build,p:Part,body:BodySpec){
  switch(p.kind){
    case 'tank':return tank(b,p)
    case 'stopcock':return tap(b,p,body)
    case 'gutter':return river(b,p,body)
    case 'waterwheel':return wheel(b,p,body)
    case 'siphon':return siphon(b,p)
    case 'screw':return spiral(b,p,body)
    case 'wateringcan':return can(b,p,body)
    case 'cork':return finishTurning(b,plug(p))
    case 'sponge':return scourer(b,p)
    case 'drain':return drain(b,p,body)
  }
}

// Smooth compression against a wall avoids coincident vertices when a
// large part of the stream meets the wall in the same cross-section.
function conform(value:number,limit:number,k=Math.min(.003,limit*.22)){
  const over=Math.abs(value)+k-limit
  return over<=0?value:Math.sign(value)*(limit-k*k/(k+over))
}

/** Deflect a stream around a rising float. Work in outlet space with the
 * recorded cylinder axis. One direction across the whole ribbon keeps
 * adjacent points on the same side as the plug rolls under the spout. */
function barrier(p:Part,cork:Part,body:T.Group,x:number,z:number,step:number){
  const inv=new T.Quaternion().fromArray(yaw(-p.yaw))
  const centre=body.position.clone().sub(new T.Vector3(...p.pos)).applyQuaternion(inv)
  const up=new T.Vector3(0,1,0).applyQuaternion(body.quaternion).applyQuaternion(inv).normalize()
  if(up.y<0)up.negate()
  const r=cork.length*.5,h=cork.height*.5
  const dx=x-centre.x,dz=z-centre.z,dist=Math.hypot(dx,dz)
  // Choose a supporting plane along the rolled edge. Stopping every
  // point independently at its closest face can leave a triangle with
  // one vertex on the lid and the other two slicing through the bark.
  const sight=aperture(p)
  if(dist>Math.hypot(r,h)+sight*3)return
  const projected=(h-dx*up.x-dz*up.z)/Math.max(.0001,up.y)
  const side=new T.Vector3(dx,projected,dz).addScaledVector(up,-h)
  const width=Math.min(sight,r*.52)
  const blend=clamp(.5+(side.length()-r)/(2*width),0,1)
  const normal=side.normalize().multiplyScalar(blend).addScaledVector(up,1-blend)
  const reach=normal.length()
  if(!reach)return
  normal.normalize()
  const edge=corkEdge(cork)
  const surface=((h-edge)*(1-blend)+(r-edge)*blend)/reach+edge
  const direction=normal.clone()
  direction.y*=1-blend
  if(direction.lengthSq()<.05)direction.copy(normal)
  direction.multiplyScalar(1/normal.dot(direction))
  const descend=-up.dot(direction)
  return (q:T.Vector3,margin=0)=>{
    const a=q.x-centre.x,b=q.y-centre.y,c=q.z-centre.z
    const height=up.x*a+up.y*b+up.z*c
    const depth=surface+margin+.000065-(normal.x*a+normal.y*b+normal.z*c)
    if(depth<=-.002||height<-h-margin-.004)return
    // Allow a low inlet over the lip and include the first free row
    // above the contact. Leave the far side of the glass undisturbed.
    const influence=1-blend*clamp((height-h-margin-step)/(.004+step),0,1)
    if(influence<=0)return
    const k=clamp(.004-.12*b,.00011,.002)
    if(depth<=-k)return
    // Once under the bottom arris the stream can drop away again.
    const bottom=descend>0?(h+margin+height+step)/descend:Infinity
    const distance=influence*Math.max(0,Math.min(bottom,depth+k*k/(2*k+depth)))
    q.addScaledVector(direction,distance)
    if(!blend&&up.y>.05){
      // A jet hitting the end grain spreads across it.
      const spread=Math.min(Math.max(0,distance)*.28,r*.43)/Math.max(.001,sight)
      q.x+=spread*(q.x-x)
      q.z+=spread*(q.z-z)
      q.y-=spread*((q.x-x)*up.x+(q.z-z)*up.z)/((1+spread)*up.y)
    }
  }
}

// Sample a saved cause in the past at each point along a falling jet.
// The head and tail then remain in place on a direct seek into the pour.
function shower(g:T.Group,p:Part){
  const [x,y,z]=port(p)
  const wheel=p.kind==='waterwheel',gutter=p.kind==='gutter'
  const d=p.length,w=p.width
  const pad=p.kind==='sponge'
  const lipRows=wheel?12:gutter?6:pad?10:0
  const speed=gutter?channel(p).long/ride(p):0,lean=gutter?-channel(p).pitch:0
  const rows=38+lipRows,sides=24
  const mesh=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array((rows+1)*sides*3),3).setUsage(T.DynamicDrawUsage)
  const faces:number[]=[]
  for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides
    faces.push(a,b,a+sides,b,b+sides,a+sides)
  }
  const last=rows*sides
  for(let i=1;i<sides-1;i++)faces.push(0,i+1,i,last,last+i,last+i+1)
  mesh.setIndex(faces)
  mesh.setAttribute('position',position)
  const stream=layer(g,b=>b.add(mesh,'cascade'),true)
  stream.children[0].frustumCulled=false
  const drops=particles(g,new T.SphereGeometry(1,9,6),18,['foam'])
  drops.material=surface('cascade')
  drops.instanceColor=null
  const matrix=new T.Matrix4()
  const bore=aperture(p),point=new T.Vector3()
  return (take:Take|undefined,t:number,groups:Map<string,T.Group>)=>{
    drops.visible=stream.visible=false
    if(!take)return
    const route=jets(take).get(p.id)
    if(!route)return
    const {rate:flow,to:target}=route
    const drop=target?.kind==='waterwheel'?freeFall(route.fall,target,route.arm):route.fall
    if(!drop)return
    const seconds=Math.sqrt(2*drop/9.81)
    let fall=drop,limit=Infinity,wall=0
    const yaw=(target?.yaw??0)-p.yaw
    const sx=Math.sin(yaw),sz=Math.cos(yaw)
    if(target){
      const h=target.height
      const fill=reading(take,target.id,t)
      if(target.kind==='tank'){
        fall+=h-tankFloor(target)-tankDepth(target)*fill
      }
      if(target.kind==='stopcock'){
        fall+=h*(1-pool(fill).height)
      }
      if(target.kind==='gutter'){
        const {pitch,long}=channel(target)
        const height=target.width*.0295+filmDepth(target.width,long/ride(target),flow(t-seconds))
        fall=Math.max(.0005,drop-height/Math.cos(pitch))
        limit=target.width*.435
        wall=target.width*.565/Math.cos(pitch)
      }
    }
    const grate=target?.kind==='drain'?grateEntry(target,route.arm,route.offset,bore,reading(take,target.id,t),drop):null
    const impact=grate?rows-14:rows
    const obstacles=target?.kind==='tank'?take.machine.parts.flatMap(cork=>{
      const body=cork.kind==='cork'&&groups.get(cork.id+':0')
      if(!body)return []
      const turn=barrier(p,cork,body,x,z,fall/(rows-lipRows))
      return turn?[turn]:[]
    }):[]
    const setPoint=(index:number,px:number,py:number,pz:number)=>{
      point.set(px,py,pz)
      for(const avoid of obstacles)avoid(point)
      px=point.x
      py=point.y
      pz=point.z
      // The solver routes a column by its centre. Ease the finite stream
      // inside the receiving walls, including the first cross-section a
      // row above the contact. Preserve its width on the unconstrained side.
      if(target&&(wall||target.kind==='tank'||target.kind==='stopcock'||target.kind==='sponge')){
        const depth=y-py-drop
        const reach=wall||Math.max(.0005,fall/(rows-lipRows))
        const touch=wall?clamp(2*depth/wall+3,0,1):clamp((depth+reach)/Math.max(bore*1.65,reach*.5)+1,0,1)
        if(touch){
          const u=route.arm+(px-x)*sz-(pz-z)*sx,v=route.offset+(px-x)*sx+(pz-z)*sz
          let du=0,dv=0
          if(wall)dv=clamp(v,-limit,limit)-v
          else if(target.kind==='sponge'){
            // Wicking draws the jet onto the top. A flat contact patch
            // also keeps the closing triangles out of the rounded edge.
            const pad=spongeEdge(target)
            du=conform(u,target.length*.5-pad)-u
            dv=conform(v,target.width*.5-pad)-v
          }else if(target.kind==='tank'){
            const pad=lip(target)+.00013
            // A tilted cork can leave only a narrow channel at the glass.
            const gap=obstacles.length?.00032:undefined
            du=conform(u,target.length*.5-pad,gap)-u
            dv=conform(v,target.width*.5-pad,gap)-v
          }else{
            const r=Math.hypot(u,v)
            const radius=target.length*(bowlRadius(1-depth/target.height)-.002)
            const ratio=r>0?conform(r,radius)/r-1:0
            du=u*ratio
            dv=v*ratio
          }
          px+=touch*(du*sz+dv*sx)
          pz+=touch*(dv*sz-du*sx)
        }
      }
      position.setXYZ(index,px,py,pz)
    }
    let count=0
    // A round jet leaves a nozzle. At an open lip it starts as a wide
    // sheet, curls around the rim, then contracts on the way down.
    for(let i=0;i<=rows;i++){
      const u=clamp((i-lipRows)/(impact-lipRows),0,1)
      const dive=grate?Math.max(0,i-impact)/14:0
      const time=t-seconds*Math.sqrt(u)-(grate?Math.sqrt(2*grate.depth/9.81)*dive:0)
      const rate=flow(time)
      const r=jetRadius(bore,rate,u*fall)
      if(!r&&!grate){
        for(let j=0;j<sides;j++)setPoint(i*sides+j,x,y-u*fall,z)
        continue
      }
      if(r)count++
      let cx=x+.078*r*u*Math.sin(42*time),cy=y-(fall-(grate?.lift??0))*u
      const cz=z+.072*r*u*Math.cos(57*time)
      let thickness=r,span=r,tilt=0
      if(wheel){
        const scale=r/bore
        const reach=(1-u)**2
        span+=reach*scale*(w*.166-bore)
        thickness*=1-reach*.45
        cx+=reach*d*.038
        if(i<lipRows){
          const a=clamp((i-3)/9,0,1)*pi*.5
          const level=reading(take,p.id,time)
          const depth=d*(.049*level+.006*Math.min(1,rate/460))
          const edge=Math.max(0,1-i/3)
          tilt=pi*.5-a
          // Lay the sheet across the full sill before bending it past
          // the nose. Keep its lower face above the spun brass.
          cx=d*(.679-.108*edge+.035*Math.sin(a))
          cy=y+(d*.069+depth*.51+.00001)*Math.cos(a)
          thickness=thickness*Math.sin(a)**2+Math.min(thickness,depth*.47)*(1-Math.sin(a)**2)
        }
      }else if(pad){
        const edge=1-u
        const rise=scrubHeight(p)+spongeEdge(p)+.015*p.height-y
        const roll=Math.min(1,i/lipRows)*pi*.5
        const dx=d*.026+Math.max(0,r*1.14-d*.026)
        span+=(w*.217*r/bore-r)*edge**2
        thickness+=(Math.min(r,p.height*.055,dx*.761)-r)*edge**2
        tilt=pi*.5-roll
        cx+=edge**2*(dx*Math.sin(roll)-d*.026)
        cy+=rise*Math.cos(roll)
      }else if(gutter){
        // Follow the tangent at the end of the pitched bed and turn
        // down around the rolled edge. The outer wall of the ribbon
        // clears the underside even on a short, steep chute.
        const depth=filmDepth(w,speed,rate)
        const width=w*.431*Math.min(1,Math.sqrt(depth/(w*.055)))
        const lip=(1-u)**2
        const a=lean+(pi*.5-lean)*Math.min(1,i/lipRows)
        tilt=pi*.5-a
        const bend=(r*1.12+.0014)/(1-Math.sin(lean))
        const lift=w*.0295+.00007+depth*.505
        const reach=d*.5+lift*Math.sin(lean)+bend*(Math.sin(a)-Math.sin(lean))
        const high=lift*Math.cos(lean)+bend*(Math.cos(a)-Math.cos(lean))
        span+=(width-r)*lip
        thickness+=(Math.min(depth*.472,r)-r)*lip
        cx+=lip*(reach-x)
        cy+=lip*high
      }
      const dx=thickness*Math.cos(tilt),dy=thickness*Math.sin(tilt)
      for(let j=0;j<sides;j++){
        const a=tau*j/sides
        const local=1+(.058*Math.sin(a*3+time*53)+.068*Math.cos(time*61-u*6+a)+.036*Math.sin(a*5-time*97))*Math.min(1,.17+u*6)
        const across=local*Math.cos(a)
        const px=cx+dx*across,py=cy+dy*across,pz=cz+local*span*Math.sin(a)
        if(grate&&dive>0){
          const over=Math.min(1,dive*3.5),down=Math.max(0,(dive-2/7)*1.4)
          const shrink=r/bore
          const du=grate.u-route.arm+(across*sz-local*Math.sin(a)*sx)*grate.ru*shrink
          const dv=grate.v-route.offset+(across*sx+local*Math.sin(a)*sz)*grate.rv*shrink
          const cx=x+du*sz+dv*sx,cz=z+dv*sz-du*sx
          const height=py-grate.lift*(.96*over+.04*down)-grate.depth*down
          setPoint(i*sides+j,px+(cx-px)*over,height,pz+(cz-pz)*over)
        }else setPoint(i*sides+j,px,py,pz)
      }
    }
    stream.visible=count>0
    if(count){
      position.needsUpdate=true
      mesh.computeVertexNormals()
    }
    if(target?.kind==='waterwheel')return
    // Each drop leaves the impact at a different speed and falls back
    // under gravity. Sampling its birth preserves the last splash on stop.
    drops.count=0
    for(let i=0;i<18;i++){
      const period=.083+.041*Math.sin(i*17.82)**2
      const age=(t+i*.0797)%period
      const rate=flow(t-seconds-age)
      if(!rate)continue
      const cycle=Math.floor((t+i*.0797)/period)
      const a=i*2.39+cycle*1.38
      const kick=Math.min(.59,9.81*seconds*.43)*Math.min(1,Math.sqrt(rate/480))
      const rise=age*(kick*(.753+.34*Math.sin(13*a))-4.905*age)
      if(rise<=0)continue
      const spread=jetRadius(bore,rate,fall)+age*kick*(.29+.17*Math.cos(3*a))
      const size=Math.min(.00134,.00036+rate*.0000016)*(.65+.31*Math.cos(17*a))
      if((grate||target?.kind==='sponge')&&rise<size*1.24)continue
      const dx=Math.cos(a)*spread,dz=Math.sin(a)*spread
      if(target&&(rise<fall-drop||wall)){
        const u=route.arm+dx*sz-dz*sx,v=route.offset+dx*sx+dz*sz
        if(wall&&Math.abs(v)+size>limit)continue
        if(target.kind==='stopcock'&&Math.hypot(u,v)+size>pool(reading(take,target.id,t)).radius*target.length)continue
      }
      point.set(x+dx,y-fall+rise,z+dz)
      for(const avoid of obstacles)avoid(point,size*1.24)
      if(target?.kind==='tank'&&point.y<y-drop+size){
        const u=route.arm+(point.x-x)*sz-(point.z-z)*sx,v=route.offset+(point.x-x)*sx+(point.z-z)*sz
        if(Math.abs(u)+size>target.length*.5-lip(target)||Math.abs(v)+size>target.width*.5-lip(target))continue
      }
      drops.setMatrixAt(drops.count++,matrix.makeScale(size,size*1.24,size).setPosition(point))
    }
    drops.visible=drops.count>0
    if(drops.visible)drops.instanceMatrix.needsUpdate=true
  }
}

export function playWater(g:T.Group,p:Part,body:BodySpec){
  const can=p.kind==='wateringcan'
  const w=p.width
  if(body.motion!=='fixed'){
    if(can){
      const [x]=canAxis(p),[cx,cy]=canCentre(p)
      const line=layer(g,b=>b.cylinder(w*.027,canHead(p)*.643,[0,canHead(p)*.321,0],'current'))
      line.position.set(cx-x-w*.119,cy-canHead(p)*.32,w*.467)
      drive(g,p,(_,__,take,t)=>{
        const level=take?reading(take,p.id,t):p.tune!.fill*.01
        line.visible=level>.001
        line.scale.y=Math.max(.001,level)
      })
    }
    return
  }
  const mill=p.kind==='waterwheel'?millWater(g,p):undefined
  const spray=p.kind==='drain'?undefined:shower(g,p)
  const tank=p.kind==='tank'?reservoir(g,p):undefined
  const valve=p.kind==='stopcock'?basin(g,p):undefined
  const spill=overflow(g,p)
  const flowThrough=p.kind==='siphon'?siphonFlow(g,p):undefined
  const soak=p.kind==='sponge'?absorb(g,p):undefined
  const pan=p.kind==='drain'?sump(g,p):undefined
  const trough=p.kind==='gutter'?runningChannel(g,p):undefined
  const beads=p.kind==='screw'?
    particles(g,new T.SphereGeometry(1,10,6),10,['foam','current','water']):null
  const axis=p.kind==='screw'?auger(p):null
  const pos=new T.Vector3(),matrix=new T.Matrix4()
  const rotation=new T.Quaternion(),inverse=new T.Quaternion().fromArray(yaw(-p.yaw))
  drive(g,p,(part,groups,take,t)=>{
    spray?.(take,t,groups)
    const value=take?reading(take,p.id,t):(p.tune?.fill??0)*.01
    const flow=reading(take,p.id,t,1)
    tank?.(take,t,value)
    valve?.(t,value)
    spill(take,t)
    mill?.(part,take,t,value,flow)
    flowThrough?.(take,t)
    soak?.(take,t,value)
    pan?.(t,value)
    trough?.(take,t,value)
    if(!beads||!axis)return
    beads.visible=value>.0001||flow>0
    let phase=0
    if(axis){
      const shaft=groups.get(p.id+':0')
      if(shaft){
        rotation.multiplyQuaternions(inverse,shaft.quaternion)
        const sin=rotation.x*axis.axis[0]+rotation.y*axis.axis[1]
        phase=2*Math.atan2(sin,rotation.w)/tau
      }
    }
    beads.count=9
    for(let i=0;i<beads.count;i++){
      const u=(1+(phase+i%3+.022*(Math.floor(i/3)-1)+.247)/3)%1
      if(axis){
        const r=w*.314
        pos.set(axis.hub[0]+axis.axis[0]*(u-.5)*axis.s,
          axis.hub[1]+axis.axis[1]*(u-.5)*axis.s-r*.631,r)
      }
      const r=w*.111
      beads.setMatrixAt(i,matrix.makeScale(r,r*.85,r).setPosition(pos))
    }
    beads.instanceMatrix.needsUpdate=true
  })
}
