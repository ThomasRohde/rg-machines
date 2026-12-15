import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { across,face,rotateX,sides,turn } from '../props/rig.ts'
import { bends, leverRadius, post, sensor } from '../props/power-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { Build } from './craft.ts'
import { drive,layer,ring,strand,tube } from './detail.ts'
import { ribbonEnds } from './wish.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi
const paint=(p:Part):Surface=>p.material==='red'?'scarlet':'porcelain'

export function connectors(b:Build,p:Part){
  const {length:d,width:w,material:m}=p
  const wood=m==='walnut'||m==='maple'?m:'walnut'
  b.box([d*.973,.004,w*.966],[0,.002,0],'ebony',.0018)
  b.box([d,.009,w],[0,.0075,0],wood,.0021)
  for(const s of sides)for(const z of [-.038,.038])b.screw([s*(d*.5-.005),.012,z],.0025)
  terminals(b)
}

export function terminals(b:Build){
  for(const i of [0,1]){
    const [x,,z]=post(i)
    b.at([x,.012,z],undefined,()=>{
      b.cylinder(.0075,.003,[0,.0015,0],'brass')
      b.cylinder(.0065,.007,[0,.006,0],i?'rubber':'scarlet',16)
      b.cylinder(.004,.004,[0,.011,0],'brassRim')
      b.cylinder(.0063,.004,[0,.014,0],i?'rubber':'scarlet',12)
      b.cylinder(.003,.0003,[0,.0161,0],'brass')
      b.cylinder(.0019,.0004,[0,.0163,0],'soot')
    })
    b.box([.007,.0004,.0015],[x,.0123,.0433],'parchment',0)
    if(i===0)b.box([.0015,.0004,.0058],[x,.0123,.0433],'parchment',0)
  }
}

function bar(b:Build,p:Part){
  const {length:d,height:h,width:w}=p
  for(const s of sides){
    const m=s>0?'scarlet':p.material==='red'?'cerulean':'steel'
    b.box([d*.492,h,w],[s*d*.246,0,0],m,.0014)
    b.box([.0015,h*.97,w*.96],[s*(d*.492+.00037),0,0],'steel',.0006)
    b.box([.001,h+.0002,w+.0002],[s*d*.425,0,0],'brassRim',.0004)
    const x=s*d*.294
    // Painted pole marks on both faces, applied in the bar's local frame.
    for(const z of sides)b.at([x,0,z*w*.5],undefined,()=>{
      const c=m==='steel'?'ink':'ivory'
      if(s>0){
        for(const a of sides)b.box([.0011,.008,.00034],[a*.0029,0,0],c,.00011)
        b.at([0,0,0],turn(.635),()=>b.box([.0011,.0097,.00034],[0,0,0],c,0))
      }else{
        const line:V3[]=[[.0026,.0023,0],[.0016,.0036,0],[-.0019,.0035,0],
          [-.0027,.0015,0],[.0024,-.0012,0],[.0024,-.0031,0],[-.0011,-.0038,0],[-.0027,-.0024,0]]
        tube(b,line,.00063,c,16)
      }
    })
  }
  b.box([d*.098,h+.00045,w+.00045],[0,0,0],p.material==='red'?'ivory':'rubber',.001)
  b.cylinder(.0027,.0013,[0,h*.5+.0004,0],'brass')
  ring(b,[0,h*.5+.0024,0],.00235,.00068,'brassRim')
}

