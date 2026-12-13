import { describe, expect, it } from 'vitest'
import type { Machine, Part } from '../model'
import { bodies, makePart, placeOnRamp, rampPath, worldPoint } from './layout'
import { simulate } from './simulate'
import { roomFloor, workSurfaceHeight } from './surfaces'

function fixture(...parts: Part[]): Machine {
  return {version:1, space:'room', name:'Calibration', duration:3, views:[], parts}
}

const g = 9.81
const report = process.env.RG_PHYSICS_REPORT === '1'

describe.each([120,240])('Calibration at %i Hz', hz => {
  it('drops a free 60 g marble 1 m and resolves its rebound', async () => {
    const ball = makePart('marble','ball')
    ball.pos[1] = 1
    const take = await simulate(fixture(ball),hz)
    const impact = take.hits.find(h => h.type==='impact')!
    const idealTime = Math.sqrt(2/g)
    const idealHeight = 1 - g * 0.4**2 / 2
    const height = take.samples[7 * (0.4*take.fps)+1] - ball.length/2
    const impulse = ball.mass * Math.sqrt(2*g) * (1+ball.bounce/2)
    expect(Math.abs(height-idealHeight)).toBeLessThan(0.003)
    expect(Math.abs(impact.t-idealTime)).toBeLessThan(1/hz)
    expect(Math.abs(impact.impulse/impulse-1)).toBeLessThan(0.02)
    expect(take.hits.some(h=>h.type==='roll')).toBe(false)
    if(report) console.info({hz,height,impact:impact.t,impulse:impact.impulse})
  })

  it('matches the small-angle period of an isolated compound pendulum', async () => {
    const pendulum = {...makePart('pendulum','clock'),length:0.32,height:0.395,width:0.036,angle:0.12,mass:0.07}
    const take = await simulate(fixture(pendulum),hz)
    // Moment per unit total mass. A 5% rod and 95% solid spherical bob.
    const {length:L,width:w} = pendulum
    const inertia = 0.05*(L*L/3+(0.07*w)**2/12)+0.95*(L*L+0.4*(w/2)**2)
    const predicted = 2*Math.PI*Math.sqrt(inertia/(g*0.975*L))
    const zeros: number[] = []
    let prev = pendulum.angle
    for(let i=0; i<take.samples.length/7; i++) {
      const angle = 2*Math.atan2(take.samples[i*7+5],take.samples[i*7+6])
      if(angle<=0 && prev>0) zeros.push((i-1+prev/(prev-angle))/take.fps)
      prev=angle
    }
    const observed = zeros[1]-zeros[0]
    expect(take.hits).toHaveLength(0)
    expect(Math.abs(observed/predicted-1)).toBeLessThan(0.01)
    if(report) console.info({hz,period:observed,predicted})
  })

  it('rolls a solid sphere slightly slower than the lossless energy bound', async () => {
    const ramp = {...makePart('ramp','slope'),bend:0,length:0.54,height:0.08,width:0.065}
    const ball = makePart('marble','ball')
    ball.pos = placeOnRamp(ramp,ball.length)
    const {samples:s,fps} = await simulate(fixture(ramp,ball),hz)
    let i=7
    while(i<s.length && s[i]<0.22) i+=7
    expect(i).toBeLessThan(s.length-7)
    const speed = Math.hypot(s[i+7]-s[i-7],s[i+8]-s[i-6])*fps/2
    // mgh = 0.5 m v² + 0.5 (2 m r² / 5) (v/r)²
    const bound = Math.sqrt(10/7*g*(s[1]-s[i+1]))
    expect(speed/bound).toBeGreaterThan(0.94)
    expect(speed/bound).toBeLessThan(1.005)
    if(report) console.info({hz,speed,bound})
  })
})

