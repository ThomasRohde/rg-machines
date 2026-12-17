import {machine,onTrack,part} from '../src/collection/tools'
import type {Part} from '../src/model'
import {reach,terminal} from '../src/props/power-layout'

export function wireUp(parts:Part[],cell:Part,p:Part,reverse=false){
  for(const i of [0,1]){
    const lead=part('lead','lead'+i,[0,0,0],{material:i?'rubber':'red',
      ends:[terminal(cell,i),terminal(p,reverse?1-i:i)]})
    lead.length=reach(lead,parts)!+.026
    parts.push(lead)
  }
}

/** Roll the same marble at the two faces of a pleat. The ramp
 * ends before the sill so the threshold is part of the test. */
export function marbleRun(side:number,powered:boolean,height=.09,diameter=.037,x=powered?.128:.137){
  const show=part('curtains','show',[0,0,0])
  const length=.359,width=.078
  const ramp=part('ramp','ramp',[x,height,-side*(length*.5+.091)],{
    length,width,height:.103,profile:'straight',bend:0,yaw:-side*Math.PI*.5})
  const base=part('support','stool',[x,0,ramp.pos[2]],{length:length-.04,height,width,yaw:ramp.yaw})
  const ball=onTrack(ramp,'ball',diameter,.061,.089)
  ball.material='red'
  const parts=[show,ramp,ball,base]
  if(powered){
    const cell=part('battery','mains',[-.331,0,.224],{yaw:Math.PI,tune:{energy:90}})
    parts.push(cell)
    wireUp(parts,cell,show)
  }
  return machine('On the threshold',parts,2,'room')
}

/** An unfastened pair of performers. No cables across the stage. */
export function duet(){
  const show=part('curtains','velvet',[0,0,.186],{length:.746,height:.396,mass:.19,
    yaw:Math.PI,tune:{pull:6,brake:4.6}})
  const cell=part('battery','mains',[.258,0,-.013])
  const stage=part('stage','show',[0,0,-.072],{length:.34,height:.077,mass:.544,tune:{turns:1,speed:16}})
  const score=part('musicbox','score',[-.318,0,-.036],{tune:{latch:0,speed:15},material:'maple'})
  const parts=[cell,show,stage,score]
  wireUp(parts,cell,show)
  for(const s of [-1,1]){
    parts.push(part('penguin',s<0?'puck':'pip',[.074*s,stage.height,stage.pos[2]],{
      yaw:-Math.PI*(s>0?1-.362:.362),material:s<0?'red':'ivory',
      length:.101,mass:.109,tune:{ballast:78,lean:-14},
    }))
  }
  return machine('The Little Waltz',parts,4.5)
}
