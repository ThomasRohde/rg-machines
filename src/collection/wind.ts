import {part,machine,platform} from './tools'
import {liftEye} from '../props/wind-layout'

export function gust(){
  const yaw=-.48,z=-.18,height=.416,x=-.031
  const fan=part('fan','fan',[-.497,0,-.091],{height:.137,length:.199})
  const screen=part('shutter','screen',[-.328,0,-.091],{height:.253,length:.236,tune:{opening:62}})
  const whistle=part('whistle','reed',[-.213,0,-.031],{yaw,length:.082,height:.146})
  const cart=part('sailcart','sail',[-.051,0,.055],{yaw})
  const bolt=part('bolt','catch',[x,height,z],{length:.177,mass:.009,height:.032,width:.021})
  const parachute=part('parachute','chute',[x-.078,0,z])
  parachute.pos[1]=height+bolt.height*.56+bolt.width*.22-liftEye(parachute)-parachute.length*.0375+.0001
  const cord=part('cord','pull',[0,0,0],{length:.541,width:.0022,ends:[
    {part:'sail',body:'0',local:[.082,.031,0]},
    {part:'catch',body:'0',local:[.084,0,0]},
  ]})
  return machine('A Gust of Wind',[fan,screen,whistle,cart,bolt,parachute,cord,
    part('chime','note',[-.09,0,z],{length:.063,width:.132}),
    platform('base',[.125,0,z],.128,.021,.106),
    platform('pier',[.125,.021,z],.036,height-.032,.04,'maple'),
    platform('cap',[.044,height-.011,z],.233,.011,.052),
  ],3.2)
}
