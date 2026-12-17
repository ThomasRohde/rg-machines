import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { hoops,jingle,jingleTrack,lean,neckRadius,neckStart,shoulderAngle,stations } from '../props/percussion.ts'
import { across,face,sides,turn,yaw } from '../props/rig.ts'
import { Turning } from '../props/turning.ts'
import type { Build } from './craft.ts'
import { drive,own } from './detail.ts'
import { surface,type Surface } from './materials.ts'
import { finishTurning } from './turning.ts'

const tau=2*Math.PI,zero:V3=[0,0,0]
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material

function drum(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=colour(p)
  if(body.motion!=='fixed'){
    // A sliding tension hoop. Even at full rebound the skirt still runs
    // inside the shell and the playing surface ends at the contact plane.
    b.turn([[0,-h*.025],[d*.436,-h*.025],[d*.445,-h*.018],
      [d*.4495,h*.019],[d*.447,h*.023],[d*.441,h*.025],[0,h*.025]],'sailcloth',112)
    b.turn([[d*.437,-h*.103],[d*.445,-h*.103],[d*.449,-h*.096],
      [d*.449,h*.017],[d*.44,h*.017],[d*.437,-h*.103]],'linen',112)
    for(const [a,w] of [[.382,.003],[.396,.009],[.415,.003]]){
      const t=h*.025
      b.turn([[d*(a+w),t*.998],[d*(a+w),t+.000018],[d*a,t+.000018],
        [d*a,t*.998]],'linen',112)
    }
    return
  }
  // The lower bearing hoop supports both the shell and the resonant
  // membrane. The snare wires run between two saddles clear of the bench.
  b.turn([[d*.431,0],[d*.467,0],[d*.473,h*.009],[d*.473,h*.096],
    [d*.427,h*.096],[d*.427,h*.012],[d*.431,0]],'walnut',112)
  b.cylinder(d*.429,h*.036,[0,h*.066,0],'linen',112)
  for(const s of sides)b.box([d*.052,h*.028,d*.222],[d*.411*s,h*.036,0],'bronze',Math.min(h*.008,d*.006))
  const wire=Math.min(h*.005,d*.003)
  for(let i=-5;i<=5;i++)
    b.at([0,h*.048-wire,d*.017*i],across,()=>b.cylinder(wire,d*.79,zero,'satin',12))
  b.turn([[d*.452,h*.074],[d*.491,h*.074],[d*.491,h*.961],[d*.452,h*.961],[d*.452,h*.074]],m,112)
  for(const y of [.107,.942]){
    b.at([0,h*y,0],undefined,()=>{
      b.turn([[d*.451,-h*.041],[d*.501,-h*.041],[d*.508,-h*.034],[d*.508,h*.034],
        [d*.501,h*.041],[d*.451,h*.041],[d*.451,-h*.041]],'satin',112)
      b.turn([[d*.507,-h*.012],[d*.511,-h*.008],[d*.511,h*.008],
        [d*.507,h*.012],[d*.507,-h*.012]],'brass',112)
    })
  }
  for(const y of [.166,.882])b.turn([[d*.49,h*(y-.009)],[d*.493,h*(y-.006)],
    [d*.493,h*(y+.006)],[d*.49,h*(y+.009)]],'brass',112)
  for(let j=0;j<10;j++)b.at(zero,yaw(tau*j/10),()=>{
    const r=Math.min(d*.02,h*.045)
    b.cylinder(d*.009,h*.793,[0,h*.523,d*.501],'satin',24)
    b.at([0,h*.516,d*.501],undefined,()=>{
      b.turn([[0,-h*.129],[d*.017,-h*.129],[d*.024,-h*.118],[d*.024,-h*.081],
        [d*.021,-h*.069],[d*.021,h*.069],[d*.024,h*.081],[d*.024,h*.118],
        [d*.017,h*.129],[0,h*.129]],'brass',32)
      b.box([d*.061,h*.126,d*.018],[0,0,-d*.008],'bronze',Math.min(h*.018,d*.006),3)
    })
    b.screw([0,h*.983,d*.486],r,undefined,'steel')
    b.screw([0,h*.516,d*.522],Math.min(d*.014,h*.04),face,'steel')
  })
}

function frame(b:Build,p:Part){
  const d=p.length,{rail,shoulder,depth,gap,pin}=jingle(p),slot=p.height-2*rail
  finishTurning(b,hoops(p))
  for(let i=0;i<stations;i++){
    const [x,,z]=pin(i)
    b.cylinder(d*.0075,slot+rail,[x,0,z],'satin',24)
    for(const a of sides){
      const y=gap*.5+depth
      b.cylinder(d*.014,shoulder+rail*.3,[x,a*(y+(shoulder+rail*.3)/2),z],'bronze',32)
    }
    b.at(pin(i+.5),yaw((i+.5)*tau/stations),()=>{
      b.box([d*.069,slot+rail*.62,d*.094],zero,colour(p),Math.min(d*.009,rail*.29),3)
      b.screw([0,0,d*.047],Math.min(d*.021,slot*.285),face)
    })
  }
}

