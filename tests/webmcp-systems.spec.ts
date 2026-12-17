import { test, expect, type Page } from '@playwright/test'
import { start, click, allowDrafts, useTools } from './native-workshop'

test.use({launchOptions:{args:['--enable-features=WebMCP']}})

async function workshop(page:Page,source:'blank'|'water'|'power',name:string,durationSeconds?:number) {
  await start(page,'wish')
  await allowDrafts(page)
  const call=useTools(page)
  const draft=await call('new_machine',{...(source==='blank'?{source}:{source:'example',example:source}),name,
    ...(durationSeconds&&{durationSeconds})})
  return {call,draft}
}

test('WebMCP · remedy a bottleneck and measure the water reaching the float chamber',async({page})=>{
  const {call,draft}=await workshop(page,'water','Water clock')
  const partIds=['head','tap','mill','run','basin','float','chime']
  const defined=await call('define_goals',{revision:draft.revision,goals:[
    {type:'water',partId:'run',metric:'outlet',minMl:1200},
    {type:'water',metric:'spilled',maxMl:1},{type:'event',partId:'chime'},
  ]})
  async function check(revision:string,open:number) {
    const changed=await call('update_parts',{revision,parts:[{id:'tap',settings:{open}}]})
    const run=await call('simulate',{revision:changed.revision,partIds})
    const verdict=await call('evaluate_goals',{takeId:run.takeId})
    expect(verdict).toMatchObject({goalId:defined.goalId,met:open===86,failed:open===86?[]:[1,2,3]})
    expect(run.evaluation.score).toBe(verdict.score)
    const report=await call('diagnose_machine',{takeId:run.takeId,partIds})
    const {readings,finalWaterBalanceMl,missingOutcomes}=report.recorded
    const tap=readings[1].water,channel=readings[3].water
    expect(report.calculated.waterOutletGeometry[3]).toMatchObject({from:'run',below:'basin'})
    console.info('Water',JSON.stringify({open,spilled:finalWaterBalanceMl.spilled,tapLoss:tap.estimatedOverflowMl,
      channelOut:channel.estimatedOutMl,missingOutcomes,chime:run.outcomes.at(-1).timeSeconds}))
    return {revision:changed.revision,spilled:finalWaterBalanceMl.spilled,tap,channel,missingOutcomes,run}
  }
  const before=await check(draft.revision,8)
  expect(before.missingOutcomes).toContain('chime')
  expect(before.tap.estimatedOverflowMl).toBeGreaterThan(0)
  const after=await check(before.revision,86)
  expect(after.spilled).toBeLessThan(before.spilled)
  expect(after.channel.estimatedOutMl).toBeGreaterThan(before.channel.estimatedOutMl)
  expect(after.missingOutcomes).not.toContain('chime')
  expect(after.run.outcomes.at(-1).action).toBe('Chime struck')
})

const lead=(id:string,length=800)=>({id,family:'lead',positionMm:[0,0,0],values:{length}})
const wire=(id:string,a:string,b:string,pinA='A',pinB='A')=>[
  {partId:id,end:'A',targetId:a,terminal:pinA},{partId:id,end:'B',targetId:b,terminal:pinB},
]

test('WebMCP · power a plunger, disconnect a terminal and trace the open circuit before repairing it',async({page})=>{
  const {call,draft}=await workshop(page,'blank','Door knocker',2)
  const partIds=['cell','key','ram']
  const built=await call('assemble',{revision:draft.revision,steps:[
    {add:[{id:'cell',family:'battery',positionMm:[-220,0,0]},
      {id:'key',family:'pad',positionMm:[0,0,0],settings:{press:10}},
      {id:'ball',family:'marble',positionMm:[0,110,-11],values:{mass:90,length:42}},
      {id:'ram',family:'solenoid',positionMm:[220,0,0]},lead('hot'),lead('feed'),lead('back')]},
    {connect:[...wire('hot','cell','key'),...wire('feed','key','ram','B'),...wire('back','cell','ram','B','B')]},
  ]})
  const first=await call('simulate',{revision:built.revision,partIds})
  expect(first.outcomes[2]).toMatchObject({action:'Plunger moved'})
  const cut=await call('connect_parts',{revision:built.revision,connections:[{partId:'feed',end:'B',disconnect:true}]})
  const broken=await call('simulate',{revision:cut.revision,partIds})
  const fault=await call('diagnose_machine',{takeId:broken.takeId,partIds})
  expect(fault.calculated.openLeads).toMatchObject([{partId:'feed',ends:[{targetId:'key'},{targetId:null}]}])
  expect(fault.recorded.missingOutcomes).toContain('ram')
  expect(fault.recorded.readings[2].circuit.peakAbsAmperes).toBe(0)
  const terminal=fault.calculated.freeTerminals.find((p:{partId:string})=>p.partId==='ram')
  const fixed=await call('connect_parts',{revision:cut.revision,connections:[
    {partId:'feed',end:'B',targetId:terminal.partId,terminal:terminal.terminal},
  ]})
  const run=await call('simulate',{revision:fixed.revision,partIds})
  expect(run.outcomes[2]).toEqual(expect.objectContaining({action:'Plunger moved',timeSeconds:first.outcomes[2].timeSeconds}))
  const state=await call('get_state_at_time',{takeId:run.takeId,timeSeconds:run.outcomes[2].timeSeconds,partIds})
  expect(state.readings[2].circuit.peakAbsAmperes).toBeGreaterThan(0)
  console.info('Door knocker',run.outcomes[2].timeSeconds,state.readings[2].circuit)
})