function battery(b:Build,p:Part){
  const d=p.length
  for(const s of sides){
    b.box([d*.084,.028,.055],[s*d*.43,.026,-.012],'green',.002)
    for(const z of [-.032,.008])b.screw([s*d*.43,.04,z],.0032,undefined,'steel')
  }
  for(let i=0;i<3;i++){
    const s=i===1?-1:1
    b.at([0,.027,-.03+i*.018],across,()=>{
      b.cylinder(.0085,d*.765,[0,0,0],'ink',32)
      b.cylinder(.00857,d*.196,[0,s*d*.274,0],'bronze')
      b.cylinder(.00864,d*.135,[0,s*d*.284,0],'sunflower')
      b.cylinder(.00864,d*.017,[0,-s*d*.317,0],'teal')
      for(const end of sides){
        b.cylinder(.0074,.001,[0,end*d*.382,0],'steel')
        b.cylinder(.0039,.0015,[0,end*d*.388,0],'brassRim')
        ring(b,[0,end*d*.37,0],.00826,.00049,'brassRim',face)
      }
      b.box([.00035,.006,.0014],[-.00864,s*d*.284,0],'ink',0)
      b.box([.00035,.0014,.006],[-.00864,s*d*.284,0],'ink',0)
      for(let j=0;j<4;j++)b.at([-.00853,-s*d*.016+(j-2)*.005,0],rotateX(.469),
        ()=>b.box([.00033,.0027,.007],[0,0,0],'ivory',0))
    })
  }
  b.box([.027,.013,.017],[0,.0184,.032],'rubber',.0016)
  b.at([0,.026,.032],turn(p.tune!.enabled?.24:-.24),()=>{
    b.box([.022,.008,.014],[0,0,0],p.tune!.enabled?'teal':'scarlet',.0021)
    b.box([.001,.0004,.005],[-.005,.004,0],'ivory')
    ring(b,[.005,.004,0],.002,.00047,'ivory',face)
  })
}

function reed(b:Build,p:Part){
  const d=p.length
  b.at(sensor,across,()=>{
    b.cylinder(.0069,d*.61,[0,0,0],'clear')
    for(const s of sides){
      b.add(new T.SphereGeometry(1,24,16).scale(.0069,d*.045,.0069).translate(0,s*d*.302,0),'clear')
      ring(b,[0,s*d*.292,0],.0063,.0007,'steel',face)
      b.cylinder(.0014,d*.257,[0,s*d*.314,0],'brassRim')
      b.cylinder(.003,d*.028,[0,s*d*.328,0],'bronze')
    }
  })
  for(const s of sides){
    b.box([d*.074,.026,.017],[s*d*.382,.025,-.009],'brass',.0015)
    b.screw([s*d*.382,.038,-.009],.0027)
    tube(b,[[s*d*.382,.024,-.009],[s*d*.401,.017,.007],
      [s*.026,.013,.019],[s*.026,.014,.032]],.0008,'bronze',15)
  }
}

function winding(b:Build,p:Part){
  const d=p.length,coil=p.kind==='coil',n=Math.round(d*156)
  const l=d*(coil?.713:.61),r=coil?.0211:.0193
  const origin:V3=coil?[0,.037,-.011]:[-d*.096,.036,-.012]
  b.at(origin,across,()=>{
    b.cylinder(r*.912,l,[0,0,0],'bronze',44)
    const path:V3[]=Array.from({length:12*n+1},(_,i)=>{
      const a=i*pi/6
      return [r*Math.cos(a),l*.904*(i/(12*n)-.5),r*Math.sin(a)]
    })
    tube(b,path,r*.086,'bronze',n*13)
    for(const s of sides){
      b.cylinder(r*1.096,l*.066,[0,s*l*.471,0],p.material)
      ring(b,[0,s*l*.445,0],r*1.025,.00155,'rubber',face)
      b.cylinder(.0129,.004,[0,s*l*.5,0],'rubber')
      b.cylinder(.0109,.006,[0,s*l*.5,0],'brassRim')
    }
    if(coil){
      b.cylinder(.0122,d*.996,[0,0,0],'steel')
      for(const s of sides)b.cylinder(.01235,d*.044,[0,s*d*.443,0],s>0?'scarlet':'cerulean')
    }
  })
  for(const s of sides){
    const x=origin[0]+s*l*.377
    b.box([l*.114,.014,.024],[x,.019,origin[2]],p.material,.0014)
    tube(b,[[x,.035,origin[2]+r],[x,.019,.016],[s*.026,.014,.02],[s*.026,.013,.034]],
      .00103,'bronze',16)
  }
}

