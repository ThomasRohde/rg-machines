import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig.ts'
import { auger, canAxis, canCentre, canHead, canRadius, canTubes, channel, lip,
  port, ride, suction, tankDepth, tankFloor, vanes } from '../props/water-layout.ts'
import { bowlRadius, pool } from '../props/water-forms.ts'
import { basin, overflow, reservoir } from './water-pool.ts'
import { reading } from '../props/water-recording.ts'
import { river,tank,tap } from './water-fittings.ts'
import { Build } from './craft.ts'
import { surface } from './materials.ts'
import { millWater } from './water-wheel.ts'
import { bed } from './wheel-flow.ts'
import { filmDepth, runningChannel } from './water-channel.ts'
import { aperture, freeFall, jets, jetRadius } from './water-jet.ts'
import { drive, layer, panel, particles, ring, solid, stock, tube } from './detail.ts'
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const enamel=(p:Part)=>p.material==='red'?'bunting':'porcelain'

function wheel(b:Build,p:Part,body:BodySpec){
  const d=p.length,w=p.width,h=p.height,m=p.material
  if(body.motion==='fixed'){
    stock(b,p,body,{shoe:'walnut',post:'maple',brace:'bronze',pin:'steel',sump:'spunGold',lowwall:'bronze',spout:false})
    // The solid collision envelope encloses a brass spillway. Keep the
    // sill flush with the tray so even a shallow film can run over it.
    const floor=h+d*bed
    b.box([d*.096,d*.067,w*.44],[d*.63,floor-d*.0335,0],'brass')
    b.box([d*.013,d*.058,w*1.07],[-d*.48,floor+d*.029,0],'bronze')
    for(const s of sides){
      b.box([d*.096,d*.022,w*.039],[d*.63,floor+d*.011,s*w*.2],'brass')
      b.box([d*.013,d*.058,w*.318],[d*.658,floor+d*.029,s*w*.376],'bronze')
    }
    for(const s of sides){
      const z=w*s*.763
      for(const a of sides)b.screw([d*.171*a,h*.048,z],d*.024)
      b.box([d*.127,d*.086,w*.18],[0,h,z],'bronze')
      b.screw([0,h,w*.874*s],d*.039,rotateX(pi*.5*s),'brass')
    }
    return
  }
  for(const s of body.shapes)solid(b,s,s.tag==='hub'?'brass':s.tag==='bucket'?m:'walnut',.126)
  for(const s of sides){
    const z=s*w*.532
    ring(b,[0,0,z],d*.339,d*.023,m,undefined,64)
    ring(b,[0,0,z+s*d*.019],d*.329,d*.006,'brass')
    b.at([0,0,s*w*.616],face,()=>b.cylinder(d*.084,w*.122,zero,'bronze'))
    for(let i=0;i<vanes;i++)b.at(zero,turn(tau*i/vanes),()=>{
      b.screw([d*.341,0,z+d*.022*s],d*.016,rotateX(pi*.5*s))
      b.box([d*.022,d*.04,w*.041],[d*.477,0,s*w*.448],'bronze')
    })
  }
  for(let i=0;i<vanes;i++)b.at(zero,turn(tau*i/vanes),()=>{
    b.box([d*.031,d*.04,w*1.04],[d*.481,0,0],i===0?'scarlet':'brass')
  })
}

function bore(p:Part){
  const [x,a]=suction(p),[y,b]=port(p)
  const r=p.tune!.bore*.0005+.002,h=p.height,s=Math.min(p.length*.157,h*.144)
  const path:V3[]=[[x,a,0],[x,h-s*1.7,0],[x,h-s,0],[x+s*.231,h-s*.231,0],
    [x+s,h,0],[y-s,h,0],[y-s*.231,h-s*.231,0],[y,h-s,0],[y,h-s*1.7,0],[y,b,0]]
  return {r,path}
}

