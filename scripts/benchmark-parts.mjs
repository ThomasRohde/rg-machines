import { build, preview } from 'vite'
import { chromium } from '@playwright/test'
import { join, resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { folder } from './browser.mjs'

const channel=process.env.RG_BROWSER || 'chrome'
const dest=await folder(process.env.RG_BENCH_DIR ?? 'output/prop-library/scale')
const config={
  base:'/', logLevel:'error',build:{outDir:join(dest,'app'),emptyOutDir:true,
    rolldownOptions:{input:resolve('tests/stock.html')}},
  preview:{host:'127.0.0.1',port:4191},
}
await build(config)
const server=await preview(config)
const browser=await chromium.launch({channel,headless:true}).catch(async e=>{await server.close();throw e})
const data=[]
try {
  for (const size of [250,1000,5000]) {
    const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1})
    const errors=[]
    const requests=new Set()
    page.on('pageerror',e=>errors.push(String(e)))
    page.on('request',req=>{if(req.url().includes('.webp')) requests.add(req.url())})
    page.on('response',resp=>{if(!resp.ok()&&resp.status()!==304)errors.push(resp.status()+' '+resp.url())})
    await page.goto(new URL('/tests/stock.html?size='+size,server.resolvedUrls.local[0]).href)
    const run=page.getByRole('button',{name:'Run',exact:true})
    await run.waitFor({timeout:45000})
    await page.waitForFunction(()=>document.querySelector('.run')?.disabled===false)
    await page.locator('.busy').waitFor({state:'hidden',timeout:45000})
    await page.waitForFunction(()=>document.querySelectorAll('.part-thumb img').length===8)
    const result=await page.evaluate(async size=>{
      // Include first-scene preparation in the record, separate from a
      // builder opening the drawer once the workshop is interactive.
      const readyMs=performance.now()
      const stats=window.stockStats
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      const paint=async()=>{await frame();await frame()}
      const waitFor=async ok=>{
        const started=performance.now()
        while(!ok()) {
          if(performance.now()-started>10000) throw Error('Timed out waiting for the grid to settle')
          await frame()
        }
      }
      const settle=async()=>{
        await waitFor(()=>!stats().active && !stats().pending)
        await paint()
      }
      const p95=ns=>[...ns].sort((a,b)=>a-b)[Math.ceil(.95*ns.length)-1]
      const opens=[]
      const open=async()=>{
        const initial=stats()
        const t=performance.now()
        const inserted=new Promise(resolve=>{
          const observer=new MutationObserver(()=>{
            if(!document.querySelector('.stock-item')) return
            observer.disconnect()
            resolve(performance.now()-t)
          })
          observer.observe(document.querySelector('main'),{childList:true,subtree:true})
        })
        document.querySelector('[data-browse]').click()
        await frame()
        const firstFrame=performance.now()-t
        await frame()
        await waitFor(()=>document.querySelector('.stock-item'))
        const elapsed=performance.now()-t
        const current=stats()
        opens.push({listMs:current.searchMs,domMs:await inserted,firstFrame,elapsed,
          renderMs:current.drawMs-initial.drawMs,resizeMs:current.resizeMs-initial.resizeMs})
        return elapsed
      }
      await settle()
      const before=stats()
      const openMs=await open()
      await settle()
      const opened=stats()
      for (let i=0;i<5;i++) {
        document.querySelector('[aria-label="Collapse parts"]').click()
        await settle()
        await open()
        await settle()
      }
      const grid=document.querySelector('.parts-grid')
      const count=()=>grid.querySelectorAll('.stock-item').length
      let peak=count(),blanks=0
      const total=Number(grid.dataset.count)
      const input=document.querySelector('.library-search input')
      const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
      const edit=text=>{
        set.call(input,text)
        input.dispatchEvent(new Event('input',{bubbles:true}))
      }
      const query=i=>'sample'+String(i).padStart(4,'0')
      const search=[]
      for(let i=0;i<48;i++) {
        const id=1+((i*73+49)%size)
        const term=[query(id),'specimen','sound','marble','guide',''][i%6]
        const start=performance.now()
        edit(term)
        await paint()
        const text=grid.querySelector('.stock-item span')?.textContent
        const elapsed=performance.now()-start
        if(!text || term===query(id) && (grid.dataset.count!=='1' || !text.endsWith(' '+id)))
          throw Error('Visible result does not match '+term+' ('+text+')')
        search.push({term,ms:elapsed,listMs:stats().searchMs})
        peak=Math.max(peak,count())
      }
      // Rapidly obsolete thumbnail requests and search results.
      for(let i=1;i<17;i++){edit(query(i));await frame()}
      edit(query(size))
      await settle()
      const final=grid.querySelector('.stock-item')
      const image=final?.querySelector('img')
      if (!final?.textContent.endsWith(' '+size) || !image?.src.endsWith('?sample='+size))
        throw Error('Stale search result at size '+size)
      edit('specimen')
      await settle()
      const afterSearch=stats()
      const scroll=[]
      for(let pass=0;pass<3;pass++) {
        const times=[]
        for(let i=1;i<=26;i++) {
          const start=performance.now()
          const fraction=i<=13?i/13:(26-i)/13
          grid.scrollTop=fraction*(grid.scrollHeight-grid.clientHeight)
          await paint()
          times.push(performance.now()-start)
          peak=Math.max(peak,count())
          const box=grid.getBoundingClientRect()
          if(![...grid.querySelectorAll('.stock-item')].some(item=>{
            const b=item.getBoundingClientRect()
            return b.top<box.bottom && b.bottom>box.top
          })) blanks++
        }
        await settle()
        scroll.push({pass:pass+1,p95Ms:p95(times),maxMs:Math.max(...times),...stats()})
      }
      grid.scrollTop=(grid.scrollHeight-grid.clientHeight)*.67
      await settle()
      const prior=grid.scrollTop
      document.querySelector('[aria-label="Collapse parts"]').click()
      await paint()
      const reopenMs=await open()
      await settle()
      const restored=document.querySelector('.parts-grid').scrollTop
      return {backend:document.querySelector('.viewport').dataset.renderer,size,total,readyMs,before,openMs,opened,
        opens,openMedianMs:[...opens].map(o=>o.elapsed).sort((a,b)=>a-b)[3],
        listP95Ms:p95(search.map(x=>x.listMs)),searchP95Ms:p95(search.map(x=>x.ms)),afterSearch,peak,blanks,scroll,reopenMs,prior,restored,search}
    },size)
    assert.deepEqual(errors,[])
    result.requestUrls=requests.size
    result.version=browser.version()
    result.viewport=[1366,768]
    data.push(result)
    await writeFile(join(dest,channel+'.json'),JSON.stringify(data,null,2)+'\n')
    console.log(size,'synthetic +',result.total-size,'real;',result.backend,
      'workshop ready',result.readyMs.toFixed(1), 'ms;',
      'cold',result.openMs.toFixed(1),'median',result.openMedianMs.toFixed(1),'list',result.listP95Ms.toFixed(1),'reopen',result.reopenMs.toFixed(1),
      'search p95',result.searchP95Ms.toFixed(1),'ms; scroll p95',result.scroll.map(x=>x.p95Ms.toFixed(1)),
      'peak cards',result.peak,'empty frames',result.blanks,'decodes',result.scroll.map(x=>x.requests),
      'cached',result.scroll.map(x=>x.cached),'unique URLs',requests.size)
    assert.equal(result.before.requests,8)
    assert(result.peak<54 && !result.blanks)
    assert(result.scroll.every(x=>x.peak<=40 && !x.active && !x.pending))
    assert(Math.abs(result.prior-result.restored)<1)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
