import type { Choice, Family } from './catalog'
import { choiceId } from './catalog'

// Only URLs are embedded in the bundle. Browsing never renders a second 3D scene.
export const photoFiles = import.meta.glob<string>('../photos/*.webp',{
  eager:true,query:'?url&no-inline',import:'default',
})
export const photoFile = (c:Choice) => '../photos/'+choiceId(c).replaceAll('/','_')+'.webp'
export function imageUrl(c:Choice,f:Family) {
  // A newly authored preset can reuse the same mechanism's photo until its
  // author takes a fresh one. Its 3D placement preview is always exact.
  return photoFiles[photoFile(c)] ?? photoFiles[photoFile({...c,variant:f.default})]
}

type Notify = (url:string)=>void
interface Job { waiting:Set<Notify>; running:boolean }
export class PhotoPool {
  private cache=new Map<string,HTMLImageElement>()
  private jobs=new Map<string,Job>()
  private active=0
  private requests=0
  private peak=0
  constructor(readonly limit=40,readonly concurrency=5) {}
  get stats() {
    return {requests:this.requests,cached:this.cache.size,peak:this.peak,
      active:this.active,pending:this.jobs.size-this.active}
  }
  has(url:string) { return this.cache.has(url) }
  request(url:string,notify:Notify) {
    const ready=this.cache.get(url)
    if (ready) {
      this.cache.delete(url)
      this.cache.set(url,ready)
      notify(url)
      return
    }
    const job=this.jobs.get(url)??{waiting:new Set<Notify>(),running:false}
    job.waiting.add(notify)
    this.jobs.set(url,job)
    this.drain()
    return ()=>{
      job.waiting.delete(notify)
      if (!job.waiting.size && !job.running) this.jobs.delete(url)
    }
  }
  private drain() {
    for (const [url,job] of this.jobs) {
      if (this.active>=this.concurrency) break
      if (job.running) continue
      this.active++
      this.requests++
      job.running=true
      const img=new Image()
      img.src=url
      img.decode().then(()=>{
        this.cache.set(url,img)
        if(this.cache.size>this.limit) this.cache.delete(this.cache.keys().next().value!)
        this.peak=Math.max(this.peak,this.cache.size)
        job.waiting.forEach(fn=>fn(url))
      },()=>{ /* keep the accessible mechanism icon on a failed request */ }).finally(()=>{
        this.jobs.delete(url)
        this.active--
        this.drain()
      })
    }
  }
}
export const photos=new PhotoPool()
