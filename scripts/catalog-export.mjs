import { readFileSync,existsSync,mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { workshop } from './catalog-browser.mjs'
import { readMovie } from '../src/documents/movie.ts'
import { openFile } from '../src/documents/format.ts'

const pairs=process.argv.slice(2)
if(!pairs.length || pairs.length%2)throw Error('Supply pairs of example slug or design/take and output .rgtake or .rgfilm')
await workshop('tests/catalog-export.ts',async page=>{
  await page.waitForFunction(()=>typeof window.record==='function')
  while(pairs.length){
    const [slug,file]=pairs.splice(0,2)
    if(existsSync(file) || !/\.(rgfilm|rgtake)$/i.test(file))throw Error('Choose a new take or film path')
    const film=file.toLowerCase().endsWith('.rgfilm')
    const data=existsSync(slug)?readFileSync(slug).toString('base64'):undefined
    const [result,download]=await Promise.all([
      page.evaluate(input=>window.record(input),{slug,data,film}),
      page.waitForEvent('download',{timeout:240000}),
    ])
    mkdirSync(dirname(file),{recursive:true})
    await download.saveAs(file)
    const bytes=readFileSync(file)
    const take=film?(await readMovie(bytes)).take:await openFile(new Blob([bytes]))
    console.log(file,result,take.fps+' Hz')
  }
})
