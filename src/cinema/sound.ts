import type { Timing } from '../direction/types'
import { directedScore, sampleVoice, cuePosition, type ScoredCue } from './score'
import type { Part, Take, V3, View } from '../model'
import { playbackPoses } from '../documents/recording'
import { auditionCue, cues } from './voices'

/** Sound follows the same track as the picture. Recorded events stay
 * intact. Axle speed, carriage position and sign stops need the actual
 * poses between preview frames when they are available. */
export function playbackCues(take:Take){
  return cues(playbackPoses(take))
}

const defaultView: View = { eye: [0, .35, 1], target: [0, .1, 0], fov: 36 }

/** Keep off-centre sounds legible even with the long lens of the Director. */
export function spatial(view: View, source: V3) {
  const x = source[0] - view.eye[0], y = source[1] - view.eye[1], z = source[2] - view.eye[2]
  const u = view.target[0] - view.eye[0], v = view.target[2] - view.eye[2]
  const distance = Math.hypot(x, y, z)
  const right = (u * z - v * x) / (Math.hypot(u, v) || 1)
  const focus = Math.max(.4, Math.tan(view.fov * Math.PI / 360) * 1.65)
  const pan = .87 * Math.tanh(right / (Math.max(.05, distance) * focus))
  const gain = 1 / Math.sqrt(1 + .34 * Math.max(0, distance - .2))
  return {pan, gain}
}

/** Small early reflections and a diffuse stereo decay. No sound unless driven by a contact. */
function impulse(context: BaseAudioContext, room: boolean) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(2, Math.ceil(rate * (room ? .44 : .24)), rate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let seed = 7213 + channel * 67, smooth = 0
    const delay = room ? .018 : .009
    const start = Math.floor(rate * delay * (1 + channel * .17))
    const falloff = Math.exp(-5.4 / data.length)
    let env = Math.sqrt(48000 / rate) * .026
    for (let i = start; i < data.length; i++) {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0
      smooth += (seed / 0x80000000 - 1 - smooth) * .54
      data[i] = smooth * env
      env *= falloff
    }
    data[start] += .35
    data[Math.round(start * 1.46)] -= .23
    data[Math.round(start * 2.65)] += .14
  }
  return buffer
}

interface Bus {
  in: GainNode
  out: GainNode
}

function bus(context: BaseAudioContext, ir: AudioBuffer, room: boolean): Bus {
  const input = context.createGain()
  const wet = context.createGain()
  const reverb = context.createConvolver()
  wet.gain.value = room ? .22 : .15
  reverb.normalize = false
  reverb.buffer = ir

  const limit = context.createWaveShaper()
  // Keep the clean attack. Tame coincident loud transients before recording.
  limit.curve = Float32Array.from({ length: 2049 }, (_, i) => .93 * Math.tanh(1.33 * (i / 1024 - 1)))
  const out = context.createGain()
  input.connect(limit)
  input.connect(reverb).connect(wet).connect(limit)
  limit.connect(out)
  return {in: input, out}
}

interface Playing {
  time?: () => number
  cue: ScoredCue
  source: AudioBufferSourceNode
  pan: AudioParam
  level: AudioParam
}

function voice(ctx: BaseAudioContext, input: GainNode, cue: ScoredCue, speed: number): Playing {
  const source = ctx.createBufferSource()
  const mono = sampleVoice(cue, ctx.sampleRate)
  source.buffer = ctx.createBuffer(1, mono.length, ctx.sampleRate)
  source.buffer.copyToChannel(mono, 0)
  source.playbackRate.value = speed
  const gain = ctx.createGain()
  const panner = ctx.createStereoPanner()
  gain.gain.value = cue.gain
  source.connect(gain).connect(panner).connect(input)
  return {cue, source, pan: panner.pan, level: gain.gain}
}

function position(node: Playing, view: View, at?: number, t=node.time?.()??node.cue.start) {
  const {pan, gain} = spatial(view, cuePosition(node.cue,t))
  if (at === undefined) {
    node.pan.value = pan
    node.level.value = node.cue.gain * gain
  } else {
    // Smooth listener changes at camera cuts.
    node.pan.setTargetAtTime(pan, at, .018)
    node.level.setTargetAtTime(node.cue.gain * gain, at, .018)
  }
}

/**
 * Sound is scheduled in audio-clock time. Pauses abandon the entire submix,
 * including its reverb, and resumes can start midway through an existing ring.
 */
