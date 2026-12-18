/**
 * RG Film's deliberately small ZIP profile. A take is already gzipped. Stored,
 * contiguous records make both size bounds knowable without following any paths.
 * The local and central records must match byte for byte with the v1 writer.
 */
export const MiB = 1024*1024
export const MAX_FILM = 160*MiB
const caps = {
  'manifest.json': 16*1024, 'take.rgtake': 96*MiB, 'shots.json': 12*MiB, 'mix.wav': 45*MiB,
}
export type Member = keyof typeof caps
export type Bytes = Uint8Array<ArrayBuffer>
export const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8',{fatal:true})
const table = Uint32Array.from({length:256},(_,c)=>{
  for (let i=0;i<8;i++) c = (c>>>1) ^ ((c&1) ? 0xedb88320 : 0)
  return c
})

function crc32(data: Bytes) {
  let crc = ~0
  for (let i=0;i<data.length;i++) crc = (crc>>>8) ^ table[(crc^data[i])&255]
  return ~crc
}

export function requireFilm(ok:unknown, message:string): asserts ok {
  if (!ok) throw new Error('Invalid RG Film. '+message)
}

export async function sha256(data:Bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('Film export needs HTTPS or localhost for checksums.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')
}

function records(name:Member, bytes:Bytes, offset:number) {
  requireFilm(bytes.length>0 && bytes.length<=caps[name],name+' size out of bounds.')
  const title = utf8.encode(name)
  const shared = new Uint8Array(26)
  const h = new DataView(shared.buffer)
  h.setUint16(0,20,true) // ZIP 2.0, flags=0, method=STORE, DOS time=00:00
  h.setUint16(8,33,true) // 1980-01-01
  h.setUint32(10,crc32(bytes),true)
  h.setUint32(14,bytes.length,true)
  h.setUint32(18,bytes.length,true)
  h.setUint16(22,title.length,true)
  const local = new Uint8Array(30+title.length)
  local.set([80,75,3,4])
  local.set(shared,4)
  local.set(title,30)
  const central = new Uint8Array(46+title.length)
  central.set([80,75,1,2,20,0])
  central.set(shared,6)
  new DataView(central.buffer).setUint32(42,offset,true)
  central.set(title,46)
  return {local,central}
}

function endRecord(count:number, start:number, length:number) {
  const end = new Uint8Array(22)
  end.set([80,75,5,6])
  const h = new DataView(end.buffer)
  h.setUint16(8,count,true)
  h.setUint16(10,count,true)
  h.setUint32(12,length,true)
  h.setUint32(16,start,true)
  return end
}

export function zip(entries: Map<Member,Bytes>) {
  const data:Bytes[]=[], index:Bytes[]=[]
  let offset=0
  for (const [name,bytes] of entries) {
    const {local,central} = records(name,bytes,offset)
    data.push(local,bytes)
    index.push(central)
    offset+=local.length+bytes.length
  }
  const end = endRecord(entries.size,offset,index.reduce((n,r)=>n+r.length,0))
  return new Blob([...data,...index,end], {type:'application/octet-stream'})
}

export function unzip(input:Bytes) {
  requireFilm(input.length>=22 && input.length<=MAX_FILM,'Archive size out of bounds.')
  const view = new DataView(input.buffer,input.byteOffset,input.byteLength)
  const count = view.getUint16(input.length-12,true)
  requireFilm(count === 3 || count === 4,'Expected three or four entries.')
  const files = new Map<Member,Bytes>()
  const directory:Bytes[]=[]
  let offset = 0
  function match(bytes:Bytes, description:string) {
    requireFilm(bytes.every((v,i)=>v===input[offset+i]),description)
    offset+=bytes.length
  }
  for (let i=0;i<count;i++) {
    requireFilm(offset+30<=input.length,'Truncated entry.')
    const size = view.getUint32(offset+18,true)
    const n = view.getUint16(offset+26,true)
    const start = offset+30+n
    requireFilm(n<=32 && start+size<=input.length,'Invalid entry length.')
    const name = decoder.decode(input.subarray(offset+30,start)) as Member
    requireFilm(Object.hasOwn(caps,name) && !files.has(name),'Unexpected or duplicate entry.')
    const bytes = input.subarray(start,start+size)
    const {local,central} = records(name,bytes,offset)
    match(local,'Invalid header or CRC for '+name+'.')
    files.set(name,bytes)
    directory.push(central)
    offset+=size
  }
  const start = offset
  for (const bytes of directory) match(bytes,'Invalid central directory.')
  match(endRecord(count,start,offset-start),'Invalid archive footer.')
  requireFilm(offset===input.length,'Unexpected trailing data.')
  return files
}
