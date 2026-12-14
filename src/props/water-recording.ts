import type { Machine, Take, WaterTrace } from '../model.ts'
import { initial, stride, waterHz, wet } from './water-layout.ts'

export function readWater(value:unknown,machine:Machine,duration:number):WaterTrace|undefined{
  const parts=machine.parts.filter(wet)
  if(!parts.length && value===undefined)return
  const invalid=()=>{throw Error('Invalid water recording.')}
  const record=value as WaterTrace
  const count=(Math.floor(duration*waterHz+1e-6)+1)*stride
  if(!record || !Array.isArray(record.levels) || record.levels.length!==parts.length)return invalid()
  const levels=record.levels.map((series,i)=>{
    if(!series)return invalid()
    const {id,rows}=series
    if(parts[i].id!==id || !Array.isArray(rows) || rows.length!==count ||
      rows.some((n,k)=>!Number.isInteger(n) || n<0 || n>(k%stride===0?10000:1e8)))return invalid()
    return {id,rows}
  })
  const {initial:total,held,absorbed,flying,drained,spilled}=record
  const start=parts.reduce((n,p)=>n+initial(p),0)
  const stores=[held,absorbed,flying,drained,spilled]
  if(!Number.isFinite(total)||stores.some(n=>!Number.isFinite(n)||n<0)||
    Math.abs(total-start)>1e-10 || Math.abs(total-stores.reduce((a,b)=>a+b,0))>1e-10)return invalid()
  return {initial:total,held,absorbed,flying,drained,spilled,levels}
}

export function reading(take:Take|undefined,id:string,t:number,k=0){
  const rows=take?.water?.levels.find(item=>item.id===id)?.rows
  if(!rows || t<0)return 0
  const at=Math.min(t*waterHz,rows.length/stride-1)
  const i=Math.floor(at),a=rows[i*stride+k],b=rows[(i+1)*stride+k]??a
  return (a+(b-a)*(at-i))/(k===0?10000:1)
}
