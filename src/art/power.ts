import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { across,face,rotateX,sides,turn } from '../props/rig.ts'
import { leverRadius, sensor } from '../props/power-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { battery,bulb,connectors,gauge,incandescence,padSprings,pressurePad } from './circuit.ts'
export { connectors,terminals } from './circuit.ts'
import { Build } from './craft.ts'
import { drive,layer,ring,tube } from './detail.ts'
import { jumper } from './lead.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi
const paint=(p:Part):Surface=>p.material==='red'?'scarlet':'porcelain'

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
    case 'pad':return pressurePad(b,p,body)
  }
}

export function playPower(g:T.Group,p:Part,body:BodySpec){
  if(body.motion!=='fixed')return
  const d=p.length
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
  if(p.kind==='battery')return gauge(g,p)
  if(p.kind==='pad')return padSprings(g,p)
  if(p.kind==='lamp')return incandescence(g,p)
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
  if(p.kind==='coil'||p.kind==='solenoid'||p.kind==='motor'){
    const light=layer(g,b=>b.cylinder(.0031,.001,[0,.013,.035],'core'),true)
    drive(g,p,(part,_,take,t)=>{light.visible=powerAt(take,part.id,t)>.001})
  }
}