describe('Articulations and contact integrity', () => {
  it('requires an actual blow, including with a static load heavier than the impulse threshold', async()=>{
    const bell=makePart('bell','chime')
    bell.length=.15
    const weight=makePart('weight','weight'), a=makePart('marble','a'), b=makePart('marble','b')
    a.pos[1]=weight.pos[1]=.108
    b.pos[1]=.144
    for (const hz of [120,240,480]) {
      for(const parts of [[a,b],[weight]]) {
        const silent=await simulate(fixture(bell,...parts),hz)
        expect(silent.hits.filter(h=>h.type==='bell')).toHaveLength(0)
      }
      const fall=await simulate(fixture(bell,{...a,pos:[0,.208,0]}),hz)
      expect(fall.hits.find(h=>h.type==='bell')?.t).toBeCloseTo(Math.sqrt(.2/g),1)
    }
  })
  it('lets a marble leave the raised board, fall to the bench, then the lower floor', async () => {
    const ramp = makePart('ramp','slope')
    ramp.pos = [0.415,0,0]
    ramp.bend = 0
    const marble = makePart('marble','ball')
    marble.pos = placeOnRamp(ramp,marble.length)
    const take = await simulate({...fixture(ramp,marble),space:'table',duration:4})
    const contacts = take.hits.filter(h=>h.type==='impact' && !h.b)
    const expected = [0,-0.0335,-0.845]
    for (const [i,y] of expected.entries()) {
      const {pos:[x,actual,z]} = contacts[i]
      expect(workSurfaceHeight('table',x,z)).toBeCloseTo(y,5)
      expect(actual).toBeCloseTo(y,3)
    }
    // At four seconds the ball has gone beyond even the visible lower floor.
    expect(take.samples.at(-7)).toBeGreaterThan(3.5)
    expect(take.samples.at(-6)).toBeLessThan(-1)
    if(report) console.info({tableContacts:contacts.slice(0,3).map(h=>[h.t,...h.pos])})
  })

  it('has no phantom support outside the room', async () => {
    const marble = makePart('marble','ball')
    marble.pos = [roomFloor.size[0]/2+0.10,0.2,0]
    expect(workSurfaceHeight('room',marble.pos[0],0)).toBeUndefined()
    const take = await simulate(fixture(marble))
    expect(take.hits).toHaveLength(0)
    expect(take.samples.at(-6)).toBeLessThan(-1)
  })

  it('distinguishes sliding on a frictionless track from true rolling', async () => {
    const slide = async (friction: number) => {
      const ramp = {...makePart('ramp','slope'),bend:0,length:0.54,height:0.08,width:0.065,friction}
      const ball = {...makePart('marble','ball'),pos:placeOnRamp(ramp,0.036),friction}
      const take = await simulate(fixture(ramp,ball))
      const i = take.fps/2 * 7
      return {
        x:take.samples[i], spin:Math.abs(take.samples[i+5]),
        audible:take.hits.some(h=>h.t<0.5 && h.type==='roll'),
      }
    }
    const smooth = await slide(0), wood = await slide(0.28)
    expect(smooth.x).toBeGreaterThan(wood.x)
    expect(smooth.spin).toBeLessThan(0.001)
    expect(smooth.audible).toBe(false)
    expect(wood.spin).toBeGreaterThan(0.7)
    expect(wood.audible).toBe(true)
  })

  it('tips a board farther with a heavier falling weight', async () => {
    const load = async (mass: number) => {
      const lever = makePart('lever','board'), weight = makePart('weight','weight')
      weight.pos = [-0.055,0.062,0]
      weight.mass = mass
      const take = await simulate(fixture(lever,weight))
      const i = 0.1*take.fps*take.keys.length*7
      return 2*Math.atan2(take.samples[i+5],take.samples[i+6])
    }
    const light = await load(0.002), heavy = await load(0.18)
    expect(light).toBeGreaterThan(0)
    expect(heavy).toBeGreaterThan(5*light)
  })

  it('moves an unbalanced lever in the direction of its displaced centre of mass', async () => {
    const lever = makePart('lever','arm')
    const left = await simulate(fixture({...lever,pivot:0.35}))
    const right = await simulate(fixture({...lever,pivot:0.65}))
    expect(left.samples.at(-2)).toBeLessThan(-0.09)
    expect(right.samples.at(-2)).toBeGreaterThan(0.09)
  })

  it('catches a fast marble with a 4 mm high shelf, without tunnelling', async () => {
    const platform = makePart('support','plate')
    platform.height = 0.004
    platform.pos[1] = 0.5
    const ball = makePart('marble','ball')
    ball.pos[1]=5
    ball.length=0.016
    const take = await simulate(fixture(platform,ball))
    expect(take.hits.some(h=>h.type==='impact' && (h.a==='plate' || h.b==='plate'))).toBe(true)
    const minCentre = Math.min(...take.samples.filter((_,i)=>i%7===1))
    expect(minCentre).toBeGreaterThan(0.499)
  })

  it('keeps a resting assembly silent and produces exactly one initial pose', async () => {
    const ball = makePart('marble','ball')
    const take = await simulate(fixture(ball))
    expect(take.hits).toHaveLength(0)
    expect(take.samples).toHaveLength((take.fps*take.duration+1)*7)
    expect(take.samples.slice(0,7)).toEqual(new Float32Array([0,ball.length/2,0,0,0,0,1]))
  })

  it('uses the same physical station and yaw conventions for every part', () => {
    const ramp = makePart('ramp','arc')
    ramp.yaw = Math.PI/2
    const path = rampPath(ramp)
    expect(worldPoint(ramp,path[0])[2]).toBeCloseTo(ramp.length/2)
    expect(path[0][1]-path.at(-1)![1]).toBeCloseTo(ramp.height)
    const row = makePart('domino','line')
    row.yaw = Math.PI/2
    const pieces = bodies(row)
    expect(pieces.length).toBe(row.count)
    expect(pieces.at(-1)!.pos[2]).toBeCloseTo(-row.spacing*(row.count-1))
  })

  it('refuses a rate that would advance a fractional count of fixed steps per sample', async () => {
    await expect(simulate(fixture(),144)).rejects.toThrow('multiple of 60')
  })
})
