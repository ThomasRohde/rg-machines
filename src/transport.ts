import type { Take } from './model'

/** Playback is clocked in seconds. Rendering can miss frames without slowing a take down. */
export class Transport {
  private at = 0
  private epoch: number | null = null
  speed = 1
  duration = 0

  get playing() { return this.epoch !== null }
  reset(take?: Take) {
    this.at = 0
    this.epoch = null
    this.duration = take?.duration ?? 0
    this.speed = 1
  }
  time(now = performance.now()) {
    const delta = this.epoch === null ? 0 : (now-this.epoch)/1000 * this.speed
    return Math.max(0, Math.min(this.duration, this.at + delta))
  }
  play(now = performance.now()) {
    if (this.playing) return
    if (this.at >= this.duration - 1e-6) this.at = 0
    this.epoch = now
  }
  pause(now = performance.now()) {
    this.at = this.time(now)
    this.epoch = null
  }
  seek(time: number, now = performance.now()) {
    this.at = Math.max(0, Math.min(this.duration, time))
    if (this.playing) this.epoch = now
  }
  rate(speed: number, now = performance.now()) {
    this.seek(this.time(now), now)
    this.speed = speed
  }
}
