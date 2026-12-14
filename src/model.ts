/** SI throughout, +Y up, +Z toward the viewer, +X from left to right. */
export type V3 = [number, number, number]
export type Q4 = [number, number, number, number] // x, y, z, w
export const MAX_EVENTS = 80_000
export const additions = [
  'candle','band','bellows','cup','pinwheel','bolt','spool','blower','flag','confetti',
  'coin','pencil','eraser','ruler','clothespin','stapler','book','tape','pen','pencilcase',
  'funnel','spiral','bank','loop','halfpipe','tube','switchtrack','flap','pegboard','stairs',
  'cord','pulley','drum','tackle','basket','spring','measure','trampoline','springscale','doorstop',
  'egg','rollingpin','ladle','lid','toaster','toast','whisk','spinner','ice','mug',
  'spur','bevel','rack','cam','ratchet','geneva','flywheel','crank','escapement','clockmotor',
  'fan','sailcart','windsock','whistle','balloon','pingpong','parachute','shutter','vane','glider',
  'gong','snare','triangle','castanets','tambourine','cymbal','kalimba','musicbox','maraca','singingbowl',
  'tank','stopcock','gutter','waterwheel','cork','siphon','sponge','wateringcan','drain','screw',
  'locomotive','railway','top','horse','yoyo','penguin','jackbox','cradle','duck','ladder',
  'magnet','reed','battery','lead','pad','lamp','coil','motor','solenoid','buzzer',
  'lift','drawbridge','trapdoor','trolley','stage','curtains','clapper','sign','spotlight','disco',
] as const
export type Addition = typeof additions[number]
export const kinds = ['marble','ramp','domino','lever','weight','pendulum','bell','support','roller','chime',...additions] as const
export type Kind = typeof kinds[number]
export const materials = ['maple','walnut','ivory','brass','steel','glass','rubber','red'] as const
export type Finish = typeof materials[number]

/** An eyelet is attached to one rigid piece, in that piece's local frame. */
export interface Eyelet { part: string; body: string; local: V3 }
export type Ends = [Eyelet|null, Eyelet|null]

export interface Part {
  id: string
  name: string
  kind: Kind
  group?: string
  pos: V3       // bottom centre of component, world. Domino rows start at first piece
  yaw: number   // radians around +Y
  material: Finish
  mass: number  // kg, per moving body
  friction: number
  bounce: number
  length: number // X. Sphere/bell/roller diameter. Chime face width. Domino thickness. Ramp horizontal run
  height: number // Y. Ramp drop. For lever or pendulum, height of axle
  width: number  // Z. Chime span or axial length of the roller.
  angle: number  // starting lever or pendulum angle around local +Z, radians
  count: number  // domino row
  spacing: number // centre to centre
  pivot: number  // fulcrum position, as fraction of length
  bend: number   // lateral excursion of ramp path, metres
  profile?: 'switchback' | 'straight' // omitted retains the original eased path, even when bend is zero
  ends?: Ends
  message?: string // seven split-flap positions
  tune?: Record<string,number> // authored SI values, checked against the mechanism's parameter schema
}

export interface View {
  eye: V3
  target: V3
  fov: number  // vertical degrees
}
export interface Bookmark extends View { name: string }
export interface Machine {
  version: 1
  name: string
  space: 'table' | 'room' // table surface or room floor at y = 0
  parts: Part[]
  views: Bookmark[]
  duration: number // requested simulation time in seconds
}

/** One body per contiguous moving piece or fixed assembly. Shapes in its local frame. */
export interface Shape {
  type: 'box' | 'sphere' | 'cylinder'
  size: V3 // full dimensions, cylinder Y up, diameter in X
  pos: V3
  rot?: Q4
  tag?: string // surface detail for rendering
  fraction?: number // relative share of the body's mass
}
export interface BodySpec {
  key: string // unique and stable within machine (e.g. id+":0")
  partId: string
  pos: V3
  rot: Q4
  frame?: boolean // Mount subsequent joints on a moving frame about the part origin
  massShare?: number // As a fraction of the authored mass
  shapes: Shape[]
  motion: 'fixed' | 'dynamic' | 'hinge' | 'slide'
  hinge?: { anchor: V3, axis: V3, limits?: [number,number] } // anchor and axis in world
  guide?: { anchor: V3, axis: V3, limits: [number,number] } // prismatic, local to the base
  damping?: number
}
export interface Hit {
  t: number
  a: string // part ID
  b: string // part ID, or empty for floor
  pos: V3
  note?: number // index into an instrument’s tuned comb
  result?:'lost'|'returned'|'alternate'
  impulse: number // N s for impacts. A mechanism signal carries its measured magnitude.
  type: 'impact' | 'roll' | 'bell' | 'chime' | 'signal'
}
/** Water quantities are cubic metres. The three interleaved integer
 * readings encode relative level, mL/s through the outlet and overflow. */
export interface WaterTrace {
  levels:{id:string,rows:number[]}[]
  initial:number
  held:number
  absorbed:number
  flying:number
  drained:number
  spilled:number
}
/** Sparse 240 Hz ticks, milliamps, millivolts and 0–10,000 output.
 * On a battery the last channel records the remaining charge fraction. */
export type CircuitTrace={id:string,rows:number[]}[]
export interface Take {
  circuit?: CircuitTrace
  water?: WaterTrace
  machine: Machine
  keys: string[] // moving body keys in sampling order
  samples: Float32Array // per frame, interleaved by key: px py pz qx qy qz qw
  solverSamples?: Float32Array // same run, every physics tick when the portable take budget allows
  fps: number
  duration: number
  hits: Hit[]
  hz: number // physics rate
  computeMs: number
}
export interface Shot { t: number; label: string }
