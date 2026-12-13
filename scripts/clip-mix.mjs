/** Cut the already validated 48 kHz stereo mix at output-frame boundaries
 * for a proof reel. Never synthesize events or invent audio in silent films. */
import {writeFileSync,readFileSync,statSync} from 'node:fs'
import {readMovie} from '../src/documents/movie.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {rangeList} from '../renderer/arguments.ts'
import {hash} from '../renderer/platform.ts'

const [input,digest,selection,fps,dest]=process.argv.slice(2)
const rate=Number(fps)
if (!dest || !Number.isInteger(rate) || rate<1 || rate>120 || statSync(input).size>MAX_FILM)
  throw Error('Expected file, digest, frame list, output fps and fresh WAV path.')
const bytes=readFileSync(input)
if (digest!==hash(bytes)) throw Error('Wrong source for matched soundtrack')
const movie=await readMovie(bytes)
const total=movie.take.duration/movie.choices.speed
if (!movie.mix) throw Error('No recorded audio')
const frames=rangeList(selection,Math.ceil(total*rate))
const wav=Buffer.from(movie.mix)
const parts=[Buffer.from(wav.subarray(0,44))]
const sample=i=>44+Math.round(i*48000/rate)*4
for (const i of frames) parts.push(wav.subarray(sample(i),sample(i+1)))
const excerpt=Buffer.concat(parts)
excerpt.writeUInt32LE(excerpt.length-8,4)
excerpt.writeUInt32LE(excerpt.length-44,40)
writeFileSync(dest,excerpt,{flag:'wx'})
console.log(JSON.stringify({frames:frames.length,samples:(excerpt.length-44)/4,sha256:hash(excerpt)}))
