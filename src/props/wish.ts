import { define, param } from './spec.ts'

// An axis-aligned breeze exits the brass nozzle along the bellows' local +X.
export const wish={
  candle:define('Birthday candle','fixed',[32,76,32],15,['ivory','red'],['height','length'],{
    labels:{length:'Holder diameter'},bounds:{height:[.036,.19]},signal:'Candle out',
    parameters:{wind:param('Snuff at','m/s',1.8,.2,9,.1)},
  }),
  band:define('Rubber band','fixed',[110,4,14],3,['red','rubber'],['length','width'],{
    link:true,labels:{length:'Rest length',width:'Loop width'},bounds:{length:[.01,3]},
    parameters:{stiffness:param('Stiffness','N/m',18,1,160),damping:param('Damping','N·s/m',.065,0,2,.005)},
  }),
  bellows:define('Squeeze bellows','slide',[104,72,76],26,['walnut','maple'],['height','length','width','mass'],{
    labels:{height:'Open height'},signal:'Puff',parameters:{spring:param('Return spring','N/m',52,8,190)}
  }),
  cup:define('Tipping cup','hinge',[116,92,76],31,['red','maple'],['length','height','width','mass'],{
    labels:{length:'Rim length',height:'Axle height'},signal:'Cup tipped',parameters:{spring:param('Return spring','N·m/rad',.009,0,.14,.001)}
  }),
  pinwheel:define('Paper pinwheel','hinge',[92,83,30],6,['red','ivory'],['length','height','mass'],{
    labels:{length:'Rotor diameter',height:'Axle height'},signal:'Pinwheel turned',
  }),
  bolt:define('Sliding bolt','slide',[112,26,26],39,['brass','steel'],['length','height','width','mass'],{
    signal:'Bolt slid',parameters:{drag:param('Damping','N·s/m',.04,0,1,.01)}
  }),
  spool:define('Thread spool','dynamic',[44,44,48],26,['red','ivory'],['length','width','mass'],{
    labels:{length:'Flange diameter',width:'Axle length'},rolls:true,
  },{friction:.54,bounce:.12}),
  blower:define('Party blower','fixed',[124,44,26],12,['red','ivory'],['length','height'],{
    labels:{length:'Extended length',height:'Mouthpiece height'},signal:'Toot',
    parameters:{wind:param('Unroll at','m/s',.8,.1,8,.1)},
  }),
  flag:define('Pop-up flag','slide',[58,112,30],8,['red','ivory'],['height','length','mass'],{
    signal:'Flag raised',parameters:{spring:param('Spring','N/m',5,2,18),threshold:param('Release','mN·s',.6,.01,30,.01)}
  }),
  confetti:define('Confetti cannon','fixed',[61,84,54],66,['red','brass'],['height','length'],{
    labels:{length:'Base width'},signal:'Confetti',parameters:{threshold:param('Tap strength','mN·s',.08,.005,20,.005)}
  }),
}
