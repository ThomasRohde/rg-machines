import { machine, part, platform } from './tools'

export function cascade(){
  const z=-.007
  const head=part('tank','head',[-.424742,.57,z],{name:'Header tank',length:.186,width:.117,height:.124,tune:{fill:66,rate:945}})
  const tap=part('stopcock','tap',[-.296216,.427,z],{height:.104,tune:{open:86,rate:862}})
  const turbine=part('waterwheel','mill',[-.245,.223,z],{length:.152,height:.112})
  const run=part('gutter','run',[-.053,.132,z],{length:.234,height:.068,width:.061})
  const tank=part('tank','basin',[.104,0,z],{name:'Float chamber',width:.124,height:.104,tune:{fill:0,rate:0}})
  const cork=part('cork','float',[.127,tank.height*.071+.0002,z],{height:.107,length:.087,mass:.085})
  const lever=part('lever','beam',[.285,0,z],{name:'Float arm',angle:0,pivot:.5,length:.344,width:.051,height:.1238,mass:.086})
  const ball=part('marble','runner',[.215,.13288,z],{length:.035,mass:.024})
  const chime=part('chime','chime',[.516,0,z],{length:.089,width:.157,height:.042})
  return machine('One Last Drop',[head,tap,turbine,run,tank,cork,lever,ball,chime,
    platform('limit',[.418,0,z],.042,.081,.063),
    platform('base',[-.429,.543,z],.194,.027,.154),
    ...[-.497,-.367].flatMap((x,i)=>[-1,1].map((s,j)=>
      platform('leg-'+i+'-'+j,[x,0,z+s*.05],.031,.543,.031,'maple'))),
    ...[-1,1].map((s,i)=>platform('arm-'+i,[-.318,.407,z+s*.0458],.067,.02,.025)),
    platform('millstand',[-.253,.201,z],.112,.022,.134),
    ...[-1,1].map((s,i)=>platform('millleg-'+i,[-.257,0,z+s*.05],.072,.201,.031,'maple')),
    platform('channelleg',[-.136,0,z],.041,.132,.066,'maple'),
    platform('channelrest',[-.0385,.11,z],.154,.022,.062),
    platform('buffer',[.587,0,z],.027,.073,.112,'maple'),
  ],5.1)
}
