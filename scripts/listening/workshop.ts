// This entry point runs only in the developer fixture builder. Studio itself
// never imports Rapier, launches a browser or solves a scene.
import type { Machine, Take } from '../../src/model'
import { scenes } from '../../src/collection'
import { machine, part, onTrack, platform } from '../../src/collection/tools'
import { connection, placementProblem } from '../../src/documents/placement'
import { springTop } from '../../src/props/wire-layout'
import { simulate } from '../../src/physics/simulate'
import { machineFrom, checkedTake, takeFile, openFile } from '../../src/documents/format'
import { readMovie } from '../../src/documents/movie'
import { filmPlan } from '../../src/cinema/filmPlan'
import { renderAudio } from '../../src/cinema/sound'
import { checkMix, pcm16 } from '../../src/documents/wav'

function rows(n:number) {
  const count=n===1?6:18
  const lines=Array.from({length:n},(_,i)=>{
    const z=(i-(n-1)/2)*.10
    const ramp=part('ramp','track'+i,[-.382,0,z],{profile:'straight',bend:0,height:.105,length:.344})
    const start=onTrack(ramp,'ball'+i,.039,.081,.055+.084*i)
    const row=part('domino','row'+i,[-.182,0,z],{
      count,material:(['ivory','maple','walnut','red'] as const)[i],
    })
    return [ramp,start,row]
  })
  return machine(n===1?'One row':'Four rows',lines.flat(),n===1?3:4)
}
function testbed(id:string):Machine {
  switch (id) {
    case 'drops':return machine('Three landing pads',(['maple','brass','rubber'] as const).flatMap((material,i)=>{
      const x=(i-1)*.34
      return [platform('pad'+i,[x,0,0],.255,.049,.18,material),
        part('marble','ball'+i,[x,[.104,.587,1.796][i],0],{material:i===1?'steel':'glass',bounce:.14})]
    }),2.5,'room')
    case 'glass':case 'steel':{
      const track=part('ramp','track',[0,0,0],{
        length:1.75,width:.071,bend:0,height:.107,material:id==='glass'?'maple':'walnut',
      })
      const ball=onTrack(track,'ball',.036,id==='glass'?.06:.104,.045)
      ball.material=id
      const stop=platform('stop',[.933,0,0],.062,.081,.168,track.material)
      return machine(id==='glass'?'Glass on maple':'Steel on walnut',[track,ball,stop],5,'room')
    }
    case 'domino':return rows(1)
    case 'cascade':return rows(4)
    case 'funnel':{
      // The everyday drop connection falls almost straight through. An
      // offset lane imparts enough angular momentum for four full orbits.
      const cone=part('funnel','cone',[0,.311,0],{material:'brass',length:.36,height:.09,width:.127})
      const lane=part('ramp','entry',[-.056-.235,.311+.09+.006,.07],{
        profile:'straight',height:.07,length:.47,width:.061,bend:0,
      })
      const parts=[cone,lane,onTrack(lane,'ball',.035,.045,.075)]
      const problem=placementProblem(parts,undefined,'room')
      if(problem) throw Error(problem)
      return machine('Through the funnel',parts,5.6,'room')
    }
    case 'striker':{
      const arm=part('pendulum','arm',[-.05,0,0],{angle:-.73,material:'maple',mass:.026})
      const bell=part('bell','bell',[0,0,0])
      return machine('A pendulum and a bell',[arm,connection(bell,arm)!.part],5)
    }
    case 'spring':{
      const s=part('spring','spring',[0,0,0],{tune:{preload:19}})
      return machine('A spring under load',[s,part('weight','weight',[0,springTop(s)+s.height*.049,0],{mass:.034})],3)
    }
    default:{
      const scene=scenes.find(s=>s.slug===id)
      if(!scene) throw Error('Unknown fixture '+id)
      return scene.build()
    }
  }
}

function inspect(take:Take) {
  const {machine,keys,hits,duration,hz,fps}=take
  const kinds=[...new Set(machine.parts.map(p=>p.kind))]
  const events=Object.fromEntries(['impact','roll','signal','chime','bell'].map(type=>[type,hits.filter(h=>h.type===type).length]))
  const signals=[...new Set(hits.filter(h=>h.type==='signal').map(h=>machine.parts.find(p=>p.id===h.a)!.kind))]
  const water=take.water?.levels.filter(({rows})=>rows.some((v,i)=>i%3===1&&v>0)).map(w=>w.id)??[]
  const powered=take.circuit?.filter(({rows})=>rows.some((v,i)=>i%4===1&&v!==0)).map(c=>c.id)??[]
  return {space:machine.space,parts:machine.parts.length,keys:keys.length,kinds,duration,hz,fps,events,signals,water,powered}
}

function base64(bytes:Uint8Array) {
  let str=''
  for(let i=0;i<bytes.length;i+=0x4000) str+=String.fromCharCode(...bytes.slice(i,i+0x4000))
  return btoa(str)
}
async function capture({id,input,movie}:{id:string,input?:string,movie:boolean}) {
  const bytes=Uint8Array.from(atob(input??''),c=>c.charCodeAt(0))
  if (movie) {
    const {take,shots,choices,mix}=await readMovie(bytes)
    if(!mix) throw Error('Missing embedded audio')
    return {wav:base64(mix),source:null,meta:{...inspect(take),shots:shots.length,speed:choices.speed}}
  }
  const doc=input?await openFile(new Blob([bytes])):testbed(id)
  const recorded='samples' in doc
  let take:Take
  if (recorded) take=doc
  else {
    const solve=await simulate(machineFrom(doc),240,false)
    // Omit machine-dependent benchmark time in newly built lab fixtures.
    take=checkedTake({...solve,computeMs:0},solve.samples)
  }
  const source=recorded?bytes:new Uint8Array(await (await takeFile(take)).arrayBuffer())
  const reopened=await openFile(new Blob([source]))
  if(!('samples' in reopened)) throw Error('A recording was required')
  const plan=filmPlan(reopened,{camera:'Director',speed:1,scenery:true,muted:false})
  const wav=pcm16(await renderAudio(reopened,plan.view,plan.speed))
  checkMix(wav,reopened.duration,plan.speed)
  return {source:recorded?null:base64(source),wav:base64(wav),meta:{...inspect(reopened),shots:plan.shots.length,speed:plan.speed}}
}

Object.assign(window,{capture})