function bulb(b:Build,p:Part){
  const h=p.height
  b.at([0,0,-.01],undefined,()=>{
    b.turn([[0,.012],[.023,.012],[.023,.015],[.021,.017],[.017,.02],
      [.014,h-.074],[.013,h-.073],[0,h-.073]],'porcelain')
    ring(b,[0,.016,0],.021,.0011,'brass',face)
    b.cylinder(.0138,.011,[0,h-.069,0],'brass')
    for(let i=0;i<4;i++)ring(b,[0,h-.073+i*.00261,0],.0138,.00088,'brassRim',face)
    b.turn([[.012,h-.064],[.013,h-.062],[.013,h-.059],[.0165,h-.056],
      [.022,h-.052],[.027,h-.046],[.03,h-.037],[.0305,h-.029],[.029,h-.021],
      [.025,h-.013],[.018,h-.0055],[.01,h-.0017],[0,h]],'clear',56)
    b.cylinder(.0042,.021,[0,h-.053,0],'clear')
    for(const s of sides)tube(b,[[s*.002,h-.063,0],[s*.002,h-.044,0],
      [s*.009,h-.038,-.0001],[s*.009,h-.025,0]],.00066,'steel',16)
    tube(b,filament(h),.00055,'bronze',54)
    for(const a of [-1.3,1.66])tube(b,Array.from({length:10},(_,i)=>{
      const u=.19+i*.084
      return [.0307*Math.cos(a)*Math.sin(u),h-.0305+.0307*Math.cos(u),.0307*Math.sin(a)*Math.sin(u)]
    }),.00044,'warmWhite',12)
  })
}
const filament=(h:number):V3[]=>Array.from({length:55},(_,i)=>
  [i*.018/54-.009,h-.025+.00132*Math.cos(i*pi/3),.00056*Math.sin(i*pi/3)])

function sounder(b:Build,p:Part){
  b.at([0,0,-.011],undefined,()=>{
    b.turn([[0,.012],[.031,.012],[.031,.017],[.029,.02],[.029,.043],[.028,.046],[.024,.049],
      [.018,.049],[.017,.046],[.016,.031],[0,.031]],paint(p))
    b.cylinder(.0171,.002,[0,.04,0],'rubber')
    ring(b,[0,.019,0],.029,.00125,'brass',face)
    ring(b,[0,.048,0],.018,.0011,'brassRim',face)
    for(let i=-3;i<=3;i++)
      b.box([Math.sqrt(.019**2-(i*.005)**2)*2,.0014,.002],[0,.049,i*.005],'brass',.0006)
    for(let i=0;i<5;i++){
      const a=i*tau/5
      b.screw([.022*Math.cos(a),.049,.022*Math.sin(a)],.0019)
    }
  })
}

function motor(b:Build,p:Part,fixed:boolean){
  const h=p.height,d=p.length,m=p.material
  if(fixed){
    b.box([.037,h-.013,.022],[0,h*.5+.006,-.026],'green',.0036)
    b.box([.049,.013,.031],[0,.0185,-.026],m,.0028)
    for(const s of sides){
      b.box([.002,h-.043,.002],[s*.013,h*.5,-.0148],'brassRim',.0005)
      tube(b,[[s*.023,.017,.032],[s*.024,.022,-.007],[s*.017,h*.43,-.023],[s*.018,h,-.024]],
        .0014,s===1?'rubber':'scarlet',26)
    }
    b.at([0,h,-.017],face,()=>{
      b.cylinder(.03,.051,[0,0,0],m)
      for(const s of sides){
        b.cylinder(.0306,.0065,[0,s*.022,0],'green')
        ring(b,[0,s*.021,0],.0308,.0012,'brass',face)
        for(let i=0;i<6;i++)b.screw([.024*Math.sin(i*pi/3),s*.0255,.024*Math.cos(i*pi/3)],.0026,s===-1?rotateX(pi):undefined)
      }
      b.cylinder(.012,.017,[0,.028,0],m)
      b.cylinder(.006,.036,[0,.046,0],'steel')
    })
    return
  }
  b.at([0,0,.048],face,()=>{
    b.cylinder(.5*d,.012,[0,0,0],'green',64)
    ring(b,[0,.0055,0],d*.487,.0019,m,face,64)
    ring(b,[0,.0055,0],d*.456,.00094,'brassRim',face,64)
    for(let i=0;i<24;i++){
      const a=i*tau/24
      const x=Math.sin(a),z=Math.cos(a)
      b.cylinder(d*(i%6?.006:.014),.0014,[x*d*.412,.006,z*d*.412],'brassRim',10)
      if(i%4===2)b.cylinder(d*.081,.00125,[d*.277*x,.0063,d*.277*z],m,20)
    }
    b.cylinder(d*.147,.021,[0,.005,0],m,28)
  })
  b.box([.014,leverRadius(p),.005],[0,-leverRadius(p)*.5,.057],'scarlet',.002)
  b.screw([0,0,.064],d*.066,face,'steel')
  b.at([0,-leverRadius(p),.067],face,()=>{
    b.cylinder(.006,.032,[0,0,0],m)
    b.cylinder(.0075,.003,[0,.011,0],'scarlet')
    b.screw([0,.016,0],.0058)
  })
}

