/** Compare display metadata only. Every decoder receives identical IDAT data.
 * Build diagnostic views in memory only. No source frames are rewritten. */
import {chromium} from '@playwright/test'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {crc32} from 'node:zlib'
import assert from 'node:assert/strict'

const [input,test,output,channel='chrome']=process.argv.slice(2)
if(!input||!test||!output)throw Error('node scripts/check-png-view.mjs BLENDER.png NATIVE.png RESULT.json [chrome|msedge]')
const signature=Buffer.from('89504e470d0a1a0a','hex')
const parse=path=>{
  const data=readFileSync(path)
  assert.ok(data.subarray(0,8).equals(signature))
  const chunks=[]
  let pos=8
  while(pos<data.length){
    const len=data.readUInt32BE(pos),name=data.toString('latin1',pos+4,pos+8)
    const end=pos+12+len
    assert.ok(len<=256*1024*1024&&end<=data.length)
    assert.equal(crc32(data.subarray(pos+4,end-4)),data.readUInt32BE(end-4))
    if(name==='IHDR'){
      assert.equal(data[pos+16],16)
      assert.equal(data[pos+17],2)
    }
    chunks.push([name,data.subarray(pos,end)])
    pos=end
  }
  assert.ok(chunks[0][0]==='IHDR' && chunks.at(-1)[0]==='IEND')
  return {chunks,sha256:createHash('sha256').update(data).digest('hex')}
}
const a=parse(input),b=parse(test)
const packets=(src,names)=>src.chunks.filter(([name])=>names.includes(name)).map(([,chunk])=>chunk)
const tags=['cICP','iCCP','sRGB','gAMA','cHRM']
const probe=(src,names)=>Buffer.concat([signature,...packets(a,['IHDR']),...packets(src,names),...packets(a,['IDAT','IEND'])])
const versions={cycles:probe(a,tags),bare:probe(a,[]),cicp:probe(a,['cICP']),icc:probe(a,['iCCP']),native:probe(b,tags)}
if(packets(b,['iCCP']).length)versions.nativeIcc=probe(b,['iCCP'])
for(const src of [a,b]){
  assert.deepEqual(packets(src,['cICP']).map(p=>p.subarray(8,-4).toString('hex')),['01010001'])}
const embedded=src=>src.chunks.filter(([name])=>tags.includes(name)).map(([name])=>name)
const report={schema:'rg-display-tags/1',reference:a.sha256,candidate:b.sha256,tags:[embedded(a),embedded(b)],channel}
const browser=await chromium.launch({channel,headless:true,args:['--disable-gpu']})
try{
  report.version=browser.version()
  const page=await browser.newPage()
  // Requests are intercepted before networking. No file or web document
  // is navigated and no frame bytes ever leave this process and browser.
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url()),name=url.pathname.slice(1)
    if(url.origin!=='https://rg.invalid'||!Object.hasOwn(versions,name))
      return route.abort()
    return route.fulfill({body:versions[name],contentType:'image/png',
      headers:{'Access-Control-Allow-Origin':'*'}})
  })
  report.comparisons=await page.evaluate(async keys=>{
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d',{colorSpace:'srgb',willReadFrequently:true})
    async function read(key){
      const img=new Image()
      img.crossOrigin='anonymous'
      img.src='https://rg.invalid/'+key
      await img.decode()
      canvas.width=img.width
      canvas.height=img.height
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,img.width,img.height).data
    }
    const master=await read('cycles'),values={}
    for(const key of keys){
      // Check the ICC fallback against the equivalent fallback in Cycles.
      const a=key==='nativeIcc'?await read('icc'):master
      const b=await read(key)
      let delta=0,peak=0,different=0
      for(let j=0;j<a.length;++j){
        if((j&3)===3)continue
        const d=Math.abs(a[j]-b[j])
        delta+=d
        peak=Math.max(peak,d)
        if(d>0)different++
      }
      const samples=a.length*3/4
      values[key]={samples,mae:delta/samples,peak,different}
    }
    return values
  },Object.keys(versions).slice(1))
} finally{await browser.close()}
writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify(report))
assert.equal(report.comparisons.native.different,0,'Native PNG tags changed the displayed image')
if(report.comparisons.nativeIcc)assert.ok(report.comparisons.nativeIcc.mae<0.01,'ICC-only display mismatch')
