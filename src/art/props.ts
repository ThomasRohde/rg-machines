import type { Group } from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import type { Build } from './craft.ts'
import { pencil } from '../props/pencil.ts'
import { drawPencil, playPencil } from './pencil.ts'
import { turns } from '../props/turns.ts'
import { drawTurns, playTurns } from './turns.ts'
import { wire } from '../props/wire.ts'
import { drawWire, playWire } from './wire.ts'
import { breakfast } from '../props/breakfast.ts'
import { drawBreakfast, playBreakfast } from './breakfast.ts'
import { clock } from '../props/clock.ts'
import { drawClock, playClock } from './clock.ts'
import { wind } from '../props/wind.ts'
import { drawWind, playWind } from './wind.ts'
import { music } from '../props/music.ts'
import { drawMusic, playMusic } from './music.ts'
import { water } from '../props/water.ts'
import { drawWater, playWater } from './water.ts'
import { toy } from '../props/toy.ts'
import { drawToy, playToy } from './toy.ts'
import { power } from '../props/power.ts'
import { drawPower, playPower } from './power.ts'
import { curtain } from '../props/curtain.ts'
import { drawCurtain, playCurtain } from './curtain.ts'
import { drawWish, playWish } from './wish.ts'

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
