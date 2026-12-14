/** Optional NVIDIA study gate. Waiting occurs before the stopwatch begins.
 * The renderer monitor remains active throughout each measured run. */
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {capture} from '../renderer/platform.ts'

const limit=20
const consecutive=3

export function utilization(raw:string) {
  const value=raw.trim()
  if(!/^\d{1,3}$/.test(value)||Number(value)>100)
    throw Error('Expected an integer GPU utilization percentage from nvidia-smi, received '+value.slice(0,80))
  return Number(value)
}
function sample(){
  return utilization(capture('nvidia-smi',['--id=0','--query-gpu=utilization.gpu',
    '--format=csv,noheader,nounits']).toString())
}

type Hooks = {
  held:()=>boolean
  read:()=>number
  wait:(ms:number,signal:AbortSignal)=>Promise<void>
  notice:(message:string)=>void
}

export async function awaitIdle(root:string,signal:AbortSignal,hooks?:Hooks) {
  const gate=hooks??{
    held:()=>existsSync(join(root,'PAUSE')),
    read:sample,
    wait:(ms:number,cancel:AbortSignal)=>delay(ms,undefined,{signal:cancel}),
    notice:(s:string)=>console.log(s),
  }
  const last:number[]=[]
  const start=performance.now()
  let samples=0, peak=0, next=0
  while(last.length<consecutive) {
    signal.throwIfAborted()
    const paused=gate.held()
    const percent=paused?null:gate.read()
    const elapsed=performance.now()-start
    if(percent!==null){
      peak=Math.max(peak,percent)
      ++samples
    }
    const blocked=percent===null||percent>limit
    if(blocked){
      last.length=0
      if(elapsed>=next){
        gate.notice(paused?'Study on hold at PAUSE file.':
          'Waiting for GPU 0 to settle · '+percent+'% in use · '+Math.round(elapsed/1000)+' s waited')
        next=elapsed+60_000
      }
    }else{
      last.push(percent)
    }
    if(last.length<consecutive)await gate.wait(blocked?5000:600,signal)
  }
  signal.throwIfAborted()
  return {adapter:0,limit,priorPercent:last,peak,samples,seconds:(performance.now()-start)/1000}
}
