import {define,param} from './spec.ts'
export const breakfast={
  egg:define('Egg','dynamic',[59,43,43],54,['ivory','maple'],['length','height','mass'],{
    labels:{height:'Girth diameter'},rolls:true,parameters:{taper:param('Taper','%',17,0,26)},signal:'Egg rolling',
  },{friction:.46,bounce:.09}),
  rollingpin:define('Rolling pin','dynamic',[62,62,282],276,['maple','walnut'],['length','width','mass'],{
    labels:{length:'Barrel diameter',width:'Barrel length'},rolls:true,
  },{bounce:.16,friction:.5}),
  ladle:define('Soup ladle','hinge',[168,375,94],61,['steel','brass'],['length','height','width','mass'],{
    labels:{length:'Handle length',height:'Hook height',width:'Bowl diameter'},signal:'Ladle swung',
  },{friction:.31,bounce:.18}),
  lid:define('Saucepan lid','dynamic',[139,36,23],95,['steel','brass'],['length','angle','mass'],{
    labels:{length:'Diameter',angle:'Tilt'},bounds:{angle:[0,1.58]},rolls:true,signal:'Lid wobbled',
  },{angle:1.425,bounce:.13,friction:.54}),
  toaster:define('Pop-up toaster','slide',[83,122,147],39,['red','ivory'],['height','length','width','mass'],{
    labels:{length:'Case depth',width:'Case length',mass:'Carriage mass'},signal:'Toaster popped',
    parameters:{preload:param('Spring compression','%',71,0,71),rate:param('Spring','N/m',63,5,170)},
  },{friction:.32,bounce:.034}),
  toast:define('Slice of toast','dynamic',[14,91,92],31,['maple','walnut'],['height','width','length','mass'],{
    labels:{length:'Thickness',width:'Slice width'},
  },{bounce:.049,friction:.57}),
  whisk:define('Wire whisk','hinge',[148,232,69],53,['steel','brass'],['length','width','height','mass'],{
    labels:{length:'Cage length',height:'Handle height',width:'Cage diameter'},signal:'Whisk turning',
    parameters:{power:param('Initial twist','turns',.82,0,6,.01)},
  },{friction:.44,bounce:.21}),
  spinner:define('Salad spinner','hinge',[221,117,221],174,['red','ivory'],['length','height','mass'],{
    labels:{length:'Basket diameter',height:'Rim height',mass:'Basket mass'},signal:'Basket spinning',
    parameters:{turns:param('Pull length','turns',1.33,0,6,.01)},
  },{friction:.68,bounce:.16}),
  ice:define('Ice cube','dynamic',[29,29,29],22,['glass','ivory'],['length','mass'],{
    labels:{length:'Side length'},signal:'Ice sliding',
  },{friction:.043,bounce:.127}),
  mug:define('Ceramic mug','dynamic',[108,92,108],312,['ivory','red'],['length','height','mass'],{
    labels:{length:'Outer diameter'},signal:'Caught in mug',
  },{friction:.72,bounce:.069}),
}
