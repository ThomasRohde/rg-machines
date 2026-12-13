import type { Addition, Finish } from '../model'
import { props } from '../props/registry'
import type { Action, Category, Family, Variant } from './catalog'

type Stock = [Category, Action[], string, string, Variant[]?]
export const stock:Record<Addition, Stock>={
  candle:['Effects',['Show a signal'],'blow out birthday wish light fire flame wick snuff wax',
    'Send a puff across the wick to blow out the flame.',[
      {id:'birthday',label:'Birthday'},{id:'tall',label:'Tall',values:{height:.12}}]],
  band:['Motion',['Connect parts','Transfer motion'],'elastic rubber pull a gate recoil stretch loop string attach tension',
    'Choose two ends in the inspector. The loop pulls only when stretched.',[
      {id:'short',label:'110 mm'},{id:'long',label:'240 mm',values:{length:.24}}]],
  bellows:['Air',['Move air','Transfer motion'],'wind puff pump blow out compress air',
    'Press the top down to send a puff through the brass nozzle.'],
  cup:['Motion',['Catch a part','Transfer motion'],'catch ball tilt scoop bucket tip balance turn',
    'Drop a load to one side of the axle to tip the cup.'],
  pinwheel:['Air',['Transfer motion','Show a signal'],'wind rotor fan spin windmill breeze turn',
    'Blow across the vanes from the side to turn the wheel and its pin.'],
  bolt:['Motion',['Transfer motion'],'release slide lock door latch push block gate',
    'Slide the brass rod in its guides to open a path.'],
  spool:['Objects',['Start a chain','Transfer motion'],'bobbin wheel roll cotton sewing yarn',
    'Roll along the two raised rims or pull it by its hub.',[
      {id:'sewing',label:'Sewing'},{id:'reel',label:'Reel',values:{length:.062,width:.068,mass:.048}}]],
  blower:['Air',['Move air','Show a signal'],'party horn tongue unroll squeak whistle toot',
    'Aim a puff into the mouthpiece to unroll the paper and hear a toot.'],
  flag:['Effects',['Show a signal'],'sign finish pop up winner spring signal banner rise',
    'Tap the base to release the spring and raise the flag.'],
  confetti:['Effects',['Show a signal'],'party popper cannon canon confetti streamers finish celebration birthday',
    'Tap the striped party drum for a pop and a shower of coloured paper.'],
  coin:['Objects',['Start a chain','Transfer motion'],'token metal money change spin roll rim edge',
    'Balance a coin on its narrow edge. Give it a sloping page to roll down.',[
      {id:'token',label:'Token'},{id:'penny',label:'Penny',values:{length:.025,width:.0027,mass:.009}}]],
  pencil:['Objects',['Start a chain','Transfer motion'],'wood roll tumble six faces lead draw graphite',
    'A steep slope turns six flat faces into a tumbling, tapping roller.'],
  eraser:['Objects',['Catch a part'],'brake friction stop slow down grip rubber block',
    'A soft, grippy block absorbs a bump and slows a sliding part.'],
  ruler:['Motion',['Transfer motion','Guide a marble'],'folding measure pivot swing bridge joint',
    'Swing the second leaf about the brass joint. Adjust friction to hold it open.'],
  clothespin:['Motion',['Transfer motion'],'release clamp clip peg pinch lever spring jaws',
    'Press the handles together to raise the jaw. The coil pulls it closed again.'],
  stapler:['Motion',['Transfer motion','Show a signal'],'press lever snap office strike spring',
    'Drop a load on the long handle to snap it down against its anvil.'],
  book:['Structures',['Support a track','Guide a marble'],'pages slope inclined plane slide ramp desk cover',
    'Use an open book as a downhill run. Page slope sets its angle.',[
      {id:'open',label:'Open'},{id:'level',label:'Flat',values:{angle:0}},{id:'steep',label:'Steep',values:{angle:-.58}}]],
  tape:['Objects',['Start a chain','Catch a part'],'ring roll adhesive tube hollow spool hoop',
    'Roll the hollow ring on its rim or send a smaller part through its core.'],
  pen:['Motion',['Show a signal','Transfer motion'],'push button click retract ballpoint nib plunger',
    'Tap the cap to extend the nib. Its spring catches in the lower detent.'],
  pencilcase:['Structures',['Catch a part','Show a signal'],'box lid storage catch pencil snap latch',
    'Land an object inside the case to release its sprung wooden lid.'],
  funnel:['Tracks',['Guide a marble','Catch a part'],'cone gravity taper catch drain spiral throat',
    'Collect a wandering marble at the wide mouth and release it through the neck.'],
  spiral:['Tracks',['Guide a marble','Slow down'],'coil helix circle descend turns corkscrew',
    'A continuous channel spirals around a mast. Set the diameter, descent and number of turns.'],
  bank:['Tracks',['Guide a marble'],'curve bank elbow change direction turn corner bend',
    'Turn a quarter circle with a raised outside edge. Adjust the banking angle.'],
  loop:['Tracks',['Guide a marble'],'loop the loop upside down inversion roller coaster height',
    'Seat a marble on the high run-in. Lower the start until the marble falls away from the crown.',[
      {id:'desktop',label:'Desktop'},{id:'floor',label:'Room',values:{length:.712,height:1.55,width:.136}}]],
  halfpipe:['Tracks',['Guide a marble','Slow down'],'rock valley swing return u ramp oscillate',
    'Let a marble climb each side until friction brings it back to the middle.'],
  tube:['Tracks',['Guide a marble'],'vertical chute clear glass pipe hole drop',
    'Drop a marble through the open bore. Aim the lower end at the next part.'],
  switchtrack:['Tracks',['Guide a marble','Transfer motion'],'diverter choose direction fork route toggle alternate',
    'Drop a marble onto the middle. The trip at the right exit tips the switch for the next arrival.'],
  flap:['Motion',['Guide a marble','Transfer motion'],'gate direction return stop check catch door one way',
    'A hanging gate swings open towards local +X. Its stop blocks travel the other way.'],
  pegboard:['Tracks',['Guide a marble','Slow down'],'pegs pins pachinko bounce slalom stagger vertical',
    'Release a marble between the covers. Staggered pins break up the fall.'],
  stairs:['Tracks',['Guide a marble','Slow down'],'staircase steps cascade bounce downward drop',
    'Send a rolling marble over the top step. Set the number of treads to change the rhythm.'],
  cord:['Motion',['Connect parts','Pull a gate'],'slack cord line twine rope string stop taut tie leash draw',
    'Hang two points together. The cord goes taut at its full length and goes slack again on approach.',[
      {id:'twine',label:'Twine'},{id:'rope',label:'Rope',values:{length:.7,width:.008}}]],
  pulley:['Motion',['Connect parts','Pull a gate','Transfer motion'],'sheave line rope hoist lift over weight hanging',
    'Route a cord over the wheel. Pull one end down to lift the other by the same amount.'],
  drum:['Motion',['Pull a gate','Transfer motion'],'hoist winch wind spring reel rotate crank lift',
    'Set the prewind and attach the free hook. The spring winds the line until the load balances its torque.'],
  tackle:['Motion',['Connect parts','Pull a gate','Transfer motion'],'compound pulley lifting heavy load double two mechanical advantage',
    'Pull A twice as far to lift B with two supporting strands. Leave space above B for the travelling wheel.'],
  basket:['Objects',['Catch a part','Pull a gate'],'sling drop bucket hanging hold catch payload weight attach handle',
    'Hang the handle from a cord and drop a weight beside the crossbar to load it.'],
  spring:['Motion',['Start a chain','Transfer motion'],'bounce energy coil plunger push compress tension release',
    'Compress the coil in the inspector. Place a load on the plate and let it rise.'],
  measure:['Motion',['Pull a gate','Transfer motion'],'measuring retracting tape ruler reel reach retract pull hook',
    'Tie a cord to the sliding tab. Pull against its return force or block it with a stop.'],
  trampoline:['Motion',['Catch a part','Transfer motion'],'bounce stretch mat rebound jump hop gap bed elastic',
    'Drop a rolling marble onto the mat to cross a gap. Adjust the frame height, bounce and stiffness.'],
  springscale:['Motion',['Show a signal','Connect parts'],'measure weight force balance stretch gravity needle dial load gauge',
    'Hang a load from the sliding eye using a cord. The dial reads spring force in newtons.'],
  doorstop:['Motion',['Make sound','Transfer motion'],'door stop spring pluck twang boing wobble flex music',
    'Knock the rubber tip sideways. The post bends back and sings at a pitch set by mass and stiffness.'],
}

export function stockFamily(kind:Addition):Family {
  const {name,finishes,defaults}=props[kind]
  const [category,actions,tags,summary,choices]=stock[kind]
  return {kind,id:kind,name,category,actions,tags:tags.split(' '),summary,
    finishes:finishes??[defaults.material as Finish],default:choices?.[0].id??'standard',
    variants:choices??[{id:'standard',label:'Standard'}]}
}
