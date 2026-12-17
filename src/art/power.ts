import type * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { actuator,plunger,sounder } from './actuators.ts'
import { battery,bulb,connectors,gauge,incandescence,padSprings,pressurePad } from './circuit.ts'
export { connectors,terminals } from './circuit.ts'
import { bar,pilot,playCoil,playReed,reed,winding } from './magnetic.ts'
import { motor } from './motor.ts'
import type { Build } from './craft.ts'
import { jumper } from './lead.ts'

export function drawPower(b:Build,p:Part,body:BodySpec){
  if(p.kind==='magnet')return bar(b,p)
  if(p.kind==='lead')return
  const fixed=body.motion==='fixed'
  if(fixed){
    connectors(b,p)
    if(p.kind==='motor'||p.kind==='solenoid'||p.kind==='coil'||p.kind==='buzzer')pilot(b)
  }
  switch(p.kind){
    case 'reed':return reed(b,p)
    case 'coil':return winding(b,p)
    case 'battery':return battery(b,p)
    case 'lamp':return bulb(b,p)
    case 'buzzer':return sounder(b,p)
    case 'motor':return motor(b,p,fixed)
    case 'solenoid':return plunger(b,p,fixed)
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
  if(p.kind==='buzzer'||p.kind==='solenoid'||p.kind==='motor')return actuator(g,p)
}
