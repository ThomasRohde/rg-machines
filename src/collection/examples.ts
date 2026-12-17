import { scenes } from './index'
import { breakfast, room } from '../physics/examples'
import { machineFrom } from '../documents/format'
import rollingChime from '../../examples/rolling-chime.rg.json'

export const examples = {table:breakfast, room, chime:()=>machineFrom(rollingChime)}
export type Example = keyof typeof examples

/** The same public examples accepted by #example=. Never consult the user's library. */
const stories:Record<Example,string>={
  table:'Follow a marble through the tabletop breakfast machine.',
  room:'Follow the chain across the workshop floor.',
  chime:'Roll a striker to sound a chime.',
}
export const builtIns=[
  ...(Object.keys(examples) as Example[]).map(slug=>({slug,build:examples[slug],story:stories[slug]})),
  ...scenes.map(({slug,build,story})=>({slug,build,story})),
]
export const exampleFor=(key:string)=>builtIns.find(item=>item.slug===key)
