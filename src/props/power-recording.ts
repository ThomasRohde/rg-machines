import type { CircuitTrace, Machine, Take } from '../model.ts'
import { electrical } from './power-layout.ts'

export function readCircuit(value:unknown,machine:Machine,hz:number,duration:number):CircuitTrace|undefined{
  const parts=machine.parts.filter(electrical)
  if(!parts.length && value===undefined)return
  const invalid=()=>{throw Error('Invalid circuit recording.')}
  if(!Array.isArray(value)||value.length!==parts.length)return invalid()
  return value.map((item,i)=>{
    const p=parts[i]
    if(!item||item.id!==p.id || !Array.isArray(item.rows))return invalid()
    const rows=item.rows as number[]
    if(rows.length%4 || rows.length>(Math.round(duration*hz)+1)*4 || rows[0]!==0 ||
      rows[1]!==0 || rows[2]!==0 || rows[3]!== (p.kind==='battery' && p.tune!.energy>0?10000:0) ||
      !rows.every(Number.isSafeInteger))return invalid()
    for(let j=0;j<rows.length;j+=4){
      if((j && rows[j]<=rows[j-4]) || rows[j]>Math.round(duration*hz) ||
        Math.abs(rows[j+1])>1e8 || Math.abs(rows[j+2])>1e8 ||
        rows[j+3]<0 || rows[j+3]>10000 ||
        (p.kind==='battery' && j && rows[j+3]>rows[j-1]))return invalid()
    }
    return {id:p.id,rows}
  })
}

function sample(row:number[],tick:number){
  let i=0,end=row.length/4
  while(i+1<end){
    const mid=(i+end)>>1
    if(row[mid*4]<=tick+1e-6)i=mid
    else end=mid
  }
  return i
}

/** Last change at or before the requested frame. No stateful animation clock. */
export function powerAt(take:Take|undefined,id:string,t:number,k=3){
  const row=take?.circuit?.find(e=>e.id===id)?.rows
  if(!row||!take)return 0
  return row[sample(row,t*take.hz)*4+k]/(k===3?10000:1000)
}

// Amplitude changes within a note do not start a new vibration.
// Index by the recorded trace so reverse seeks have the same phase.
const onsets=new WeakMap<number[],Uint32Array>()
export function poweredFor(take:Take|undefined,id:string,t:number){
  const row=take?.circuit?.find(e=>e.id===id)?.rows
  if(!row||!take)return 0
  let starts=onsets.get(row)
  if(!starts){
    starts=new Uint32Array(row.length/4)
    for(let i=0;i<row.length;i+=4)if(row[i+3])starts[i/4]=row[i-1]?starts[i/4-1]:row[i]
    onsets.set(row,starts)
  }
  const i=sample(row,t*take.hz)
  return row[i*4+3]?Math.max(0,t-starts[i]/take.hz):0
}
