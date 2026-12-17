import type { Machine, Take, V3 } from '../model'
import { diagnostics } from '../diagnostics'
import { rampPath } from '../physics/layout'
import { localPoint } from '../props/rig'
import { diff, dot, railSections } from '../props/skin'
import { isRail } from '../props/turns-layout'
import { wet } from '../props/water-layout'
import { choice, list, number, object, partId, string, type Decoded } from './inputs'
import { compareDraft } from './assembly'
import { actor, pitch } from './events'
import { rounded, track } from './motion'
import { balance, waterMeter } from './readings'
import { find } from './parts'

const time=number(0,60.1)
const count=number(0,100000,true)
const goal=object({type:choice(['event','order','notes','water','route','impacts','changes'])},{
  partId,partIds:list(partId,16,false,2),minCount:count,maxCount:count,fromSeconds:time,toSeconds:time,
  noteIndices:list(number(0,6,true)),pitchesHz:list(number(1,20000)),toleranceHz:number(0,200),
  metric:choice(['outlet','overflow','drained','absorbed','spilled']),minMl:number(0,1e9),maxMl:number(0,1e9),
  trackId:partId,bodyId:string(100,'Moving body for a route goal.'),toleranceMm:number(.01,6000),
})
export type Goal=Decoded<typeof goal>
export type GoalSet={goals:Goal[];base:Machine;revision:string;goalId:string}

const help:Record<Goal['type'],string>={
  event:'partId, optional minCount/maxCount and first event window fromSeconds/toSeconds',
  order:'partIds in strictly increasing event order, optional fromSeconds/toSeconds',
  notes:'partId and noteIndices or pitchesHz (optional toleranceHz), first notes in fromSeconds/toSeconds',
  water:'metric outlet/overflow with partId, or whole-take spilled/drained/absorbed. Specify minMl or maxMl',
  route:'partId, trackId, toleranceMm and toSeconds, optional bodyId/fromSeconds. Sampled centre distance',
  impacts:'optional partId and maxCount, minimize recorded impacts',
  changes:'optional maxCount, minimize changed parts since definition',
}
Object.assign(goal.schema,{description:Object.entries(help).map(([k,v])=>k+' — '+v).join('. ')})
export const goalList=list(goal,8)

export function checkGoals(doc:Machine,goals:Goal[],hasBaseline=true) {
  goals.forEach((g,i)=>{
    const error=(message:string)=>{throw new Error('Goal '+(i+1)+' ('+g.type+'). '+message+' Use '+help[g.type]+'.')}
    const fields=(keys:string[])=>{
      const extra=Object.keys(g).filter(k=>k!=='type'&&!keys.includes(k))
      if(extra.length)error('Remove '+extra.join(', ')+'.')
    }
    const window=['fromSeconds','toSeconds']
    for(const id of [g.partId,g.trackId,...g.partIds??[]])if(id)find(doc,id)
    if((g.fromSeconds??0)>(g.toSeconds??doc.duration)||(g.toSeconds??0)>doc.duration+.001)
      error('Use an increasing window within the '+doc.duration+' s run.')
    if(g.maxCount!==undefined&&(g.minCount??0)>g.maxCount)error('minCount exceeds maxCount.')
    switch(g.type){
      case 'event':
        fields(['partId','minCount','maxCount',...window])
        if(!g.partId||g.maxCount===0&&window.some(k=>Object.hasOwn(g,k)))error('Specify an actor. A zero count needs no time window.')
        break
      case 'order':
        fields(['partIds',...window])
        if(!g.partIds)error('Specify the actors.')
        break
      case 'notes':
        fields(['partId','noteIndices','pitchesHz','toleranceHz',...window])
        if(!g.partId||!!g.noteIndices===!!g.pitchesHz||g.toleranceHz!==undefined&&!g.pitchesHz)error('Choose one note representation.')
        break
      case 'water': {
        fields(['partId','metric','minMl','maxMl'])
        const local=g.metric==='outlet'||g.metric==='overflow'
        if(!g.metric||local!==!!g.partId||g.partId&&!wet(find(doc,g.partId)))error('Select a water channel.')
        if(g.minMl===undefined&&g.maxMl===undefined||(g.minMl??0)>(g.maxMl??Infinity))error('Specify valid millilitre bounds.')
        break
      }
      case 'route': {
        fields(['partId','bodyId','trackId','toleranceMm',...window])
        const p=g.trackId&&find(doc,g.trackId)
        if(!p||!(p.kind==='ramp'||isRail(p))||!g.partId||!g.toleranceMm||!g.toSeconds||g.toSeconds<=(g.fromSeconds??0))
          error('Choose a ramp or rail and a positive time interval.')
        break
      }
      case 'impacts':fields(['maxCount','partId']);break
      case 'changes':
        fields(['maxCount'])
        if(!hasBaseline)error('Establish the baseline with rg_define_goals in a temporary draft first.')
    }
  })
}

