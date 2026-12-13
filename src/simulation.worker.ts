import type { Machine } from './model'
import { simulate } from './physics/simulate'
import { machineFrom } from './documents/format'

self.onmessage = async (e: MessageEvent<Machine>) => {
  try {
    const take = await simulate(machineFrom(e.data))
    self.postMessage({take}, { transfer: [take.samples.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
