import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig'
import { auger, canAxis, canCentre, canHead, canRadius, canTubes, channel, lip, outlet,
  port, ride, suction, tankDepth, tankFloor, vanes } from '../props/water-layout'
import { reading } from '../props/water-recording'
import { Build } from './craft'
import { drive, layer, panel, particles, ring, solid, stock, tube } from './detail'
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const enamel=(p:Part)=>p.material==='red'?'bunting':'porcelain'

function tank(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,width:w,material:m}=p
  const t=lip(p),f=tankFloor(p),r=Math.min(t*1.95,h*.065)
  stock(b,p,body,{floor:'walnut',wall:'clear',spout:false})
  for(const s of sides){
    for(const a of sides){
      const x=s*(d*.5-t*.47),z=a*(w*.5-t*.47)
      b.box([t*1.566,h,t*1.566],[x,h*.5,z],m,t*.356)
      b.screw([x,h,z],t*.691)
    }
    for(const y of [f,h-t*.636]){
      b.box([d,t*1.29,t*1.213],[0,y,s*(w-t)*.5],m,t*.193)
      b.box([t*1.213,t*1.29,w],[s*(d-t)*.5,y,0],m,t*.193)
    }
  }
  for(const s of sides){
    const x=-d*.321,z=w*.5*s
    b.box([d*.135,h*.866,t*.489],[x,h*.516,z],'parchment')
    for(let i=0;i<21;i++){
      const l=i%5?d*.047:d*.102
      b.box([l,h*.007,t*.233],[x+d*.049-l*.5,h*(.12+i*.039),z+s*t*.234],
        i%5?'ink':'scarlet',0)
    }
    for(const y of [.133,.888])b.screw([x-d*.044,h*y,z+s*t*.253],t*.466,rotateX(s*pi*.5))
  }
  const [x,y]=port(p)
  tube(b,[[d*.491,f+r,0],[x-.811*r,f+r,0],[x,f+.083*r,0],[x,y,0]],r,m)
  b.at([d*.507,f+r,0],across,()=>b.cylinder(r*1.37,d*.041,zero,'bronze'))
  b.cylinder(r*1.231,r*.727,[x,y+r*.363,0],'bronze')
  b.cylinder(r*.809,r*.051,[x,y,0],'soot')
  if(!p.tune!.rate)b.cylinder(r*1.185,r*.569,[x,y+.2*r,0],'bunting')
}

function tap(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material
  stock(b,p,body,{staff:'bronze',shoe:'walnut',wall:false,tap:false,entry:false,grip:'scarlet'})
  b.turn([[0,h*.014],[d*.151,h*.014],[d*.151,h*.163],[d*.128,h*.185],[d*.128,h*.564],
    [d*.339,h*.647],[d*.492,h*.921],[d*.495,h*.995],[d*.446,h*.995],[d*.443,h*.936],
    [d*.299,h*.689],[d*.087,h*.626],[d*.087,h*.02],[0,h*.02]],m)
  ring(b,[0,h*.99,0],d*.468,d*.027,'brassRim',face)
  b.ball(d*.217,[0,h*.345,0],'bronze',24)
  b.at([0,h*.345,d*.309],face,()=>b.cylinder(d*.121,d*.111,zero,m,8))
  b.screw([0,h*.347,d*.441],d*.069,face,'steel')
  for(const y of [.04,.18,.545])ring(b,[0,h*y,0],d*.155,d*.016,'bronze',face)
  b.cylinder(d*.098,h*.014,[0,h*.014,0],'soot')
  b.at([0,h*.347,d*.399],turn(p.tune!.open*pi/200),()=>{
    for(const s of sides)b.ball(d*.066,[d*.259*s,0,0],'scarlet',16)
  })
}

function river(b:Build,p:Part,body:BodySpec){
  const {length:d,width:w}=p
  const {long,pitch,y,wall}=channel(p)
  stock(b,p,body,{shoe:'walnut',bed:enamel(p),kerb:enamel(p)})
  b.at([0,y,0],turn(pitch),()=>{
    for(const s of sides){
      const z=s*w*.465
      b.at([0,wall+w*.017,z],across,()=>b.cylinder(w*.042,long,zero,'brass',16))
      for(const x of [-.353,.353]){
        b.box([d*.042,wall*1.121,w*.046],[long*x,wall*.457,s*w*.5],'bronze')
        b.screw([long*x,wall*.692,s*w*.514],w*.061,rotateX(s*pi*.5))
      }
    }
    for(const i of [-1,0,1])for(const s of sides)
      b.at([i*long*.24,.032*w,w*.124*s],yaw(.55*s),()=>b.box([w*.417,w*.013,w*.043],zero,'brass'))
  })
}

