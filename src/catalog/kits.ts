import { catalog } from './inventory'
import type { Kit } from './collection'
import type { Finish } from '../model'

const pick=(family:string,variant?:string,finish?:Finish)=>catalog.choose(family,variant,finish)

export const kits:Kit[]=[
  {id:'first',name:'First chain',items:[
    pick('ramp'),pick('marble'),pick('domino'),pick('bell'),
  ]},
  {id:'roll',name:'Rolling chime',items:[
    pick('ramp','straight'),pick('roller'),pick('domino'),pick('chime'),
  ]},
  {id:'notes',name:'Sound bench',items:[
    pick('chime','d5'),pick('chime'),pick('chime','d6','steel'),pick('bell','small'),pick('bell'),
    pick('bell','large','steel'),pick('weight','light'),pick('pendulum','swing'),
  ]},
  {id:'relay',name:'Swing & ring',items:[
    pick('ramp'),pick('marble'),pick('domino'),pick('lever'),pick('pendulum','striker'),pick('bell'),
  ]},
  {id:'tracks',name:'High tracks',items:[
    pick('support','shelf'),pick('support'),pick('ramp','straight'),pick('ramp','curve','walnut'),
    pick('ramp','switchback'),pick('marble','small'),pick('marble'),pick('support','pad','maple'),
  ]},
  {id:'balance',name:'Balance lab',items:[
    pick('lever','short'),pick('lever'),pick('lever','long','walnut'),pick('weight','light'),pick('weight'),
    pick('weight','heavy','steel'),pick('pendulum','swing'),pick('support','pad'),
  ]},
  {id:'wish',name:'Make a Wish',items:['cup','marble','bellows','band','pinwheel','candle','confetti','flag'].map(id=>pick(id))},
  {id:'pencil',name:'The Great Pencil Escape',items:['book','coin','clothespin','pencil','eraser','pencilcase','ruler','tape'].map(id=>pick(id))},
  {id:'turns',name:'The Impossible Turn',items:['marble','loop','spiral','bank','stairs','pegboard','tube','flap'].map(id=>pick(id))},
  {id:'wire',name:'High Wire',items:['basket','pulley','weight','ramp','marble','trampoline','doorstop','cord'].map(id=>pick(id))},
  {id:'breakfast',name:'Breakfast Is Served',items:['toaster','toast','ladle','lid','egg','mug','ice','rollingpin'].map(id=>pick(id))},
  {id:'clock',name:'The Clockmaker',items:['clockmotor','flywheel','spur','bevel','geneva','marble','mug','escapement'].map(id=>pick(id))},
  {id:'wind',name:'A Gust of Wind',items:['fan','shutter','whistle','sailcart','cord','bolt','parachute','chime'].map(id=>pick(id))},
  {id:'music',name:'The Kitchen Orchestra',items:['ramp','marble','snare','tambourine','singingbowl','kalimba','musicbox','gong'].map(id=>pick(id))},
  {id:'water',name:'One Last Drop',items:['tank','stopcock','waterwheel','gutter','cork','lever','marble','chime'].map(id=>pick(id))},
  {id:'toy',name:'Midnight in the Toy Shop',items:['railway','locomotive','duck','cord','penguin','jackbox','ladder','cradle'].map(id=>pick(id))},
  {id:'power',name:'The Invisible Hand',items:['battery','lead','pad','reed','magnet','lamp','coil','motor','solenoid','buzzer'].map(id=>pick(id))},
  {id:'curtain',name:'The Curtain Call',items:['lift','drawbridge','trapdoor','trolley','stage','curtains','clapper','sign','spotlight','disco'].map(id=>pick(id))},
]
