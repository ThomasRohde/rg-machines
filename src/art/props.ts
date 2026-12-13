import type { Group } from 'three/webgpu'
import type { BodySpec, Part } from '../model'
import type { Build } from './craft'
import { pencil } from '../props/pencil'
import { drawPencil, playPencil } from './pencil'
import { drawWish, playWish } from './wish'

export function drawProp(b:Build,p:Part,body:BodySpec) {
  if(Object.hasOwn(pencil,p.kind)) return drawPencil(b,p,body)
  drawWish(b,p,body)
}
export function movingDetails(g:Group,p:Part,body:BodySpec) {
  if(Object.hasOwn(pencil,p.kind)) return playPencil(g,p,body)
  playWish(g,p,body)
}
