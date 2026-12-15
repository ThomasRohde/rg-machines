import {part,machine,onTrack,platform} from './tools'
import {button} from '../props/music-layout'

export function orchestra(){
  const z=.118
  const track=part('ramp','verse',[-.283,.094,z],{profile:'straight',bend:0,name:'Melody ramp',length:.411,height:.065,width:.053})
  const harp=part('kalimba','harp',[0,0,z+.022],{yaw:Math.PI*.5,height:.076,width:.129})
  // Allow for the sideways drift off the fifth tine. A short run can
  // just clip the button, and a still shorter run falls beside it.
  const box=part('musicbox','box',[.1752,0,0])
  box.pos[2]=z-button(box)[2]+.0007
  const pulse=part('ramp','pulse',[-.372,.166,-.099],{profile:'straight',bend:0,length:.234,height:.086,width:.058})
  const drum=part('snare','drum',[-.134,0,-.099],{length:.173,height:.079})
  const bells=part('tambourine','bells',[-.134,.0795,-.099],{length:.137,height:.026,mass:.039})
  return machine('The Kitchen Orchestra',[
    track,onTrack(track,'player',.031,.039,.08),harp,box,
    platform('bench',[-.283,.072,z],.386,.022,.064),
    ...[-.429,-.137].map((x,i)=>platform('foot-'+i,[x,0,z],.039,.072,.062,'maple')),
    pulse,onTrack(pulse,'beat',.031,.052,.134),drum,bells,
    platform('shelf',[-.372,.142,-.099],.207,.024,.064),
    ...[-.452,-.291].map((x,i)=>platform('leg-'+i,[x,0,-.099],.039,.142,.062,'maple')),
    part('gong','gong',[.373,0,.104],{height:.202}),
    part('singingbowl','bowl',[.068,0,-.114],{length:.178,height:.074}),
  ],6.5)
}
