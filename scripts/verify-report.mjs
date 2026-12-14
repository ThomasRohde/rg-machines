/** Exercise the actual offline artifact from a file URL. No local server. */
import {chromium} from '@playwright/test'
import {verifyMotionVotes,verifyAudience} from './verify-viewing.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,statSync,readFileSync,existsSync,copyFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {resolve,join,dirname,basename} from 'node:path'
import assert from 'node:assert/strict'
const [path,output,channel='chrome',isolated]=process.argv.slice(2)
if(!path||!output)throw Error('node scripts/verify-report.mjs REPORT.html OUTPUT [chrome|msedge] [--isolated]')
const url=pathToFileURL(resolve(path)).href
const target=resolve(output)
mkdirSync(target,{recursive:true})
const browser=await chromium.launch({channel,headless:true,args:['--disable-gpu','--autoplay-policy=no-user-gesture-required']})
const issues=[]
try{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:940},reducedMotion:'reduce'})
  page.on('pageerror',err=>issues.push((err.stack||err.message).slice(0,600)))
  page.on('request',req=>{if(/^https?:/.test(req.url()))issues.push('External resource '+req.url())})
  page.on('console',message=>{if(message.type()==='error')issues.push(message.text().slice(0,200))})
  page.setDefaultTimeout(25000)
  const shot=async(name)=>page.screenshot({path:join(target,name+'.png'),animations:'disabled'})
  const settled=async()=>{
    try{
      await page.waitForFunction(()=>{
        const video=document.querySelector('#source')
        return document.querySelector('#status').hidden && video.readyState>=2 && !video.seeking
      })
    }catch(error){
      const media=await page.evaluate(()=>{
        const v=document.querySelector('#source')
        return {status:document.querySelector('#status').textContent,error:v.error?.message,
          duration:v.duration,width:v.videoWidth,height:v.videoHeight,ready:v.readyState,seeking:v.seeking}
      })
      console.error({media,issues})
      throw error
    }
  }
  const sourcePos=()=>page.evaluate(()=>Math.floor(document.getElementById('source').currentTime*24))
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Document overflows')
  await page.goto(url,{waitUntil:'load',timeout:90000})
  const control=await page.evaluate(()=>Boolean(data.control))
  await settled()
  await fits()
  await page.evaluate(()=>document.fonts.ready)
  console.log(channel,await page.evaluate(()=>[series.name,series.width,series.frames.length,series.rate,video.videoWidth,video.videoHeight]))
  await shot('viewer')
  for(const name of ['Dominoes','Lever','Bell','Release']){
    await page.locator('#shots button').getByText(name,{exact:true}).or(page.locator('#shots button').filter({hasText:new RegExp('^'+name+'$')})).first().click()
    await settled()
    assert.equal(await page.locator('#shotLabel').textContent(),name)
    assert.equal(await sourcePos(),await page.evaluate(()=>pos))
  }
  await page.locator('#frame').fill('41')
  await page.locator('#frame').press('Enter')
  await settled()
  assert.equal(await page.evaluate(p=>series.frames[p],await sourcePos()),41)
  await page.locator('#next').click()
  await settled()
  assert.equal(await page.evaluate(p=>series.frames[p],await sourcePos()),42)
  await page.locator('#prev').click()
  await settled()
  const box=await page.locator('#wipe').boundingBox()
  await page.mouse.click(box.x+box.width*.72,box.y+box.height*.52)
  assert(Math.abs(Number(await page.locator('#wipe').inputValue())-720)<5)
  await page.locator('[data-pair="2"]').click()
  assert.equal(await page.locator('#rightLabel').textContent(),await page.evaluate(()=>labels[2]))
  await shot('comparison')
  await page.locator('#speed').selectOption('.5')
  await page.locator('#play').click()
  await page.waitForFunction(()=>series.frames[pos]>=48&&!video.paused)
  await page.locator('#play').click()
  assert(await page.evaluate(()=>video.paused&&video.playbackRate===0.5))
  await page.locator('#blind').click()
  assert.equal(await page.locator('#leftLabel').textContent(),'A')
  assert(await page.locator('#panel').isHidden())
  await page.locator('[data-vote=A]').click()
  assert.match(await page.locator('#blindPanel').textContent(),/You chose A/)
  await page.locator('#exitBlind').click()
  if(await page.evaluate(()=>!!series.crops?.length)){
    // Check side balance for both even and odd numbers of crops.
    assert(await page.evaluate(()=>[1,2,3,4,5,8,11].every(n=>{
      const all=ballot.schedule(n)
      if(all.length!==3*n)return false
      if(n>1&&all.some((r,i)=>i>0&&r.index===all[i-1].index))return false
      return [[0,1],[0,2],[1,2]].every(([a,b])=>{
        const set=all.filter(r=>(r.a===a&&r.b===b)||(r.a===b&&r.b===a))
        return set.length===n&&new Set(set.map(r=>r.index)).size===n&&
          Math.abs(2*set.filter(r=>r.a===a).length-n)<=1
      })
    })))
    await page.locator('#blind').click()
    await page.locator('#blindCrops').click()
    const active=()=>page.waitForFunction(()=>$('ballotPairs').getAttribute('aria-busy')==='false')
    await active()
    await shot('anonymous')
    const n=await page.evaluate(()=>series.crops.length*3)
    const raw=[]
    for(let i=0;i<n;i++){
      await active()
      assert.equal(await page.locator('#ballotCount').textContent(),'Pair '+(i+1)+' of '+n)
      const match=await page.evaluate(()=>{
        const imgs=[...$('ballotPairs').querySelectorAll('img')]
        if(imgs.length!==2||labels.some(name=>$('ballot').innerText.includes(name)))return null
        const rect=imgs.map(i=>i.getBoundingClientRect())
        if(Math.abs(rect[0].width-rect[1].width)>1||Math.abs(rect[0].height-rect[1].height)>1)return null
        const index=series.crops.findIndex(c=>c.images.includes(imgs[0].src))
        const choices=imgs.map(image=>series.crops[index].images.indexOf(image.src))
        return choices.every(k=>k>=0&&k<3)&&choices[0]!==choices[1]?{index,a:choices[0],b:choices[1]}:null
      })
      assert(match,'Anonymous crop assignment')
      raw.push(match)
      await page.locator('[data-prefer="'+['A','tie','B'][i%3]+'"]').click()
    }
    await page.locator('#ballotOutcome').waitFor()
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#ballotSave').click()])
    const chunks=[]
    for await(const chunk of await download.createReadStream())chunks.push(chunk)
    const results=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    await download.delete()
    assert.equal(results.schema,'rg-blind-detail/1')
    assert.equal(results.votes.length,n)
    for(const [j,row] of results.votes.entries()){
      assert.deepEqual({index:row.index,a:row.a,b:row.b},raw[j])
      assert.equal(row.preferred,[row.a,null,row.b][j%3])
    }
    assert.equal(await page.locator('#ballotScores tbody tr').count(),3)
    await page.locator('#ballotReview summary').click()
    assert.equal(await page.locator('#ballotRows tbody tr').count(),n)
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>!$('ballot').open&&!$('ballotSave').hasAttribute('href'))
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>{location.hash='blind-details'})
    await page.locator('#ballot').waitFor()
    await active()
    await fits()
    await shot('anonymous-mobile')
    await page.locator('#ballot form button').click()
    await page.waitForFunction(()=>!$('ballot').open&&location.hash==='#screen')
    await page.setViewportSize({width:1440,height:940})
    console.log('Anonymous trial assignment, reveal, local JSON and discard verified',n,'test votes')
  }
  if(!control){
    const groups=await page.evaluate(()=>data.films.map(f=>[f.name,f.resolution]))
    for(const [name,res] of groups){
      if(await page.locator('#movie').inputValue()!==name)await page.locator('#movie').selectOption({label:name})
      await page.locator('#resolutions').getByText(res,{exact:true}).click()
      await settled()
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('img')).every(im=>im.complete&&im.naturalWidth>0))
      assert.equal(await page.evaluate(()=>series.resolution),res)
      const complete=await page.evaluate(()=>series.whole)
      const companion=await page.evaluate(()=>series.comparison)
      if(companion){
        assert.equal(statSync(new URL(await page.locator('#sideBySide').evaluate(a=>a.href))).size,companion.bytes)
        assert(companion.audio.correlation>=.95&&Math.abs(companion.audio.offsetSamples)<=1)
        assert(companion.peakMAE<5&&companion.sections.length===await page.evaluate(()=>series.shots.length))
      }
      if(await page.evaluate(()=>!!series.companion)){
        const url=await page.locator('#quarterSpeed').evaluate(a=>a.href)
        const info=statSync(new URL(url))
        assert(info.isFile()&&info.size>0)
        if(companion)assert.notEqual(url,await page.locator('#sideBySide').evaluate(a=>a.href))
      }
      assert(await page.evaluate(()=>{
        const row=series.windows?.rows[pos]
        return !row?$('newWork').hidden:!$('newWork').hidden&&(row.generated.length?
          $('newWork').textContent.includes(row.generated.map(i=>'F'+i).join(', ')):
          $('newWork').textContent.includes('ready'))
      }))
      const totals=await page.locator('#totalTimes .gain').allTextContents()
      assert.deepEqual(totals,await page.evaluate(()=>series.runs.map(s=>
        (series.runs[0].delivery/s.delivery).toFixed(2)+'×')))
      assert.equal(await page.locator('#totalMode').textContent(),complete?'Full delivery':'Selection')
      assert.equal(await page.locator('#fullClock').isVisible(),true)
      assert(await page.evaluate(()=>[...document.querySelectorAll('#totalTimes .rowmeter')].every(
        el=>el.scrollWidth<=el.clientWidth+1)))
      await page.locator('#frameMode').click()
      assert.equal(await page.locator('#fullClock').isVisible(),false)
      assert.equal(await page.locator('#perFrame').isVisible(),true)
      assert.deepEqual(await page.locator('#times strong').allTextContents(),
        await page.evaluate(()=>series.runs.map(r=>num(r.times[pos],2)+' s')))
      await page.locator('#totalMode').click()
      assert.equal(await page.locator('#forecast').isVisible(),complete)
      const exposureRows=await page.evaluate(()=>series.windows?.rows??[])
      const timeline=page.locator('#framePlot canvas')
      assert.equal(await page.locator('#frameNote').isVisible(),!!exposureRows.length)
      if(exposureRows.length){
        assert.equal(exposureRows.length,await page.evaluate(()=>series.frames.length))
        await timeline.press('Home')
        const end=exposureRows.findIndex((r,i)=>i>0&&!r.generated.length&&exposureRows[i+1]?.generated.length>=2)
        assert(end>0,'An output with all exposures ready before a gap or cut')
        for(let i=1;i<=end;i++)await timeline.press('ArrowRight')
        assert.match(await timeline.getAttribute('aria-valuetext'),/all inputs ready/)
        await timeline.press('ArrowRight')
        const label='traced '+exposureRows[end+1].generated.map(x=>'F'+x).join(', ')
        assert((await timeline.getAttribute('aria-valuetext')).includes(label))
        assert((await page.locator('#framePlot .exposureNote').textContent()).includes(label))
        await timeline.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}))
        await shot('exposures-'+await page.evaluate(()=>series.id))
        await timeline.press('End')
        assert.equal(Number(await timeline.getAttribute('aria-valuenow')),exposureRows.length-1)
      }
      if(complete){
        for(const n of [60,5,30]){
          await page.locator('[data-duration="'+n+'"]').click()
          assert.equal(await page.locator('#filmDuration').inputValue(),String(n))
          assert(await page.evaluate(n=>{
            const rows=document.querySelectorAll('#budgetTable tbody tr')
            return rows.length===series.runs.length&&series.runs.every((run,i)=>{
              const c=run.duration,p=n===5?c.observed:c.projections.find(s=>s.seconds===n)
              const values=rows[i].cells
              return Math.abs((n===5?run.delivery:run['estimate'+n])-p.deliverySeconds)<1e-6&&
                values[1].textContent===seconds(p.deliverySeconds)&&
                values[4].textContent===num(p.totalBytes/2**30,2)+' GiB'
            })
          },n))
        }
        await page.locator('#filmDuration').press('ArrowRight')
        assert.equal(await page.locator('#filmDuration').inputValue(),'31')
        assert.match(await page.locator('#budgetRead').textContent(),/31 s/)
        await page.locator('[data-duration="30"]').click()
        await page.locator('#forecast').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
        await shot('budget-'+name+'-'+res)
        console.log('Verified measured and projected film costs',name,res)
      }
      if(complete&&await page.locator('#alternatives').isVisible()){
        const chart=page.locator('#fitChart canvas')
        const grid=page.locator('#matchGrid table tbody tr')
        assert.equal(await grid.count(),15)
        await page.locator('#fitSensitivity summary').click()
        const tests=page.locator('#fitSensitivity table')
        assert.equal(await tests.first().locator('tbody tr').count(),2)
        assert.equal(await tests.last().locator('tbody tr').count(),8)
        assert(await page.evaluate(()=>{
          const m=data.matches[series.width===3840?'4k':'hd']
          const rows=[...$('fitSensitivity').querySelectorAll('table')[1].querySelectorAll('tbody tr')]
          return m.sensitivity.every((r,i)=>r.options.flip.cap===m.selection.modes[i].selected&&
            r.omitted.every((v,k)=>{
              const cells=rows[4*i+k].cells
              return cells[1].textContent==='F'+v.frame&&+cells[2].textContent===v.cap&&
                Math.abs(parseFloat(cells[6].textContent.replace('−','-'))-(v.cycles-v.native))<.000006
            }))
        }))
        await fits()
        await page.locator('#fitSensitivity summary').click()
        assert(await page.evaluate(()=>{
          const m=data.matches[series.width===3840?'4k':'hd']
          const rows=[...$('matchFilms').querySelectorAll('tbody tr')]
          const values=[...$('alternatives').querySelectorAll('.matchResults strong')]
          return m.film.jobs.every(({timing,quality,cap},i)=>{
            const cells=rows[i].cells
            return +cells[1].textContent===cap&&cells[2].textContent===seconds(timing.delivery)&&
              cells[4].textContent===num(quality.flip,5)&&cells[5].textContent===num(m.room.jobs[i].quality.flip,5)
          })&&m.film.pairs.every((r,i)=>{
            const nearest=m.selection.candidates.toSorted((a,b)=>{
              const distance=x=>Math.abs(x.flip-m.film.jobs[r.native].quality.flip)
              return distance(a)-distance(b)||a.cap-b.cap
            })[0]
            return m.film.jobs[r.cycles].cap===nearest.cap&&values[i].textContent===num(r.speedup,2)+'×'
          })
        }))
        await chart.press('Home')
        assert.match(await chart.getAttribute('aria-valuetext'),/2 samples/)
        await chart.press('End')
        assert.match(await chart.getAttribute('aria-valuetext'),/96 samples/)
        await chart.press('ArrowLeft')
        assert.match(await chart.getAttribute('aria-valuetext'),/64 samples/)
        const fileSizes=await page.evaluate(()=>data.matches[series.width===3840?'4k':'hd'].film.jobs
          .flatMap(j=>j.audit?.runs[0].files.map(t=>t.bytes)??[]))
        const urls=await page.locator('#matchFilms a').evaluateAll(list=>list.map(a=>a.href))
        assert.deepEqual(urls.map(url=>statSync(new URL(url)).size),fileSizes)
        await page.locator('#alternatives').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('matched-'+res)
        if(await page.evaluate(()=>series.width===3840)){
          const tabs=page.locator('#matchMenu button')
          assert.equal(await tabs.count(),6)
          for(let i=0;i<6;i++){
            await tabs.nth(i).click()
            await page.waitForFunction(()=>!$('matchFrame').disabled)
            await page.locator('#matchFrame').press('End')
            assert(await page.evaluate(async i=>{
              const t=data.matches['4k'].motion, view=t.views[i], n=t.side
              const ref=new Image()
              ref.src=view.image
              await ref.decode()
              const c=document.createElement('canvas')
              c.width=c.height=n
              const expected=c.getContext('2d',{alpha:false})
              const tiles=[...$('matchTiles').querySelectorAll('canvas')]
              return tiles.length===t.names.length+1&&$('matchAt').textContent.startsWith('Frame '+view.frames.at(-1)+' ')&&
                tiles.every((tile,j)=>{
                  expected.drawImage(ref,n*(view.frames.length-1),n*j,n,n,0,0,n,n)
                  const a=tile.getContext('2d').getImageData(0,0,n,n).data
                  const b=expected.getImageData(0,0,n,n).data
                  return a.every((k,p)=>k===b[p])
                })
            },i))
          }
          await tabs.first().click()
          await page.waitForFunction(()=>!$('matchPlay').disabled)
          await page.locator('#matchPlay').click()
          await page.waitForFunction(()=>+$('matchFrame').value>=2)
          await page.locator('#matchPlay').click()
          await page.locator('#matchFrame').press('Home')
          for(let step=0;step<4;step++)await page.locator('#matchFrame').press('ArrowRight')
          assert.match(await page.locator('#matchAt').textContent(),/Frame 14 · fit only/)
          await page.locator('#matchedMotion').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
          await shot('matched-motion')
          await verifyMotionVotes(page,shot)
          await page.setViewportSize({width:390,height:844})
          await fits()
          await page.locator('#matchTiles').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
          await shot('matched-mobile')
          await page.setViewportSize({width:1440,height:940})
        }else assert.equal(await page.locator('#matchMenu').count(),0)
        if(await page.locator('#viewChecks').count()){
          await page.locator('#checkFrames summary').click()
          assert(await page.evaluate(()=>{
            const t=data.matches[series.width===3840?'4k':'hd']
            const cells=$('checkMeans').querySelectorAll('tbody tr')
            const rows=$('checkFrames').querySelectorAll('tbody tr')
            return rows.length===8&&t.checks.jobs.length===cells.length&&t.checks.jobs.every((v,k)=>
              v.id===t.film.jobs[k].id&&cells[k].cells[3].textContent===num(v.flip.uniform,5)&&
              cells[k].cells[4].textContent===num(v.flip.byDuration,5)&&
              t.checks.frames.every((f,i)=>!t.selection.frames.includes(f)&&rows[i].cells[0].textContent==='F'+f&&
                rows[i].cells[k+1].textContent===num(v.metrics.perFrame[i],5)))
          }))
          await fits()
          await page.locator('#viewChecks').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
          await shot('checks-'+res)
          const position=await page.evaluate(()=>pos)
          await page.locator('button[data-check="103"]').click()
          await page.waitForFunction(()=>$('masters').dataset.state==='ready')
          assert(await page.evaluate(()=>$('masterLeft').querySelector('img').src.endsWith('/000103.png')&&
            $('masterLeft').querySelector('img').src.includes('/check512-')&&$('masterA').value==='3'&&
            $('photoLinks').children[3].href===$('masterLeft').querySelector('img').src))
          const alts=await page.locator('#masterB option').count()
          const extras=await page.evaluate(()=>data.matches[series.width===3840?'4k':'hd'].limits??[])
          assert(alts>=5+extras.length&&alts<=6+extras.length)
          if(extras.length){
            assert.equal(extras.length,3)
            assert(await page.evaluate(()=>{
              const rows=$('limitResults').querySelectorAll('tbody tr')
              const t=data.matches['4k']
              return rows.length===5&&t.limits.every((v,k)=>{
                const r=rows[k+2].cells
                return r[0].textContent===v.label&&r[3].textContent===num(v.timing.mean,3)&&
                  r[6].textContent===num(v.check.flip,5)&&r[7].textContent===num(v.film.means.flip,5)&&
                  v.id===t.motion.ids[t.film.jobs.length+k]
              })
            }))
            const files=await page.locator('#limitResults a').evaluateAll(nodes=>nodes.map(a=>a.href))
            assert.deepEqual(files.map(url=>statSync(new URL(url)).size),
              extras.flatMap(v=>v.audit.runs[0].files.map(f=>f.bytes)))
          }
          for(let k=4;k<alts;k++){
            await page.locator('#masterB').selectOption(String(k))
            await page.waitForFunction(()=>$('masters').dataset.state==='ready')
            assert(await page.evaluate(k=>$('masterRight').firstChild.src.includes(originalFrames()[k].folder.slice(3)),k))
          }
          await page.locator('#masterNext').click()
          await page.waitForFunction(()=>$('masters').dataset.state==='ready')
          assert(await page.evaluate(()=>$('masterA').value==='0'&&$('masterTitle').textContent==='Frame 104'&&
            $('photoLinks').children[3].hidden&&!$('photoLinks').children[3].hasAttribute('href')))
          await page.locator('#masterClose').click()
          await page.waitForFunction(()=>!$('masters').open&&$('masters').dataset.state==='closed')
          await page.evaluate(p=>seekTo(p),position)
          await settled()
          await page.locator('#checkFrames summary').click()
        }
        console.log('Verified all Cycles control caps, speedups, scores and film links',res)
      }
      assert.equal(await page.locator('#surfaceArea img').count(),await page.evaluate(()=>series.surfaces?2:0))
      await page.locator('#next').click()
      await settled()
      await page.locator('#zoom').click()
      assert(await page.locator('#loupe').isVisible())
      assert(await page.evaluate(()=>Array.from(document.querySelectorAll('.detailPad img')).every(i=>i.width===512)))
      await page.locator('#zoomChoices button').last().click()
      await page.locator('.detailPad').first().press('ArrowRight')
      assert(await page.evaluate(()=>aimX===.6&&Array.from(document.querySelectorAll('.detailPad img')).every(i=>i.width===2048)))
      await shot('detail-'+name+'-'+res)
      await page.locator('#detailLayout').selectOption('0,2')
      await page.locator('#detailSplit').press('Home')
      assert(await page.evaluate(()=>document.querySelector('#zoomImages').style.getPropertyValue('--split')==='0%'))
      await page.locator('#detailSplit').press('End')
      assert(await page.evaluate(()=>document.querySelector('#zoomImages').style.getPropertyValue('--split')==='100%'))
      await page.locator('#detailSplit').evaluate(el=>{el.value='500';el.dispatchEvent(new Event('input'))})
      await page.locator('.detailPad').first().press('ArrowDown')
      assert(await page.evaluate(()=>{
        const imgs=document.querySelectorAll('.detailPad img')
        return imgs.length===2&&imgs[0].style.transform===imgs[1].style.transform&&
          imgs[0].getAttribute('src')===series.crops[cropIndex].images[0]&&
          imgs[1].getAttribute('src')===series.crops[cropIndex].images[2]
      }))
      await page.locator('#zoomChoices button').nth(1).click()
      await shot('wipe-'+name+'-'+res)
      await page.locator('#loupe form button').click()
      if(await page.evaluate(()=>!!series.images)){
        await page.evaluate(()=>seekTo(0))
        await settled()
        const openPixels=async()=>{
          await page.waitForFunction(()=>document.querySelector('#masters').dataset.state!=='loading')
          assert.equal(await page.locator('#masters').getAttribute('data-state'),'ready')
          assert(await page.evaluate(()=>{
            const a=document.querySelector('#masterLeft img'),b=document.querySelector('#masterRight img')
            const rect=a.getBoundingClientRect(),other=b.getBoundingClientRect()
            return rect.width===other.width&&rect.height===other.height&&rect.y===other.y&&rect.x===other.x&&
              a.naturalWidth===series.width&&b.naturalWidth===series.width&&
              a.naturalHeight===series.height&&b.naturalHeight===series.height&&
              a.src!==b.src&&a.src.endsWith('/'+String(series.frames[pos]).padStart(6,'0')+'.png')
          }))
        }
        await page.locator('#inspectFrame').click()
        await openPixels()
        assert(await page.evaluate(()=>Math.abs(document.querySelector('#masterLeft img')
          .getBoundingClientRect().width*devicePixelRatio-series.width)<.1))
        await page.locator('#masterScale button').nth(2).click()
        await page.locator('#masterMap').click()
        const before=await page.locator('#masterOrigin').textContent()
        await page.locator('#masterView').press('ArrowRight')
        assert.notEqual(await page.locator('#masterOrigin').textContent(),before)
        await page.locator('#masterRange').press('Home')
        assert(await page.locator('#masterSeam').isHidden())
        await page.locator('#masterRange').evaluate(n=>{n.value=640;n.dispatchEvent(new Event('input'))})
        const other=await page.locator('#masterB').inputValue()==='2'?'1':'2'
        await page.locator('#masterB').selectOption(other)
        await openPixels()
        await page.locator('#masterNext').click()
        await openPixels()
        assert.equal(await page.evaluate(()=>pos),1)
        await page.locator('#masterPrev').click()
        await openPixels()
        assert.equal(await page.evaluate(()=>pos),0)
        await page.locator('#masterScale button').nth(1).click()
        await shot('originals-'+name+'-'+res)
        if(await page.evaluate(()=>series.images.length===4&&!!series.reference?.frames?.length)){
          await page.keyboard.press('Escape')
          await page.evaluate(()=>goToFrame(series.reference.frames[0]))
          await settled()
          await page.locator('#inspectFrame').click()
          await openPixels()
          await page.locator('#masterA').selectOption('3')
          await openPixels()
          assert(await page.evaluate(()=>document.querySelector('#masterLeft img').src.includes(series.images[3].slice(3))))
          await shot('reference-'+name+'-'+res)
        }
        await page.keyboard.press('Escape')
        await page.waitForFunction(()=>document.querySelector('#masters').dataset.state==='closed')
        assert.equal(await page.locator('#masters img').count(),0)
        await settled()
      }
      await page.locator('#diffMenu button').last().click()
      assert((await page.locator('#diagnostics img').count())>=2)
      if(await page.evaluate(()=>!!series.verification)){
        await page.locator('#deliveryAudit summary').click()
        const links=await page.locator('#deliveryContent a').evaluateAll(all=>all.map(a=>a.href))
        const sizes=await page.evaluate(()=>series.verification.runs.flatMap(r=>r.files.map(f=>f.bytes)))
        assert.equal(links.length,sizes.length)
        for(const [j,link] of links.entries()){
          const location=new URL(link)
          assert.equal(location.protocol,'file:')
          assert.equal(statSync(location).size,sizes[j])
        }
        assert(await page.evaluate(()=>series.verification.pairs===series.frames.length*3))
        await page.locator('#deliveryAudit').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('verification-'+name+'-'+res)
        await page.locator('#deliveryAudit summary').click()
      }
      if(await page.evaluate(()=>!!series.peaks)){
        await page.locator('#extremes summary').click()
        await page.locator('#peakSheet').evaluate(el=>el.decode())
        assert(await page.evaluate(()=>series.peaks.side*40===series.width&&
          $('peakSheet').src===series.peaks.image&&$('peakSheet').naturalWidth===1328&&
          $('peakButtons').children.length===series.shots.length&&
          series.peaks.rows.every((p,i)=>p.label===series.shots[i].name&&
            p.mae[p.native-1]>=Math.max(...p.mae)-.0001)))
        await page.locator('#extremes').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('peaks-'+name+'-'+res)
        await page.locator('#peakButtons button').last().click()
        await settled()
        assert(await page.evaluate(()=>compare===series.peaks.rows.at(-1).native&&
          series.frames[pos]===series.peaks.rows.at(-1).frame))
        await page.locator('#extremes summary').click()
      }
      if(await page.evaluate(()=>!!series.byShot)){
        await page.locator('#byShot summary').click()
        for(const k of [0,1]){
          await page.locator('#shotMode button').nth(k).click()
          assert(await page.evaluate(index=>{
            const rows=Array.from(document.querySelectorAll('#shotGrid tbody tr'))
            return rows.length===series.shots.length&&series.byShot.every((shot,j)=>{
              const end=series.shots[j+1]?.pos??series.frames.length
              const start=series.shots[j].pos
              const total=i=>series.runs[i].times.slice(start,end).reduce((a,b)=>a+b,0)
              const max=series.quality[index].measurements.slice(start,end).sort((a,b)=>b.flip-a.flip)[0]
              const sample=shot.native[index]
              return Math.abs(total(0)/total(index+1)-sample.speedup)<1e-8&&
                sample.worst===max.index&&rows[j].cells[4].textContent===num(sample.speedup)+'×'&&
                rows[j].querySelector('button').textContent.startsWith('F'+max.index+' ')
            })
          },k))
        }
        await page.locator('#byShot').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('shots-'+name+'-'+res)
        await page.locator('#shotGrid button').last().click()
        await settled()
        assert(await page.evaluate(()=>compare===2&&series.frames[pos]===series.byShot.at(-1).native[1].worst))
        await page.locator('#byShot summary').click()
      }
      if(await page.evaluate(()=>!!series.motionErrors)){
        await page.locator('#motionRegions summary').click()
        await page.locator('#motionCurve canvas').waitFor()
        const charts=await page.evaluate(()=>activeCharts.length)
        for(const [mode,field] of ['aligned','raw'].entries()){
          await page.locator('#motionMethod button').nth(mode).click()
          assert.equal(await page.locator('#motionRows tbody tr').count(),5)
          for(const row of [4,0,3]){
            await page.locator('#motionRows button').nth(row).click()
            assert(await page.evaluate(({row,field,charts})=>{
              const source=series.motionErrors, cells=document.querySelectorAll('#motionRows tbody tr')[row].cells
              const control=source.pooled[0][row]
              return activeCharts.length===charts&&cells[0].textContent===control.name&&
                cells[1].textContent===num(field==='aligned'?control.valid:control.pixels,0)&&
                source.pooled.every((values,k)=>cells[3+k].textContent===num(values[row][field],3))&&
                document.querySelector('#motionCurve .plotHeader').textContent.includes(control.name)&&
                document.querySelector('#motionRows button[aria-pressed=true]').textContent===control.name
            },{row,field,charts}))
          }
        }
        await page.locator('#motionMethod button').first().click()
        await page.locator('#motionRegions').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('motion-regions-'+name+'-'+res)
        await page.locator('#motionInspect button').last().click()
        await settled()
        assert(await page.evaluate(()=>{
          const values=series.motionErrors.pairs.filter(p=>p.readings[2][3].aligned!=null)
          const largest=values.reduce((a,b)=>a.readings[2][3].aligned>=b.readings[2][3].aligned?a:b)
          return compare===2&&series.frames[pos]===largest.frame
        }))
        await page.locator('#motionRegions summary').click()
        await page.waitForFunction(n=>activeCharts.length===n,charts-1)
        console.log('Verified motion curves, support and peak selection for',name,res)
      }
      if(await page.evaluate(()=>!!series.aperture)){
        await page.locator('#aperturePanel summary').click()
        const frameCount=await page.locator('#apertureFrames button').count()
        assert.equal(frameCount,await page.evaluate(()=>series.aperture.rows.length))
        assert.equal(await page.locator('#apertureTable tbody tr').count(),5)
        for(const pos of [frameCount-1,0]){
          await page.locator('#apertureFrames button').nth(pos).click()
          await page.locator('#apertureMap').evaluate(im=>im.decode())
          assert(await page.evaluate(i=>document.querySelector('#apertureMap').src===series.aperture.rows[i].image,pos))
        }
        await page.locator('#aperturePanel').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('aperture-'+name+'-'+res)
        await page.locator('#apertureFocus').click()
        await settled()
        assert(await page.evaluate(()=>series.frames[pos]===series.aperture.frames[0]))
      }
      if(await page.locator('#surfacePanel').isVisible()){
        const surfaces=await page.locator('#surfaceSelect option').count()
        assert(surfaces>3)
        for(const i of [0,surfaces-1]){
          await page.locator('#surfaceSelect').selectOption({index:i})
          await page.waitForFunction(()=>['surfaceMask','surfaceView'].every(k=>{
            const im=document.getElementById(k)
            return im.complete&&im.naturalWidth===960&&im.naturalHeight===540
          }))
          assert.equal(await page.locator('#surfaceTable tbody tr').count(),await page.evaluate(()=>series.surfaces.high?3:2))
        }
        const fav=await page.evaluate(()=>Math.max(0,series.surfaces.rows.findIndex(v=>v.name==='Glass')))
        await page.locator('#surfaceSelect').selectOption({index:fav})
        await page.locator('#surfacePanel').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
        await shot('surface-'+name+'-'+res)
        await page.locator('#surfacePanel details summary').click()
        await fits()
        await page.locator('#surfacePanel details summary').click()
        await page.locator('#surfaceFocus').click()
        await settled()
        assert.equal(await sourcePos(),await page.evaluate(i=>series.frames.indexOf(series.surfaces.rows[i].focus),fav))
        console.log('Verified',surfaces,'material masks and display tables for',name,res)
      }
      if(await page.locator('#playDifferences').isVisible()){
        const loaded=()=>page.waitForFunction(()=>{
          const el=document.querySelector('#errorVideo')
          return el.readyState>=2&&!el.seeking&&document.querySelector('#errorFrame').textContent.startsWith('Frame ')
        })
        await page.locator('#playDifferences').click()
        await loaded()
        assert(await page.evaluate(()=>document.querySelector('#errorFrame').textContent==='Frame '+series.frames[pos]))
        // A second excerpt must never inherit the previous film's label.
        assert(await page.evaluate(()=>{
          const input=$('errorSeek')
          for(const k of [1,series.frames.length-2,0,series.frames.length-1]){
            input.value=k
            input.dispatchEvent(new Event('input'))
            if($('errorGrid').getAttribute('aria-busy')!=='true'||$('errorFrame').textContent.startsWith('Frame ')||
              [$('scoreC'),$('scoreP')].some(node=>node.textContent!=='—'))return false
          }
          return true
        }))
        await loaded()
        assert(await page.evaluate(()=>$('errorFrame').textContent==='Frame '+series.frames.at(-1)&&
          $('errorGrid').getAttribute('aria-busy')==='false'&&$('errorNext').disabled))
        await page.locator('#errorModes button').nth(3).click()
        // Check every marked cut and gap, including noncontiguous excerpts.
        for(const [index,frame] of await page.evaluate(()=>series.errors.starts.map(n=>[series.frames.indexOf(n),n]))){
          await page.locator('#errorSeek').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'))},index)
          await loaded()
          assert.equal(await page.locator('#errorFrame').textContent(),'Frame '+frame)
          assert(await page.locator('#errorBlank').isVisible())
          assert.equal(await page.locator('#scoreC').textContent(),'—')
        }
        await page.locator('#errorSeek').press('Home')
        await loaded()
        await page.locator('#errorNext').click()
        await loaded()
        assert(await page.locator('#errorBlank').isHidden())
        for(const mode of [3,0,2,1]){
          await page.locator('#errorModes button').nth(mode).click()
          // Compare decoded bands against the intended source rectangles for both engines.
          assert(await page.evaluate(mode=>{
            const v=document.querySelector('#errorVideo'), f=series.errors
            const c=document.createElement('canvas')
            c.width=f.width
            c.height=f.height
            const expected=c.getContext('2d',{alpha:false})
            const ok=Array.from(document.querySelectorAll('#errorGrid canvas')).every((node,n)=>{
              const w=f.width,h=f.height
              expected.drawImage(v,(n%2)*w,n>=2?(mode+1)*h:0,w,h,0,0,w,h)
              return [[17,19],[w/2,h/2],[w-20,h-30]].every(([x,y])=>{
                const a=expected.getImageData(x,y,5,5).data, b=node.getContext('2d').getImageData(x,y,5,5).data
                return a.every((k,j)=>k===b[j])
              })
            })
            const field=['rgbMAE','flip','temporalMAE','warpedMAE'][mode]
            return ok&&document.querySelector('#scoreP').textContent===num(series.quality[1].measurements[1][field],5)
          },mode))
        }
        await page.locator('#errorPlay').click()
        await page.waitForFunction(()=>Number(document.querySelector('#errorSeek').value)>=4)
        await page.locator('#errorPlay').click()
        await loaded()
        assert(await page.locator('#errorVideo').evaluate(el=>el.paused))
        await page.locator('#errorSpeed').selectOption('.25')
        await page.locator('#errorSeek').press('Home')
        await loaded()
        await page.locator('#errorNext').press('ArrowRight')
        await loaded()
        await shot('errors-'+name+'-'+res)
        await page.locator('#openSource').click()
        await settled()
        assert.equal(await sourcePos(),1)
        assert(await page.locator('#differences').isHidden())
        console.log('All four error layers, shot boundaries and frame handoff verified for',name,res)
      }
      await fits()
    }
    if(await page.locator('#movie').inputValue()!==groups[0][0])
      await page.locator('#movie').selectOption({label:groups[0][0]})
    await page.locator('#resolutions').getByText(groups[0][1],{exact:true}).click()
    await settled()
    if(await page.evaluate(()=>!!data.exports?.length)){
      const tabs=page.locator('#exportList button')
      assert.equal(await tabs.count(),await page.evaluate(()=>data.exports.length))
      for(let j=0;j<await tabs.count();j++){
        await tabs.nth(j).click()
        await page.locator('#exportImage').evaluate(el=>el.decode())
        assert(await page.evaluate(j=>{
          const x=data.exports[j]
          return document.querySelector('#exportImage').src===x.image&&
            document.querySelector('#exportCaption').textContent.includes('frame '+x.focus+'.')&&
            document.querySelectorAll('#exportTable tbody tr').length===2
        },j))
        if(await page.evaluate(j=>!!data.exports[j].geometry,j)){
          const panel=page.locator('#exportGeometry')
          if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click()
          await page.locator('#meshPlate,#motionPlate').evaluateAll(nodes=>Promise.all(nodes.map(el=>el.decode())))
          assert(await page.evaluate(j=>{
            const g=data.exports[j].geometry
            return $('meshPlate').src===g.meshImage&&$('motionPlate').src===g.motionImage&&
              $('partTable').querySelectorAll('tbody tr').length===g.model.pairs.length
          },j))
          await fits()
          if(!j){
            await panel.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
            await shot('parts')
          }
          await panel.locator('summary').click()
        }
        const size=await page.evaluate(j=>data.exports[j].delivery?.runs[0].files.map(f=>f.bytes)??[],j)
        const paths=await page.locator('#exportFilms a').evaluateAll(all=>all.map(a=>a.href))
        assert.deepEqual(paths.map(x=>statSync(new URL(x)).size),size)
        if(!j){
          await page.locator('#exportReview').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
          await shot('exports')
        }
      }
    }
    const index=page.locator('#studyJump')
    await index.selectOption('quality')
    assert(await page.evaluate(()=>document.activeElement===$('quality')&&$('quality').getBoundingClientRect().top>=$('studyIndex').getBoundingClientRect().bottom))
    if(groups.length>1){
      await index.selectOption('allRuns')
      assert.equal(await page.locator('#allRunRows tbody tr').count(),groups.length)
      await shot('overview')
      assert(await page.evaluate(()=>data.films.every((s,i)=>{
        const row=$('allRunRows').querySelectorAll('tbody tr')[i].cells
        return s.runs.every((r,j)=>row[j+3].textContent===seconds(r.delivery))&&
          s.quality.every((q,j)=>row[j+8].textContent===num(q.mean.flip,5))
      })))
      await page.locator('#allRunRows button').first().click()
      await settled()
      assert.equal(await page.locator('#studyFilm').inputValue(),'0')
      await index.selectOption('timing')
      await page.locator('#studyFilm').selectOption(String(groups.length-1))
      await settled()
      assert(await page.evaluate(()=>series===data.films.at(-1)))
      await page.locator('#allRuns summary').click()
    }
    if(await page.evaluate(()=>!!data.answers?.length)){
      await index.selectOption('tenAnswers')
      assert.equal(await page.locator('#conclusions h4').count(),10)
      await shot('conclusions')
      await page.locator('#tenAnswers summary').click()
    }
    await fits()
    for(const id of ['results','framePlot','quality','diagnostics','research','method']){
      await page.locator('#'+id).evaluate(node=>node.scrollIntoView({block:'start'}))
      await shot(id)
    }
    if(await page.locator('#reuseStudy').count()){
      const test=page.locator('#reusePair'),area=page.locator('#reuseArea')
      const count=await test.locator('option').count()
      for(let i=0;i<count;i++){
        await test.selectOption(String(i))
        assert(await page.evaluate(i=>{
          const s=data.adjustments[i]
          const rows=[...document.querySelectorAll('#reuseGrid tbody tr')]
          return rows.length===Object.keys(s.summary).length&&Object.values(s.summary).every(r=>
            rows.some(row=>row.cells[1].textContent===num(r.pixels,0)&&
              row.cells[2].textContent===num(r.changed,0)&&row.cells[4].textContent===num(255*r.peak,2)
              &&row.cells[7].textContent===num(r.filteredError*255,3)))
        },i))
      }
      const fields=await area.locator('option').evaluateAll(options=>options.map(o=>o.value))
      for(const field of fields.slice(1)){
        await area.selectOption(field)
        assert.deepEqual(await page.locator('#reuseGrid tbody td:first-child').allTextContents(),
          await page.evaluate(field=>data.adjustments.filter(s=>s.summary[field]).map(s=>s.title),field))
      }
      if(fields.includes('blurGlass'))await area.selectOption('blurGlass')
      await page.locator('#reuseStudy').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
      await shot('temporal-audit')
      await area.selectOption('')
      console.log('Verified temporal audit for',count,'pairs and',fields.length-1,'areas')
    }
    if(await page.locator('#trialMenu').count()){
      const menu=page.locator('#trialMenu'), metric=page.locator('#trialMeasure')
      const count=await menu.locator('option').count()
      const links=page.locator('#decisions button')
      assert.equal(await links.count(),await page.evaluate(()=>data.decisions?.length||0))
      if(await links.count()){
        await page.locator('#decisions').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
        assert(await links.evaluateAll(list=>list.every(el=>getComputedStyle(el).display==='grid')))
        await shot('decisions')
        for(const [i,link] of (await links.all()).entries()){
          await link.click()
          assert(await page.evaluate(i=>{
            const item=data.decisions[i],m=$('trialMenu')
            const selected=data.ablations.filter(a=>!a.historical)[Number(m.value)]
            const row=selector=>selected.points[Number(document.querySelector('#trialChart '+selector).dataset.row)].job
            return selected.name===item.group&&$('trialMeasure').value===item.metric&&
              row('[aria-pressed=true]')===item.first&&row('.selectedTest')===item.last&&
              document.activeElement===m
          },i))
        }
        console.log('Verified paired decision links',await links.count())
      }
      let regional=null,checkedQueues=0
      for(let i=0;i<count;i++){
        await menu.selectOption(String(i))
        const size=await page.evaluate(i=>data.ablations.filter(g=>!g.historical)[i].points.length,i)
        assert.equal(await page.locator('.trialBars tbody tr').count(),size)
        assert.equal(await page.locator('#trialInfo table tbody tr').count(),size)
        const workers=await page.evaluate(i=>data.ablations.filter(a=>!a.historical)[i].versions,i)
        if(workers?.length){
          assert.deepEqual(await page.locator('#trialBuilds tbody td:first-child').allTextContents(),
            workers.map(v=>v.binary.slice(0,12)))
          assert.equal(workers.reduce((sum,w)=>sum+w.rows,0),size)
        }
        const proof=await page.evaluate(i=>data.ablations.filter(a=>!a.historical)[i].schedules,i)
        if(proof?.length){
          assert.equal(await page.locator('#queueEvidence tbody tr').count(),size)
          const launches=await page.locator('#queueEvidence tbody td:nth-child(4)').allTextContents()
          assert.deepEqual(launches.map(v=>Number(v.replace(/[^0-9]/g,''))),proof.flatMap(p=>p.launches))
          if(!checkedQueues++){
            await page.locator('#queueEvidence').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
            await shot('queues')
          }
        }else assert.equal(await page.locator('#queueEvidence').count(),0)
        if(await metric.locator('option[value="rigid3"]').count()){
          for (const [id,field] of [['rigid3','aligned'],['raster3','raw']]) {
            await metric.selectOption(id)
            await page.locator('#trialOrder').selectOption('recorded')
            assert(await page.evaluate(field=>{
              const g=data.ablations.filter(a=>!a.historical)[Number($('trialMenu').value)]
              const actual=[...document.querySelectorAll('#trialChart .trialBar.error strong')].map(e=>e.textContent)
              return g.points.every((p,i)=>actual[i]===num(p.areas.motion[3][field],3))
            },field))
          }
        }
        if(regional==null&&await metric.locator('option[value="mGlass"]').count())regional=i
      }
      if(checkedQueues)console.log('Verified exact frame and launch comparisons for',checkedQueues,'queue studies')
      await menu.selectOption(String(regional??0))
      if(regional!=null){
        for(const value of ['a4','mGlass']){
          await metric.selectOption(value)
          await page.locator('#trialOrder').selectOption('error')
          assert(await page.evaluate(value=>{
            const set=data.ablations.filter(g=>!g.historical)[Number($('trialMenu').value)]
            const expected=set.points.map(r=>value==='a4'?r.areas.aperture[4].mae:
              255*r.areas.finishes.Glass.lumaMAE).sort((a,b)=>a-b)
            const actual=[...document.querySelectorAll('#trialChart .trialBar.error strong')].map(e=>e.textContent)
            return expected.every((v,i)=>actual[i]===num(v,3))&&actual.length===expected.length
          },value))
        }
      }
      await page.locator('#trialBench').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
      await shot('region-trials')
      const row=page.locator('#trialChart button.trialRef[data-row="1"]')
      await row.click()
      assert.equal(await row.getAttribute('aria-pressed'),'true')
      assert(await row.evaluate(b=>document.activeElement===b&&
        [...b.closest('tr').querySelectorAll('em')].every(e=>e.textContent==='0.0%')))
      await page.locator('#trialOrder').selectOption('recorded')
      assert.equal(await row.getAttribute('aria-pressed'),'true')
      await page.locator('#trialChart button.trialRef[data-row="0"]').click()
      await page.locator('#trialOrder').selectOption('speed')
      assert(await page.evaluate(()=>{
        const times=[...document.querySelectorAll('.trialBar.speed strong')].map(e=>parseFloat(e.textContent))
        return times.length>1&&times.every((n,i)=>i===0||n>=times[i-1])
      }))
      await page.locator('#trialInfo summary').click()
      await fits()
      await page.locator('#trialInfo summary').click()
      console.log('Verified experimental group controls',count,'regional evidence',regional!=null)
    }
    if(await page.evaluate(()=>!!data.promotion)){
      assert.equal(await page.locator('#promotion tbody tr').count(),2)
      const rows=await page.locator('#promotion tbody tr').allTextContents()
      assert(rows.every(line=>line.includes(' / 19')&&!line.includes('NaN')))
      if(await page.evaluate(()=>!!data.promotion[0].installation)){
        const proof=await page.locator('#packageCheck').innerText()
        assert(proof.includes('frame 54')&&proof.includes(' / 6 RGB16')&&proof.includes(' / 6 scene-linear'))
      }
    }
    await page.locator('#pipelineDetails summary').click()
    for(const b of await page.locator('#boardMenu button').all()){
      await b.click()
      await page.locator('#boardPosition').press('Home')
      assert.equal(await page.locator('#boardTime').textContent(),'0.0% of worker time')
      assert.equal(await page.locator('.powerRow').count(),3)
      await page.locator('#boardPosition').press('End')
      assert.equal(await page.locator('#boardTime').textContent(),'100.0% of worker time')
    }
    await page.locator('#boardMenu button').first().click()
    await page.locator('#board').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
    await shot('power')
    if(await page.evaluate(()=>!!data.packing)){
      assert.equal(await page.locator('#packer tbody tr').count(),5)
      assert.deepEqual(await page.locator('#packer tbody tr td:first-child').allTextContents(),
        ['ZIP16','ZIP1','PIZ','RLE','Uncompressed'])
      await page.locator('#packer').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}))
      await shot('packing')
    }
    await page.locator('#pipelineDetails summary').click()
    const outgoing=await page.locator('#photoLinks a:visible').evaluateAll(nodes=>nodes.map(a=>a.href))
    assert(outgoing.length>=3&&outgoing.every(uri=>uri.startsWith('file:///')&&uri.endsWith('.png')))
    const save=page.waitForEvent('download')
    await page.locator('#download').click()
    const measurements=await save
    assert.equal(measurements.suggestedFilename(),'RG-renderer-measurements.json')
    const pieces=[]
    for await(const chunk of await measurements.createReadStream())pieces.push(chunk)
    await measurements.delete()
    const saved=Buffer.concat(pieces).toString('utf8')
    assert(!saved.includes('data:image/'),'Unexpected inlined image in measurements')
    const doc=JSON.parse(saved)
    assert.equal(doc.schema,'rg-study/1')
    assert.deepEqual(doc.films.map(f=>[f.name,f.resolution]),groups)
    assert(doc.films.every(f=>f.crops.every(c=>c.images.length===0)))
    const side=join(dirname(resolve(path)),basename(path)==='index.html'?'measurements.json':basename(path,'.html')+'.json')
    if(existsSync(side)){
      // Parsing both first normalizes e.g. 1.0 versus 1 in the two encoders.
      const expected=JSON.parse(readFileSync(side,'utf8'))
      assert(JSON.stringify(expected)===JSON.stringify(doc),'The offline download disagrees with '+side)
      console.log('Verified saved measurements against',basename(side),doc.films.length,'selections')
    }
  }
  const tracks=await page.locator('#trackMenu button').count()
  if(tracks){
    for(let i=0;i<tracks;i++){
      await page.locator('#trackMenu button').nth(i).click()
      await page.waitForFunction(()=>document.querySelector('#trackFrame').textContent.startsWith('Frame '))
      const [first,frames]=await page.evaluate(()=>[detailTrack.frames[0].index,detailTrack.frames.length])
      await page.locator('#trackSeek').press('Home')
      assert.equal(await page.locator('#trackFrame').textContent(),'Frame '+first)
      await page.locator('#trackBack').click()
      assert.equal(await page.locator('#trackFrame').textContent(),'Frame '+(first+frames-1))
      await page.locator('#trackNext').click()
      assert(await page.evaluate(()=>Array.from(document.querySelectorAll('#trackScreen canvas')).every((c,j)=>{
        const copy=document.createElement('canvas')
        copy.width=c.width
        copy.height=c.height
        copy.getContext('2d').drawImage(motionStrip,-j*c.width,0)
        return copy.toDataURL()===c.toDataURL()
      })))
    }
    await page.locator('#trackPlay').click()
    await page.waitForFunction(()=>detailIndex>0)
    await page.locator('#trackPlay').click()
    await page.locator('#trackMenu button').first().click()
    await page.waitForFunction(()=>document.querySelector('#trackFrame').textContent.startsWith('Frame '))
    await page.locator('#tracking').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}))
    await shot('tracks')
    const picked=await page.evaluate(()=>detailTrack.frames[detailIndex].index)
    await page.locator('#trackOpen').click()
    await settled()
    assert.equal(+await page.locator('#frame').inputValue(),picked)
    console.log(tracks,'moving details passed, exact source rows and seek confirmed')
  }
  const count=await page.locator('#opticsMenu button').count()
  if(count){
    assert(count>=6)
    for(let i=0;i<count;i++){
      await page.locator('#opticsMenu button').nth(i).click()
      await page.waitForFunction(()=>document.querySelector('#testChart img')?.naturalWidth>0)
      assert.equal(await page.locator('#testNumber').textContent(),String(i+1).padStart(2,'0')+'  /  '+String(count).padStart(2,'0'))
      assert.equal(await page.locator('#testChart img').evaluate(img=>img.naturalWidth),await page.evaluate(n=>data.controls.plates[n].width,i))
      await fits()
    }
    await page.locator('#opticsMenu button').nth(3).click()
    await page.locator('#optics').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}))
    await shot('optics')
    await page.locator('#readChart').click()
    assert(await page.locator('#fullChart').isVisible())
    await page.locator('#fullPlate').press('ArrowDown')
    await page.keyboard.press('Escape')
    assert(await page.locator('#fullChart').isHidden())
    await page.setViewportSize({width:390,height:844})
    await page.locator('#optics').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}))
    await fits()
    await shot('optics-390')
    await page.setViewportSize({width:1440,height:940})
    console.log(count,'measured test plates passed')
  }
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
  for(const [width,height] of [[1280,800],[1024,768],[768,980],[390,844],[360,800]]){
    await page.setViewportSize({width,height})
    await fits()
    if([1280,390].includes(width))await shot('viewer-'+width)
    if(width===390&&!control&&await page.locator('#trialBench').isVisible()){
      assert(await page.locator('#trialBench').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await page.locator('#trialBench').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
      await shot('region-trials-mobile')
      if(await page.locator('#decisions button').count()){
        await page.locator('#decisions').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}))
        await fits()
        assert(await page.locator('#decisions button').evaluateAll(list=>list.every(el=>{
          const [title,clock,error,link]=[...el.children].map(c=>c.getBoundingClientRect())
          return clock.y>=title.bottom&&error.y===clock.y&&link.y>=error.bottom&&el.scrollWidth<=el.clientWidth+1
        })))
        await shot('decisions-mobile')
      }
      if(await page.locator('#reuseStudy').count()){
        await page.locator('#reuseStudy').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}))
        await fits()
        await shot('temporal-audit-mobile')
      }
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    }
    if(width===390&&!control&&await page.locator('#inspectFrame').isVisible()){
      await page.locator('#inspectFrame').click()
      await page.waitForFunction(()=>document.querySelector('#masters').dataset.state==='ready')
      assert(await page.locator('#masters').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await shot('originals-mobile')
      await page.locator('#masterClose').click()
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    }
    if(width===390&&!control&&await page.locator('#playDifferences').isVisible()){
      await page.locator('#playDifferences').click()
      await page.waitForFunction(()=>!document.querySelector('#errorBlank').textContent)
      assert(await page.locator('#differences').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await shot('errors-mobile')
      await page.keyboard.press('Escape')
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    }
  }
  assert.deepEqual(issues,[])
  console.log('Offline controls, frame seek, same-clock playback, blind reveal and responsive checks passed')
  const viewing=await page.evaluate(()=>Boolean(data.matches?.['4k']?.motion))
  if(isolated==='--isolated'&&!control){
    await page.close()
    await detached(browser,path,target,channel)
  }
  if(viewing)await verifyAudience(browser,join(dirname(path),'viewing-room.html'),target)
}finally{await browser.close()}

