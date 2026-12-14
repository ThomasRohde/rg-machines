import type { Finish } from '../model.ts'
import { define, param } from './spec.ts'

const paint:Finish[]=['red','ivory']
const wood:Finish[]=['maple','walnut']
const enamel={friction:.62,bounce:.062}
const tilt=(angle:number)=>param('Initial tilt','°',angle,-32,32)
export const toy={
  locomotive:define('Toy locomotive','dynamic',[158,112,68],198,paint,['mass','bounce'],{
    movingBodies:3,
    parameters:{wind:param('Prewind','turns',7,0,50,.25),speed:param('Governor','rpm',174,18,344),
      drive:param('Drive torque','mN·m',18,0,42,.5)},signal:'Train rolling',
  },enamel),
  railway:define('Snap railway','fixed',[237,16,84],83,wood,['length','bounce'],{
    labels:{length:'Track length'},parameters:{curve:param('Bend','°',0,-90,90)},
  },enamel),
  top:define('Spinning top','dynamic',[62,79,62],49,paint,['length','height','mass'],{
    labels:{length:'Rim diameter'},parameters:{speed:param('Spin','rpm',1640,-1800,1800),lean:tilt(9)},
    signal:'Top spinning',
  },{friction:.48,bounce:.074}),
  horse:define('Rocking horse','dynamic',[186,134,86],113,wood,['length','mass'],{
    parameters:{lean:param('Initial rock','°',13,-18,18)},signal:'Horse rocking',
  },{friction:.78,bounce:.052}),
  yoyo:define('Yo-yo','dynamic',[62,321,42],66,paint,['length','height','mass'],{
    labels:{length:'Disc diameter',height:'Hook height'},
    parameters:{drop:param('String length','mm',222,32,763),axle:param('Axle radius','mm',6,2,13,.5),loss:param('Return loss','%',12,0,85)},
    signal:'Yo-yo returning',
  },enamel),
  penguin:define('Self-righting penguin','dynamic',[78,114,78],82,['ivory','red'],['length','mass'],{
    labels:{length:'Belly diameter'},
    parameters:{lean:tilt(18),ballast:param('Ballast','%',77,0,94)},signal:'Penguin rocking',
  },{friction:.65,bounce:.148}),
  jackbox:define('Jack-in-the-box','hinge',[116,119,108],76,paint,['length','mass'],{
    movingBodies:4,
    labels:{length:'Box width'},parameters:{travel:param('Button travel','mm',4.5,1.5,10,.5),
      spring:param('Lift spring','N/m',18,0,66),bow:param('Bow','°',34,0,58)},signal:'Jack released',
  },{friction:.42,bounce:.11}),
  cradle:define("Newton’s cradle",'hinge',[29,159,92],217,['steel','brass'],['length','height','mass'],{
    movingBodies:5,
    labels:{length:'Ball diameter',height:'Frame height',mass:'Total mass'},
    parameters:{draw:param('Pull back','°',37,0,76)},signal:'Swing transferred',
  },{friction:.028,bounce:.998}),
  duck:define('Pull-along duck','dynamic',[117,101,64],66,['ivory','red'],['mass','bounce'],{
    movingBodies:3,
    parameters:{offset:param('Axle offset','mm',3.3,0,5.5,.1)},signal:'Duck waddling',
  },{friction:.81,bounce:.041}),
  ladder:define('Jacob’s ladder','hinge',[59,387,75],82,wood,['height','mass'],{
    movingBodies:6,
    labels:{height:'Frame height',mass:'Total mass'},
    parameters:{lean:param('First tilt','°',17,0,65),slack:param('Ribbon slack','mm',2,0,27,.5)},
    signal:'Rung flipped',
  },{friction:.28,bounce:.061}),
}
