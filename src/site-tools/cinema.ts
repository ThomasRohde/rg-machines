import type { Direction } from '../direction/types'
import type { Part, Take, V3, View } from '../model'
import type { CameraChoice, Workshop } from '../workshop'
import { aspect, speeds, type Choices } from '../cinema/filmPlan'
import { chapters, direct, directorTrack, thumbnailTimes } from '../cinema/director'
import { project } from '../cinema/framing'
import { blocked, obstacles, type Obstacle } from '../cinema/visibility'
import { playbackPoses } from '../documents/recording'
import { filmIssue } from '../documents/filmSupport'
import { establish } from '../viewport/views'
import { string, boolean, choice, number, object, list, partIds, takeId, tool, type Decoded } from './inputs'
import { bodyId, hasPoses, seconds } from './evidence'
import { position, staleTake } from './report'
import { find } from './parts'
import { rounded } from './motion'
import { corners, extent } from './framing'
import { canGuide, guideBusy } from './visual'

const camera=choice(['Director','Wide','Free'])
const inspect=object({takeId},{camera,frame:choice(['film','workshop']),timeSeconds:seconds,sampleSeconds:list(seconds,8,true),partIds,bodyId,
  offset:number(0,80000,true),checkEncoder:boolean})
const prepare=object({takeId,format:choice(['video','rgfilm'])},{camera,speed:number(.25,2),muted:boolean,directionId:string(100,'Accepted direction from rg_inspect_direction. Omit camera and speed for a directed film.')})
export interface PreparedExport {
  takeId:string
  format:'video'|'rgfilm'
  choices:Choices
  free?:View
  encoding?:string
  direction?:Direction
  studioRevision?:number
}

const isInside=({x,y,scale}:ReturnType<typeof project>)=>scale>0&&x>=0&&y>=0&&x<=1&&y<=1

/** Projection and fixed-geometry sight lines answer different questions. */
export function frameCheck(take:Take,p:Part,bodyId:string|undefined,time:number,view:View,ratio:number,boxes:Obstacle[]){
  const box=extent(p,take,time,bodyId)
  const center=box.min.clone().lerp(box.max,.5).toArray() as V3
  const projected=project(view,center,ratio)
  const fits=corners(box).every(v=>isInside(project(view,v,ratio)))
  const occluders=boxes.filter(o=>blocked([o],view.eye,center,p.id)).map(o=>o.id)
  return {partId:p.id,bodyId,centerMm:position(center),centerInside:isInside(projected),boundsInside:fits,
    centerFraction:projected.scale>0&&Number.isFinite(projected.x)&&Number.isFinite(projected.y)?
      [rounded(projected.x),rounded(projected.y)]:null,
    fixedObstaclesOnCenterRay:occluders.slice(0,8),truncated:occluders.length>8}
}

async function encoding(muted:boolean){
  try{
    const {codecs}=await import('../film')
    const {video,audio}=await codecs(!muted)
    return {available:true,format:(video==='avc'?'MP4':'WebM')+' · '+video+(muted?'':' + '+audio)}
  }catch(error){return {available:false,issue:(error as Error).message}}
}

function overview(s:Workshop,take:Take,a:Decoded<typeof inspect>){
  const ratio=a.frame==='workshop'?s.stage?.camera.aspect??aspect:aspect
  const mode=a.camera??(s.watching?s.camera:'Director')
  const t=a.timeSeconds??(s.watching?s.studio.time:0)
  if(t>take.duration)throw new Error('Choose a time from 0 to '+take.duration+' s.')
  if(a.bodyId&&a.partIds?.length!==1)throw new Error('Use one partId in partIds to frame a specific body.')
  if(mode==='Free'&&(!s.watching||s.camera!=='Free'))throw new Error('Show the take in Watch and set a Free camera with rg_present first.')
  const moving=mode==='Free'&&s.siteTools.presentation.following
  const viewAt=(at:number)=>mode==='Director'?direct(take,at,ratio):mode==='Wide'?establish(take.machine,ratio,true):
    moving?moving.view(at):s.stage!.view()
  const boxes=a.partIds?obstacles(take):[]
  const selected=a.partIds?.map(id=>find(take.machine,id))
  const frame=(at:number,view:View)=>selected?.map(p=>frameCheck(take,p,a.bodyId,at,view,ratio,boxes))
  const basis='Calculated projection from shape bounds. Screen fractions from the top left. The centre ray tests other fixed solids. Moving occluders, self-occlusion, scenery and pixels are not tested.'
  if(a.sampleSeconds){
    if(!selected||a.timeSeconds!==undefined||a.checkEncoder||selected.length*a.sampleSeconds.length>32)
      throw new Error('Use sampleSeconds with partIds only for framing, up to 32 part/time pairs. Omit timeSeconds and checkEncoder.')
    if(a.sampleSeconds.some(at=>at>take.duration))throw new Error('Choose times from 0 to '+take.duration+' s.')
    return {takeId:a.takeId,camera:mode,frame:a.frame??'film',aspect:ratio,basis,
      samples:a.sampleSeconds.map(timeSeconds=>({timeSeconds,framing:frame(timeSeconds,viewAt(timeSeconds))}))}
  }
  const view=viewAt(t)
  const shots=mode==='Director'?directorTrack(take,ratio):[{t:0,end:take.duration,label:mode,fov:view.fov}]
  const offset=a.offset??0
  const moments=chapters(take),times=thumbnailTimes(take)
  const issue=filmIssue(take)
  return {takeId:a.takeId,camera:mode,frame:a.frame??'film',aspect:ratio,timeSeconds:t,durationSeconds:take.duration,
    view:{eyeMm:position(view.eye),targetMm:position(view.target),fovDegrees:view.fov},
    shotCount:shots.length,shots:shots.slice(offset,offset+12).map((shot,i)=>({
      shotId:a.takeId+'/'+mode+'/'+(offset+i),label:shot.label,fromSeconds:shot.t,toSeconds:shot.end,fovDegrees:shot.fov})),
    momentCount:moments.length,moments:moments.slice(offset,offset+12).map((b,i)=>({
      label:b.label,fromSeconds:b.t,previewSeconds:times[offset+i]})),
    nextOffset:offset+12<Math.max(moments.length,shots.length)?offset+12:null,
    framing:frame(t,view),basis:'Director cuts are calculated from the recording. '+basis,
    export:{draft:!!s.siteTools.draft,watching:s.watching,requiresUserConfirmation:true,
      canPrepare:s.siteTools.level==='prepare'&&s.watching&&!s.siteTools.draft&&!moving&&canGuide(s),
      cameras:['Director','Wide','Free'],speeds,poseHz:playbackPoses(take).fps,
      browser:'1080p 60 fps. Use checkEncoder for the current sound setting.',
      rgRender:{supported:!issue,issue:issue||null,previewPosesOnly:!!take.keys.length&&!take.solverSamples&&take.fps<take.hz},
      note:moving?'Follow is for preview only. Choose Director or Wide for export, or freeze a Free view.':
        'Classic camera inspection uses take seconds. Use rg_inspect_direction for Studio camera and film seconds. Pass directionId to export an accepted edit.'}}
}

