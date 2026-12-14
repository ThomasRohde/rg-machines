import {define,param} from './spec.ts'
import type { Finish, Part } from '../model.ts'

export const scale=[0,2,4,5,7,9,12]
export const tongues=[3,1,0,2,4]
export function noteHz(p:Part,i:number) {
  return p.tune!.pitch*2**(scale[p.kind==='kalimba'?tongues[i]:i]/12)
}

const pitch=(n:number)=>param('Pitch','Hz',n,80,1900,1)
const brass:Finish[]=['brass','steel']
const wood:Finish[]=['walnut','maple']
const pivot={length:'Diameter',height:'Pivot height'}
const loss={friction:.29,bounce:.2}
export const music={
  gong:define('Suspended gong','hinge',[171,232,69],143,brass,['length','height','mass'],{
    labels:pivot,parameters:{pitch:pitch(196)},signal:'Gong struck',
  },loss),
  snare:define('Snare drum','slide',[133,88,133],24,['red','ivory'],['length','height','mass'],{
    labels:{length:'Diameter',mass:'Head mass'},parameters:{rate:param('Head tension','N/m',780,60,2200,10)},
    signal:'Snare tapped',
  },{friction:.19,bounce:.74}),
  triangle:define('Triangle','hinge',[115,183,48],38,['steel','brass'],['length','height','mass'],{
    labels:{length:'Span',height:'Pivot height'},parameters:{pitch:pitch(1175)},signal:'Triangle struck',
  },loss),
  castanets:define('Castanets','hinge',[88,44,64],14,wood,['length','width','mass'],{
    parameters:{spring:param('Return','mN·m/rad',96,25,490)},signal:'Shells clapped',
  },loss),
  tambourine:define('Tambourine','dynamic',[126,29,126],64,['red','maple'],['length','height','mass'],{
    labels:{length:'Diameter'},parameters:{gap:param('Jingle travel','mm',4.2,1,13,.1)},signal:'Jingles rang',
  },{friction:.51,bounce:.33}),
  cymbal:define('Cymbal','hinge',[154,163,56],63,brass,['length','height','mass'],{
    labels:pivot,parameters:{pitch:pitch(523),tilt:param('Felt stiffness','mN·m/rad',43,6,171)},
    signal:'Cymbal struck',
  },{friction:.27,bounce:.48}),
  kalimba:define('Kalimba','hinge',[133,46,99],6,wood,['length','height','width','mass'],{
    labels:{length:'Board length',width:'Keyboard',mass:'Tine mass'},
    parameters:{pitch:param('Root','Hz',392,131,880)},signal:'Tine plucked',
  },loss),
  musicbox:define('Music box','hinge',[179,76,136],48,wood,['length','height','width','mass'],{
    labels:{mass:'Cylinder mass'},parameters:{pitch:param('Root','Hz',262,131,880),
      turns:param('Prewind','turns',1,0,9,.01),speed:param('Governor','rpm',19,6,94),
      latch:param('Start','0 free · 1 press',1,0,1)},signal:'Comb plucked',
  },loss),
  maraca:define('Maraca','dynamic',[163,66,66],46,['red','maple'],['length','mass'],{
    parameters:{grain:param('Seed travel','mm',28,4,50)},signal:'Seeds rattled',
  },{friction:.44,bounce:.31}),
  singingbowl:define('Singing bowl','fixed',[139,76,139],310,brass,['length','height'],{
    labels:{length:'Rim diameter'},parameters:{pitch:pitch(330)},signal:'Bowl singing',
  },loss),
}