// Open a lone copy, without the master frames and other attachments.
// Verify playback, camera selection, the embedded gallery and its fallback
// without the local film folders. File attachments are opt-in and separate.
async function detached(browser,path,target,channel){
  const dir=mkdtempSync(join(target,'isolated-'))
  const copy=join(dir,'film review.html')
  const url=pathToFileURL(copy).href
  const files=[],errors=[]
  let page
  try{
    copyFileSync(path,copy)
    page=await browser.newPage({offline:true,viewport:{width:1280,height:840},reducedMotion:'reduce'})
    page.on('pageerror',err=>errors.push(err.message))
    page.on('request',req=>{
      const s=req.url()
      if(s.startsWith('file:')&&s!==url)files.push(s)
      else if(!/^(?:file|blob|data):/.test(s))errors.push(s.slice(0,120))
    })
    const start=performance.now()
    await page.goto(url,{waitUntil:'load',timeout:120000})
    assert.equal(await page.evaluate(()=>navigator.onLine),false)
    const ready=()=>page.waitForFunction(()=>video.readyState>=2&&!video.seeking&&$('status').hidden)
    await ready()
    const elapsed=(performance.now()-start)/1000
    const films=await page.evaluate(()=>data.films.map(f=>[f.name,f.resolution,f.frames.at(-1),!!f.errors]))
    for(const [name,res,last,errorsAvailable] of films){
      if(await page.locator('#movie').inputValue()!==name)await page.locator('#movie').selectOption({label:name})
      await page.locator('#resolutions').getByText(res,{exact:true}).click()
      await ready()
      await page.locator('#frame').fill(String(last))
      await page.locator('#frame').press('Enter')
      await ready()
      assert.equal(await page.evaluate(()=>series.frames[Math.floor(video.currentTime*series.rate)]),last)
      await page.locator('#shots button').first().click()
      await ready()
      assert(await page.evaluate(()=>video.src.startsWith('blob:')&&series.shots[0].frame===series.frames[pos]))
      const crops=await page.locator('#crops img').evaluateAll(async elements=>{
        for(const img of elements)await img.decode()
        return elements.filter(img=>img.src.startsWith('data:image/')&&img.naturalWidth>0).length
      })
      assert(crops>=3)
      if(errorsAvailable){
        await page.locator('#playDifferences').click()
        await page.waitForFunction(()=>$('differences').open&&!$('errorBlank').textContent)
        await page.keyboard.press('Escape')
      }
    }
    assert.deepEqual(files,[])
    if(await page.locator('#inspectFrame').isVisible()){
      await page.locator('#inspectFrame').click()
      await page.waitForFunction(()=>$('masters').dataset.state==='missing')
      await page.locator('#masterFallback').click()
      await page.waitForFunction(()=>$('loupe').open&&Array.from($('loupe').querySelectorAll('img')).every(im=>im.naturalWidth))
      assert((await page.locator('#loupe img').count())>=2)
      await page.keyboard.press('Escape')
      assert(files.length>0&&files.every(s=>s.endsWith('.png')),'Unexpected optional requests')
    }
    assert.deepEqual(errors,[])
    console.log(channel,'isolated offline copy',films.length,'selections',
      (statSync(copy).size/2**20).toFixed(1),'MiB',elapsed.toFixed(2),'s to first view')
  }finally{
    await page?.close()
    if(existsSync(copy))unlinkSync(copy)
    rmdirSync(dir)
  }
}
