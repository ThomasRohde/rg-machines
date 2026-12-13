import { impossibleTurn } from './turns'
import { pencilEscape } from './pencil'
import type { Machine } from '../model'
import { makeAWish } from './wish'

export interface Scene {slug:string; name:string; build:()=>Machine; story:string; tryThis:string}
export const scenes:Scene[]=[
  {slug:'wish',name:'Make a Wish',build:makeAWish,
    story:'A glass marble tips a cup. Watch the red band squeeze the bellows and follow the puff to the candle.',
    tryThis:'Move the candle 120 mm towards you. Does the flame survive the party?'},
  {slug:'pencil',name:'The Great Pencil Escape',build:pencilEscape,
    story:"A brass coin runs down an atlas and presses the clothespin. The pencil tumbles across a second book, bumps the eraser and trips the lid.",
    tryThis:"Lift the coin off the page and move it aside. Can the pencil get past the jaws?"},
  {slug:'turns',name:'The Impossible Turn',build:impossibleTurn,
    story:"Two marbles climb a loop and share a two-storey spiral. The first tips the switch for the second.",
    tryThis:"Lower the loop’s start to 850 mm. Watch for Lost contact at the crown, then undo and hear both routes."},
]
