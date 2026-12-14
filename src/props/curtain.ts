import type { Finish } from '../model.ts'
import { define, param } from './spec.ts'

const wood:Finish[]=['walnut','maple']
const enamel:Finish[]=['red','ivory']
const metal:Finish[]=['brass','steel']
const mount={friction:.57,bounce:.078}
const power=(ohms:number)=>param('Resistance','Ω',ohms,4,180,.5)
const brake=(n:number)=>param('Damping','N·s/m',n,.01,18,.01)
const spring=(n:number)=>param('Spring','N·m/rad',n,0,1.9,.001)
const winding=(turns:number)=>param('Prewind','turns',turns,0,42,.1)
export const curtain={
  lift:define('Counterweighted lift','slide',[184,424,136],92,wood,['length','height','width','mass'],{
    movingBodies:2,labels:{length:'Platform',height:'Travel',mass:'Car mass'},
    bounds:{height:[.096,2.4]},parameters:{weight:param('Counterweight','g',134,2,1800),brake:brake(.93),
      start:param('Car height','%',0,0,100)},signal:'Lift moving',
  },mount),
  drawbridge:define('Drawbridge','hinge',[282,142,104],127,wood,['length','height','width','mass'],{
    labels:{length:'Span',height:'Pier height'},parameters:{raise:param('Start angle','°',36,0,81),
      spring:spring(.034),drag:param('Hinge brake','mN·m·s',52,1,840)},signal:'Bridge lowered',
  },mount),
  trapdoor:define('Trapdoor','hinge',[152,169,114],42,enamel,['length','height','width','mass'],{
    labels:{length:'Hatch length',width:'Hatch width',height:'Deck height'},
    parameters:{trip:param('Trip load','g',38,1,640),brake:param('Hinge brake','mN·m·s',2.4,.1,142,.1)},
    signal:'Hatch opened',
  },mount),
  trolley:define('Zip-line trolley','slide',[872,327,138],96,enamel,['length','height','width','mass'],{
    labels:{length:'Cable run',height:'Arrival height',width:'Car width',mass:'Empty car'},
    bounds:{length:[.342,4.85],height:[.086,2.45],width:[.073,.328]},
    parameters:{fall:param('Cable drop','mm',283,20,2140),brake:brake(.32),
      load:param('Minimum load','g',0,0,550)},signal:'Trolley departed',
  },{friction:.58,bounce:.047}),
  stage:define('Revolving stage','hinge',[296,65,296],364,wood,['length','height','mass'],{
    labels:{length:'Diameter'},bounds:{length:[.142,1.72]},
    parameters:{turns:winding(1),speed:param('Governor','rpm',12,-73,73)},signal:'Stage turning',
  },{friction:.91,bounce:.077}),
  curtains:define('Theatre curtains','slide',[538,359,123],116,enamel,['length','height','mass'],{
    movingBodies:2,labels:{length:'Span',mass:'Panel mass'},bounds:{length:[.28,2.9],height:[.186,2.412]},
    parameters:{ohms:power(26),pull:param('Pull per amp','N/A',6,.2,28,.1),brake:brake(2.84)},
    signal:'Curtains opening',
  },mount),
  clapper:define('Clapperboard','hinge',[174,121,54],38,wood,['length','height','mass'],{
    parameters:{raise:param('Start angle','°',38,0,79),spring:spring(.023)},signal:'Slate snapped',
  },mount),
  sign:define('Split-flap sign','hinge',[374,162,94],13,wood,['length','height','mass'],{
    movingBodies:7,labels:{length:'Display width',height:'Display height',mass:'Flap mass'},
    bounds:{length:[.28,1.58],height:[.125,1.21]},
    parameters:{ohms:power(44),speed:param('Change speed','rad/s',13,2,28,.5)},signal:'Message revealed',
  },{...mount,message:'BRAVO!'}),
  spotlight:define('Steerable spotlight','fixed',[104,288,104],276,metal,['length','height'],{
    labels:{length:'Lens diameter',height:'Lamp height'},bounds:{height:[.158,2.54],length:[.061,.316]},
    parameters:{ohms:power(29),tilt:param('Aim down','°',42,-73,88),
      focus:param('Beam width','°',27,7,67),output:param('Brightness','%',88,0,100)},signal:'Spotlight on',
  },mount),
  disco:define('Mirrored disco ball','hinge',[146,284,146],146,metal,['length','height','mass'],{
    labels:{length:'Diameter',height:'Ball height'},bounds:{height:[.127,2.549],length:[.081,.662]},
    parameters:{speed:param('Hand start','rpm',41,-178,178),drag:param('Axle drag','mN·m·s',.17,0,34,.01)},
    signal:'Mirrors spinning',
  },mount),
}