export function drawPower(b:Build,p:Part,body:BodySpec){
  const {length:d}=p
  if(p.kind==='magnet')return bar(b,p)
  if(p.kind==='lead')return
  const fixed=body.motion==='fixed'
  if(fixed)connectors(b,p)
  switch(p.kind){
    case 'reed':return reed(b,p)
    case 'coil':return winding(b,p)
    case 'battery':return battery(b,p)
    case 'lamp':return bulb(b,p)
    case 'buzzer':return sounder(b,p)
    case 'motor':return motor(b,p,fixed)
    case 'solenoid':
      if(fixed)return winding(b,p)
      b.at([0,0,0],across,()=>{
        b.cylinder(.007,d*.839,[0,-d*.017,0],'steel')
        b.cylinder(.016,d*.068,[0,d*.433,0],p.material)
        b.cylinder(.0162,d*.018,[0,d*.459,0],'rubber')
        b.cylinder(.004,.0005,[0,d*.467,0],'brassRim')
      })
      break
    case 'pad':
      if(fixed){
        b.box([d*.869,.006,.057],[0,.015,-.011],'rubber',.003)
        for(const s of sides)b.cylinder(.007,.009,[s*d*.316,.022,-.011],'steel')
      }else{
        b.box([d*.899,.012,.058],[0,0,0],paint(p),.0044)
        b.box([d*.795,.001,.048],[0,.006,0],'green',.00048)
        for(let i=-4;i<=4;i++)b.box([d*.03,.0011,.041],[i*d*.083,.0067,0],'teal',.0005)
        for(const s of sides)b.cylinder(.008,.009,[s*d*.316,-.008,-.001],'brass')
      }
  }
}

function jumper(g:T.Group,p:Part){
  const w=p.width
  const path=strand(g,p.material==='red'?'scarlet':'rubber',34,8)
  const clips=[0,1].map(()=>layer(g,b=>{
    b.cylinder(.0024,.006,[0,.0007,0],'brassRim')
    b.cylinder(.0045,.004,[0,.004,0],p.material==='red'?'scarlet':'rubber',12)
    b.cylinder(.003,.003,[0,.0073,0],'brass')
  }))
  const spark=layer(g,b=>b.ball(w*.81,[0,0,0],'flame',12),true)
  const a=new T.Vector3(),b=new T.Vector3(),rise=new T.Vector3(),side=new T.Vector3()
  const curve=(v:T.Vector3,u:number)=>{
    v.lerpVectors(a,b,u).addScaledVector(rise,Math.sin(pi*u)).addScaledVector(side,Math.sin(tau*u))
  }
  let previous=''
  drive(g,p,(part,groups,take,t)=>{
    const [left,right]=ribbonEnds(g,groups,part)
    const full=left.distanceTo(right)
    const loose=!part.ends!.some(Boolean)
    const cut=!loose && full>part.length+.0001
    const key=[...left.toArray(),...right.toArray(),part.length,loose,cut].join(',')
    if(key!==previous){
      previous=key
      a.copy(left);b.copy(right)
      if(cut)b.lerpVectors(a,b,part.length/full)
      if(loose){
        a.x*=.844;b.x*=.844
        a.y=b.y=.005
      }
      const [lobe,twist]=bends(part,a.distanceTo(b),b.z-a.z,loose)
      rise.fromArray(lobe)
      side.fromArray(twist)
      clips.forEach((clip,i)=>{
        const v=i?b:a
        clip.position.copy(v)
        const free=!part.ends![i]||(cut && i)
        clip.rotation.z=free?(i?-1:1)*pi/2:0
        if(!free)v.y+=.007
      })
      path(w*.5,curve)
    }
    const current=powerAt(take,part.id,t,1)
    spark.visible=!!current&&!cut
    if(spark.visible){
      const u=(t*1.23)%1
      curve(spark.position,current>0?u:1-u)
    }
  })
}

