import { spanFor } from '../physics/chime'
import { Catalog, type Family } from './catalog'
import { additions } from '../model'
import { stockFamily } from './stock'

// The original shelf always uses these eight recipes, in their familiar order.
export const essentials = ['marble','ramp','domino','lever','weight','pendulum','bell','support']

export const families: Family[] = [
  {
    id:'marble', kind:'marble', name:'Marble', category:'Objects', actions:['Start a chain','Transfer motion'],
    tags:['ball','sphere','rolling','orb','shooter'], summary:'Roll down a track to start a chain.',
    finishes:['glass','steel','maple','red'], default:'classic',
    variants:[
      {id:'small',label:'24 mm',values:{length:.024,mass:.018}},
      {id:'classic',label:'36 mm'},
      {id:'large',label:'44 mm',values:{length:.044,mass:.110}},
    ],
  },
  {
    id:'ramp', kind:'ramp', name:'Ramp', category:'Tracks', actions:['Guide a marble','Start a chain'],
    tags:['slope','channel','track','chute','slide','rail','run'], summary:'Guide a rolling part downhill between two rails.',
    finishes:['maple','walnut','red'], default:'curve',
    variants:[
      {id:'straight',label:'Straight',values:{profile:'straight',bend:0}},
      {id:'curve',label:'S-curve'},
      {id:'switchback',label:'Switchback',values:{profile:'switchback',length:.42,bend:.14,height:.25}},
    ],
  },
  {
    id:'domino', kind:'domino', name:'Domino', category:'Objects', actions:['Transfer motion'],
    tags:['dominoes','row','tile','topple','fall','cascade','trigger'], summary:'Tip a row of tiles to carry a push across the bench.',
    finishes:['ivory','red','walnut','maple'], default:'row',
    variants:[
      {id:'single',label:'Single',values:{count:1}},
      {id:'row',label:'8 tiles'},
      {id:'long',label:'16 tiles',values:{count:16}},
    ],
  },
  {
    id:'lever', kind:'lever', name:'Lever', category:'Motion', actions:['Transfer motion'],
    tags:['balance','seesaw','fulcrum','pivot','lift','tip','flipper'], summary:'Turn a downward push into a lift at the opposite end.',
    finishes:['maple','walnut','red'], default:'balanced',
    variants:[
      {id:'short',label:'120 mm',values:{length:.12,mass:.024}},
      {id:'balanced',label:'180 mm'},
      {id:'long',label:'270 mm',values:{length:.27,mass:.054}},
    ],
  },
  {
    id:'weight', kind:'weight', name:'Weight', category:'Objects', actions:['Start a chain','Transfer motion'],
    tags:['mass','drop','counterweight','load','heavy'], summary:'Drop a calibrated mass or load the end of a lever.',
    finishes:['brass','steel','walnut'], default:'standard',
    variants:[
      {id:'light',label:'60 g',values:{length:.02,height:.024,mass:.06}},
      {id:'standard',label:'180 g'},
      {id:'heavy',label:'360 g',values:{length:.036,height:.043,mass:.36}},
    ],
  },
  {
    id:'pendulum', kind:'pendulum', name:'Pendulum', category:'Motion', actions:['Transfer motion','Start a chain'],
    tags:['swing','bob','striker','hammer','arm','pivot'], summary:'Swing around a fixed axle to strike a nearby part.',
    finishes:['brass','maple','steel','walnut'], default:'standard',
    variants:[
      {id:'standard',label:'145 mm'},
      {id:'striker',label:'Striker',values:{material:'maple',mass:.014,height:.211}},
      {id:'swing',label:'Swing 35°',values:{angle:35*Math.PI/180}},
    ],
  },
  {
    id:'bell', kind:'bell', name:'Bell', category:'Sound', actions:['Make sound'],
    tags:['ring','ding','desk','finish','ringing','signal','tone'], summary:'Strike the metal shell or button to ring the bell.',
    finishes:['brass','steel'], default:'desk',
    variants:[
      {id:'small',label:'84 mm',values:{length:.084}},
      {id:'desk',label:'126 mm'},
      {id:'large',label:'168 mm',values:{length:.168}},
    ],
  },
  {
    id:'support', kind:'support', name:'Support', category:'Structures', actions:['Support a track'],
    tags:['block','base','plinth','shelf','riser','stand','platform','mount'], summary:'Raise a track or build a shelf for a second level.',
    finishes:['walnut','maple','red'], default:'block',
    variants:[
      {id:'pad',label:'Plinth',values:{length:.16,height:.024,width:.16}},
      {id:'block',label:'Block'},
      {id:'shelf',label:'Shelf',values:{length:.65,height:.05,width:.24}},
    ],
  },
  {
    id:'roller',kind:'roller',name:'Roller',category:'Motion',actions:['Start a chain','Transfer motion'],
    tags:['cylinder','drum','wooden','wood','rolling','wheel','dowel'],summary:'Roll a wooden cylinder down a straight track.',
    finishes:['maple','walnut','red'],default:'classic',
    variants:[
      {id:'mini',label:'30 mm',values:{length:.03,width:.03,mass:.015}},
      {id:'classic',label:'40 mm'},
      {id:'wide',label:'52 mm',values:{length:.052,width:.044,mass:.065}},
    ],
  },
  {
    id:'chime',kind:'chime',name:'Chime bar',category:'Sound',actions:['Make sound'],
    tags:['tone','music','bar','tuned','note','xylophone','ring','ding','percussion','finish'],
    summary:'Strike the metal bar above the felt pads to play a tuned note.',
    finishes:['brass','steel'],default:'a5',
    variants:[
      {id:'d5',label:'D5',values:{width:spanFor(-7)}},
      {id:'a5',label:'A5'},
      {id:'d6',label:'D6',values:{width:spanFor(5)}},
    ],
  },
  ...additions.map(stockFamily),
]
export const catalog=new Catalog(families)
