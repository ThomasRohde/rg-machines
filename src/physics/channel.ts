import R from '@dimforge/rapier3d-deterministic-compat'
import type { Part } from '../model'
import { channelGeometry } from './profile'

export function channel(p: Part): R.ColliderDesc {
  const {vertices,indices,folded}=channelGeometry(p)
  if (folded) throw new Error(p.name+' bends too sharply. Reduce its bend or increase its length.')
  return R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices), R.TriMeshFlags.FIX_INTERNAL_EDGES)
}
