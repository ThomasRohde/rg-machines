// Record every preset/finish from the catalog in small groups. Compare the
// exact same cameras in the workshop and both workers. Optional steps can
// run on a different host using a copy of the complete recorded directory.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {checkNormals} from './catalog-normals.mjs'
import {workshop} from './catalog-browser.mjs'
import {readMovie} from '../src/documents/movie.ts'
import {valid} from '../renderer/job.ts'

const [root,step='record',...extra]=process.argv.slice(2)
if(!root||extra.length||!['record','workshop','workers','normals','check'].includes(step))
  throw Error('node scripts/catalog-shelf.mjs DIRECTORY [record | workshop | workers | normals | check]')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const shots=join(root,'shelves.json')
const node=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit',windowsHide:true})
const width='736'

async function inventory(page){
  await page.waitForFunction(()=>typeof window.expose==='function')
  const {shelves,keys,parts}=await page.evaluate(()=>({
    shelves:window.shelves,keys:window.inventory,
    parts:Array.from({length:window.shelves},(_,i)=>window.shelf(i).design.parts),
  }))
  assert.equal(new Set(keys).size,keys.length)
  return {shelves,keys:keys.sort(),parts}
}

function verifyChoices(rows,movie,expected){
  const {take:{machine:{parts}},shots}=movie
  assert.deepEqual(parts,expected,'The recordings must match the current shelf designs.')
  assert.equal(shots.length,rows.length)
  assert.equal(parts.length*2,rows.length)
  for(const [j,{id,kind,key,choice,side,frame,at}] of rows.entries()){
    const p=parts[j%parts.length],shot=shots[j]
    assert.deepEqual([p.id,p.kind,p.material,shot.label],[id,kind,choice.finish,key])
    assert.equal(key,[choice.family,choice.variant,choice.finish].join('/'))
    assert.equal(side,j<parts.length?1:-1)
    assert.equal(frame,j)
    assert.equal(at,j/rows.length)
    assert.ok(shot.t<=at&&at<shot.end)
  }
}

async function record(){
  if(existsSync(root))throw Error('Provide a fresh output directory')
  mkdirSync(root,{recursive:true})
  await workshop('tests/catalog-shelf.ts',async page=>{
    const {shelves,keys,parts}=await inventory(page)
    const list=[],seen=[]
    for(let i=0;i<shelves;i++){
      const name='shelf'+String(i).padStart(3,'0')
      const file=join(root,name+'.rgfilm')
      const [rows,download]=await Promise.all([
        page.evaluate(i=>window.expose(i),i),page.waitForEvent('download',{timeout:120000})])
      await download.saveAs(file)
      const bytes=readFileSync(file),movie=await readMovie(bytes)
      verifyChoices(rows,movie,parts[i])
      seen.push(...rows.filter(r=>r.side===1).map(r=>r.key))
      writeFileSync(join(root,name+'.json'),JSON.stringify(rows.map(r=>r.at)))
      list.push({name,rows,sha256:digest(bytes)})
      console.log(name,rows.length,parts[i].map(p=>p.kind).join(' '))
    }
    assert.deepEqual(seen.sort(),keys)
    writeFileSync(shots,JSON.stringify(list,null,2))
    console.log(seen.length,'distinct shelf choices')
  })
}

const stride=320*180*3
function pixels(path,n){
  const rgb=execFileSync(process.env.RG_FFMPEG||'ffmpeg',['-threads','2','-v','error',
    '-i',join(path,'%06d.png'),'-vf','scale=320:180','-f','rawvideo','-pix_fmt','rgb24','-'],
    {maxBuffer:stride*(n+1),windowsHide:true})
  assert.equal(rgb.length,stride*n,path)
  return Array.from({length:n},(_,i)=>rgb.subarray(i*stride,(i+1)*stride))
}

function compare(rows,dirs){
  const [a,b,c]=dirs.map(dir=>pixels(dir,rows.length))
  return rows.map(({frame:i,key,side})=>{
    for(const [k,src] of [a,b,c].entries()){
      const channel=src[i]
      let min=255,max=0
      for(let j=0;j<channel.length;j+=3){
        min=Math.min(min,channel[j])
        max=Math.max(max,channel[j])
      }
      assert(max-min>10,key+' flat image in '+dirs[k])
    }
    const error=b[i].reduce((sum,v,j)=>sum+Math.abs(v-c[i][j]),0)/stride
    assert(error<18,key+' worker difference '+error)
    return {key,side,error}
  })
}

if(step==='record')await record()
else{
  const result=[]
  const records=JSON.parse(readFileSync(shots,'utf8'))
  if(step==='check'||step==='normals')await workshop('tests/catalog-shelf.ts',async page=>{
    const {shelves,keys,parts}=await inventory(page)
    assert.equal(records.length,shelves)
    for(const [i,{rows}] of records.entries()){
      const name='shelf'+String(i).padStart(3,'0')+'.rgfilm'
      const bytes=readFileSync(join(root,name))
      assert.equal(records[i].name+'.rgfilm',name)
      assert.equal(digest(bytes),records[i].sha256)
      verifyChoices(rows,await readMovie(bytes),parts[i])
    }
    for(const side of [1,-1]){
      const seen=records.flatMap(r=>r.rows.filter(row=>row.side===side).map(row=>row.key))
      assert.deepEqual(seen.sort(),keys,'The comparisons must cover the current catalog.')
    }
  })
  if(step==='normals')await checkNormals(root,records,({name})=>readMovie(readFileSync(join(root,name+'.rgfilm'))))
  else for(const [index,{name,rows,sha256}] of records.entries()){
    assert.equal(name,'shelf'+String(index).padStart(3,'0'))
    const file=join(root,name+'.rgfilm'),plan=join(root,name+'.json')
    const dir=backend=>join(root,name+'-'+backend)
    const workers=['rust','blender']
    assert.equal(digest(readFileSync(file)),sha256)
    assert.deepEqual(JSON.parse(readFileSync(plan,'utf8')),rows.map(r=>r.at))
    if(step==='workshop'){
      node('scripts/catalog-review.mjs',file,dir('workshop'),plan,width)
    }else if(step==='workers'){
      for(const backend of workers)node('renderer/cli.ts','preview',file,'--backend',backend,
        '--resume','--device','optix','--width',width,'--fps',String(rows.length),'--shutter','0','--f-stop','48','--samples',
        backend==='rust'?'24':'12','--out',dir(backend))
    }else{
      for(const b of workers){
        const {id,backend,source,total,verified,complete,settings}=JSON.parse(readFileSync(join(dir(b),'summary.json'),'utf8'))
        assert.deepEqual([backend,source,total,verified,complete,settings.rate,settings.width,settings.shutter,settings.fStop],
          [b,sha256,rows.length,rows.length,true,rows.length,Number(width),0,48])
        for(const row of rows)assert(valid({id,out:dir(b)},row.frame),'Invalid frame receipt for '+row.key)
      }
      node('scripts/check-projections.mjs',file,...workers.map(dir))
      result.push(...compare(rows,[dir('workshop'),...workers.map(b=>join(dir(b),'frames'))]))
    }
  }
  if(step==='check'){
    assert(result.length>0)
    writeFileSync(join(root,'comparison.json'),JSON.stringify(result,null,2))
    const mean=result.reduce((sum,r)=>sum+r.error,0)/result.length
    console.log(result.length,'matched frames, mean absolute channel error',mean)
  }
}
