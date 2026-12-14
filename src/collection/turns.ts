import type {Part} from '../model'
import {part,platform,machine} from './tools'
import {railPosition,railStart} from '../props/turns-layout'

export function railBall(rail:Part,id:string,d:number,u=railStart(rail)) {
  const pos=railPosition(rail,d,u)
  return part('marble',id,pos,{length:d,mass:.19,bounce:.044})
}
export function impossibleTurn(){
  const loop=part('loop','loop',[-1,1.18,0],{length:.682,width:.131,height:1.59})
  const spiral=part('spiral','helix',[-.327,.341,.592],{length:.936,width:.204,height:.785,tune:{turns:2}})
  return machine('The Impossible Turn',[
    loop,railBall(loop,'blue',.057),spiral,{...railBall(loop,'red',.057,12/209),material:'red'},
    platform('stop',[-.084,.225,.048],.034,.369,.174),
    part('tube','tube',[-.195,.221,.048],{length:.17,height:.13}),
    part('switchtrack','switch',[-.195,0,.048],{length:.324,height:.102,width:.144,mass:.059,tune:{spring:.92}}),
    platform('trestle',[-1.661,1.139,0],2.08,.041,.403,'maple'),
    platform('pier-l',[-2.473,0,0],.133,1.139,.31),
    platform('pier-r',[-1.125,0,0],.133,1.139,.31),
    platform('stand',[-.327,0,.592],.138,.341,.138),
    platform('post',[-.084,0,-.07],.034,.23,.062),
    platform('shelf',[-.208,.206,-.071],.214,.015,.087,'maple'),
    part('bell','right',[.268,0,.018],{length:.108}),
    part('chime','left',[-.564,0,.048],{width:.167,height:.033,length:.052}),
  ],8,'room')
}
