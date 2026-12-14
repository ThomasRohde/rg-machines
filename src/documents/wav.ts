import { requireFilm, utf8, type Bytes } from './archive.ts'

export const audioRate = 48000
function header(length:number) {
  const bytes=new Uint8Array(44)
  const v=new DataView(bytes.buffer)
  bytes.set(utf8.encode('RIFF'),0)
  v.setUint32(4,36+4*length,true)
  bytes.set(utf8.encode('WAVEfmt '),8)
  v.setUint32(16,16,true)
  v.setUint16(20,1,true)
  v.setUint16(22,2,true)
  v.setUint32(24,audioRate,true)
  v.setUint32(28,4*audioRate,true)
  v.setUint16(32,4,true)
  v.setUint16(34,16,true)
  bytes.set(utf8.encode('data'),36)
  v.setUint32(40,4*length,true)
  return bytes
}

export function pcm16(buffer: Pick<AudioBuffer,'sampleRate'|'numberOfChannels'|'length'|'getChannelData'>) {
  const {length}=buffer
  requireFilm(buffer.sampleRate===audioRate && buffer.numberOfChannels===2,'Expected 48 kHz stereo.')
  const bytes = new Uint8Array(44+4*length)
  bytes.set(header(length))
  const data = new DataView(bytes.buffer)
  for (let c=0;c<2;c++) {
    const samples = buffer.getChannelData(c)
    for (let i=0;i<length;i++) {
      const sample = samples[i]
      requireFilm(Number.isFinite(sample),'Invalid audio sample.')
      data.setInt16(44+4*i+2*c,Math.min(32767,Math.max(-32768,Math.round(sample*32768))),true)
    }
  }
  return bytes
}

export function checkMix(bytes:Bytes, duration:number, speed:number) {
  const length = Math.ceil(audioRate*duration/speed)
  requireFilm(bytes.length===44+length*4 && header(length).every((v,i)=>v===bytes[i]),
    'Expected a complete 48 kHz stereo PCM16 soundtrack at the exported speed.')
}
