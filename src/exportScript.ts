import { renderAudio } from './cinema/sound'
import { makeFilm } from './documents/movie'
import { download } from './documents/format'
import { pcm16 } from './documents/wav'
import type { FilmPlan } from './cinema/filmPlan'
import type { Take } from './model'

export async function exportScript(take:Take, plan:FilmPlan, signal:AbortSignal, progress:(label:string)=>void) {
  signal.throwIfAborted()
  let mix
  if (!plan.muted) {
    progress('Mixing stereo sound…')
    mix=pcm16(await renderAudio(take,plan.view,plan.speed,plan.timing))
    signal.throwIfAborted()
  }
  progress('Packing local film…')
  const file=await makeFilm(take,plan,mix)
  signal.throwIfAborted()
  download(file,take.machine.name+'.rgfilm')
}
