import { expect,it } from 'vitest'
import { machine,part } from '../collection/tools'
import { simulate } from '../physics/simulate'
import { Sculpture } from '../viewport/sculpture'
import { filmPoses,openFile,takeFile } from './format'
import { playbackPoses } from './recording'

it('plays the contact between preview frames without changing a portable take or duplicating the track',async()=>{
  const take=await simulate(machine('Bounce',[part('marble','ball',[0,.267,0])],1))
  const view=playbackPoses(take),film=filmPoses(take)
  expect(view).toBe(playbackPoses(take))
  expect(view.samples).toBe(take.solverSamples)
  expect(view.hits).toBe(take.hits)
  expect(view.fps).toBe(240)
  const file=await openFile(await takeFile(take))
  if(!('samples' in file))throw Error('Missing recording')
  expect(playbackPoses(file)).toBe(file)
  expect(file.fps).toBe(60)
  expect(file.samples).toEqual(take.samples)
  const model=new Sculpture()
  try{
    model.update(take.machine.parts,[])
    const ball=model.root.children.find(o=>o.userData.key===take.keys[0])!
    let delta=0
    for(let i=240;i>=0;i--){
      model.sample(view,i/240)
      const y=ball.position.y
      expect(y).toBeCloseTo(film.samples[7*i+1],9)
      model.sample(file,i/240)
      if(i%4===0)expect(ball.position.y).toBeCloseTo(y,9)
      delta=Math.max(delta,Math.abs(y-ball.position.y))
    }
    expect(delta).toBeGreaterThan(.0005)
  }finally{model.dispose()}
})
