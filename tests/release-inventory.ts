import { families } from '../src/catalog/inventory'

// Historical shelf identities. Guard against duplicate props, losses and
// using new finishes / presets to inflate the count.
export const batches=[
  'marble ramp domino lever weight pendulum bell support roller chime',
  'candle band bellows cup pinwheel bolt spool blower flag confetti',
  'coin pencil eraser ruler clothespin stapler book tape pen pencilcase',
  'funnel spiral bank loop halfpipe tube switchtrack flap pegboard stairs',
  'cord pulley drum tackle basket spring measure trampoline springscale doorstop',
  'egg rollingpin ladle lid toaster toast whisk spinner ice mug',
  'spur bevel rack cam ratchet geneva flywheel crank escapement clockmotor',
  'fan sailcart windsock whistle balloon pingpong parachute shutter vane glider',
  'gong snare triangle castanets tambourine cymbal kalimba musicbox maraca singingbowl',
  'tank stopcock gutter waterwheel cork siphon sponge wateringcan drain screw',
  'locomotive railway top horse yoyo penguin jackbox cradle duck ladder',
  'magnet reed battery lead pad lamp coil motor solenoid buzzer',
  'lift drawbridge trapdoor trolley stage curtains clapper sign spotlight disco',
].map(ids=>ids.split(' '))

export function inventoryForRelease(batch:number) {
  const identities=new Set(batches.flat())
  if(identities.size!==batches.length*10 || families.length!==identities.size ||
     !families.every(f=>identities.has(f.id)) || !batches[batch] || batches[batch].length!==10)
    throw Error('Every collection release must add exactly ten distinct families.')
  return batches[batch].map(id=>families.find(f=>f.id===id)!)
}
