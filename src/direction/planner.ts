import type { Take } from '../model.ts'
import { timeline } from '../cinema/timeline.ts'
import { actionsFor, pacing } from './analysis.ts'
import { oneTake } from './planner-camera.ts'
import { diagnose } from './planner-review.ts'
import { edit } from './planner-edit.ts'
import type { Automatic, Preferences, Style } from './types.ts'

export { analyzeTake } from './analysis.ts'
export { diagnose } from './planner-review.ts'

/** Planning is pure. A worker can discard its entire search on cancellation.
 * The frozen shot list owns film seconds, while the action list always refers
 * to original recording times and original contact indices. */
export function planDirection(take:Take,style:Style,preferences:Preferences):Automatic{
  const beats=timeline(take)
  const actions=actionsFor(take,beats)
  const timing=pacing(take,beats,actions,style,preferences)
  const shots=style==='One Take'?[oneTake(take,beats,timing,preferences)]:edit(take,beats,actions,timing,style,preferences)
  return {timing,shots,actions,findings:diagnose(take,timing,shots)}
}