function siphon(b:Build,p:Part){
  const {path,r}=bore(p),m=p.material
  tube(b,path,r,'clear',76)
  for(const [x,y,z] of [suction(p),port(p)]){
    for(const a of [.36,1.53])b.cylinder(r*1.146,r*.716,[x,y+r*a,z],m)
    b.cylinder(r*.758,r*.058,[x,y,0],'soot')
    ring(b,[x,y+r*.832,z],r,r*.102,'bronze',face)
  }
  for(const s of sides)b.at([p.length*.155*s,p.height,0],across,()=>b.cylinder(r*1.131,r*.667,zero,m))
  b.at([0,p.height,0],across,()=>b.cylinder(r*1.215,p.length*.117,zero,'bronze'))
  b.cylinder(r*.61,r*1.874,[0,p.height+r*1.22,0],'brass')
  b.cylinder(r*.961,r*.77,[0,p.height+r*(p.tune!.prime?2.16:2.87),0],p.tune!.prime?'teal':'scarlet')
}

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
  const {length:d,height:h,width:w,material:m}=p
  switch(p.kind){
    case 'tank':return tank(b,p)
    case 'stopcock':return tap(b,p,body)
    case 'gutter':return river(b,p,body)
    case 'waterwheel':return wheel(b,p,body)
    case 'siphon':return siphon(b,p)
    case 'screw':return spiral(b,p,body)
    case 'wateringcan':return can(b,p,body)
    case 'cork':{
      const ink=m==='red'?'scarlet':'teal'
      b.turn([[0,-h*.5],[d*.436,-h*.5],[d*.5,-h*.453],[d*.5,h*.413],
        [d*.469,h*.499],[0,h*.499]],'buoy')
      for(const y of [.253,.319])b.cylinder(d*.502,h*.034,[0,h*y,0],ink,48)
      for(let i=0;i<41;i++){
        const a=i*2.399
        b.at(zero,yaw(a),()=>b.box([d*.048,h*.015,d*.013],[0,((i*37%41)/41-.491)*h*.773,d*.496],'toastDark'))
      }
      b.cylinder(d*.236,h*.018,[0,h*.493,0],ink)
      ring(b,[0,h*.494,0],d*.315,d*.012,'toastDark',face)
      break
    }
    case 'sponge':{
      b.box([d,h,w],[0,h*.5,0],m==='red'?'persimmon':'sunflower',h*.23)
      b.box([d,h*.141,w],[0,h*.074,0],'fern',h*.073)
      const noise=(i:number)=>Math.abs(Math.sin(i*12.844+7.13)*481.92)%1
      for(let i=0;i<122;i++){
        const x=d*(noise(i*3)-.5)*.881
        const u=noise(i*3+1),r=Math.min(h,d,w)*(.017+.056*noise(i*3+2))
        const shade=i%4?'crust':'toastDark'
        if(i%3===0)b.cylinder(r,h*.022,[x,h*.992,(u-.5)*w*.77],shade,10)
        else b.at([x,h*(.22+.602*u),(i%2?1:-1)*w*.494],face,()=>b.cylinder(r,w*.017,zero,shade,9))
      }
      break
    }
    case 'drain':
      stock(b,p,body,{foot:'soot',lip:'bronze',grate:m})
      for(const a of sides)for(const s of sides)b.screw([d*.465*a,h,w*.437*s],d*.024,undefined,m)
      break
  }
}

// Smooth compression against a wall avoids coincident vertices when a
// large part of the stream meets the wall in the same cross-section.
function conform(value:number,limit:number){
  const k=Math.min(.003,limit*.22)
  const over=Math.abs(value)+k-limit
  return over<=0?value:Math.sign(value)*(limit-k*k/(k+over))
}

