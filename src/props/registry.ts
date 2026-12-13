import type { Addition, Kind } from '../model'
import type { Spec } from './spec'
import { wish } from './wish.ts'

import { pencil } from './pencil.ts'

import { turns } from './turns.ts'

export const props:Record<Addition,Spec>={
  ...turns,
  ...pencil,
  ...wish,
}

export const added=(kind:Kind):kind is Addition=>Object.hasOwn(props,kind)
