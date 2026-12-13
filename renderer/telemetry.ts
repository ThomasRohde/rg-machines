import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { writeJson } from './job.ts'

type Sample = {
  seconds:number
  memory:number|null
  utilization:number|null
  watts:number|null
  temperature:number|null
  clock:number|null
  state:string
  powerLimit:boolean|null
  thermalLimit:boolean|null
}
type Memory = {seconds:number,peakWorkingSetMiB:number}
const numeric=(s:string)=>s!=='' && Number.isFinite(+s)?+s:null
const flag=(s:string)=>s==='Active'?true:s==='Not Active'?false:null

export function summarize(samples: Sample[], rss: Memory[]) {
  function series(key:'memory'|'utilization'|'watts'|'temperature'|'clock') {
    const a=samples.map(s=>s[key]).filter((n):n is number=>n!==null)
    return a.length ? {mean:a.reduce((x,y)=>x+y,0)/a.length,peak:a.reduce((x,y)=>Math.max(x,y))}:null
  }
  function share(key:'powerLimit'|'thermalLimit') {
    const values=samples.map(s=>s[key]).filter(v=>v!==null)
    return values.length ? values.filter(Boolean).length/values.length:null
  }
  return {samples:samples.length,adapterMiB:series('memory'),gpuPercent:series('utilization'),
    powerW:series('watts'),temperatureC:series('temperature'),clockMHz:series('clock'),
    powerLimitedFraction:share('powerLimit'),thermalLimitedFraction:share('thermalLimit'),
    workerPeakMiB:rss.length?rss.reduce((peak,s)=>Math.max(peak,s.peakWorkingSetMiB),0):null}
}

// Check possible competitors by name before asking WMI for a command
// line. Do not query or signal the desktop Blender UI as a render job.
export function backgroundWorkers(skip=0) {
  if (!Number.isSafeInteger(skip) || skip<0) throw Error('Invalid worker PID.')
  const names="Name='blender.exe' OR Name='rg-native.exe'"
  const match='Where-Object { $_.CommandLine -match "--background|rg-native(.exe)?.* render " }'
  return 'Get-CimInstance Win32_Process -Filter "('+names+') AND ProcessId <> '+skip+'" | '+
    match+' | Select-Object -ExpandProperty ProcessId'
}

function memoryCommand(pid:number,guard:boolean) {
  const check=guard?
    'if (Get-Process -Name blender,rg-native -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne '+pid+' }) {'+
    'try { $busy=@('+backgroundWorkers(pid)+'); if ($busy.Count) { "busy "+$busy[0]; break } } '+
    'catch { "guard failed"; break } };' : ''
  return "$ErrorActionPreference='Stop'; $p=Get-Process -Id "+pid+' -ErrorAction SilentlyContinue;'+
    'while ($p -and -not $p.HasExited) { $p.Refresh(); $p.PeakWorkingSet64; '+check+'Start-Sleep -Milliseconds 1000 }'
}

/** Outside the worker, so Blender and Rust get the same adapter-wide instrument.
 * Failures mean unavailable counters. They never turn into zero measurements. */
export function monitor(out:string,device:string,uuid?:string,stopBenchmark?:(error:Error)=>void) {
  const start=performance.now(), samples:Sample[]=[], rss:Memory[]=[]
  const seconds=()=>+(0.001*(performance.now()-start)).toFixed(3)
  const errors=new Set<string>()
  const conflicts:{seconds:number,pid:number}[]=[]
  const children:ChildProcess[]=[]
  const exits:Promise<void>[]=[]
  function watch(bin:string,argv:string[],decode:(line:string)=>void) {
    const child=spawn(bin,argv,{windowsHide:true,stdio:['ignore','pipe','pipe']})
    children.push(child)
    exits.push(new Promise<void>(resolve=>child.once('close',()=>resolve())))
    child.on('error',e=>errors.add(e.message))
    createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',decode)
    createInterface({input:child.stderr,crlfDelay:Infinity}).on('line',s=>{if(errors.size<10) errors.add(s.slice(0,240))})
  }
  if (device!=='CPU') {
    const query=['uuid','pstate','memory.used','utilization.gpu','power.draw','temperature.gpu','clocks.current.sm',
      'clocks_event_reasons.sw_power_cap','clocks_event_reasons.hw_thermal_slowdown',
      'clocks_event_reasons.sw_thermal_slowdown'].join(',')
    watch('nvidia-smi',['--query-gpu='+query,'--format=csv,noheader,nounits','--loop-ms=1000',
      ...uuid?[]:['--id=0']],line=>{
      const data=line.split(',').map(s=>s.trim())
      if (data.length!==10) { if (errors.size<10) errors.add(line.slice(0,240));return }
      const [id,state,mem,util,power,temp,mhz,limited,hw,sw]=data
      if (uuid && id.toLowerCase().replace(/^gpu-/,'').replaceAll('-','')!==uuid) return
      samples.push({seconds:seconds(),state,memory:numeric(mem),utilization:numeric(util),watts:numeric(power),
        temperature:numeric(temp),clock:numeric(mhz),powerLimit:flag(limited),
        thermalLimit:flag(hw)===true || flag(sw)===true?true:flag(hw)===false && flag(sw)===false?false:null})
    })
  }
  return {
    worker(pid:number) {
      if (process.platform!=='win32' || !Number.isSafeInteger(pid) || pid<=0) return
      // Only a process ID returned by spawn enters this fixed PowerShell command.
      const cmd=memoryCommand(pid,!!stopBenchmark)
      watch('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],line=>{
        const other=/^busy (\d+)$/.exec(line)
        if (other) {
          conflicts.push({seconds:seconds(),pid:+other[1]})
          stopBenchmark?.(Error('Another renderer started (PID '+other[1]+'). Discard this timing and use a fresh directory.'))
        }
        if (line==='guard failed') stopBenchmark?.(Error('Cannot check for concurrent renderers.'))
        if (+line>0) rss.push({seconds:seconds(),peakWorkingSetMiB:+line/1048576})
      })
    },
    async stop() {
      for (const child of children) if (child.exitCode===null && !child.killed) child.kill()
      await Promise.all(exits)
      const summary=summarize(samples,rss)
      writeJson(join(out,'telemetry.json'),{intervalMs:1000,scope:'worker lifetime, adapter wide',summary,
        errors:[...errors],conflicts,samples,rss})
      return summary
    },
  }
}
