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

/** Last change at or before the requested frame. No stateful animation clock. */
export function powerAt(take:Take|undefined,id:string,t:number,k=3){
  const row=take?.circuit?.find(e=>e.id===id)?.rows
  if(!row||!take)return 0
  let i=0,end=row.length/4
  const tick=t*take.hz+1e-6
  while(i+1<end){
    const mid=(i+end)>>1
    if(row[mid*4]<=tick)i=mid
    else end=mid
  }
  return row[i*4+k]/(k===3?10000:1000)
}
