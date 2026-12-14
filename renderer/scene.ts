import { requireFilmSupport } from '../src/documents/filmSupport.ts'
import { bell, dominoFaces, pips, weight, type Turning } from '../src/art/profiles.ts'
import { bodies, rampPath, rampSection } from '../src/physics/layout.ts'
import { workshopSurfaces } from '../src/physics/surfaces.ts'
import type { Take } from '../src/model.ts'

/** Geometry v1. Keep all dimensions in the app's local, Y-up coordinate system.
 * Only the Blender adapter changes basis. Moving keys index the binary pose stream. */
export function compileScene(take: Take) {
  requireFilmSupport(take)
  const {machine, keys, fps, duration} = take
  const indices = new Map(keys.map((k,i)=>[k,i]))
  const objects = machine.parts.flatMap(p => bodies(p).map(body => {
    const profiles: {points:[number,number][], finish:string}[] = []
    const lathe: Turning = {turn(points,finish) {profiles.push({points,finish})}}
    const details: {
      track?: {path: ReturnType<typeof rampPath>, width: number} & ReturnType<typeof rampSection>
      dots?: number[][]
    } = {}
    if (p.kind === 'ramp') details.track = {path:rampPath(p), width:p.width, ...rampSection(p)}
    if (p.kind === 'bell') bell(lathe,p)
    if (p.kind === 'weight') weight(lathe,body.shapes[0],p)
    if (p.kind === 'domino') {
      const {top, bottom} = dominoFaces(Number(body.key.split(':').at(-1)))
      details.dots = [pips[bottom], pips[top]]
    }
    const shapes = body.shapes.filter(s => !profiles.length && (!details.track || s.tag === 'pillar'))
    const index = indices.get(body.key)
    if ((index === undefined) !== (body.motion === 'fixed')) throw Error('Invalid body binding ' + body.key)
    return {key:body.key,index,kind:p.kind,material:p.material,pos:body.pos,rot:body.rot,
      shapes,profiles,...details}
  }))
  return {space:machine.space, surfaces:workshopSurfaces(machine.space), objects, fps, duration, keys}
}
