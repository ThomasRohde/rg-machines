import type { Addition, Kind } from '../model'
import type { Spec } from './spec'
import { wish } from './wish.ts'

export const props:Record<Addition,Spec>={
  ...wish,
}

export const added=(kind:Kind):kind is Addition=>Object.hasOwn(props,kind)
