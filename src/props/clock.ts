import {define,param} from './spec.ts'

const gear=(label:string,value:number)=>param(label,'teeth',value,10,36,1)
const path={link:true,labels:{length:'Pitch diameter',height:'Axle height',mass:'Wheel mass'}}
const mesh={input:gear('Driver',16),output:gear('Follower',24),engaged:param('Mesh','0 off · 1 on',1,0,1)}
const cog=[85,184,34] as [number,number,number]
const bearing={friction:.46,bounce:.09}
export const clock={
  spur:define('Spur gear','hinge',cog,66,['brass','steel'],['length','height','mass'],{
    ...path,parameters:mesh,signal:'Spur pair turning',
  },bearing),
  bevel:define('Bevel gear','hinge',cog,66,['steel','brass'],['length','height','mass'],{
    ...path,parameters:mesh,signal:'Corner drive turning',
  },bearing),
  rack:define('Rack and pinion','hinge',[68,131,46],72,['brass','steel'],['length','height','mass'],{
    ...path,parameters:{run:param('Rack travel','mm',124,30,340)},signal:'Rack travelling',
  },bearing),
  cam:define('Cam and follower','hinge',[87,109,66],77,['red','brass'],['length','height','mass'],{
    ...path,labels:{...path.labels,length:'Cam diameter'},parameters:{lift:param('Lift','%',38,9,65)},signal:'Follower raised',
  },{friction:.08,bounce:.038}),
  ratchet:define('Ratchet and pawl','hinge',[92,123,33],72,['steel','brass'],['length','height','mass'],{
    ...path,parameters:{teeth:gear('Wheel',16),engaged:param('Pawl','0 lifted · 1 engaged',1,0,1)},signal:'Pawl clicked',
  },bearing),
  geneva:define('Geneva drive','hinge',[124,225,51],82,['red','steel'],['length','height','mass'],{
    ...path,labels:{...path.labels,length:'Shaft spacing'},parameters:{
      slots:param('Star slots','slots',4,4,6),engaged:param('Drive pin','0 out · 1 in',1,0,1)
    },signal:'Star indexed',
  },bearing),
  flywheel:define('Flywheel','hinge',[164,173,28],261,['brass','steel'],['length','height','mass'],{
    ...path,labels:{...path.labels,length:'Diameter'},parameters:{spin:param('Hand start','rpm',0,-210,210)},signal:'Flywheel coasting',
  },bearing),
  crank:define('Crank slider','hinge',[88,112,54],62,['steel','brass'],['length','height','mass'],{
    ...path,labels:{...path.labels,length:'Stroke'},parameters:{rod:param('Rod length','× stroke',1.72,1.04,3.8,.01)},signal:'Slider advanced',
  },bearing),
  escapement:define('Anchor escapement','hinge',[99,368,66],56,['brass','steel'],['length','height','mass'],{
    ...path,parameters:{teeth:gear('Escape wheel',20),swing:param('Pendulum length','mm',301,71,940)},signal:'Tick',
  },bearing),
  clockmotor:define('Wind-up motor','hinge',[101,163,86],98,['red','brass'],['length','height','mass'],{
    labels:{length:'Case diameter',height:'Axle height',mass:'Rotor mass'},
    parameters:{wind:param('Prewind','turns',5,-24,24,.1),stiffness:param('Mainspring','N·m/rad',.0028,.0002,.01,.0001),
      brake:param('Governor','mN·m·s',7.8,1,25,.1)},signal:'Motor unwound',
  },bearing),
}