test('WebMCP · check the recorded reed switch against the model field',async({page})=>{
  const {call,draft}=await workshop(page,'power','Relay')
  const partIds=['relay','winch','buzz']
  const run=await call('simulate',{revision:draft.revision,partIds})
  const relay=await call('get_state_at_time',{takeId:run.takeId,timeSeconds:run.outcomes[0].timeSeconds,partIds})
  expect(relay.readings[0].circuit).toMatchObject({outputFraction:1,magnetic:{estimatedFieldMt:expect.any(Number)}})
  expect(relay.readings[0].circuit.magnetic.estimatedFieldMt).toBeGreaterThan(0)
})

test('WebMCP · measure three instruments and even the rhythm by moving the middle striker',async({page})=>{
  const {call,draft}=await workshop(page,'blank','Three beats',1.2)
  const partIds=['drum','bar','bell']
  const built=await call('add_parts',{revision:draft.revision,parts:[
    {id:'drum',family:'snare',positionMm:[-200,0,0]},
    {id:'bar',family:'chime',positionMm:[0,0,0]},
    {id:'bell',family:'bell',positionMm:[200,0,0]},
    {id:'one',family:'marble',positionMm:[-200,143,0]},
    {id:'two',family:'marble',positionMm:[0,132,0]},
    {id:'three',family:'marble',positionMm:[200,596,0]},
  ]})
  async function listen(revision:string) {
    const run=await call('simulate',{revision,partIds})
    const music=await call('query_events',{takeId:run.takeId,type:'music',partIds,participant:'actor'})
    expect(music.events).toContainEqual(expect.objectContaining({actorId:'bar',nominalHz:expect.any(Number)}))
    expect(run.outcomes.every((o:{status:string})=>o.status==='recorded')).toBe(true)
    const [a,b,c]=run.outcomes.map((o:{timeSeconds:number})=>o.timeSeconds)
    const error=Math.abs((b-a)-(c-b))
    console.info('Three beats',a,b,c,'interval difference',error)
    expect(a).toBeLessThan(b)
    expect(b).toBeLessThan(c)
    return {a,b,c,error}
  }
  const before=await listen(built.revision)
  const rise=4905*(((before.a+before.c)/2)**2-before.b**2)
  // Estimate from free fall, then use a reproducible 5 mm mounting increment and verify the actual note.
  const height=Math.round((132+rise)/5)*5
  const adjusted=await call('update_parts',{revision:built.revision,parts:[{id:'two',positionMm:[0,height,0]}]})
  expect(adjusted.parts[0].positionMm).toEqual([0,height,0])
  const after=await listen(adjusted.revision)
  expect(after.error).toBeLessThan(before.error)
  expect(after.error).toBeLessThan(.02)
})

export async function makeStage(page:Page) {
  const {call,draft}=await workshop(page,'blank','Curtain up',3)
  const partIds=['velvet','round','word','spot','mirrors']
  const devices=['velvet','word','spot']
  const lines=devices.flatMap(id=>[lead(id+'-a',1250),lead(id+'-b',1250)])
  const built=await call('assemble',{revision:draft.revision,steps:[
    {add:[{id:'velvet',family:'curtains',positionMm:[0,0,206],yawDegrees:180,values:{length:780}},
      {id:'round',family:'stage',positionMm:[0,0,0]},
      {id:'word',family:'sign',positionMm:[0,0,-227],message:'ENCORE!'},
      {id:'spot',family:'spotlight',positionMm:[435,0,-45],yawDegrees:-90},
      {id:'mirrors',family:'disco',positionMm:[-312,0,-96]},
      {id:'power',family:'battery',positionMm:[405,0,-251],settings:{energy:90}},...lines]},
    {connect:devices.flatMap(id=>[...wire(id+'-a','power',id),...wire(id+'-b','power',id,'B','B')])},
  ]})
  const run=await call('simulate',{revision:built.revision,partIds})
  console.info('Curtain up',run.outcomes.map((o:{action:string;timeSeconds:number})=>[o.action,o.timeSeconds]))
  expect(run.outcomes.map((o:{action:string})=>o.action)).toEqual([
    'Curtains opening','Stage turning','Message revealed','Spotlight on','Mirrors spinning',
  ])
  return {call,run,revision:built.revision}
}

test('WebMCP · run a five-cue miniature theatre with a custom sign',async({page})=>{
  const {call,run}=await makeStage(page)
  const takeId=run.takeId,eventId=run.outcomes[2].eventId
  await call('control_playback',{takeId,action:'seek',eventId})
  const partIds=['word','velvet','round','mirrors','spot']
  await call('present',{partIds,focus:true,highlight:false,angle:'front'})
  const view=await call('inspect_film',{takeId,frame:'workshop',partIds})
  expect(view.camera).toBe('Free')
  expect(view.framing.every((p:{boundsInside:boolean})=>p.boundsInside)).toBe(true)
  expect(view.framing[0]).toHaveProperty('fixedObstaclesOnCenterRay')
  expect(view.timeSeconds).toBeCloseTo(run.outcomes[2].timeSeconds,5)
  if(process.env.RG_GUIDE_SHOTS)await page.screenshot({path:'output/webmcp/stage.png'})
  await call('control_playback',{takeId,action:'replay',fromSeconds:.5,toSeconds:1.1,speed:.5})
  await expect.poll(async()=>(await call('get_context')).playback).toMatchObject({seconds:1.1,playing:false})
  await call('control_playback',{takeId,action:'restore'})
  const {revision}=await call('inspect_machine')
  await call('propose_machine',{revision})
  await click(page,'Review changes')
  await expect(page.getByRole('dialog')).toContainText('ENCORE!')
  await expect(page.getByRole('dialog')).toContainText('power terminal A')
})
