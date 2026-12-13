import type { Addition, Kind } from '../model'
import type { Spec } from './spec'
import { wish } from './wish.ts'

import { pencil } from './pencil.ts'

export const props:Record<Addition,Spec>={
  ...pencil,
  ...wish,
}

export const added=(kind:Kind):kind is Addition=>Object.hasOwn(props,kind)
