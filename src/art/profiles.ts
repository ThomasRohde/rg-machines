import type { Finish, Part, V3 } from '../model.ts'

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

/** A single turning with flush, contrasting rings. Adjacent profiles meet
 * on the same circle instead of crossing the barrel at a shallow angle. */
export function weight(b:Turning,part:Part){
  const size:V3=[part.length,part.height,part.length]
  const cut=(path:[number,number][],coat:Parameters<Turning['turn']>[1]=part.material)=>
    turned(b,size,path,coat,112)
  cut([[0,-.5],[.433,-.5],[.46,-.5],[.48,-.496],[.493,-.488],
    [.499,-.478],[.5,-.464],[.5,-.457],[.5,-.44]])
  cut([[.5,-.44],[.5,-.412]],'brassRim')
  cut([[.5,-.412],[.5,-.404],[.496,-.395],[.486,-.388],[.482,-.382],
    [.482,-.362],[.482,.193]])
  cut([[.482,.193],[.482,.22]],'bronze')
  cut([[.482,.22],[.482,.226],[.486,.232],[.497,.238],[.5,.248],
    [.5,.281],[.498,.29],[.491,.301],[.478,.31],[.46,.315],[.425,.315],
    [.19,.315],[.151,.319],[.127,.329],[.113,.342],[.106,.36],[.109,.372],
    [.125,.39],[.162,.418],[.175,.431],[.179,.445],[.178,.461],
    [.173,.472],[.161,.484],[.146,.491],[.128,.496],[.106,.5],[0,.5]])
}