function route(take:Take,g:Goal) {
  const p=find(take.machine,g.trackId!)
  const points=(p.kind==='ramp'?rampPath(p):railSections(p).map(s=>s.point)).map(v=>localPoint(p,v))
  const segments=points.slice(1).map((b,i)=>{
    const a=points[i],v=diff(b,a)
    return {a,v,n:dot(v,v)}
  })
  const path=track(take,g.partId!,g.bodyId)
  const start=g.fromSeconds??0,end=g.toSeconds!
  if(end>take.duration)throw new Error('The recording ends before this route interval.')
  let far=0,worst=start
  function visit(t:number,pos:V3){
    let best=Infinity
    for(const {a,v,n} of segments) {
      const x=pos[0]-a[0],y=pos[1]-a[1],z=pos[2]-a[2]
      const f=n?Math.min(1,Math.max(0,(x*v[0]+y*v[1]+z*v[2])/n)):0
      best=Math.min(best,(x-f*v[0])**2+(y-f*v[1])**2+(z-f*v[2])**2)
    }
    if(best>far){far=best;worst=t}
  }
  visit(start,path.at(start).pos)
  for(let i=Math.floor(start*path.fps)+1;i<path.count&&i/path.fps<end;i++)visit(i/path.fps,path.frame(i).pos)
  visit(end,path.at(end).pos)
  return {maxCentreDistanceMm:rounded(1000*Math.sqrt(far)),worstSeconds:worst,sampleHz:path.fps}
}

export type GoalResult={
  type:Goal['type'];met:boolean;score:number;summary:string;measurements:object;objective?:boolean
}
export type Evaluation=ReturnType<typeof evaluate>

function result(g:Goal,loss:number,summary:string,measurements:object,objective=false):GoalResult {
  return {type:g.type,met:loss===0||objective,score:rounded(1/(1+loss)),summary,measurements,...(objective&&{objective:true})}
}
const distance=(n:number,lo=0,hi=Infinity)=>Math.max(0,lo-n,n-hi)
const seconds=(v:number)=>+v.toFixed(5)+' s'

