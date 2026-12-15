import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { flight } from './flight.ts'
import { vane,turbine,sock } from './air.ts'
import { landYacht,louvres,playWhistle,whistle } from './draught.ts'
import { Build } from './craft.ts'

export function drawWind(b:Build,p:Part,body:BodySpec){
  switch(p.kind){
    case 'fan':return turbine(b,p,body)
    case 'sailcart':return landYacht(b,p,body)
    case 'parachute':case 'balloon':case 'pingpong':case 'glider':return flight(b,p,body)
    case 'vane':return vane(b,p,body)
    case 'windsock':return sock(b,p,body)
    case 'whistle':return whistle(b,p)
    case 'shutter':return louvres(b,p,body)
  }
}

export function playWind(g:T.Group,p:Part,_body:BodySpec){
  if(p.kind==='whistle')playWhistle(g,p)
}
