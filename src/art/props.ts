import type { Group } from 'three/webgpu'
import type { BodySpec, Part } from '../model'
import type { Build } from './craft'
import { pencil } from '../props/pencil'
import { drawPencil, playPencil } from './pencil'
import { turns } from '../props/turns'
import { drawTurns, playTurns } from './turns'
import { wire } from '../props/wire'
import { drawWire, playWire } from './wire'
import { breakfast } from '../props/breakfast'
import { drawBreakfast, playBreakfast } from './breakfast'
import { clock } from '../props/clock'
import { drawClock, playClock } from './clock'
import { wind } from '../props/wind'
import { drawWind, playWind } from './wind'
import { music } from '../props/music'
import { drawMusic, playMusic } from './music'
import { water } from '../props/water'
import { drawWater, playWater } from './water'
import { toy } from '../props/toy'
import { drawToy, playToy } from './toy'
import { power } from '../props/power'
import { drawPower, playPower } from './power'
import { curtain } from '../props/curtain'
import { drawCurtain, playCurtain } from './curtain'
import { drawWish, playWish } from './wish'

export function drawProp(b:Build,p:Part,body:BodySpec) {
  if(Object.hasOwn(pencil,p.kind)) return drawPencil(b,p,body)
  if(Object.hasOwn(turns,p.kind)) return drawTurns(b,p,body)
  if(Object.hasOwn(wire,p.kind)) return drawWire(b,p,body)
  if(Object.hasOwn(breakfast,p.kind)) return drawBreakfast(b,p,body)
  if(Object.hasOwn(clock,p.kind)) return drawClock(b,p,body)
  if(Object.hasOwn(wind,p.kind)) return drawWind(b,p,body)
  if(Object.hasOwn(music,p.kind)) return drawMusic(b,p,body)
  if(Object.hasOwn(water,p.kind)) return drawWater(b,p,body)
  if(Object.hasOwn(toy,p.kind)) return drawToy(b,p,body)
  if(Object.hasOwn(power,p.kind)) return drawPower(b,p,body)
  if(Object.hasOwn(curtain,p.kind)) return drawCurtain(b,p,body)
  drawWish(b,p,body)
}
export function movingDetails(g:Group,p:Part,body:BodySpec) {
  if(Object.hasOwn(pencil,p.kind)) return playPencil(g,p,body)
  if(Object.hasOwn(turns,p.kind)) return playTurns(g,p,body)
  if(Object.hasOwn(wire,p.kind)) return playWire(g,p,body)
  if(Object.hasOwn(breakfast,p.kind)) return playBreakfast(g,p,body)
  if(Object.hasOwn(clock,p.kind)) return playClock(g,p,body)
  if(Object.hasOwn(wind,p.kind)) return playWind(g,p,body)
  if(Object.hasOwn(music,p.kind)) return playMusic(g,p,body)
  if(Object.hasOwn(water,p.kind)) return playWater(g,p,body)
  if(Object.hasOwn(toy,p.kind)) return playToy(g,p,body)
  if(Object.hasOwn(power,p.kind)) return playPower(g,p,body)
  if(Object.hasOwn(curtain,p.kind)) return playCurtain(g,p,body)
  playWish(g,p,body)
}
