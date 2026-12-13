import {define,param} from './spec.ts'

const pole={length:'Span',height:'Pivot height'}
const brass=['brass','steel'] as ('brass'|'steel')[]
const red=['red','ivory'] as ('red'|'ivory')[]
export const wind={
  fan:define('Desk fan','hinge',[182,152,91],59,['red','steel'],['length','height','mass'],{
    labels:{length:'Blade diameter',height:'Hub height',mass:'Rotor mass'},signal:'Fan turning',
    parameters:{speed:param('Set speed','rpm',1050,0,1680,10),energy:param('Battery','J',81,0,520,.5)},
  }),
  sailcart:define('Sail cart','dynamic',[166,188,112],65,red,['length','height','width','mass'],{
    labels:{height:'Mast height',width:'Beam'},signal:'Under sail',
    parameters:{area:param('Sail set','%',100,0,100)},
  },{friction:.62,bounce:.09}),
  windsock:define('Windsock','hinge',[138,203,58],4,red,['length','height','width','mass'],{
    labels:{...pole,width:'Mouth'},signal:'Sock lifted',
  }),
  whistle:define('Reed whistle','fixed',[104,134,25],23,brass,['length','height'],{
    labels:{height:'Reed height'},signal:'Whistle sounded',
    parameters:{threshold:param('Breath','m/s',2.2,.3,12,.1)},
  }),
  balloon:define('Balloon','dynamic',[147,166,45],1.26,['red','ivory'],['length','mass'],{
    labels:{length:'Diameter',mass:'Envelope'},signal:'Balloon rising',
    parameters:{density:param('Fill density','kg/m³',.18,.16,1.9,.01)},
  },{friction:.32,bounce:.57}),
  pingpong:define('Ping-pong ball','dynamic',[40,40,40],2.7,['ivory','red'],['length','mass','bounce'],{
    rolls:true,labels:{length:'Diameter'},signal:'Ball in motion',
  },{friction:.231,bounce:.883}),
  parachute:define('Parachute','dynamic',[187,149,25],4.6,red,['length','height','mass'],{
    labels:{length:'Canopy',height:'Suspension',mass:'Loaded mass'},signal:'Canopy filled',
    parameters:{vent:param('Vent','%',4,0,90)},
  },{friction:.167,bounce:.082}),
  shutter:define('Louvred shutter','hinge',[189,194,44],6,['maple','red'],['length','height','mass'],{
    labels:{length:'Span',height:'Window height',mass:'Slat mass'},signal:'Shutter opened',
    parameters:{opening:param('Open to','°',66,0,152),spring:param('Return','mN·m/rad',1.8,.05,12,.05)},
  }),
  vane:define('Weather vane','hinge',[176,168,26],13,brass,['length','height','mass'],{
    labels:pole,signal:'Wind shifted',
    parameters:{bearing:param('Bearing drag','µN·m·s',93,10,660)},
  }),
  glider:define('Paper glider','dynamic',[164,31,136],4.3,['ivory','red'],['length','width','mass'],{
    labels:{width:'Wingspan'},signal:'Gliding',
    parameters:{start:param('Hand start','m/s',2.4,0,5.4,.1),trim:param('Wing trim','°',9,-9,24,.5)},
  },{friction:.43,bounce:.071}),
}
