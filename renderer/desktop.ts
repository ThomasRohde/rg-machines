/** Private one-request bridge for RG Render Desktop. Protocol 1 is newline
 * delimited UTF-8. Only the trusted desktop sends arguments, never the film. */
import { execFile } from 'node:child_process'
import { createInterface } from 'node:readline'
import { format } from 'node:util'
import { parse } from './arguments.ts'
import { execute } from './cli.ts'

export interface Request {
  version:1
  argv:string[]
  digest?:string
  silent?:boolean
  clip?:boolean
}

export function desktopRequest(request:Request) {
  if (request?.version!==1 || !Array.isArray(request.argv) ||
      !request.argv.every(s=>typeof s==='string')) throw Error('Unsupported desktop request.')
  const args=parse(request.argv)
  if (!args) throw Error('Choose a film or run diagnostics.')
  if (args.action!=='inspect' && args.action!=='doctor' &&
    (!request.digest || !/^[0-9a-f]{64}$/.test(request.digest))) throw Error('Inspect this film first.')
  return args
}

async function main() {
  const input=createInterface({input:process.stdin,crlfDelay:Infinity})
  const controller=new AbortController()
  let monitor:ReturnType<typeof setInterval>|undefined
  let reading=false
  const send=(data:Record<string,unknown>)=>process.stdout.write(JSON.stringify(data)+'\n')
  const report=(data:Record<string,unknown>)=>{
    send(data)
    if (data.event!=='device' || !data.uuid || monitor) return
    const gpu=String(data.uuid).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'GPU-$1-$2-$3-$4-$5')
    const sample=()=>{
      if (reading || controller.signal.aborted) return
      reading=true
      execFile('nvidia-smi',['-i',gpu,'--query-gpu=utilization.gpu,memory.used,memory.total',
        '--format=csv,noheader,nounits'],{windowsHide:true,timeout:2500},(err,csv)=>{
        reading=false
        if (!err && monitor) {
          const [load,used,total]=csv.trim().split(',').map(Number)
          if (load>=0 && load<=100 && used>=0 && total>0) send({event:'gpu',load,used,total})
        }
      })
    }
    monitor=setInterval(sample,3000)
    sample()
  }
  console.log=(...args:unknown[])=>send({event:'log',message:format(...args)})
  console.warn=(...args:unknown[])=>send({event:'warning',message:format(...args)})
  try {
    const lines=input[Symbol.asyncIterator]()
    const first=await lines.next()
    if (first.done) throw Error('No desktop request.')
    const request:Request=JSON.parse(first.value)
    const args=desktopRequest(request)
    void (async()=>{
      for await (const line of lines)
        if (line==='cancel') controller.abort(Error('Cancelled. Verified frames are available to resume.'))
    })()
    const result=await execute(args,controller.signal,{...request,report})
    send({event:'done',id:result?.id,files:result?.films.map(f=>f.file)??[]})
  } catch (error) {
    send({event:controller.signal.aborted?'cancelled':'error',message:error instanceof Error?error.message:String(error)})
    process.exitCode=controller.signal.aborted?130:1
  } finally {
    clearInterval(monitor)
    monitor=undefined
    input.close()
    process.stdin.pause()
  }
}

if (import.meta.main) await main()
