import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { allowDrafts, click, start, useTools } from './native-workshop'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

test('WebMCP · replay the independent Last Train Home design through review',async({page})=>{
  await start(page,'wish')
  await allowDrafts(page)
  const call=useTools(page)
  const steps=JSON.parse(readFileSync('docs/webmcp/last-train-home.json','utf8'))
  let revision, runs=0
  for(const {name,arguments:args} of steps){
    if(args.revision==='$revision') args.revision=revision
    const result=await call(name.slice(3),args)
    if(result.revision) revision=result.revision
    if(name==='rg_simulate' && ++runs===3){
      expect(result.durationSeconds).toBe(5)
      expect(result.outcomes).toMatchObject([
        {partId:'waltz',action:'Comb plucked · 370 Hz',count:17,timeSeconds:38/240},
        {partId:'midnight',action:'Train rolling',timeSeconds:2/240},
        {partId:'porter',action:'Jack released',timeSeconds:859/240},
        {partId:'destination',action:'Message revealed',timeSeconds:374/240},
        {partId:'power',action:'Battery supplying'},
      ])
    }
    if(name==='rg_propose_machine') expect(result.awaitingUserReview).toBe(true)
  }
  expect(runs).toBe(3)
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('23:59 local')
})
