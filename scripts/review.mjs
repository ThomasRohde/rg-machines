import { join } from 'node:path'
import { copyFile, writeFile } from 'node:fs/promises'
import { folder, inspect } from './browser.mjs'
import { renderGallery } from './review-page.mjs'

const dest=await folder(process.env.RG_REVIEW_DIR ?? 'output/review')
const clips=process.env.RG_SKIP_VIDEO!=='1'
const graphics=process.env.RG_RENDERER??'auto'
const channel=process.env.RG_BROWSER??'chrome'
const settle=p=>p.waitForTimeout(500)
const links={},films={}

// Decode a frame from each finished movie for the local viewer. Keep the
// actual playhead at the release and avoid loading both films on page open.
async function poster(page,slug,filename) {
  const preview=await page.context().browser().newPage()
  try {
    await preview.setContent('<input type="file">')
    const file=preview.locator('input')
    await file.setInputFiles(join(dest,filename))
    const url=await file.evaluate((input,seconds)=>new Promise((resolve,reject)=>{
      const source=URL.createObjectURL(input.files[0])
      const video=document.createElement('video')
      const timer=setTimeout(()=>reject(new Error('Timed out decoding poster')),20000)
      video.onerror=()=>reject(new Error('Could not decode the exported film'))
      video.onloadedmetadata=()=>{video.currentTime=seconds}
      video.onseeked=()=>{
        const canvas=document.createElement('canvas')
        canvas.width=video.videoWidth
        canvas.height=video.videoHeight
        canvas.getContext('2d').drawImage(video,0,0)
        clearTimeout(timer)
        URL.revokeObjectURL(source)
        resolve(canvas.toDataURL('image/webp',.94))
      }
      video.src=source
    }),slug==='table' ? 1.84 : .6)
    await writeFile(join(dest,slug+'-poster.webp'),Buffer.from(url.split(',')[1],'base64'))
  } finally { await preview.close() }
}

await inspect(channel,graphics,async({page,button,click,project,watch})=>{
  const snap=async name=>{
    await settle(page)
    await page.screenshot({path:join(dest,name+'.png')})
    console.log('Captured',name)
  }
  async function file(buttonName,slug) {
    if (buttonName==='Design file') {
      const link=page.getByLabel('Design link')
      await page.waitForFunction(()=>document.querySelector('[aria-label="Design link"]')?.value.includes('#m='))
      links[slug]=await link.inputValue()
    }
    const event=page.waitForEvent('download',{timeout:240000})
    await click(buttonName)
    const download=await event
    const name=download.suggestedFilename()
    const out=slug+(name.endsWith('.rg.json')?'.rg.json':name.slice(name.lastIndexOf('.')))
    await download.saveAs(join(dest,out))
    if (buttonName==='Export film') {
      await poster(page,slug,out)
      films[slug]=out
    }
    console.log('Saved',out)
  }
  async function seek(t) {
    // Use the ordinary seek control (and its framework input event).
    const scrub=page.getByLabel('Scrub')
    const area=await scrub.boundingBox()
    const max=Number(await scrub.getAttribute('max'))
    const thumb=17
    await scrub.click({position:{x:thumb/2+(area.width-thumb)*t/max,y:area.height/2}})
    await page.mouse.move(2,2)
  }
  for(const [name,slug] of [['Breakfast Bell','table'],['Across the Room','room']]){
    if(slug==='room') await project(name)
    await page.mouse.move(2,2)
    await snap(slug+'-build')
    await click('Inspector')
    if(slug==='room') {
      await click('Focus Glass marble')
      await click('Move')
      await page.mouse.move(2,2)
    }
    await snap(slug+'-inspect')
    if (slug==='room') {
      await click('Select')
      await click('Previous view')
      await settle(page)
    }
    await click('Close inspector')
    await watch()
    const moments=slug==='table' ? {turn:.6,watch:1.85,strike:2.315} : {release:.8,drop:8.21,gate:14.71,watch:24.06,strike:24.97}
    for(const [label,t] of Object.entries(moments)){
      await seek(t)
      await snap(slug+'-'+label)
    }
    await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
    await snap(slug+'-wide')
    await page.getByLabel('Camera',{exact:true}).selectOption('Director')
    await click('Share')
    await file('Design file',slug)
    await file('Take file',slug)
    if(clips) await file('Export film',slug)
    else await click('Close')
    await page.locator('.busy').waitFor({state:'hidden'})
    await click('Edit')
    await page.locator('.notice').waitFor({state:'hidden'})
  }

  await project('New tabletop')
  for(const label of ['Ramp','Marble','Domino','Bell']) await click('Add '+label)
  await click('Inspector')
  await click('Select Dominoes')
  const space=page.getByLabel('Spacing (mm)')
  await space.fill('35')
  await space.press('Enter')
  await click('Close inspector')
  await project('Save as…')
  await page.getByLabel('Machine name').fill('Around the Corner')
  await click('Save')
  await page.getByRole('dialog').waitFor({state:'hidden'})
  await page.locator('.notice').waitFor({state:'hidden'})
  await page.keyboard.press('Escape')
  await click('Fit all')
  await page.mouse.move(2,2)
  await snap('corner-build')
  await watch()
  await click('Share')
  await file('Design file','corner')
  await file('Take file','corner')
  await click('Close')
  await click('Run diagnostics')
  const outcome=await page.locator('.outcome').textContent()
  if(!outcome.includes('Bell struck')) throw Error(outcome)
  console.log(outcome)
})

await inspect(channel,graphics,async({page,click,project,watch})=>{
  for(const [name,slug] of [['Breakfast Bell','table'],['Across the Room','room']]){
    if(slug==='room') await project(name)
    await settle(page)
    await page.screenshot({path:join(dest,slug+'-phone.png')})
    await watch()
    await click('Jump to Dominoes')
    await settle(page)
    await page.screenshot({path:join(dest,slug+'-phone-watch.png')})
    await click('Edit')
  }
}, {width:390,height:844})

if (clips) {
  await copyFile('public/rg-mark.png',join(dest,'rg-mark.png'))
  await writeFile(join(dest,'index.html'),renderGallery(links,films))
}
