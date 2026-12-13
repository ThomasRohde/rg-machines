import { download } from './documents/format'

/** Capture the actual viewport and synthesized program mix. No microphone or system capture. */
export class Recorder {
  private recorder: MediaRecorder | undefined
  private abortWarmup?: () => void
  private warmed = false

  async begin(canvas: HTMLCanvasElement, audio: MediaStream | undefined, name: string, done: (error?: string) => void) {
    if (this.recorder) throw new Error('The previous recording is still finishing.')
    // Real-time VP8 keeps short takes responsive on software encoders.
    const type = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus','video/webm','video/mp4'].find(t =>
      typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t))
    if (!type || !canvas.captureStream) throw new Error('Try recording in Chrome or Edge, or export the take instead.')
    const stream = canvas.captureStream(60)
    if (audio) for (const track of audio.getAudioTracks()) stream.addTrack(track)
    const options = {mimeType: type, videoBitsPerSecond: 14_000_000}
    const release = () => {
      for (const t of stream.getVideoTracks()) t.stop()
      this.recorder = undefined
    }
    let recorder: MediaRecorder
    try {
      // Initialising the browser's video encoder can take longer than a
      // short run. Wait for its first packet before starting the clock.
      // This discarded stream never becomes part of the user's movie.
      if (!this.warmed) {
        await this.prepare(options)
        this.warmed = true
      }
      recorder = new MediaRecorder(stream, options)
    } catch (error) {
      release()
      throw error
    }
    const chunks: Blob[] = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    let failure = ''
    recorder.onerror = () => { failure = 'Recording failed. Try a shorter run or lower the resolution.' }
    recorder.onstop = () => {
      release()
      if (chunks.length && !failure) {
        const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm'
        download(new Blob(chunks, {type}), name+'.'+ext)
      }
      done(failure || (!chunks.length ? 'No frames recorded.' : undefined))
    }
    try {
      recorder.start(500)
      this.recorder = recorder
    } catch (error) {
      release()
      throw error
    }
  }
  private prepare(options: MediaRecorderOptions) {
    // A paused GPU viewport might never paint a second frame. Feed a small
    // changing test pattern while the actual machine remains at frame zero.
    const tile = document.createElement('canvas')
    tile.width = 320
    tile.height = 180
    const paint = tile.getContext('2d')!
    const sample = tile.captureStream(24)
    const probe = this.recorder = new MediaRecorder(sample, options)
    return new Promise<void>((ready, fail) => {
      let light = false
      const interval = window.setInterval(() => {
        light = !light
        paint.fillStyle = light ? '#bbb' : '#aaa'
        paint.fillRect(0, 0, tile.width, tile.height)
      }, 42)
      const end = (reason?: unknown) => {
        window.clearTimeout(timeout)
        window.clearInterval(interval)
        this.abortWarmup = undefined
        probe.onstart = probe.onstop = probe.onerror = null
        if (probe.state === 'recording') probe.stop()
        for (const track of sample.getVideoTracks()) track.stop()
        if (reason) fail(reason)
        else ready()
      }
      const timeout = window.setTimeout(() => end(new Error('The video encoder did not start.')), 12_000)
      this.abortWarmup = () => end(new DOMException('Recording cancelled.', 'AbortError'))
      probe.onstart = () => probe.stop()
      probe.onstop = () => end()
      probe.onerror = () => end(new Error('The browser could not start recording.'))
      try {
        probe.start(250)
      } catch (error) { end(error) }
    })
  }
  cancel() {
    this.abortWarmup?.()
  }
  finish() {
    this.cancel()
    if (this.recorder?.state === 'recording') this.recorder.stop()
  }
}