// Sample a saved cause in the past at each point along a falling jet.
// The head and tail then remain in place on a direct seek into the pour.
function shower(g:T.Group,p:Part){
  const [x,y,z]=port(p)
  const wheel=p.kind==='waterwheel',gutter=p.kind==='gutter'
  const d=p.length,w=p.width
  const lipRows=wheel?12:gutter?6:0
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
  const bore=aperture(p)
  return (take:Take|undefined,t:number)=>{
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
    const setPoint=(index:number,px:number,py:number,pz:number)=>{
      // The solver routes a column by its centre. Ease the finite stream
      // inside the receiving walls, including the first cross-section a
      // row above the contact. Preserve its width on the unconstrained side.
      if(target&&(wall||target.kind==='tank'||target.kind==='stopcock')){
        const depth=y-py-drop
        const reach=wall||Math.max(.0005,fall/(rows-lipRows))
        const touch=wall?clamp(2*depth/wall+3,0,1):clamp((depth+reach)/Math.max(bore*1.65,reach*.5)+1,0,1)
        if(touch){
          const u=route.arm+(px-x)*sz-(pz-z)*sx,v=route.offset+(px-x)*sx+(pz-z)*sz
          let du=0,dv=0
          if(wall)dv=clamp(v,-limit,limit)-v
          else if(target.kind==='tank'){
            const pad=lip(target)+.00013
            du=conform(u,target.length*.5-pad)-u
            dv=conform(v,target.width*.5-pad)-v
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
      const u=Math.max(0,i-lipRows)/(rows-lipRows)
      const time=t-seconds*Math.sqrt(u)
      const rate=flow(time)
      const r=jetRadius(bore,rate,u*fall)
      if(!r){
        for(let j=0;j<sides;j++)setPoint(i*sides+j,x,y-u*fall,z)
        continue
      }
      count++
      let cx=x+.078*r*u*Math.sin(42*time),cy=y-fall*u
      const cz=z+.072*r*u*Math.cos(57*time)
      let thickness=r,span=r,tilt=0
      if(wheel){
        const scale=r/bore
        const reach=(1-u)**2
        span+=reach*scale*(w*.177-bore)
        thickness*=1-reach*.45
        cx+=reach*d*.033
        if(i<lipRows){
          const a=clamp((i-3)/9,0,1)*pi*.5
          const level=reading(take,p.id,time)
          const depth=d*(.049*level+.006*Math.min(1,rate/460))
          const edge=Math.max(0,1-i/3)
          tilt=pi*.5-a
          cx=d*(.655-.086*edge+.054*Math.sin(a))
          cy=y+(d*.069+depth*.47)*Math.cos(a)
          thickness=thickness*Math.sin(a)**2+Math.min(thickness,depth*.53)*(1-Math.sin(a)**2)
        }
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
        setPoint(i*sides+j,px,py,pz)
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
      const dx=Math.cos(a)*spread,dz=Math.sin(a)*spread
      if(target&&(rise<fall-drop||wall)){
        const u=route.arm+dx*sz-dz*sx,v=route.offset+dx*sx+dz*sz
        if(wall&&Math.abs(v)+size>limit)continue
        if(target.kind==='tank'&&(Math.abs(u)+size>target.length*.5-lip(target)||Math.abs(v)+size>target.width*.5-lip(target)))continue
        if(target.kind==='stopcock'&&Math.hypot(u,v)+size>pool(reading(take,target.id,t)).radius*target.length)continue
      }
      drops.setMatrixAt(drops.count++,matrix.makeScale(size,size*1.24,size)
        .setPosition(x+dx,y-fall+rise,z+dz))
    }
    drops.visible=drops.count>0
    if(drops.visible)drops.instanceMatrix.needsUpdate=true
  }
}

export function playWater(g:T.Group,p:Part,body:BodySpec){
  const can=p.kind==='wateringcan'
  const {length:d,width:w,height:h}=p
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
  const contents=layer(g,b=>{
    if(p.kind==='sponge')b.box([d*1.006,h,w*1.009],[0,h*.5,0],'wetFibre',h*.199)
    if(p.kind==='drain')b.box([d*.919,h*.467,w*.91],[0,h*.485,0],'current')
    if(p.kind==='siphon'){
      const {path,r}=bore(p)
      tube(b,path,r*.73,'current',72)
    }
  },true)
  const trough=p.kind==='gutter'?runningChannel(g,p):undefined
  const beads=p.kind==='screw'||p.kind==='siphon'?
    particles(g,new T.SphereGeometry(1,10,6),10,['foam','current','water']):null
  const path=p.kind==='siphon'?new T.CatmullRomCurve3(bore(p).path.map(v=>new T.Vector3(...v))):null
  const axis=p.kind==='screw'?auger(p):null
  const pos=new T.Vector3(),matrix=new T.Matrix4()
  const rotation=new T.Quaternion(),inverse=new T.Quaternion().fromArray(yaw(-p.yaw))
  drive(g,p,(part,groups,take,t)=>{
    spray?.(take,t)
    const value=take?reading(take,p.id,t):(p.tune?.fill??0)*.01
    const flow=reading(take,p.id,t,1)
    tank?.(take,t,value)
    valve?.(t,value)
    spill(take,t)
    mill?.(part,take,t,value,flow)
    if(path)contents.visible=take?flow>.1:p.tune!.prime===1
    else{
      contents.visible=value>.00003
      contents.scale.y=Math.max(.001,value)
    }
    trough?.(take,t,value)
    if(!beads)return
    beads.visible=value>.0001||flow>0
    const speed=path?1.374:0
    let phase=0
    if(axis){
      const shaft=groups.get(p.id+':0')
      if(shaft){
        rotation.multiplyQuaternions(inverse,shaft.quaternion)
        const sin=rotation.x*axis.axis[0]+rotation.y*axis.axis[1]
        phase=2*Math.atan2(sin,rotation.w)/tau
      }
    }
    beads.count=axis?9:10
    for(let i=0;i<beads.count;i++){
      const u=axis?(1+(phase+i%3+.022*(Math.floor(i/3)-1)+.247)/3)%1:(t*speed+i*.1)%1
      if(path)path.getPointAt(u,pos)
      if(axis){
        const r=w*.314
        pos.set(axis.hub[0]+axis.axis[0]*(u-.5)*axis.s,
          axis.hub[1]+axis.axis[1]*(u-.5)*axis.s-r*.631,r)
      }
      const r=axis?w*.111:p.tune!.bore*.00015
      beads.setMatrixAt(i,matrix.makeScale(r,r*.85,r).setPosition(pos))
    }
    beads.instanceMatrix.needsUpdate=true
  })
}
