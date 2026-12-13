import { part,onTrack,machine,platform } from './tools'
import { wheel } from '../props/wire-layout'
import { eyelets,span } from '../props/anchors'
import { cable } from '../props/cables'

export function highWire(){
  const rig=part('pulley','pulley',[-.18,0,0],{width:.192,height:.687,yaw:Math.PI/2})
  const radius=wheel(rig)
  rig.pos[2]=-radius
  const basket=part('basket','basket',[-.18,.213,-radius*2],{mass:.042,width:.117})
  const gate=part('weight','gate',[-.18,.218,0],{name:'Brass gate',mass:.089,length:.034,height:.062})
  rig.ends=[eyelets(gate).find(e=>e.label==='Top')!.eye,eyelets(basket)[0].eye]
  rig.length=cable(rig,...span(rig,[gate,basket])).length+.044
  const track=part('ramp','ramp',[-.37,.218,0],{length:.312,height:.134,bend:0,profile:'straight',width:.071})
  const marble=onTrack(track,'ball',.038,.052,.25)
  const mat=part('trampoline','bounce',[.076,0,0],{length:.212,height:.072})
  const stop=part('doorstop','twang',[.276,.082,0],{height:.12})
  return machine('High Wire',[
    rig,basket,gate,track,marble,mat,stop,
    part('weight','load',[-.18,.482,-radius*2-.022],{name:'Basket load',length:.033,height:.043,mass:.126}),
    platform('landing',[.31,0,0],.125,.082,.14,'maple'),
    platform('bench',[-.329,.2,0],.402,.018,.104,'maple'),
    platform('bench-l',[-.487,0,0],.041,.2,.102),
    platform('bench-r',[-.155,0,0],.041,.2,.102),
  ],2.7)
}
