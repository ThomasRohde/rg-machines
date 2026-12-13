// Vite's client license list does not include the separate physics worker.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const folder=join('node_modules','@dimforge','rapier3d-deterministic-compat')
const file=join(process.argv[2] ?? 'dist','THIRD-PARTY-NOTICES.md')
const notices=await readFile(file,'utf8')
const pkg=JSON.parse(await readFile(join(folder,'package.json'),'utf8'))
if(!notices.includes('## '+pkg.name+' ')) {
  const license=await readFile(join(folder,'LICENSE'),'utf8')
  const heading='## '+pkg.name+' - '+pkg.version+' ('+pkg.license+')'
  await writeFile(file,[notices.trimEnd(),'---',heading,license.trimEnd()].join('\n\n')+'\n')
}
