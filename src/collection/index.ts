import type { Machine } from '../model'
import { makeAWish } from './wish'

export interface Scene {slug:string; name:string; build:()=>Machine; story:string; tryThis:string}
export const scenes:Scene[]=[
  {slug:'wish',name:'Make a Wish',build:makeAWish,
    story:'A glass marble tips a cup. Watch the red band squeeze the bellows and follow the puff to the candle.',
    tryThis:'Move the candle 120 mm towards you. Does the flame survive the party?'},
]
