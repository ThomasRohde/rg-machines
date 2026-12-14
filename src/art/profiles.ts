import type { Finish, Part, Shape, V3 } from '../model.ts'

export const pips = [
  [], [4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8],
]

export function dominoFaces(i: number) {
  return { bottom: (i*3+2) % 7, top: (i*i+2*i+3) % 7 }
}

export interface Turning {
  turn(profile: [number,number][], coat: Finish | 'ebony' | 'brassRim' | 'bronze', steps: number): void
}

/** Body-local turned profiles. Sizes expressed as fractions of the envelope. */
function turned(build: Turning, size: V3, path: [number,number][], coat: Parameters<Turning['turn']>[1], n = 64) {
  build.turn(path.map(([x,y]) => [x*size[0],y*size[1]]),coat,n)
}

export function bell(b: Turning, part: Part) {
  const d = part.length, size: V3 = [d,d,d]
  turned(b,[d*.95238,d,d*.95238],[
    [0,0],[.47,0],[.497,.006],[.516,.02],[.525,.032],[.525,.058],
    [.514,.066],[.504,.078],[.485,.09],[.45,.103],[.446,.122],[.423,.134],[0,.134],
  ],'ebony')
  turned(b,[d*.95238,d,d*.95238],[[.504,.068],[.515,.073],[.51,.082],[.49,.088]],'brassRim')
  turned(b,size,[[.37,.132],[.375,.15],[.375,.2]],'rubber')
  turned(b,size,[
    [.345,.18],[.46,.18],[.487,.19],[.497,.2],[.5,.216],[.498,.231],[.492,.238],
    [.47,.245],[.462,.251],[.455,.29],[.45,.336],[.439,.388],[.42,.438],
    [.393,.483],[.354,.521],[.304,.553],[.243,.577],[.177,.594],
    [.122,.6],[.093,.602],[.085,.61],[0,.61],
  ],part.material,96)
  turned(b,size,[[.493,.19],[.5,.198],[.5,.205],[.491,.208]],'brassRim')
  turned(b,size,[
    [.072,.597],[.091,.605],[.092,.615],[.087,.622],[.045,.626],
    [.037,.638],[.037,.67],[.048,.685],[.079,.688],[.087,.695],
    [.087,.707],[.079,.715],[.052,.719],[0,.72],
  ],part.material)
}

export function weight(b: Turning, shape: Shape, part: Part) {
  const {size} = shape
  turned(b,size,[
    [0,-.5],[.45,-.5],[.485,-.49],[.5,-.46],[.5,-.4],[.482,-.394],
    [.482,.225],[.5,.238],[.5,.286],[.49,.3],[.458,.315],[.19,.315],
    [.118,.327],[.106,.36],[.125,.39],[.178,.432],[.174,.467],[.155,.486],[0,.5],
  ],part.material)
  turned(b,size,[[.484,-.421],[.5,-.4],[.487,-.367],[.48,-.359]],'brassRim')
  turned(b,size,[[.478,.184],[.487,.207],[.487,.22],[.47,.238]],'bronze')
}
