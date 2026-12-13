import { it, expect } from 'vitest'
import { Transport } from './transport'

it('rate, pause, seek and replay respect the same clock at any display frequency', () => {
  function frames(fps: number) {
    const t = new Transport()
    t.duration = 20
    t.play(10)
    for (let i=0; i<fps; i++) t.time(10+1000*i/fps)
    t.rate(0.5,1010)
    t.pause(3010)
    expect(t.time(6000)).toEqual(2)
    t.seek(15)
    t.play(10000)
    expect(t.time(30000)).toBe(20)
    t.pause(30000)
    t.play(30000)
    return t.time(31000)
  }
  expect(frames(30)).toBe(0.5)
  expect(frames(144)).toBe(0.5)
})
