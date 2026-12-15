// Offline playback/render layer only. This never launches the workshop.
import { readFileSync, mkdirSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { root, dest } from './harness.mjs'
import { studioWorker, engineVersion, acousticDefaults } from '../../renderer/audio.ts'
import { sha } from './meter.mjs'
import { scenes } from './scenes.mjs'

const recordings=JSON.parse(readFileSync(join(dest,'recordings.json'))).scenes
const ids=process.argv.slice(2).filter(s=>s!=='--regenerate')
const dir=join(dest,'studio')
for(const id of ids) if(!scenes.some(s=>s.id===id)) throw Error('Unknown recording '+id)
mkdirSync(dir,{recursive:true})
const manifest=join(dest,'studio.json')
const worker=()=>sha(readFileSync(studioWorker))
const binary=worker()
const tracks=ids.length&&existsSync(manifest)?JSON.parse(readFileSync(manifest)):{}
const env={...process.env,RG_STUDIO_CACHE:join(dest,'checks','cache')}
for(const {id} of scenes) {
  if(ids.length&&!ids.includes(id)) continue
  const {file,recordingSha256}=recordings.find(r=>r.id===id)
  if(sha(readFileSync(join(dest,file)))!==recordingSha256) throw Error('Recording changed on disk '+id)
  for(const space of id==='striker'?['auto','room']:['auto']) {
    const basename=id+(space==='room'?'-room':'')
    const tmp=join(dir,basename+'-'+randomUUID()+'.wav')
    const cmd=['renderer/cli.ts','audio',join(dest,file),'--soundtrack','studio','--environment',space,'--out',tmp]
    if(process.argv.includes('--regenerate')) cmd.push('--regenerate')
    try {
      execFileSync(process.execPath,cmd,{cwd:root,windowsHide:true,stdio:'inherit',env})
      if(worker()!==binary) throw Error('The Studio worker changed mid-run. Rerun generation.')
      tracks[basename]={binary,engineVersion,recordingSha256,sha256:sha(readFileSync(tmp)),
        settings:{...acousticDefaults,environment:space}}
      renameSync(tmp,join(dir,basename+'.wav'))
    } finally { rmSync(tmp,{force:true}) }
  }
}
writeFileSync(manifest,JSON.stringify(tracks,null,2)+'\n')
