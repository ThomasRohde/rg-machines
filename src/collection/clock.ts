import {part,machine,platform} from './tools'
import {shaft} from '../props/gearing'
import {orbit} from '../props/clock-layout'

export function clockmaker(){
  const yaw=Math.PI*.5,shelf=.198,height=.376-shelf
  const motor=part('clockmotor','motor',[-.441,shelf,.056],{yaw,height,tune:{brake:4.7,wind:6}})
  const flywheel=part('flywheel','wheel',[-.312,shelf,.056],{yaw,height,ends:[shaft(motor),null]})
  const pair=part('spur','pair',[-.174,shelf,0],{length:.084,yaw,height,ends:[shaft(flywheel),null],tune:{input:18,output:24}})
  const corner=part('bevel','corner',[.126,shelf,-.042],{yaw,height,ends:[shaft(pair),null],tune:{input:17,output:17}})
  const star=part('geneva','index',[.188,0,-.042],{height:.202,friction:.164,ends:[shaft(corner),null]})
  const {feedX,diameter,depth,exit}=orbit(star)
  const balls=Array.from({length:4},(_,i)=>part('marble','ball'+i,
    [star.pos[0]+feedX,star.height-depth*.5+.0001+i*(diameter+.0002),star.pos[2]],{length:diameter,mass:.009}))
  const mug=part('mug','mug',[star.pos[0]+exit[0],0,star.pos[2]+exit[2]+.012],{length:.127,height:.087})
  return machine('The Clockmaker',[motor,flywheel,pair,corner,star,...balls,mug,
    platform('chest',[-.225,0,.011],.51,.023,.237,'walnut'),
    platform('cap',[-.225,.173,.011],.539,.025,.256,'walnut'),
    platform('apron',[-.225,.15,.011],.514,.023,.231,'maple'),
    ...[-.443,-.008].flatMap((x,i)=>[-.072,.09].map((z,j)=>
      platform('leg-'+i+'-'+j,[x,.023,z],.05,.127,.053))),
  ],6.5)
}
