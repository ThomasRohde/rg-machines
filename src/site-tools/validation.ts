import type { Machine } from '../model'
import { electrical, reach } from '../props/power-layout'
import { wet } from '../props/water-layout'
import { movers } from '../documents/format'
import { openMounts, placementProblem } from '../documents/placement'
import { clocked } from '../props/gearing'
import { workSurfaceHeight } from '../physics/surfaces'

export function validate(doc:Machine) {
  const count=movers(doc)
  const problem=placementProblem(doc.parts,undefined,doc.space)
  const outside=doc.parts.find(p=>workSurfaceHeight(doc.space,p.pos[0],p.pos[2])===undefined)
  const error=problem || (outside ? outside.name+' is outside the work area.' :
    count===0 && !doc.parts.some(wet) && !doc.parts.some(electrical) ? 'Add a moving part to run the machine.' : null)
  const openEnds=doc.parts.filter(p=>p.ends && !clocked(p) &&
    (!p.ends[0] || p.kind!=='drum' && !p.ends[1] || p.kind==='lead' && (reach(p,doc.parts)??Infinity)>p.length+.0001)).map(p=>p.id)
  return {canSimulate:!error,error,movingPieces:count,
    unsupportedMounts:openMounts(doc).map(p=>p.id),openEnds}
}
