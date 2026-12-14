import { define, param } from './spec.ts'

const solid=['maple','red'] as ('maple'|'red')[]
export const turns={
  funnel:define('Conical funnel','fixed',[272,145,62],260,['brass','steel'],['length','width','height'],{
    labels:{length:'Mouth diameter',width:'Outlet diameter'},bounds:{length:[.094,1.3],width:[.019,.42],height:[.042,.71]},
  },{friction:.29,bounce:.11}),
  spiral:define('Spiral chute','fixed',[340,470,62],530,solid,['length','height','width'],{
    labels:{length:'Path diameter',height:'Descent',width:'Lane width'},
    bounds:{height:[.12,2.6],length:[.16,1.42],width:[.034,.27]},
    parameters:{turns:param('Turns','',2,1,5,.25)},signal:'Spiral exit',
  },{friction:.42,bounce:.028}),
  bank:define('Banked corner','fixed',[212,77,64],252,solid,['length','height','width','angle'],{
    labels:{length:'Curve radius',height:'Drop',width:'Lane width',angle:'Bank angle'},
    bounds:{angle:[0,1.01],height:[0,.72],length:[.05,1.24],width:[.026,.22]},
  },{angle:.42,friction:.41,bounce:.045}),
  loop:define('Vertical loop','fixed',[286,563,65],350,solid,['length','height','width'],{
    labels:{length:'Loop diameter',height:'Start height',width:'Lane width'},
    bounds:{height:[.05,3.8],length:[.13,1.45],width:[.024,.25]},signal:'Over the top',
  },{friction:.57,bounce:.012}),
  halfpipe:define('Half-pipe','fixed',[436,167,134],440,solid,['length','height','width'],{
    labels:{length:'Opening',height:'Depth'},
  },{friction:.42,bounce:.018}),
  tube:define('Transparent drop tube','fixed',[70,194,70],110,['glass','steel'],['length','height'],{
    labels:{length:'Clear diameter'},bounds:{length:[.027,.37],height:[.051,1.32]},
  },{friction:.17,bounce:.065}),
  switchtrack:define('Track switch','hinge',[242,105,72],42,['walnut','red'],['length','height','width','mass'],{
    labels:{height:'Pivot height',width:'Lane width'},signal:'Route changed',
    parameters:{spring:param('Changeover spring','N·m/rad',.16,.01,2,.005)},
  },{bounce:.055}),
  flap:define('One-way flap','hinge',[68,86,74],9,['brass','red'],['height','mass','width'],{
    labels:{height:'Gate height',width:'Opening'},signal:'Flap opened',
  },{friction:.48,bounce:.09}),
  pegboard:define('Slalom pegboard','fixed',[280,390,49],445,['walnut','maple'],['length','height','width'],{
    labels:{length:'Board width',width:'Gap'},parameters:{rows:param('Rows','',6,3,11)},signal:'Slalom exit',
  },{bounce:.31}),
  stairs:define('Marble staircase','fixed',[317,162,69],358,solid,['length','height','width'],{
    labels:{length:'Run',height:'Rise',width:'Lane width'},parameters:{steps:param('Steps','',7,3,18)},signal:'Last step',
  },{bounce:.305,friction:.29}),
}
