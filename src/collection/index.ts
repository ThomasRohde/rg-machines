import { curtain } from './curtain'
import { power } from './power'
import { midnight } from './toy'
import { cascade } from './water'
import { orchestra } from './music'
import { gust } from './wind'
import { clockmaker } from './clock'
import { breakfastIsServed } from './breakfast'
import { highWire } from './wire'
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
  {slug:'wire',name:'High Wire',build:highWire,
    story:"A falling weight drops into the basket. Watch the line tighten, the gate lift and the marble bounce across to a singing doorstop.",
    tryThis:"Set Basket load to 10 g. The gate stays low and the marble misses its jump. Try 192 g to lift it sooner."},
  {slug:'breakfast',name:'Breakfast Is Served',build:breakfastIsServed,
    story:"The toast pops up under a hanging ladle. A pan lid wobbles on its rim and sends a speckled egg rolling off the board into a mug.",
    tryThis:"Reduce the toaster spring from 68 to 20 N/m. The ladle still swings, but the egg stays on the board."},
  {slug:'clock',name:'The Clockmaker',build:clockmaker,
    story:"A wound spring turns a flywheel, a pair of gears and a corner drive. Watch the pin enter each slot and the gaps between four falling marbles grow.",
    tryThis:"Reduce Prewind to 2 turns. Only the first marble makes it to the mug. Disengage the spur gears and the whole column stays put."},
  {slug:'wind',name:'A Gust of Wind',build:gust,
    story:"An opening shutter turns the breeze towards a reed and a sail. A tow line pulls the latch and a small parcel floats down to ring the chime.",
    tryThis:"Change Open to from 62° to 90°. The whistle still sings, but the cart falls short. Close the shutter at 0° to silence the reed too."},
  {slug:'music',name:'The Kitchen Orchestra',build:orchestra,
    story:"Two marbles play percussion and a run of five notes. A red button releases a wound music box for the final chord.",
    tryThis:"Shorten Melody ramp from 411 to 364 mm for an earlier beat. At 352 mm the marble misses the button."},
  {slug:'water',name:'One Last Drop',build:cascade,
    story:"A metered stream turns a wooden wheel. A gutter feeds a float chamber, where a rising cork sets a marble rolling towards a chime.",
    tryThis:"Reduce Opening from 86% to 25% to delay the chime. Close the stopcock to keep the lever still."},
  {slug:'toy',name:'Midnight in the Toy Shop',build:midnight,
    story:"A wind-up engine tows a waddling duck past a rocking penguin. The train presses a button and the box lid tugs the first tile of a ribbon ladder.",
    tryThis:"Reduce Prewind on the locomotive to 3 turns. Or lengthen the cord on the lid to 377 mm so Jack takes his bow alone."},
  {slug:'power',name:'The Invisible Hand',build:power,
    story:"A magnet falls past a reed switch. A coil holds it closed while a little motor hauls a second magnet into earshot of the buzzer.",
    tryThis:"Change Stored energy to 2 J. Or set Field per amp to zero on the electromagnet. Watch the bulb flash and the motor stall."},
  {slug:'curtain',name:'The Curtain Call',build:curtain,
    story:"A single marble sets a whole room in motion. A trolley starts the music. Water raises a magnet, the curtains part and a duck makes the final wish.",
    tryThis:"Change the split-flap message. Remove the ice cube and see which sounds survive. Undo to bring back the last puff."},
]
