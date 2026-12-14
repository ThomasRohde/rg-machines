import type { Finish } from '../model.ts'
import { define, param } from './spec.ts'

const valve=(rate:number)=>param('Max flow','mL/s',rate,0,1800)
const fill=(level:number)=>param('Initial fill','%',level,0,100)
const metal:Finish[]=['brass','steel']
const enamel:Finish[]=['red','ivory']
const tough={friction:.33,bounce:.225}
const vessel=['length','height','width'] as const
export const water={
  tank:define('Header tank','fixed',[169,136,108],344,metal,[...vessel],{
    parameters:{fill:fill(76),rate:valve(350)},signal:'Tank flowing',
  },tough),
  stopcock:define('Stopcock','fixed',[82,96,55],72,metal,['length','height'],{
    labels:{length:'Bowl diameter'},parameters:{open:param('Opening','%',70,0,100),rate:valve(520)},signal:'Valve flowing',
  },tough),
  gutter:define('Rain gutter','fixed',[264,55,59],92,enamel,[...vessel],{
    labels:{height:'Fall'},parameters:{loss:param('Flow resistance','%',12,0,94)},signal:'Gutter running',
  },{friction:.17,bounce:.19}),
  waterwheel:define('Water wheel','hinge',[168,114,64],68,['maple','walnut'],[...vessel,'mass'],{
    labels:{length:'Diameter',height:'Axle height',width:'Paddle width'},
    parameters:{drag:param('Brake','mN·m·s',.29,0,12,.01)},signal:'Wheel turning',
  },tough),
  cork:define('Floating cork','dynamic',[65,43,65],32,['maple','red'],['length','height','mass'],{
    labels:{length:'Diameter'},parameters:{drag:param('Water drag','N·s/m',1.68,.1,12,.01)},
    signal:'Cork afloat',
  },{friction:.5,bounce:.16}),
  siphon:define('Siphon','fixed',[179,158,26],94,metal,['length','height'],{
    labels:{length:'Reach',height:'Crest height'},parameters:{prime:param('Primed','0 dry · 1 full',1,0,1),
      bore:param('Bore','mm',11,4,22),depth:param('Intake height','%',27,14,78)},signal:'Siphon flowing',
  },tough),
  sponge:define('Sponge','fixed',[114,44,74],40,['ivory','red'],[...vessel],{
    parameters:{porosity:param('Absorbency','%',64,5,96),fill:fill(0)},signal:'Sponge full',
  },{friction:.86,bounce:.026}),
  wateringcan:define('Watering can','hinge',[191,159,117],173,enamel,[...vessel,'mass'],{
    labels:{length:'Reach',height:'Pour height',width:'Can diameter'},
    parameters:{fill:fill(73),lean:param('Pour angle','°',61,0,83),rate:valve(438)},signal:'Can pouring',
  },tough),
  drain:define('Drain grate','fixed',[159,24,112],314,metal,[...vessel],{
    parameters:{rate:valve(810)},signal:'Water drained',
  },{friction:.46,bounce:.13}),
  screw:define('Archimedes screw','hinge',[216,184,47],82,metal,[...vessel,'mass'],{
    labels:{length:'Reach',height:'Lift',width:'Bore'},
    parameters:{turns:param('Prewind','turns',12,0,80),speed:param('Governor','rpm',131,12,360)},
    signal:'Water lifted',
  },tough),
}
