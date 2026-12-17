import * as T from 'three/webgpu'
import type { Part,Take } from '../model.ts'
import { badgeStock,chargeFloor,wick } from '../props/wish-layout.ts'
import { localPoint } from '../props/rig.ts'
import { workSurfaceHeight } from '../physics/surfaces.ts'
import { type Build,front } from './craft.ts'
import { age,drive,layer,own,particles,strand } from './detail.ts'
import { Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

const tau=2*Math.PI
type Pair=[number,number]

/** Complementary ribbons cut from a single cylinder. At the seam the
 * last column of one turn exactly matches the first of the next. */
function wrap(b:Build,r:number,low:number,high:number,base:Surface,accent:Surface,spiral:boolean){
  const n=spiral?96:140
  const pitch=(high-low)/4
  for(const band of [false,true]){
    const xyz:number[]=[],normals:number[]=[],uv:number[]=[],index:number[]=[]
    for(let i=0;i<n;i++){
      if(!spiral&&((i+2)%10<4)!==band)continue
      const edge=(j:number,t:number)=>{
        const a=tau*(j%n)/n,x=Math.sin(a),z=Math.cos(a)
        const y=spiral?Math.max(low,Math.min(high,low+pitch*(t+j/n))):t
        xyz.push(x*r,y,z*r)
        normals.push(x,0,z)
        uv.push(j/n,(y-low)/(high-low))
      }
      for(let k=spiral?-1:0;k<(spiral?4:1);k++){
        const [u,v]=spiral?[k+(band?0:.25),k+(band?.25:1)]:[low,high]
        if(spiral&&(v+(i+1)/n<=0||u+i/n>=4))continue
        const a=xyz.length/3
        edge(i,u);edge(i+1,u);edge(i,v);edge(i+1,v)
        if(xyz[3*a+1]!==xyz[3*a+7])index.push(a,a+1,a+2)
        if(xyz[3*a+4]!==xyz[3*a+10])index.push(a+2,a+1,a+3)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setIndex(index)
    b.add(geo,band?accent:base)
  }
}

export function candle(b:Build,p:Part){
  const {height:h,length:l}=p,r=l*.23
  const coat=p.material==='red'?'scarlet':'wax'
  const t=Math.min(l*.075,h*.046)
  // Low turned saucer, socket and rolled lip. Keep the top of the
  // socket independent of height on long tapers.
  const y=h*.105
  b.turn([[0,0],[.462*l,0],[.486*l,.04*y],[.498*l,.13*y],[.5*l,.26*y],
    [.5*l,.72*y],[.498*l,.9*y],[.489*l,y],[.465*l,y],[.448*l,.868*y],
    [.42*l,.823*y],[.324*l,.823*y],[.286*l,.89*y],[.267*l,y],[.267*l,y+t*.66],
    [.268*l,y+t*.66],[.268*l,y+t*.73]],'brass',96)
  b.turn([[.268*l,y+t*.73],[.274*l,y+t*.76],[.277*l,y+t*.85],
    [.275*l,y+t*.94],[.269*l,y+t],[r,y+t]],'brassRim',96)
  const dip=Math.min(.09*r,.018*h),base=y+t
  const end=h-dip
  wrap(b,r,base,end,coat,p.material==='red'?'parchment':'scarlet',true)
  b.turn([[r,end],[r,end+.2*dip],[r-.13*dip,end+.59*dip],
    [r-.39*dip,end+.88*dip],[r-dip,h],[r*.78,h-.09*dip],
    [r*.46,end+.09*dip],[r*.23,end],[0,end]],coat,96)
  const tip=wick(p),size=Math.min(.00068,r*.118)
  const thread=new T.CatmullRomCurve3([
    new T.Vector3(0,end-.00024,0),new T.Vector3(-.00016,h+.00163,0),new T.Vector3(...tip)])
  b.add(new T.TubeGeometry(thread,16,size,16,false),'soot')
  b.ball(size,tip,'soot',20)
}

function taper(b:Build,r:number,height:number,shade:Surface){
  const profile:Pair[]=[]
  for(let i=0;i<=36;i++){
    const u=i/36
    // More samples near the rounded base of the drop.
    profile.push([2.68*r*u*(1-u*u)**1.39,height*u*u])
  }
  b.turn(profile,shade,40)
}

export function kindle(g:T.Group,p:Part){
  const r=Math.min(.0046,p.length*.153),tip=wick(p)
  const plume=new T.Group()
  g.add(plume)
  plume.position.set(...tip)
  const flame=layer(plume,b=>{
    taper(b,r,r*4.43,'flame')
    b.at([0,.17*r,0],undefined,()=>taper(b,.57*r,r*2.7,'core'))
  },true)
  const lamp=new T.PointLight(0xffad48,0,.24,2)
  lamp.position.set(0,r*1.78,0)
  flame.add(lamp)
  own(g,()=>lamp.dispose())
  const ember=layer(plume,b=>b.ball(Math.min(.00079,p.length*.034),[0,0,0],'ember',24),true)
  const smoke=layer(plume,()=>{},true)
  const curl=strand(smoke,'smoke',48,10)
  for(const mesh of smoke.children){mesh.raycast=()=>{};mesh.castShadow=false;mesh.userData.effect=true}
  drive(g,p,(part,_,take,t)=>{
    const a=age(take,part,t)
    const source=take?.hits.find(h=>h.type==='signal' && h.a===part.id)?.b
    const yaw=take?.machine.parts.find(piece=>piece.id===source)?.yaw
    plume.rotation.y=(yaw??part.yaw)-part.yaw
    const shrink=1-Math.max(0,Math.min(1,a/.087))
    flame.visible=shrink>0
    flame.rotation.z=Math.sin(t*21)*.067-(1-shrink)*1.46
    flame.scale.set(shrink,shrink*(1+.07*Math.sin(t*24)),shrink)
    lamp.intensity=shrink**2*r**2*53*(1+.13*Math.sin(t*24))
    ember.visible=a>=.056 && a<.67
    if(ember.visible)ember.scale.setScalar(1-(a-.056)/.614)
    const v=a-.077
    smoke.visible=v>0 && v<1.6
    if(smoke.visible)curl(u=>.00006+.00187*(1-v/1.6)*Math.min(1,v*6)*(.25+.75*u)*Math.sin(Math.PI*u)**.45,(point,u)=>{
      const f=Math.min(1,v*2.8)*u,k=f*9-v*5
      const rise=Math.max(0,v-.55)
      point.set(.026*f+Math.sin(k*1.37)*f*.011+.012*rise,
        .00029+f*.092+.079*rise,.009*f*Math.cos(k))
    })
  })
}

const colours:Surface[]=['scarlet','sunflower','teal','cerulean','persimmon','lilac']
const count=64
const paperThickness=.00024
const square=(x:number)=>x*x

export function drum(b:Build,p:Part){
  const {height:h,length:l}=p
  const c=p.material==='red'?'scarlet':'teal'
  const lo=h*.125,band=Math.min(h*.062,l*.092)
  const r=l*.41,top=chargeFloor(p)
  b.turn([[0,0],[.463*l,0],[.488*l,lo*.042],[.5*l,lo*.167],[.5*l,lo*.74],
    [.494*l,lo*.9],[.474*l,lo],[r,lo]],'walnut',112)
  b.turn([[r,lo],[r,lo+band*.42],[r*.995,lo+band*.57],[r*.984,lo+band*.598],
    [r*.995,lo+band*.66],[r,lo+band*.76],[r,lo+band]],'brass',140)
  wrap(b,r,lo+band,h-band*1.78,'parchment',c,false)
  b.turn([[r,h-band*1.78],[r,h-band*1.1],[r*.99,h-band],
    [r*.99,h-band*.91],[r,h-band*.86],[r,h-band*.23],
    [r*.996,h-band*.08],[r*.979,h],[r*.887,h],[r*.887,top]],'brass',140)
  const {radius:q,y,z,depth}=badgeStock(p)
  b.at([0,y,z],front,()=>{
    b.turn([[0,-depth],[q*.9,-depth],[q*.98,-depth*.88],[q,-depth*.73],
      [q,-depth*.21],[q*.989,-depth*.076],[q*.94,0],[q*.887,0],[q*.856,-depth*.12]],'brassRim',80)
  })
  b.at([0,y,z-depth*.12],undefined,()=>{
    const circle=Array.from({length:80},(_,i):Pair=>[q*.856*Math.cos(i*tau/80),q*.856*Math.sin(i*tau/80)])
    const face=new Plate(b,0,0,circle)
    face.insert(Array.from({length:16},(_,i):Pair=>{
      const a=i*tau/16,r=q*(i%2?.247:i%4?.637:.764)
      return [r*Math.cos(a),r*Math.sin(a)]
    }),'parchment',sun=>sun.disk(0,0,q*.144,'brassRim'))
    face.flat(c)
  })
}

/** Four concentric rows under the lip. The same 64 pieces fly and
 * settle. The slight radial stagger keeps the cut edges apart. */
export function charge(p:Part,i:number){
  const row=Math.floor(Math.sqrt(i/4))
  const n=4+8*row,angle=(i-4*row*row+row*.36)*tau/n
  const r=p.length*(.046+.09*row)
  const x=r*Math.cos(angle),z=r*Math.sin(angle)
  return {x,z,angle,size:row===0?.728:row===1?.92:1}
}

function scatter(p:Part,take:Take){
  const l=p.length
  const spread=l*.76+Math.min(.195,Math.max(.093,l*2.15))
  const neighbours=take.machine.parts.filter(other=>other.id!==p.id &&
    Math.hypot(p.pos[0]-other.pos[0],p.pos[2]-other.pos[2])<spread+Math.max(other.width,other.length,other.height))
  const seeds:Pair[]=[]
  return Array.from({length:count},(_,i)=>{
    const start=charge(p,i)
    const u=((i*43)%67)/67
    let x=0,z=0,floor=0
    // Pick a reproducible landing between the toys. Each angle is
    // deterministic even when the editor seeks directly to the end.
    for(let j=0;j<70;j++){
      const radius=.71*l+(spread-.71*l)*Math.sqrt((u+j*.381966)%1)
      const a=start.angle+Math.sin(4.23*i)*.23+(j%2?-1:1)*j*.138
      x=radius*Math.cos(a);z=radius*Math.sin(a)
      const [wx,,wz]=localPoint(p,[x,0,z])
      const bed=workSurfaceHeight(take.machine.space,wx,wz)
      floor=(bed??-.85)-p.pos[1]
      // Clear the corners as well as the centre at a step
      // between the board and the workbench beneath it.
      const e=.05*l
      if([-e,e].some(dx=>[-e,e].some(dz=>workSurfaceHeight(take.machine.space,wx+dx,wz+dz)!==bed)))continue
      if(seeds.some(([sx,sz])=>square(sx-x)+square(sz-z)<square(.095*l)))continue
      if(neighbours.some(v=>{
        if(v.kind==='marble'||v.kind==='band'||v.kind==='cord')return false
        const dx=wx-v.pos[0],dz=wz-v.pos[2],co=Math.cos(v.yaw),si=Math.sin(v.yaw)
        if(v.kind==='support'&&v.pos[1]+v.height<=p.pos[1]+.0001){
          if(Math.abs(dx*co-dz*si)<v.length*.5&&Math.abs(dx*si+dz*co)<v.width*.5)
            floor=Math.max(floor,v.pos[1]+v.height-p.pos[1])
          return false
        }
        if(v.kind==='pinwheel')return Math.abs(dx*co-dz*si)<v.length*.59&&Math.abs(dx*si+dz*co)<v.width*1.55
        return Math.abs(dx*co-dz*si)<v.length*.53+.055*l&&Math.abs(dx*si+dz*co)<Math.max(v.width,v.length*.5)*.57+.055*l
      }))continue
      break
    }
    seeds.push([x,z])
    return {x,z,floor,apex:.107+.153*((i*11)%23)/23,fall:.188+.146*u}
  })
}

/** Position is an analytic drag trajectory, including a terminal fall
 * speed. Only the time of the recorded impulse starts the release. */
export function shower(g:T.Group,p:Part){
  const l=p.length
  const paper=particles(g,new T.BoxGeometry(l*.067,paperThickness,l*.043),count,colours)
  paper.castShadow=true
  paper.receiveShadow=true
  const frame=new T.Object3D(),delta=new T.Vector3(),centre=new T.Vector3(),inverse=new T.Quaternion()
  // A spring-loaded follower closes the loading recess as the last
  // slip leaves. A resting striker then bears on the true contact plane.
  const pad=layer(g,b=>b.turn([[l*.41*.887,0],[0,0]],'midnight',140))
  const chargeY=chargeFloor(p)+paperThickness*.5
  const loaded=Array.from({length:count},(_,i)=>charge(p,i))
  let previous:Take|undefined
  let paths:ReturnType<typeof scatter>=[]
  drive(g,p,(part,groups,take,t)=>{
    const a=age(take,part,t)
    const up=Math.min(1,Math.max(0,(a-.042)/.014))
    pad.position.y=chargeFloor(p)+(p.height-chargeFloor(p))*up*up*(3-2*up)
    if(take&&a>=0&&take!==previous){
      paths=scatter(part,take)
      previous=take
    }
    // A striking pin is a capsule. Work in the drum's coordinates so
    // side-mounted wheels and yawed drums use the same test.
    inverse.copy(g.quaternion).invert()
    const obstacles:{a:T.Vector3,span:T.Vector3,r:number}[]=[]
    if(take&&a>=0)for(const v of take.machine.parts){
      if(v.kind!=='marble'&&v.kind!=='pinwheel')continue
      const body=groups.get(v.id+':0')
      if(!body)continue
      const start=new T.Vector3(),span=new T.Vector3()
      if(v.kind==='pinwheel'){
        start.set(0,.39*v.length,0).applyQuaternion(body.quaternion)
        span.set(0,0,.823*v.width).applyQuaternion(body.quaternion).applyQuaternion(inverse)
      }
      start.add(body.position).sub(g.position).applyQuaternion(inverse)
      if(start.length()<=p.height+.8+span.length()+v.length)
        obstacles.push({a:start,span,r:v.kind==='marble'?v.length*.5:v.length*.044})
    }
    paper.visible=true
    for(const [i,start] of loaded.entries()){
      const f=a-(i%11)*.0042
      frame.position.set(start.x,chargeY,start.z)
      frame.rotation.set(0,-start.angle,0,'YXZ')
      frame.scale.set(start.size,1,start.size)
      if(f>0){
        const {apex,x,z,fall,floor}=paths[i]
        const y=chargeY+apex*(1-Math.exp(-11*f))-fall*f
        const land=floor+paperThickness*.5
        const lift=Math.min(1,f*36)
        const air=Math.max(0,Math.min(lift,(y-land)/(.125*l+.039)))
        const approach=Math.min(1,Math.max(0,(y-Math.max(land,-p.pos[1]))/.035))
        const travel=1-Math.exp(-4.39*f)*approach
        const drift=travel*Math.min(.012,.097*l)*air*approach
        frame.position.set(start.x+(x-start.x)*travel+drift*Math.sin(f*13+i),
          Math.max(y,land),start.z+(z-start.z)*travel+drift*Math.sin(f*11+i*17))
        frame.rotation.set(1.23*air*Math.sin(f*(11+i%17)+i),
          -start.angle+travel*(5+i%13),1.31*air*Math.sin(f*12+i*2))
        // Divert around a marble even while it sits directly on the
        // lid. Split the wake horizontally to retain the height of the
        // sheet and avoid reversing its motion at the equator.
        const margin=Math.hypot(l*.04*start.size,.00012)
        for(const {a:origin,span,r} of obstacles){
          const gap=r+margin
          for(let j=0;j<4;j++){
            const along=delta.subVectors(frame.position,origin).dot(span)/(span.lengthSq()||1)
            centre.copy(origin).addScaledVector(span,Math.max(0,Math.min(1,along)))
            delta.subVectors(frame.position,centre)
            if(delta.lengthSq()>=gap*gap)break
            const horizontal=Math.sqrt(Math.max(0,gap*gap-delta.y*delta.y))
            delta.y=0
            if(delta.lengthSq()<1e-12)delta.set(Math.cos(start.angle),0,Math.sin(start.angle))
            const height=frame.position.y
            frame.position.copy(centre).addScaledVector(delta.normalize(),horizontal).setY(height)
          }
        }
        frame.position.y=Math.max(land,frame.position.y)
      }
      frame.updateMatrix()
      paper.setMatrixAt(i,frame.matrix)
    }
    paper.instanceMatrix.needsUpdate=true
  })
}
