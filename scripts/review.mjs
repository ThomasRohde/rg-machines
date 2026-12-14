import { join } from 'node:path'
import { copyFile, writeFile } from 'node:fs/promises'
import { folder, inspect } from './browser.mjs'
import { previewName, renderGallery } from './review-page.mjs'

const dest=await folder(process.env.RG_REVIEW_DIR ?? 'output/review')
const partsOnly=process.env.RG_PARTS_ONLY==='1'
const finaleOnly=process.env.RG_FINALE_ONLY==='1' && !partsOnly
const clips=!partsOnly && process.env.RG_SKIP_VIDEO!=='1'
const graphics=process.env.RG_RENDERER??'auto'
const channel=process.env.RG_BROWSER??'chrome'
const settle=p=>p.waitForTimeout(500)
const links={},films={}

async function snap(page,name) {
  await page.mouse.move(2,2)
  await settle(page)
  await page.locator('img:visible').evaluateAll(images=>Promise.all(images.map(image=>image.decode())))
  const png=await page.screenshot({path:join(dest,name+'.png')})
  const preview=previewName(name)
  if(preview) {
    // Scale the original capture so the gallery never needs to load full
    // screenshots just to show a pair of thumbnails beside the movie.
    const url=await page.evaluate(async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=image.naturalWidth/2
      canvas.height=image.naturalHeight/2
      const ctx=canvas.getContext('2d')
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      return canvas.toDataURL('image/webp',.94)
    },'data:image/png;base64,'+png.toString('base64'))
    await writeFile(join(dest,preview),Buffer.from(url.split(',')[1],'base64'))
  }
  console.log('Captured',name)
}

async function seek(page,t) {
  // Use the ordinary seek control (and its framework input event).
  const scrub=page.getByLabel('Scrub')
  const area=await scrub.boundingBox()
  const max=Number(await scrub.getAttribute('max'))
  const thumb=17
  await scrub.click({position:{x:thumb/2+(area.width-thumb)*t/max,y:area.height/2}})
}

// Decode a frame from each finished movie for the local viewer. Keep the
// actual playhead at the release and avoid loading all films on page open.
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
    }),slug==='table' ? 1.84 : slug==='curtain' ? 9.66 : .6)
    await writeFile(join(dest,slug+'-poster.webp'),Buffer.from(url.split(',')[1],'base64'))
  } finally { await preview.close() }
}

await inspect(channel,graphics,async({page,click,project,watch})=>{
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
  async function finale() {
    await project('Machine collection')
    await page.locator('.collection-body nav button').filter({hasText:'The Curtain Call'}).click()
    await click('Open machine')
    await page.locator('.project-name').filter({hasText:'The Curtain Call'}).waitFor()
    await page.locator('.notice').waitFor({state:'hidden'})
    await snap(page,'curtain-build')
    await watch()
    await click('Run diagnostics')
    const result=await page.locator('.outcome').textContent()
    if(!result.includes('Candle out')) throw Error(result)
    await click('Close')
    await seek(page,9.66)
    await snap(page,'curtain-reveal')
    await seek(page,11.31)
    await snap(page,'curtain-puff')
    await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
    await snap(page,'curtain-wide')
    await page.getByLabel('Camera',{exact:true}).selectOption('Director')
    await click('Share')
    await file('Design file','curtain')
    await file('Take file','curtain')
    if(clips) await file('Export film','curtain')
    else await click('Close')
  }
  if(finaleOnly) return finale()
  for(const [name,slug] of [['Breakfast Bell','table'],['Across the Room','room']]){
    if(slug==='room') await project(name)
    if(!partsOnly) await snap(page,slug+'-build')
    await click('Browse parts')
    if(slug==='room') {
      await click('Dock parts on right')
      await click('By action')
      await page.getByLabel('Action',{exact:true}).selectOption('Transfer motion')
      await click('Choose Roller')
    }
    await snap(page,slug+'-parts')
    if(slug==='room') await click('Move parts to bottom')
    await click('Collapse parts')
    if(partsOnly) continue
    await click('Inspector')
    if(slug==='room') {
      await click('Focus Glass marble')
      await click('Move')
    }
    await snap(page,slug+'-inspect')
    if (slug==='room') {
      await click('Select')
      await click('Previous view')
      await settle(page)
    }
    await click('Close inspector')
    await watch()
    const moments=slug==='table' ? {turn:.6,watch:1.85,strike:2.315} : {release:.8,drop:8.21,gate:14.71,watch:24.06,strike:24.97}
    for(const [label,t] of Object.entries(moments)){
      await seek(page,t)
      await snap(page,slug+'-'+label)
    }
    await page.getByLabel('Camera',{exact:true}).selectOption('Wide')
    await snap(page,slug+'-wide')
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

  if(partsOnly) return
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
  await snap(page,'corner-build')
  await watch()
  await click('Share')
  await file('Design file','corner')
  await file('Take file','corner')
  await click('Close')
  await click('Run diagnostics')
  const outcome=await page.locator('.outcome').textContent()
  if(!outcome.includes('Bell struck')) throw Error(outcome)
  console.log(outcome)
  await click('Close')
  await click('Edit')
  await finale()
})

if(!partsOnly && !finaleOnly) await inspect(channel,graphics,async({page,click,project,watch})=>{
  for(const [name,slug] of [['Breakfast Bell','table'],['Across the Room','room']]){
    if(slug==='room') await project(name)
    await snap(page,slug+'-phone')
    await watch()
    await seek(page,slug==='table' ? 1.90 : 24.14)
    await snap(page,slug+'-phone-watch')
    await click('Edit')
  }
}, {width:384,height:832}, 2)

if (clips && !finaleOnly) {
  await copyFile('public/rg-mark.png',join(dest,'rg-mark.png'))
  await writeFile(join(dest,'index.html'),renderGallery(links,films))
}
