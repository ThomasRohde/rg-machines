import type { Group } from 'three/webgpu'
import type { BodySpec, Part } from '../model'
import type { Build } from './craft'
import { drawWish, playWish } from './wish'

export function drawProp(b:Build,p:Part,body:BodySpec) {
  drawWish(b,p,body)
}
export function movingDetails(g:Group,p:Part,body:BodySpec) {
  playWish(g,p,body)
}
