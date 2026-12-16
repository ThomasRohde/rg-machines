import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { across,face,rotateX,sides } from '../props/rig.ts'
import { leverRadius } from '../props/power-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { battery,bulb,connectors,gauge,incandescence,padSprings,pressurePad } from './circuit.ts'
export { connectors,terminals } from './circuit.ts'
import { bar,pilot,playCoil,playReed,reed,winding } from './magnetic.ts'
import { Build } from './craft.ts'
import { drive,layer,ring,tube } from './detail.ts'
import { jumper } from './lead.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi
const paint=(p:Part):Surface=>p.material==='red'?'scarlet':'porcelain'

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
    case 'coil':pilot(b);return winding(b,p)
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
  if(p.kind==='lead')return jumper(g,p)
  if(p.kind==='reed')return playReed(g,p)
  if(p.kind==='coil')return playCoil(g,p)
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
  if(p.kind==='solenoid'||p.kind==='motor'){
    const light=layer(g,b=>b.cylinder(.0031,.001,[0,.013,.035],'core'),true)
    drive(g,p,(part,_,take,t)=>{light.visible=powerAt(take,part.id,t)>.001})
  }
}