export function playPower(g:T.Group,p:Part,body:BodySpec){
  if(body.motion!=='fixed')return
  const {length:d,height:h}=p
  if(p.kind==='lead')return jumper(g,p)
  if(p.kind==='reed'){
    const arms=sides.map(s=>layer(g,b=>{
      b.box([d*.262,.0013,.0036],[-s*d*.124,0,0],'brass',.00055)
      b.cylinder(.00178,.0011,[-s*d*.247,-s*.00071,0],'steel')
    }))
    drive(g,p,(part,_,take,t)=>{
      const closed=powerAt(take,part.id,t)
      arms.forEach((a,i)=>{
        a.position.set(sides[i]*d*.247,sensor[1]+sides[i]*.0031,sensor[2])
        a.rotation.z=(closed?.00197:.00034)/(d*.247)
      })
    })
    return
  }
  if(p.kind==='battery'){
    const unit=d*.101
    const bars=Array.from({length:6},(_,i)=>layer(g,b=>
      b.box([unit*.826,.0039,.0006],[(i-2.5)*unit,.0074,.047],i?'teal':'scarlet',.0006)))
    drive(g,p,(part,_,take,t)=>{
      const level=take?powerAt(take,part.id,t):Number(part.tune!.energy>0)
      bars.forEach((el,i)=>el.visible=level*6>i)
    })
    return
  }
  if(p.kind==='lamp'){
    const tungsten=layer(g,b=>tube(b,filament(h).map(([x,y,z])=>[x,y,z-.01]),.00123,'core',64),true)
    const pearl=layer(g,b=>{
      for(const r of [.010,.015,.022,.026,.031,.034,.039])b.ball(r,[0,0,0],'glow',36)
    },true)
    pearl.position.set(0,h-.028,-.01)
    drive(g,p,(part,_,take,t)=>{
      const bright=powerAt(take,part.id,t)
      tungsten.visible=bright>.005
      pearl.visible=bright>.014
      pearl.scale.setScalar(Math.sqrt(bright))
    })
    return
  }
  if(p.kind==='buzzer'){
    const diaphragm=layer(g,b=>b.cylinder(.0154,.001,[0,0,0],'brassRim'))
    const light=layer(g,b=>b.cylinder(.0031,.001,[0,.013,.035],'core'),true)
    diaphragm.position.set(0,.043,-.011)
    drive(g,p,(part,_,take,t)=>{
      const level=powerAt(take,part.id,t)
      light.visible=level>0
      diaphragm.position.y=.043+level*.0021*Math.sin(t*tau*part.tune!.pitch)
    })
    return
  }
  if(p.kind==='pad'||p.kind==='coil'||p.kind==='solenoid'||p.kind==='motor'){
    const light=layer(g,b=>b.cylinder(.0031,.001,[0,.013,.035],'core'),true)
    drive(g,p,(part,_,take,t)=>{light.visible=powerAt(take,part.id,t)>.001})
  }
}
