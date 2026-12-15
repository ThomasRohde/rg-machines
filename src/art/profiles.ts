import { bellEdge,bellShell } from '../physics/chime.ts'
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
  const d=part.length
  const cut=(path:[number,number][],coat:Parameters<Turning['turn']>[1]=part.material)=>
    turned(b,[d,d,d],path,coat,160)
  cut([[0,0],[.439,0],[.455,.001],[.47,.004],[.484,.012],[.495,.023],
    [.5,.033],[.5,.052],[.498,.061],[.494,.069]],'ebony')
  cut([[.494,.069],[.492,.074],[.488,.079],[.481,.085]],'brassRim')
  cut([[.481,.085],[.466,.094],[.436,.103],[.43,.107],[.426,.119],
    [.417,.128],[.4,.134],[.386,.134],[.364,.134]],'ebony')
  cut([[.364,.134],[.37,.136],[.375,.15],[.375,.174],[.372,.18]],'rubber')
  cut(bellEdge[0])
  cut(bellEdge[1],'brassRim')
  cut([...bellEdge[2],...bellShell])
  cut([[.093,.602],[.092,.615],[.09,.619],[.087,.622],[.078,.624],[.05,.626]],'bronze')
  cut([[.05,.626],[.044,.627],[.039,.63],[.037,.636],[.037,.67],[.038,.676],
    [.041,.681],[.048,.685],[.079,.688],[.084,.691],[.087,.695],
    [.087,.706],[.084,.711],[.079,.715],[.067,.718],[.052,.72],[0,.72]])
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