function wheel(b:Build,p:Part,body:BodySpec){
  const d=p.length,w=p.width,h=p.height,m=p.material
  if(body.motion==='fixed'){
    stock(b,p,body,{shoe:'walnut',post:'maple',brace:'bronze',pin:'steel',sump:'spunGold',lowwall:'bronze',spout:'brass'})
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
    case 'tank':return tank(b,p,body)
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

// Sample a saved cause in the past at each point along a falling jet.
// The head and tail then remain in place on a direct seek into the pour.
function shower(g:T.Group,p:Part){
  const [x,y,z]=port(p)
  const rows=22,sides=12
  const mesh=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array((rows+1)*sides*3),3).setUsage(T.DynamicDrawUsage)
  const faces:number[]=[]
  for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides
    faces.push(a,b,a+sides,b,b+sides,a+sides)
  }
  mesh.setIndex(faces)
  mesh.setAttribute('position',position)
  const stream=layer(g,b=>b.add(mesh,'running'),true)
  stream.children[0].frustumCulled=false
  const bubbles=particles(g,new T.SphereGeometry(1,9,6),40,['foam','water','foam'])
  const matrix=new T.Matrix4()
  const maxRadius=p.kind==='tank'?Math.min(.011,p.height*.055,lip(p)*1.62):
    p.kind==='siphon'?p.tune!.bore*.00045:p.kind==='stopcock'?p.length*.091:.009
  let cached:Take|undefined,target:Part|undefined,drop=0,arm=0
  const rotation=new T.Quaternion(),inverse=new T.Quaternion()
  return (take:Take|undefined,t:number,groups:Map<string,T.Group>)=>{
    bubbles.visible=stream.visible=!!take
    if(!take)return
    if(cached!==take){
      cached=take
      const route=outlet(take.machine.parts,p)
      drop=route.fall
      target=route.to
      arm=route.arm
      if(target)inverse.fromArray(yaw(-target.yaw))
    }
    // A transfer enters the receiving vessel at its rim. Continue the
    // visual jet inside it until it meets the free surface or a paddle.
    let fall=drop
    if(target){
      const h=target.height,d=target.length
      const fill=reading(take,target.id,t)
      if(target.kind==='tank')fall+=h-tankFloor(target)-tankDepth(target)*fill
      if(target.kind==='stopcock')fall+=h*(.365-.283*fill)
      if(target.kind==='waterwheel'){
        const rotor=groups.get(target.id+':0')
        if(rotor){
          rotation.multiplyQuaternions(inverse,rotor.quaternion)
          const phase=2*Math.atan2(rotation.z,rotation.w)
          let top=.036*d
          for(let i=0;i<vanes;i++){
            const angle=phase+tau*i/vanes
            const reach=arm/Math.cos(angle)
            if(reach>=.272*d && reach<=.519*d)
              top=Math.max(top,Math.sin(angle)*reach+.014*d)
          }
          fall+=Math.max(0,Math.sqrt((d*.5)**2-arm*arm)-top)
        }
      }
    }
    const seconds=Math.sqrt(2*drop/9.81)
    let spray=0,count=0
    for(let i=0;i<=rows;i++){
      const u=i/rows,time=t-seconds*Math.sqrt(u)
      const rate=reading(take,p.id,time,1)
      const initial=Math.max(.31,rate*1e-6/(pi*maxRadius**2))
      const speed=Math.sqrt(initial**2+2*9.81*u*fall)
      const r=rate>0?Math.min(maxRadius,Math.sqrt(rate*1e-6/(pi*speed))):0
      if(r)count++
      const cx=x+.124*r*u*Math.sin(42*time)
      const cz=z+.098*r*u*Math.cos(57*time)
      for(let j=0;j<sides;j++){
        const a=tau*j/sides
        const local=r*(1+.072*Math.sin(a*3+time*56)+.095*Math.cos(time*87-u*9+a))
        position.setXYZ(i*sides+j,cx+local*Math.cos(a),y-fall*u,cz+local*Math.sin(a))
      }
      if(i%2===0 && r){
        const q=((t*1.72+i*.311)%1)**2,a=i*2.39
        const size=Math.min(.00062,r*.126)
        if(reading(take,p.id,t-seconds*Math.sqrt(q),1)>0){
          bubbles.setMatrixAt(spray++,matrix.makeScale(size,size*2.615,size)
            .setPosition(x+r*.941*Math.sin(a),y-q*fall,z+r*.963*Math.cos(a)))
        }
      }
    }
    stream.visible=count>0
    if(count){
      position.needsUpdate=true
      mesh.computeVertexNormals()
    }
    const rate=reading(take,p.id,t-seconds,1)
    if(rate>0){
      const size=Math.min(.00168,.00046+rate*.000002)
      for(let i=0;i<21;i++){
        const a=i*2.38,u=(i*.373+t*6.39)%1
        const reach=(3.6+u*6.44)*size
        const r=size*(.68+.21*Math.cos(i))
        bubbles.setMatrixAt(spray++,matrix.makeScale(r,r*1.241,r)
          .setPosition(x+Math.cos(a)*reach,y-fall+size*23*u*(1-u),z+Math.sin(a)*reach))
      }
    }
    bubbles.count=spray
    bubbles.instanceMatrix.needsUpdate=true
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
  const spray=p.kind==='drain'?undefined:shower(g,p)
  const reservoir=p.kind==='tank',pad=p.kind==='sponge'
  const tankHeight=tankDepth(p),f=tankFloor(p)
  const contents=layer(g,b=>{
    if(reservoir){
      b.box([d-2*lip(p),tankHeight,w-2*lip(p)],[0,tankHeight*.5,0],'water',.002)
      panel(b,'running',(u,v)=>[(u-.5)*(d-1.9*lip(p)),tankHeight+.0007*Math.sin(42*u+v*22)*Math.cos(29*v-u*22),
        (v-.5)*(w-1.9*lip(p))],25,18)
      for(const i of [1,-1])b.box([d*.534,.0005,w*.009],[d*.044*i,tankHeight+.00073,w*.252*i],'foam')
    }
    if(pad)b.box([d*1.006,h,w*1.009],[0,h*.5,0],'wetFibre',h*.199)
    if(p.kind==='stopcock')b.cylinder(d*.322,h*.284,[0,h*.142,0],'current')
    if(p.kind==='drain')b.box([d*.919,h*.467,w*.91],[0,h*.485,0],'current')
    if(p.kind==='waterwheel')b.box([d*1.139,d*.051,w*1.044],[0,d*.026,0],'current')
    if(p.kind==='siphon'){
      const {path,r}=bore(p)
      tube(b,path,r*.73,'current',72)
    }
  },true)
  if(reservoir)contents.position.y=f
  if(p.kind==='waterwheel')contents.position.set(d*.083,h-d*.575,0)
  if(p.kind==='stopcock')contents.position.y=h*.637
  const trough=p.kind==='gutter'?layer(g,b=>panel(b,'running',(u,v)=>[u*channel(p).long,.008+.00061*Math.sin(u*25-v*12)*Math.sin(31*u+v*7),
    (v-.5)*w*.847],26,10),true):null
  if(trough){
    trough.rotation.z=channel(p).pitch
    trough.position.set(-d*.5,h+.006+w*.031,0)
  }
  const beads=p.kind==='screw'||p.kind==='gutter'||p.kind==='siphon'?
    particles(g,new T.SphereGeometry(1,10,6),10,['foam','current','water']):null
  const path=p.kind==='siphon'?new T.CatmullRomCurve3(bore(p).path.map(v=>new T.Vector3(...v))):null
  const axis=p.kind==='screw'?auger(p):null
  const pos=new T.Vector3(),matrix=new T.Matrix4()
  const flood=particles(g,new T.SphereGeometry(1,10,6),18,['current','water','foam'])
  const rotation=new T.Quaternion(),inverse=new T.Quaternion().fromArray(yaw(-p.yaw))
  drive(g,p,(_,groups,take,t)=>{
    spray?.(take,t,groups)
    const value=take?reading(take,p.id,t):(p.tune?.fill??0)*.01
    const flow=reading(take,p.id,t,1)
    const high=reading(take,p.id,t,2)
    if(path)contents.visible=take?flow>.1:p.tune!.prime===1
    else{
      contents.visible=value>.00003
      contents.scale.y=Math.max(.001,value)
    }
    flood.visible=high>0
    if(high){
      const tank=reservoir?d*.5:d*.351
      for(let i=0;i<18;i++){
        const u=(t*2.813+i*.618)%1
        const r=.00143+.0007*Math.sin(i)
        const z=reservoir?w*.534:d*.413
        flood.setMatrixAt(i,matrix.makeScale(r,r*2.45,r).setPosition(tank*(i/9-1),h*(1.025-u*u),z+.003*u))
      }
      flood.instanceMatrix.needsUpdate=true
    }
    if(trough){
      trough.visible=value>.0001||flow>0
      trough.scale.y=clamp(value*3,.37,2.4)
      const start=take?.hits.find(e=>e.type==='signal' && e.a===p.id)?.t
      trough.scale.x=start===undefined?.39:clamp(1+(t-start)/ride(p),.043,1)
    }
    if(!beads)return
    beads.visible=value>.0001||flow>0
    const speed=path?1.374:axis?0:1/ride(p)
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
      if(trough){
        const a=u*trough.scale.x
        pos.set((a-.5)*d,h*(1-a)+.006+w*.031+.008*trough.scale.y,w*.265*Math.cos(3*i))
      }
      const r=axis?w*.111:path?p.tune!.bore*.00015:.00081
      beads.setMatrixAt(i,matrix.makeScale(r,r*.85,r).setPosition(pos))
    }
    beads.instanceMatrix.needsUpdate=true
  })
}
