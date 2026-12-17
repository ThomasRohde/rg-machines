// Run from the checkout. Use a fresh directory so the current pictures
// stay available for comparison until the replacement set is reviewed.
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {workshop} from './catalog-browser.mjs'

const [out,...slugs]=process.argv.slice(2)
if(!out||slugs.some(id=>!/^[a-z][a-z0-9-]*$/.test(id)))
  throw Error('node scripts/catalog-covers.mjs NEW_DIRECTORY [example ...]')
await workshop('tests/catalog-covers.ts',async page=>{
  await page.waitForFunction(()=>typeof window.covers==='function')
  const photos=await page.evaluate(keys=>window.covers(keys),slugs)
  const files=Object.keys(photos)
  if(!files.length||slugs.some(id=>!Object.hasOwn(photos,id)))
    throw Error('Unknown example. Use a slug from src/collection/index.ts.')
  mkdirSync(out)
  for(const name of files){
    const data=photos[name]
    if(!/^[a-z][a-z0-9-]*$/.test(name)||!data.startsWith('data:image/webp;base64,'))
      throw Error('Invalid capture for '+name)
    const bytes=Buffer.from(data.split(',')[1],'base64')
    if(bytes.length<250)throw Error('Empty picture for '+name)
    writeFileSync(join(out,name+'.webp'),bytes,{flag:'wx'})
  }
  console.log(files.length,'workshop covers in',out)
})
