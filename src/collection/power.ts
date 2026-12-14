import type { Part } from '../model'
import { terminal, crankEye, reach } from '../props/power-layout'
import { part, machine, platform } from './tools'

export function power(){
  const battery=part('battery','pack',[-.512,0,.154],{tune:{energy:6.1}})
  const start=part('magnet','starter',[-.305,.359,.104],{tune:{field:51}})
  const relay=part('reed','relay',[-.305,.128,0],{tune:{threshold:1.1}})
  const latch=part('coil','latch',[-.433,.128,0],{tune:{strength:96}})
  const bulb=part('lamp','bulb',[-.123,0,-.112])
  const motor=part('motor','winch',[.081,0,-.105],{height:.284,length:.159,tune:{ratio:78,brake:22.3}})
  const cargo=part('magnet','cargo',[.081,.002,-.022],{mass:.072,tune:{field:26}})
  const ear=part('reed','ear',[.214,.119,-.092],{tune:{threshold:1.3}})
  const buzz=part('buzzer','buzz',[.321,0,.025])
  const cord=part('cord','haul',[.081,0,-.022],{length:.201,ends:[
    {part:motor.id,body:'0',local:crankEye(motor)},{part:cargo.id,body:'0',local:[0,cargo.height*.5,0]}]})
  const parts=[battery,start,relay,latch,bulb,motor,cargo,ear,buzz,cord,
    platform('rostrum',[-.37,0,0],.262,.128,.094),platform('post',[.214,0,-.092],.092,.119,.094)]
  const lead=(id:string,a:Part,i:number,b:Part,j:number)=>{
    const wire=part('lead',id,[0,0,0],{ends:[terminal(a,i),terminal(b,j)],material:i===1&&j===1?'rubber':'red'})
    // Tie the feeds close to the back of the hoist. Bow the two long
    // returns toward the front of the bench, outside the starter's fall.
    const reserve=a===battery && b===bulb?1.23:
      b===motor?1.011:b===ear?1.047:a===battery && b===buzz?1.024:1.08
    wire.length=Math.ceil(reach(wire,parts)!*reserve*1000)*.001
    parts.push(wire)
  }
  lead('live',battery,0,relay,0)
  lead('seal',relay,1,latch,0)
  lead('feed',relay,1,bulb,0)
  lead('earth',battery,1,latch,1)
  lead('return',battery,1,bulb,1)
  lead('drive',bulb,0,motor,0)
  lead('back',bulb,1,motor,1)
  lead('sense',motor,0,ear,0)
  lead('ringer',ear,1,buzz,0)
  lead('out',battery,1,buzz,1)
  return machine('The Invisible Hand',parts,3.2)
}
