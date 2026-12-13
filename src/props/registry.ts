import type { Addition, Kind } from '../model'
import type { Spec } from './spec'
import { wish } from './wish.ts'

import { pencil } from './pencil.ts'

import { turns } from './turns.ts'

import { wire } from './wire.ts'

import { breakfast } from './breakfast.ts'

export const props:Record<Addition,Spec>={
  ...breakfast,
  ...wire,
  ...turns,
  ...pencil,
  ...wish,
}

export const added=(kind:Kind):kind is Addition=>Object.hasOwn(props,kind)