function request(s:Workshop,take:Take,a:Decoded<typeof prepare>,signal?:AbortSignal) {
  if(s.siteTools.draft)return {error:'DRAFT_ONLY',message:'Propose the tested draft. The user must accept it before preparing an export.'}
  if(!s.watching||s.take!==take)return {error:'NOT_WATCHING',message:'Open this take with rg_control_playback first.'}
  if(!canGuide(s)||s.studio.previewing)return guideBusy
  const direction=a.directionId?s.studio.directions.find(d=>d.id===a.directionId):undefined
  if(a.directionId&&!direction)return {error:'UNACCEPTED_DIRECTION',message:'Choose an accepted direction in this take.'}
  if(direction&&(a.camera||a.speed!==undefined))throw Error('Use the direction without camera or speed overrides.')
  const studioRevision=s.studio.revision
  const mode:CameraChoice=a.camera??'Director',speed=a.speed??1,muted=a.muted??s.muted
  if(!speeds.some(v=>v===speed))throw new Error('Available speeds are '+speeds.join(', ')+'.')
  if(mode==='Free'&&(s.camera!=='Free'||s.siteTools.presentation.following||!s.stage))
    throw new Error('Set a stationary Free camera with rg_present first, or choose Director or Wide.')
  const issue=a.format==='rgfilm'&&filmIssue(take)
  if(issue)return {error:'FILM_UNSUPPORTED',message:issue+' Prepare a browser video instead.'}
  const project=s.siteTools.projectId
  const ticket:PreparedExport={...(direction?{direction,studioRevision}:{}),takeId:a.takeId,format:a.format,choices:{camera:mode,speed,muted,scenery:s.scenery},
    ...(mode==='Free'&&{free:s.stage!.view()})}
  const show=(format?:string)=>{
    if(signal?.aborted||project!==s.siteTools.projectId||s.take!==take||a.takeId!==s.siteTools.recording()?.takeId||
      !s.watching||!canGuide(s)||s.busy||studioRevision!==s.studio.revision)return {error:'CANCELLED'}
    s.stop()
    s.siteTools.pendingExport={...ticket,encoding:format}
    s.panelTo('exportReview')
    return {takeId:a.takeId,format:a.format,encoding:format,choices:ticket.choices,awaitingUserConfirmation:true,
      durationSeconds:direction?.timing.duration??take.duration/speed,...(direction&&{directionId:direction.id}),downloadStarted:false,next:'The user can review or cancel in the workshop. No other tool can confirm.'}
  }
  if(a.format==='rgfilm')return show()
  return encoding(muted).then(result=>result.available?show(result.format):{error:'ENCODER_UNAVAILABLE',message:result.issue})
}

export function cinemaTools(s:Workshop) {
  return [
    tool('rg_inspect_film','Inspect shot boundaries, chapter moments and export readiness. Defaults to 16:9 film and current Watch camera or Director. Pick frame workshop for preview. For projection and a fixed-obstacle centre ray use partIds with timeSeconds or sampleSeconds (1–8 times, framing only). A bodyId needs exactly one part. Use checkEncoder for browser video readiness.',true,
      inspect,(a,signal)=>{
        const r=s.siteTools.recording()
        if(!r||a.takeId!==r.takeId||!hasPoses(r.take))return staleTake
        const plan=overview(s,r.take,a)
        if(!a.checkEncoder)return plan
        const id=s.siteTools.projectId
        return encoding(s.muted).then(browserEncoder=>signal?.aborted||id!==s.siteTools.projectId||
          a.takeId!==s.siteTools.recording()?.takeId?
          {error:'CANCELLED'}:{...plan,browserEncoder})
      }),
    tool('rg_prepare_export','Open a user confirmation for a full browser video or RG Render .rgfilm in Watch. Accepted design only. Pass directionId for an accepted Studio version. Otherwise defaults to classic Director. For a fixed speed choose a classic camera, Wide or stationary Free. No download starts without a user click.',false,
      prepare,(a,signal)=>{
        const r=s.siteTools.recording()
        if(!r||a.takeId!==r.takeId||!hasPoses(r.take))return staleTake
        return request(s,r.take,a,signal)
      }),
  ]
}
