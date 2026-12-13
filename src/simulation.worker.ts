import type { Machine } from './model'
import { simulate } from './physics/simulate'
import { machineFrom } from './documents/format'

self.onmessage = async (e: MessageEvent<Machine>) => {
  try {
    const take = await simulate(machineFrom(e.data))
    const transfer = [take.samples.buffer]
    if (take.solverSamples) transfer.push(take.solverSamples.buffer)
    self.postMessage({take}, {transfer})
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
