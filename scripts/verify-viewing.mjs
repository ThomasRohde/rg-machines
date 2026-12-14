import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'

export async function verifyAudience(browser,path,target,both=true){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:940},reducedMotion:'reduce'})
  const url=pathToFileURL(path).href
  const issues=[]
  page.on('pageerror',err=>issues.push(err.message))
  page.on('request',req=>{
    const ref=req.url()
    if(ref!==url&&!/^(data:|blob:)/.test(ref))issues.push(ref.slice(0,100))
  })
  const shot=name=>page.screenshot({path:join(target,'room-'+name+'.png'),animations:'disabled'})
  try{
    await page.goto(url,{waitUntil:'load',timeout:60000})
    assert(await page.evaluate(()=>!navigator.onLine&&
      !/(cycles|blender|rust|cinematic|production)/i.test(document.body.innerText)))
    assert.equal(await page.locator('#fittedVote').isVisible(),both)
    await shot('introduction')
    await page.setViewportSize({width:360,height:800})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=361))
    await shot('introduction-360')
    await page.setViewportSize({width:1440,height:940})
    await page.locator('#detailTest').click()
    for(let i=0;i<15;i++){
      await page.waitForFunction(()=>$('ballotPairs').getAttribute('aria-busy')==='false'&&
        $('ballotPairs').querySelectorAll('img').length===2)
      assert.equal(await page.locator('#ballotCount').textContent(),'Pair '+(i+1)+' of 15')
      await page.locator('[data-prefer="tie"]').click()
    }
    assert.equal(await page.locator('#ballotScores tbody tr').count(),3)
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>!$('ballot').open&&!$('ballotSave').hasAttribute('href'))
    await verifyMotionVotes(page,shot,both?['motion','fitted']:['motion'])
    assert.deepEqual(issues,[])
    console.log('Offline anonymous viewing room passed, no external requests')
  }finally{await page.close()}
}

// Automated button choices test the scoring key. Never count them as ratings.
export async function verifyMotionVotes(page,shot,variants=['motion','fitted']){
  const ready=()=>page.waitForFunction(()=>$('ballot').open&&!$('ballotFrame').disabled&&
    $('ballotPairs').getAttribute('aria-busy')==='false')
  const tests=await page.evaluate(()=>{
    const {film,motion:t}=data.matches['4k']
    return {jobs:t.ids,labels:t.names,views:t.views.map(v=>v.title),
      spans:t.views.map(v=>ballot.longest(v)),options:film.pairs.map(r=>[r.native,r.cycles])}
  })
  assert.equal(tests.views.length,6)
  for(const span of tests.spans){
    assert(span.length>1&&span.every((x,j)=>![14,41,50,56].includes(x)&&x===span[0]+j))
  }
  for(const key of variants){
    await page.locator('#'+key+'Vote').click()
    await ready()
    const play=page.locator('#ballotPlay')
    await play.click()
    await page.waitForFunction(()=>+$('ballotFrame').value>=1)
    await play.click()
    const expected=[]
    for(let i=0;i<12;i++){
      await ready()
      assert.equal(await page.locator('#ballotCount').textContent(),'Pair '+(i+1)+' of 12')
      await page.locator('#ballotFrame').press('End')
      const row=await page.evaluate(async()=>{
        const t=data.matches['4k'].motion, n=t.side
        const index=t.views.findIndex(v=>v.title===$('ballotCrop').textContent),view=t.views[index]
        if(!view||t.names.some(name=>$('ballot').innerText.includes(name)))return null
        const frame=Number($('ballotAt').textContent.split(' ')[1])
        const tiles=[...$('ballotPairs').querySelectorAll('canvas')]
        if(tiles.length!==2||tiles[0].clientWidth!==tiles[1].clientWidth)return null
        const comp=document.createElement('canvas'), image=new Image()
        image.src=view.image
        await image.decode()
        comp.width=comp.height=n
        const ctx=comp.getContext('2d',{alpha:false})
        const choices=tiles.map(tile=>{
          const pixels=tile.toDataURL()
          return t.names.flatMap((_,k)=>{
            ctx.drawImage(image,n*view.frames.indexOf(frame),n*(1+k),n,n,0,0,n,n)
            return pixels===comp.toDataURL()?[k]:[]
          })
        })
        return {index,frame,choices}
      })
      assert(row&&row.choices.every(c=>c.length),'Anonymous moving image has no matching source')
      assert.equal(row.frame,tests.spans[row.index].at(-1))
      assert.notEqual(expected.at(-1)?.index,row.index)
      expected.push(row)
      if(!i)await shot('blind-'+key)
      await page.locator('[data-prefer="'+['B','tie','A'][i%3]+'"]').click()
    }
    await page.locator('#ballotOutcome').waitFor()
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#ballotSave').click()])
    const chunks=[]
    for await(const chunk of await download.createReadStream())chunks.push(chunk)
    const result=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    await download.delete()
    assert.equal(result.schema,'rg-blind-motion/1')
    assert.equal(result.comparison,key)
    assert.equal(result.playbackFps,6)
    assert.deepEqual(result.jobs.map(r=>r.id),tests.jobs)
    assert.deepEqual(result.jobs.map(r=>r.name),tests.labels)
    assert.equal(result.votes.length,12)
    for(const [i,v] of result.votes.entries()){
      const {choices,index}=expected[i]
      assert.equal(v.index,index)
      assert(choices[0].includes(v.a)&&choices[1].includes(v.b))
      assert.deepEqual(v.frames,tests.spans[index])
      assert.equal(v.preferred,[v.b,null,v.a][i%3])
    }
    for(const [native,fit] of tests.options){
      const other=key==='motion'?0:fit
      const matches=result.votes.filter(v=>[v.a,v.b].includes(native)&&[v.a,v.b].includes(other))
      assert.deepEqual(matches.map(v=>v.index).sort(),[0,1,2,3,4,5])
      assert.equal(matches.filter(v=>v.a===native).length,3)
    }
    assert.equal(await page.locator('#ballotScores tbody tr').count(),2)
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>!$('ballot').open&&!$('ballotSave').hasAttribute('href'))
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(key=>{location.hash='blind-'+key},key)
    await ready()
    assert(await page.locator('#ballot').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&
      document.documentElement.classList.contains('reviewOnly')))
    await shot('blind-'+key+'-390')
    await page.locator('[data-prefer="tie"]').click()
    await ready()
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>!$('ballot').open&&location.hash==='#screen'&&
      !$('ballotSave').hasAttribute('href')&&!$('ballotPairs').querySelector('canvas'))
    await page.setViewportSize({width:1440,height:940})
  }
  console.log(variants.length*12,'anonymous motion assignments verified with synthetic choices')
}