export function jingleProfile(p:Part){
  const {depth,radius:r}=jingle(p),bore=p.length*.009
  // The lip returns to a rounded edge. Only that edge touches its
  // opposite number. The dished centre clears the two pin shoulders.
  return [
    [bore,depth*.79],[r*.24,depth*.78],[r*.4,depth*.68],[r*.61,depth*.408],
    [r*.841,depth*.067],[r*.906,depth*.012],[r*.952,0],[r*.989,depth*.016],
    [r,depth*.061],[r,depth*.218],[r*.978,depth*.253],[r*.897,depth*.264],
    [r*.823,depth*.318],[r*.605,depth*.649],[r*.435,depth*.876],[r*.349,depth*.949],
    [r*.248,depth],[bore,depth],[bore,depth*.79],
  ]
}

export function playJingles(g:T.Group,p:Part){
  const {gap,pin}=jingle(p)
  const geo=new T.LatheGeometry(jingleProfile(p).map(([x,y])=>new T.Vector2(x,y)),48)
  const plates=new T.InstancedMesh(geo,surface('brass'),stations*2)
  plates.frustumCulled=false
  plates.castShadow=true
  plates.receiveShadow=true
  g.add(plates)
  own(g,()=>{geo.dispose();plates.dispose()})
  let last:Take|undefined,travel:ReturnType<typeof jingleTrack>|undefined
  const offsets=new Float32Array(stations*2)
  const matrix=new T.Matrix4()
  drive(g,p,(part,_,take,t)=>{
    if(last!==take){
      travel=take?jingleTrack(part,take):undefined
      last=take
    }
    if(travel)travel(t,offsets)
    else offsets.fill(-gap/2)
    for(let i=0;i<stations;i++){
      const [x,,z]=pin(i)
      for(let j=0;j<2;j++){
        const k=i*2+j
        matrix.makeRotationX(j?0:Math.PI).setPosition(x,offsets[k],z)
        plates.setMatrixAt(k,matrix)
      }
    }
    plates.instanceMatrix.needsUpdate=true
  })
}

/** A single sealed turning. The diamond pattern replaces triangles of
 * the spherical surface so its corners cannot lift or cut into the paint. */
export function shaker(p:Part){
  const n=14*12,s=new Turning(n),d=p.length,coat=colour(p)
  const trim=p.material==='maple'?'walnut':'scarlet'
  let prev=s.row(0,-d*.5035)
  function row(x:number,r:number,m:Surface,diamond=-1){
    const next=s.row(r*d,x*d)
    if(diamond<0)s.strip(prev,next,m)
    else for(let j=0;j<n;j++){
      const end=(j+1)%n,u=j%12-5.5,v=diamond-3.5
      const mark=Math.floor(j/12)%2?'scarlet':'teal'
      const paint=(k:number)=>Math.abs(u)+Math.abs(v)+k<4?mark:m
      const k=Math.sign(u)*.5
      if(u*v<0){
        s.triangle(prev[j],prev[end],next[end],paint(k))
        s.triangle(next[j],prev[j],next[end],paint(-k))
      }else{
        s.triangle(prev[j],prev[end],next[j],paint(-k))
        s.triangle(next[j],prev[end],next[end],paint(k))
      }
    }
    prev=next
  }
  for(let i=1;i<=26;i++){
    const a=-tau*.25+(tau*.25+Math.acos(.05/.0635))*i/26
    row(-.44+.0635*Math.sin(a),.0635*Math.cos(a),'maple')
  }
  for(const x of [-.373,-.179]){
    row(x,.05,'maple')
    row(x+.004,.05,'brass')
    row(x+.022,.05,trim)
    row(x+.031,.05,'maple')
    row(x+.041,.05,trim)
    row(x+.045,.05,'brass')
  }
  row(-.024,.05,'maple')
  row(-.021,.053,'bronze')
  row(-.021,.063,'bronze')
  row(-.017,neckRadius,'brass')
  row(-.007,neckRadius,'brass')
  row(-.001,neckRadius,'bronze')
  row(.023,neckRadius,'brass')
  row(neckStart,neckRadius,'bronze')

  const arc=(a:number,m:Surface,diamond=-1)=>row(.291+.211*Math.sin(a),.211*Math.cos(a),m,diamond)
  const lat=.199
  for(let i=0;i<=7;i++)arc(shoulderAngle+(-lat-.096-shoulderAngle)*i/7,coat)
  arc(-lat-.072,'brass')
  arc(-lat-.029,'ivory')
  arc(-lat,'sunflower')
  for(let i=0;i<8;i++)arc(lat*((i+1)*.25-1),'sunflower',i)
  arc(lat+.029,'sunflower')
  arc(lat+.072,'ivory')
  arc(lat+.096,'brass')
  for(let i=1;i<25;i++)arc(lat+.096+(tau*.25-lat-.096)*i/25,coat)
  row(.502,0,coat)
  return s
}

export function drawPercussion(b:Build,p:Part,body:BodySpec){
  if(p.kind==='snare')drum(b,p,body)
  else if(p.kind==='tambourine')frame(b,p)
  else b.at(zero,turn(lean-Math.PI/2),()=>finishTurning(b,shaker(p)))
}
