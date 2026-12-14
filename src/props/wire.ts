import { define, param } from './spec.ts'
const cable={link:true,labels:{length:'Cord length',height:'Axle height',width:'Wheel diameter'},
  bounds:{length:[.01,12],height:[.09,2.8],width:[.032,.57]} as Record<'length'|'height'|'width',[number,number]>,
  signal:'Cord taut'}
const stiffness=(value:number)=>param('Stiffness','N/m',value,2,3000,1)
export const wire={
  cord:define('Slack cord','fixed',[217,5,5],4,['ivory','red'],['length','width'],{
    link:true,labels:{length:'Cord length',width:'Thickness'},bounds:{length:[.01,12],width:[.001,.016]},signal:'Cord taut',
  }),
  pulley:define('Pulley','fixed',[376,252,76],200,['brass','red'],['height','length','width'],cable),
  drum:define('Winding drum','hinge',[241,268,79],140,['walnut','brass'],['height','length','width','mass'],{
    ...cable,signal:'Drum turning',
    parameters:{wind:param('Prewind','turns',.54,0,3,.01),spring:param('Return spring','N·m/rad',.011,.0005,.12,.0005)},
  }),
  tackle:define('Block and tackle','fixed',[566,284,64],275,['brass','red'],['height','length','width'],cable),
  basket:define('Hanging basket','dynamic',[108,67,86],76,['maple','walnut'],['length','width','height','mass'],{
    labels:{height:'Rim height'},signal:'Basket lowered',
  },{friction:.59,bounce:.024}),
  spring:define('Compression spring','slide',[74,107,74],54,['steel','red'],['height','length','mass'],{
    labels:{height:'Free height',length:'Plate diameter'},parameters:{rate:stiffness(68),
      preload:param('Initial compression','%',19,0,49)},signal:'Spring extended',
  },{bounce:.12}),
  measure:define('Retracting tape measure','slide',[173,57,38],25,['red','brass'],['length','height','width','mass'],{
    labels:{length:'Reach',height:'Case size'},parameters:{pull:param('Return force','N',.24,.01,4,.01)},signal:'Tape returned',
  },{friction:.26,bounce:.15}),
  trampoline:define('Trampoline','slide',[194,74,194],14,['red','maple'],['length','height','mass','bounce'],{
    labels:{length:'Mat diameter',height:'Frame height',mass:'Mat mass'},parameters:{rate:stiffness(277)},
    signal:'Mat rebounded',
  },{friction:.22,bounce:.86}),
  springscale:define('Spring scale','slide',[64,190,64],24,['brass','red'],['height','length','mass'],{
    labels:{height:'Overall height',length:'Dial diameter',mass:'Hook mass'},parameters:{rate:stiffness(42)},
    signal:'Scale loaded',
  }),
  doorstop:define('Twanging doorstop','hinge',[36,86,36],13,['steel','brass'],['height','length','mass'],{
    labels:{length:'Foot diameter',height:'Tip height',mass:'Tip mass'},
    parameters:{spring:param('Flex stiffness','N·m/rad',.38,.04,5,.01)},signal:'Twang',
  },{friction:.33,bounce:.29}),
}
