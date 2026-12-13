import { machine, onTrack, part, platform } from './tools'

export function makeAWish() {
  const track=part('ramp','track',[-.414,.134,.062],{profile:'straight',length:.35,height:.055,bend:0,width:.064})
  return machine('Make a Wish',[
    platform('trestle-a',[-.55,0,.062],.032,.121,.077),
    platform('trestle-b',[-.28,0,.062],.032,.121,.077),
    platform('bench',[-.415,.121,.062],.36,.013,.084,'maple'),
    track,onTrack(track,'marble',.039,.089),
    part('cup','cup',[-.17,0,.062]),
    part('bellows','pump',[-.118,0,-.03],{height:.122,tune:{spring:16}}),
    part('band','tie',[-.118,.094,.016],{length:.034,tune:{stiffness:49},ends:[
      {part:'cup',body:'0',local:[.054,0,-.038]},
      {part:'pump',body:'0',local:[0,0,.038]},
    ]}),
    part('pinwheel','wheel',[.068,0,-.03],{height:.073,length:.104}),
    part('candle','candle',[.217,0,-.016],{height:.069}),
    part('confetti','party',[.028,0,.011]),
  ],4)
}
