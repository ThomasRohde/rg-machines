import type { Addition, Kind } from '../model.ts'
import type { Spec } from './spec.ts'
import { wish } from './wish.ts'

import { pencil } from './pencil.ts'

import { turns } from './turns.ts'

import { wire } from './wire.ts'

import { breakfast } from './breakfast.ts'

import { clock } from './clock.ts'

import { wind } from './wind.ts'

import { music } from './music.ts'

import { water } from './water.ts'

import { toy } from './toy.ts'

import { power } from './power.ts'

import { curtain } from './curtain.ts'

export const props:Record<Addition,Spec>={
  ...curtain,
  ...power,
  ...toy,
  ...water,
  ...music,
  ...wind,
  ...clock,
  ...breakfast,
  ...wire,
  ...turns,
  ...pencil,
  ...wish,
}

export const added=(kind:Kind):kind is Addition=>Object.hasOwn(props,kind)
