import type { Machine, V3 } from '../model.ts'

/** Shared by the workshop mesh, placement tools and solver. All sizes are full extents. */
export interface SurfaceBox {
  size: V3
  pos: V3
}

const box = (size: V3, pos: V3): SurfaceBox => ({size,pos})
export const tableBoard = box([1.28,0.032,0.50], [0,-0.016,0])
export const tableBench = box([2.68,0.061,1.12], [0,-0.064,0])
export const tableLegs = [-0.88,0.88].flatMap(x =>
  [-0.353,0.353].map(z => box([0.092,0.77,0.092],[x,-0.46,z])))
export const tableAprons = [0.349,-0.349].map(z => box([1.81,0.11,0.08],[0,-0.14,z]))
export const tableFloor = box([7,0.03,7], [0,-0.86,0])
export const roomFloor = box([8.62,0.034,6.12], [0,-0.017,0.44])

/** Set dressing is beyond the usable deck. The aisle is strictly
 * scenic. It never adds a contact surface or changes recorded motion. */
export const roomGallery={back:-3.52,side:5.55,step:.07}
export const rearCut=roomGallery.back+.8
export const sideCut=roomFloor.size[0]*.5+.04

const table = [tableBoard,tableBench,...tableLegs,...tableAprons,tableFloor]
const room = [roomFloor]

export function workshopSurfaces(space: Machine['space']): readonly SurfaceBox[] {
  return space === 'table' ? table : room
}

export function primarySurface(space: Machine['space']): SurfaceBox {
  return workshopSurfaces(space)[0]
}

/** First surface under a vertical ray from above, or empty space beyond the scene. */
export function workSurfaceHeight(space: Machine['space'], x: number, z: number): number | undefined {
  for(const {size,pos} of workshopSurfaces(space)) {
    if(Math.abs(x-pos[0]) <= size[0]/2 && Math.abs(z-pos[2]) <= size[2]/2)
      return pos[1]+size[1]/2
  }
}
