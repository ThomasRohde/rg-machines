import type { Finish } from '../model.ts'
import { define, param } from './spec.ts'

const hardwood:Finish[]=['maple','walnut']
const enamel:Finish[]=['red','ivory']
const solid={friction:.492,bounce:.109}
const caseBounds={length:[.08,.24] as [number,number]}
const ohms=(n:number)=>param('Resistance','Ω',n,3,200,.5)
export const power={
  magnet:define('Bar magnet','dynamic',[78,18,24],53,['red','steel'],['length','mass'],{
    parameters:{field:param('Pole strength','mT',17,0,66)},signal:'Magnet pulled',
  },{friction:.234,bounce:.06}),
  reed:define('Reed switch','fixed',[93,44,94],61,hardwood,['length','bounce'],{
    bounds:caseBounds,parameters:{threshold:param('Close above','mT',1.8,.1,15,.1)},signal:'Reed closed',
  },solid),
  battery:define('Battery pack','fixed',[128,53,94],229,hardwood,['length','bounce'],{
    bounds:caseBounds,parameters:{volts:param('Supply','V',6,1.5,12,.5),energy:param('Stored energy','J',24,0,480,.1),
      enabled:param('Power','0 off · 1 on',1,0,1)},signal:'Battery supplying',
  },solid),
  lead:define('Flexible lead','fixed',[294,14,4],5,['red','rubber'],['length','width'],{
    link:true,bounds:{length:[.021,12],width:[.002,.008]},labels:{length:'Cable length',width:'Insulation'},
  }),
  pad:define('Pressure pad','slide',[101,39,94],28,enamel,['length','mass'],{
    bounds:caseBounds,parameters:{press:param('Trip load','g',42,2,550)},signal:'Pad pressed',
  },{friction:.87,bounce:.049}),
  lamp:define('Lamp','fixed',[88,113,94],138,hardwood,['length','height'],{
    bounds:{...caseBounds,height:[.094,.246]},parameters:{ohms:ohms(32)},signal:'Lamp lit',
  },solid),
  coil:define('Electromagnet','fixed',[126,61,94],194,['brass','steel'],['length','bounce'],{
    bounds:caseBounds,parameters:{ohms:ohms(15),strength:param('Field per amp','mT/A',62,0,164)},signal:'Coil energised',
  },solid),
  motor:define('Geared motor','hinge',[122,194,94],119,['brass','steel'],['length','height','mass'],{
    movingBodies:1,bounds:{length:[.08,.265],height:[.098,.718]},labels:{length:'Crank diameter',height:'Axle height'},
    parameters:{ohms:ohms(15),ratio:param('Reduction','∶ 1',52,8,90),brake:param('Brake','mN·m·s',4.2,.25,47,.1)},
    signal:'Motor turning',
  },solid),
  solenoid:define('Solenoid','slide',[152,59,94],48,['brass','steel'],['length','mass'],{
    bounds:caseBounds,parameters:{ohms:ohms(14),force:param('Pull per amp','N/A',6.5,.1,18,.1),
      spring:param('Return spring','N/m',29,5,220)},signal:'Plunger moved',
  },solid),
  buzzer:define('Buzzer','fixed',[98,54,94],82,enamel,['length','bounce'],{
    bounds:caseBounds,parameters:{ohms:ohms(53),pitch:param('Pitch','Hz',422,120,1280)},signal:'Buzzer sounding',
  },solid),
}