/** Score observed outcomes on the actual run. Test perturbations are not design edits. */
export function evaluate(take:Take,goals:Goal[],base?:Machine,design:Machine=take.machine) {
  const {events}=diagnostics(take)
  const parts=new Map(take.machine.parts.map(p=>[p.id,p]))
  function assess(g:Goal):GoalResult {
    const start=g.fromSeconds??0,end=g.toSeconds??take.duration+.001
    const inWindow=(t:number)=>t>=start&&t<=end
    switch(g.type){
      case 'event': {
        const hits=events.filter(h=>actor(h,parts)===g.partId)
        const first=hits[0]?.t
        const range=distance(hits.length,g.minCount??(g.maxCount===0?0:1),g.maxCount)
        const timing=first===undefined?(g.fromSeconds!==undefined||g.toSeconds!==undefined?1:0):distance(first,start,end)
        const loss=range+timing*10
        return result(g,loss,g.partId+' · '+hits.length+' outcomes'+(first===undefined?'':' · first '+seconds(first)),
          {partId:g.partId,count:hits.length,firstSeconds:first??null,windowMissSeconds:first===undefined?null:rounded(timing)})
      }
      case 'order': {
        const sequence=g.partIds!,times:number[]=[]
        for(const h of events){
          if(times.length===sequence.length)break
          if(inWindow(h.t)&&h.t>(times.at(-1)??-1)&&actor(h,parts)===sequence[times.length])times.push(h.t)
        }
        return result(g,sequence.length-times.length,sequence.join(' → ')+' · '+times.length+'/'+sequence.length+' in order',
          {matchedSeconds:times,nextMissing:sequence[times.length]??null})
      }
      case 'notes': {
        const p=parts.get(g.partId!)!
        const desired=g.noteIndices??g.pitchesHz!
        const actual:number[]=[]
        for(const h of events) {
          if(!inWindow(h.t)||actor(h,parts)!==p.id)continue
          const v=g.noteIndices?h.note:pitch(h,p)
          if(v!==undefined)actual.push(rounded(v))
          if(actual.length===desired.length)break
        }
        const tolerance=g.noteIndices?0:g.toleranceHz??1
        const matches=desired.filter((v,i)=>Math.abs(v-actual[i])<=tolerance).length
        return result(g,desired.length-matches,p.id+' · '+matches+'/'+desired.length+' notes matched',
          {unit:g.noteIndices?'index':'Hz',actual,matches,tolerance})
      }
      case 'water': {
        const metric=g.metric!
        const meter=g.partId&&waterMeter(take,parts.get(g.partId)!,take.duration)
        const amount=metric==='outlet'||metric==='overflow'?
          !meter?undefined:metric==='outlet'?meter.estimatedOutMl:meter.estimatedOverflowMl:balance(take)?.[metric]
        if(amount===undefined)throw new Error('No recorded water data for '+(g.partId??'this machine')+'.')
        const miss=distance(amount,g.minMl,g.maxMl)
        return result(g,miss/Math.max(1,g.minMl??g.maxMl!),
          (g.partId?g.partId+' · estimated ':'')+metric+' '+(+amount.toFixed(2))+' mL',{metric,amountMl:amount,missMl:rounded(miss),
            ...(meter&&{integratedThroughSeconds:meter.integratedThroughSeconds,rateQuantizationMlPerSecond:1})})
      }
      case 'route': {
        const measure=route(take,g)
        return result(g,Math.max(0,measure.maxCentreDistanceMm/g.toleranceMm!-1),
          g.partId+' · up to '+measure.maxCentreDistanceMm+' mm from '+g.trackId+' centreline',
          {...measure,basis:'Sampled distance only. Cannot establish continuous contact or forward motion.'})
      }
      case 'impacts':
      case 'changes': {
        const n=g.type==='changes'?compareDraft(base!,design).total:events.filter(h=>h.type==='impact'&&
          (!g.partId||h.a===g.partId||h.b===g.partId)).length
        return result(g,Math.max(0,n-(g.maxCount??0)),n+(g.type==='changes'?' changed parts':' recorded impacts'),
          {count:n},g.maxCount===undefined)
      }
    }
  }
  const results=goals.map((g,i)=>{
    try{
      checkGoals(take.machine,[g],!!base)
      return assess(g)
    }catch(error){
      return {type:g.type,score:0,met:false,summary:'Cannot measure goal '+(i+1)+'. '+(error as Error).message,measurements:{}}
    }
  })
  const failed=results.flatMap((r,i)=>r.met?[]:[i+1])
  return {met:failed.length===0,failed,score:rounded(results.reduce((sum,r)=>sum+r.score,0)/results.length),results}
}

export function goalLabel(g:Goal) {
  const within=g.toSeconds!==undefined||g.fromSeconds!==undefined?
    ' · '+(g.fromSeconds??0)+'–'+(g.toSeconds??'end')+' s':''
  switch(g.type){
    case 'event':return g.partId+' · '+(g.minCount??(g.maxCount===0?0:1))+(g.maxCount===undefined?'+':'–'+g.maxCount)+' outcomes'+within
    case 'order':return 'Ordered actions'+within
    case 'notes':return (g.noteIndices?'Note indices ':'Pitches in Hz ')+(g.noteIndices??g.pitchesHz!).join(', ')+within
    case 'water':return g.metric+' · '+(g.minMl??0)+(g.maxMl===undefined?'+':'–'+g.maxMl)+' mL'
    case 'route':return 'Stay within '+g.toleranceMm+' mm of '+g.trackId+within
    case 'impacts':
    case 'changes':return (g.maxCount===undefined?'Minimize ':'At most '+g.maxCount+' ')+(g.type==='changes'?'changed parts':'impacts'+(g.partId?' on '+g.partId:''))
  }
}
