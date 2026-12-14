import type { Part } from '../model'
import { rampSection, rampPath } from './layout.ts'

/**
 * A continuous U-channel follows the exact same centre line as the bentwood
 * mesh in art/track. The boxes in layout remain useful for picking & overlap
 * checks. Using their butt joints for rolling contacts would introduce a
 * spurious edge at each join, sapping most of a small marble's energy.
 */
export function channelGeometry(p: Part) {
  let folded=false
  const {thickness, rail, wall} = rampSection(p)
  const path = rampPath(p)
  const outer = p.width/2, inner = outer-rail
  // Section in up/side coordinates, with the running surface first.
  const loop = [
    [0,-inner], [0,inner], [wall,inner], [wall,outer],
    [-thickness,outer], [-thickness,-outer], [wall,-outer], [wall,-inner],
  ]
  const n = loop.length, vertices: number[] = [], indices: number[] = []
  for (let i=0; i<path.length; i++) {
    const [x,y,z] = path[i]
    const prev = path[Math.max(0,i-1)], next = path[Math.min(path.length-1,i+1)]
    const dx = next[0]-prev[0], dy = next[1]-prev[1], dz = next[2]-prev[2]
    const l = Math.hypot(dx,dz), span = Math.hypot(l,dy)
    const sx = -dz/l, sz = dx/l
    const ux = -sz*dy/span, uy = l/span, uz = sx*dy/span
    for (let j=0; j<n; j++) {
      const [u,s] = loop[j]
      vertices.push(x+ux*u+sx*s, y+uy*u, z+uz*u+sz*s)
      if (i) {
        const a = (i-1)*n+j, b = (i-1)*n+(j+1)%n
        indices.push(a,b,a+n, a+n,b,b+n)
        // Reject rails that double back through themselves on a tight turn.
        const u0 = a*3, u1 = (a+n)*3
        const progress = (vertices[u1]-vertices[u0])*(x-prev[0]) +
          (vertices[u1+1]-vertices[u0+1])*(y-prev[1]) + (vertices[u1+2]-vertices[u0+2])*(z-prev[2])
        if (progress<=0) folded=true
      }
    }
  }
  // Opposite winding for the two end caps. The inside of the channel stays open.
  for (const [a,b,c] of [[0,1,4],[0,4,5],[1,2,3],[1,3,4],[0,5,6],[0,6,7]]) {
    const end = n*(path.length-1)
    indices.push(c,b,a, a+end,b+end,c+end)
  }
  return {vertices,indices,folded}
}