export class Soundtrack {
  private ctx?: AudioContext
  private recording?: MediaStreamAudioDestinationNode
  private master?: GainNode
  private current?: Bus
  private ir = new Map<boolean, AudioBuffer>()
  private timer?: number
  private active = new Set<Playing>()
  private view = defaultView
  private muted = false
  private auditionId=0
  private sample?:AudioBufferSourceNode
  private last?: {take: Take; timing?:Timing; events: ScoredCue[]}

  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({latencyHint: 'interactive'})
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      this.recording = this.ctx.createMediaStreamDestination()
      this.master.connect(this.ctx.destination)
      this.master.connect(this.recording)
    }
    await this.ctx.resume()
  }

  async audition(part:Part) {
    const cue=auditionCue(part)
    if (!cue) return
    this.stop()
    const id=this.auditionId
    await this.unlock()
    if (id!==this.auditionId || !this.ctx || !this.master) return
    const node=voice(this.ctx,this.master,cue,1)
    this.sample=node.source
    node.source.onended=()=>{
      if (node.source===this.sample) this.sample=undefined
      node.source.disconnect()
    }
    node.source.start()
  }
  stream() {
    return this.recording?.stream
  }

  listen(view: View) {
    this.view = view
    if (this.ctx) {
      const now = this.ctx.currentTime
      for (const n of this.active) position(n, view, now)
    }
  }

  play(take: Take, t: number, speed: number, timing?: Timing) {
    this.stop()
    const ctx = this.ctx
    if (!ctx || !this.master || speed <= 0 || !Number.isFinite(speed) || t >= (timing?.duration??take.duration)) return
    const room = take.machine.space === 'room'
    if (!this.ir.has(room)) this.ir.set(room, impulse(ctx, room))
    const mix = this.current = bus(ctx, this.ir.get(room)!, room)
    mix.out.connect(this.master)
    if (this.last?.take !== take || this.last.timing!==timing)
      this.last = {take, timing, events: directedScore(playbackCues(take),timing)}
    const {events} = this.last
    const startTime = ctx.currentTime
    const time=()=>t+(ctx.currentTime-startTime)*speed
    let next = 0
    const schedule = () => {
      if (this.current !== mix) return
      const now = t + (ctx.currentTime - startTime) * speed
      // Only a short lookahead is held in audio memory, even on a large machine.
      while (next < events.length && events[next].start < now + .23 * speed) {
        const cue = events[next++]
        if (cue.start + cue.duration <= now) continue
        const n = voice(ctx, mix.in, cue, speed)
        if(cue.ride)n.time=time
        position(n, this.view)
        n.source.onended = () => this.active.delete(n)
        const when = startTime + (cue.start - t) / speed
        const offset = Math.max(0, (ctx.currentTime - when) * speed)
        if (offset >= cue.duration) continue
        n.source.start(Math.max(ctx.currentTime, when), offset)
        this.active.add(n)
      }
      if (next < events.length) this.timer = window.setTimeout(schedule, 62)
    }
    if (t > 0) {
      mix.out.gain.setValueAtTime(0, startTime)
      mix.out.gain.linearRampToValueAtTime(1, startTime + .004)
    }
    schedule()
  }

  stop() {
    this.auditionId++
    this.sample?.stop()
    this.sample=undefined
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
    const mix = this.current
    if (!this.ctx || !mix) return
    this.current = undefined
    const now = this.ctx.currentTime
    const finish = now + .008
    mix.out.gain.cancelScheduledValues(now)
    mix.out.gain.setValueAtTime(mix.out.gain.value, now)
    mix.out.gain.linearRampToValueAtTime(0, finish)
    for (const n of this.active) {
      n.source.onended = null
      n.source.stop(finish)
    }
    this.active.clear()
    window.setTimeout(() => mix.out.disconnect(), 40)
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, .005)
    }
  }

  dispose() {
    this.stop()
    this.ir.clear()
    this.last = undefined
    this.recording?.stream.getTracks().forEach(track => track.stop())
    this.master?.disconnect()
    void this.ctx?.close()
    this.ctx = undefined
    this.master = undefined
    this.recording = undefined
  }
}

/** Full-quality export without relying on real-time graphics throughput. */
export async function renderAudio(take: Take, viewAt: (t: number) => View, speed = 1, timing?:Timing) {
  const rate = 48000
  const duration=timing?.duration??take.duration
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * duration / speed), rate)
  const room = take.machine.space === 'room'
  const mix = bus(ctx, impulse(ctx, room), room)
  mix.out.connect(ctx.destination)
  // Three or more simultaneous voices may sum in a different order
  // on the next export, changing the last PCM bit. Split the oldest
  // free input until each can take at most two voices.
  const score = directedScore(playbackCues(take),timing)
  const inputs = [mix.in]
  let first = 0
  while ((inputs.length - first) * 2 < score.length) {
    const a = ctx.createGain(), b = ctx.createGain()
    a.connect(inputs[first])
    b.connect(inputs[first])
    inputs.push(a, b)
    first++
  }
  for (const [i, cue] of score.entries()) {
    const n = voice(ctx, inputs[first + Math.floor(i / 2)], cue, speed)
    position(n, viewAt(cue.start))
    const end = Math.min(duration, cue.start + cue.duration)
    for (let t = cue.start + 1 / 30; t < end; t += 1 / 30) {
      position(n, viewAt(t), t / speed, t)
    }
    n.source.start(cue.start / speed)
  }
  return ctx.startRendering()
}
