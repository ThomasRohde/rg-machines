import { define, param } from './spec.ts'

export const pencil={
  coin:define('Coin','dynamic',[38,38,4],19,['brass','steel'],['length','width','mass'],{
    labels:{length:'Diameter',width:'Thickness'},rolls:true,bounds:{width:[.001,.012]},
  },{friction:.5,bounce:.18}),
  pencil:define('Hexagonal pencil','dynamic',[16,16,145],14,['red','maple'],['width','length','mass'],{
    labels:{width:'Length',length:'Hexagon diameter'},rolls:true,
  },{friction:.61,bounce:.11}),
  eraser:define('Rubber eraser','dynamic',[46,17,26],21,['ivory','rubber'],['length','height','width','mass'],{},
    {friction:1.55,bounce:.028}),
  ruler:define('Folding ruler','hinge',[216,6,24],17,['maple','ivory'],['length','angle','width','mass'],{
    labels:{length:'Unfolded length',angle:'Fold'},bounds:{angle:[0,3.10]},
    parameters:{drag:param('Joint friction','mN·m',2,0,85,.5)},signal:'Ruler swung',
  },{angle:.78}),
  clothespin:define('Clothespin','hinge',[125,38,22],11,['maple','walnut'],['length','height','width','mass'],{
    labels:{height:'Jaw depth'},signal:'Jaws opened',
    parameters:{spring:param('Closing spring','N·m/rad',.042,.002,.25,.002)},
  }),
  stapler:define('Stapler','hinge',[126,39,34],54,['steel','red'],['length','height','width','mass'],{
    labels:{height:'Pivot height'},signal:'Stapler snapped',
    parameters:{spring:param('Return spring','N·m/rad',.49,.02,3,.01)},
  }),
  book:define('Hardback book','fixed',[282,24,176],455,['red','walnut'],['length','angle','height','width'],{
    labels:{angle:'Page slope',height:'Binding thickness'},bounds:{angle:[-1.15,1.15]},
  },{angle:-.13,friction:.54,bounce:.095}),
  tape:define('Roll of tape','dynamic',[74,74,25],54,['ivory','red'],['length','width','mass'],{
    labels:{length:'Outer diameter'},rolls:true,parameters:{bore:param('Core opening','%',64,30,83)},
  },{friction:.74,bounce:.126}),
  pen:define('Retractable pen','slide',[23,124,23],7,['brass','steel'],['height','length','mass'],{
    labels:{length:'Socket width'},signal:'Pen clicked',
    parameters:{spring:param('Return spring','N/m',23,6,94)},
  }),
  pencilcase:define('Hinged pencil case','hinge',[203,48,193],58,['red','walnut'],['length','height','width','mass'],{
    signal:'Case shut',parameters:{spring:param('Closing torque','mN·m',38,1,160),
      threshold:param('Latch release','mN·s',.38,.001,80,.01)},
  },{friction:.74,bounce:.065}),
}
