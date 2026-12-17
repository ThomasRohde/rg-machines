import type {Part,Take,V3} from '../model.ts'
import {clapperStock,curtainStock,deckAngle,flapHeight,fold,gather,hem,pleatSteps,shoeWidth,showY,station} from '../props/curtain-layout.ts'
import {mountedEye} from '../props/cables.ts'
import {backRadius} from '../props/toy-layout.ts'
import {isBall,localPoint} from '../props/rig.ts'
import {between,diff,pointAt} from '../props/skin.ts'
import type {Beat,Focus} from './timeline.ts'

/** Choose a view near the centre of the proscenium that separates a
 * duet. A crossing mid-turn matters less than losing one performer
 * behind the other at a cut or when the turntable comes to rest. */
export function stageAngle(points:Focus[],id:string,front:number,offset:number){
  const pair=points.filter(f=>f.contact&&f.subject!==id)
  const nominal=front+offset
  if(!pair.length||pair.length%2)return nominal
  let best=Infinity,angle=nominal
  for(let n=-10;n<=10;n++){
    const yaw=front+n*.039,c=Math.cos(yaw),s=Math.sin(yaw)
    let cost=.084*pair.length*(yaw-nominal)**2
    for(let i=0;i<pair.length;i+=2){
      const a=pair[i],b=pair[i+1]
      if(a.t!==b.t||pair[i+2]?.t===a.t)return nominal
      const [x,,z]=diff(a.p,b.p)
      const width=(a.radius+b.radius)*.71
      const loss=Math.max(0,1-Math.abs(x*c-z*s)/width)
      const edge=Math.min(a.t-pair[0].t,pair.at(-1)!.t-a.t)
      cost+=loss**2*(1+4*Math.max(0,1-edge/.25))
    }
    if(cost<best){best=cost;angle=yaw}
  }
  return angle
}

/** A lone marble and a curtain can meet from either direction. A
 * wide shot of an electrical opening can hide the ball entirely.
 * Follow the recording, including a rebound or a roll under the hem. */
function passage(take:Take,screen:Part,cast:Part[]){
  const balls=cast.filter(isBall)
  if(balls.length!==1||cast.some(p=>p!==balls[0]&&p.kind!=='ramp'))return
  const ball=balls[0],key=take.keys.indexOf(ball.id+':0')
  if(key<0)return
  const {fps,keys,duration,samples}=take,points:Focus[]=[]
  const s=Math.sin(screen.yaw),c=Math.cos(screen.yaw)
  const count=Math.ceil(duration*Math.min(fps,120))
  let closest=Infinity,side=1,thumbnail=0
  for(let i=0;i<=count;i++){
    const t=i/count*duration,j=7*(Math.round(t*fps)*keys.length+key)
    const p:V3=[samples[j],samples[j+1],samples[j+2]]
    points.push({p,t,subject:ball.id,radius:ball.length*.535})
    const [x,y,z]=diff(p,screen.pos)
    const along=c*x-s*z,depth=Math.abs(x*s+z*c)
    if(depth<closest&&Math.abs(along)<.5*screen.length&&y<screen.height){
      side=along<0?1:-1
      closest=depth
      thumbnail=t
    }
  }
  if(closest>ball.length+.02)return
  // Evaluate the opening from the recorded leading bars. A shot
  // through the plane of the velvet is safe only between them or
  // underneath the lower scallop. This also handles a stopped motor.
  const bars=[0,1].map(i=>keys.indexOf(screen.id+':'+i))
  if(bars.some(i=>i<0))return
  const depth=([x,,z]:V3)=>s*(x-screen.pos[0])+c*(z-screen.pos[2])
  const along=([x,,z]:V3)=>c*(x-screen.pos[0])-s*(z-screen.pos[2])
  // A low shot can run along a fold without crossing the centre
  // plane at all. Intersect the actual pleat segments in plan, then
  // compare the ray height with the hem at the point of crossing.
  const stock=curtainStock(screen),n=stock.pleats*pleatSteps
  const waves=Array.from({length:pleatSteps+1},(_,i)=>{
    const phase=i/pleatSteps*2*Math.PI
    return {z:Math.sin(phase),h:hem(phase)}
  })
  const widths=new Map<number,ReturnType<typeof gather>>()
  function occludes(t:number,p:V3,eye:V3){
    const z=depth(p),b=depth(eye)
    if(z*b>0&&Math.min(Math.abs(z),Math.abs(b))>.011)return false
    const x=along(p),dx=along(eye)-x,dz=b-z
    const y=p[1]-screen.pos[1],dy=eye[1]-p[1]
    if(Math.max(y,y+dy)<hem(Math.PI))return false
    for(const [i,key] of bars.entries()){
      const side=i?1:-1,j=7*(Math.round(t*fps)*keys.length+key)
      const bar=along([samples[j],samples[j+1],samples[j+2]])
      const travel=side*bar-.041*screen.length
      let fold=widths.get(travel)
      if(!fold)widths.set(travel,fold=gather(stock,travel))
      const pitch=side*fold.span/n,base=bar-side*stock.seam
      const start=(x-base)/pitch,end=(x+dx-base)/pitch
      const hi=Math.min(n,Math.ceil(Math.max(start,end)))
      for(let k=Math.max(0,Math.floor(Math.min(start,end)));k<hi;k++){
        const a=waves[k%pleatSteps],b=waves[k%pleatSteps+1]
        const span=(b.z-a.z)*fold.depth
        const det=dx*span-dz*pitch
        if(Math.abs(det)<1e-14)continue
        const u=base+pitch*k-x,v=a.z*fold.depth-z
        const r=(u*span-v*pitch)/det
        if(r<=0||r>=1)continue
        const s=(u*dz-v*dx)/det
        if(s<0||s>1)continue
        const height=y+r*dy
        if(height>=a.h+s*(b.h-a.h)&&height<screen.height-.034)return true
      }
    }
    return false
  }
  const threshold={screen,side,occludes}
  const shot:Beat={t:0,end:duration,kind:'marble',label:screen.name,points,reframe:true,thumbnail,threshold}
  // A floor-level shot can see through the narrow gap. Above a
  // ramp it would run into the cheeks. Cut on the descent instead
  // of trying to squeeze an abrupt crane move into the last 5 cm.
  if(ball.length<.029){
    const i=points.findIndex(f=>Math.abs(depth(f.p))<.055&&f.p[1]-screen.pos[1]<.058)
    const t=points[i]?.t
    if(t>.36&&t<duration-.28){
      return [
        {...shot,points:points.slice(0,i+1),end:t,thumbnail:t*.71,label:ball.name},
        {...shot,t,points:points.slice(i),thumbnail:Math.max(t,thumbnail),
          threshold:{...threshold,under:Math.sign(depth(points[i].p))||1}},
      ]
    }
  }
  return [shot]
}

/** In a stage show the main action can start before the first note.
 * Watch the actual opening and then the performers, cutting away for
 * one musical phrase only if there is time to see the last turn. */
export function showcase(take:Take):Beat[]|undefined{
  const {machine:{parts},keys,fps,duration,samples}=take
  const screen=parts.find(p=>p.kind==='curtains'),stage=parts.find(p=>p.kind==='stage')
  if(!screen&&!stage)return
  const score=parts.find(p=>p.kind==='musicbox')
  const cast=parts.filter(p=>p!==stage&&p!==screen&&p!==score&&!['support','lead','battery'].includes(p.kind))
  if(!stage&&screen&&!score){
    const roll=passage(take,screen,cast)
    if(roll)return roll
  }
  const at=(key:number,t:number,v:V3=[0,0,0])=>{
    const i=7*(Math.round(t*fps)*keys.length+key)
    return pointAt([samples[i],samples[i+1],samples[i+2]],
      [samples[i+3],samples[i+4],samples[i+5],samples[i+6]],v)
  }
  // A cord wound over the rim has two moving ends. Frame both,
  // even when a short pull tips the weight under the platter.
  const line=cast.find(p=>p.kind==='cord')
  const weight=cast.find(p=>p.kind==='weight')
  if(stage&&line&&weight&&cast.length===2&&!screen&&!score){
    const mount=line.ends?.find(e=>e?.part===stage.id&&e.body==='0')
    const spindle=keys.indexOf(stage.id+':0'),load=keys.indexOf(weight.id+':0')
    if(!mount||!line.ends?.some(e=>e?.part===weight.id)||spindle<0||load<0)return
    const points:Focus[]=[]
    const eye=mountedEye(stage,mount),radius=.54*Math.hypot(weight.length,weight.height)
    const n=Math.ceil(duration*Math.min(fps,60))
    for(let i=0;i<=n;i++){
      const t=i/n*duration,p=at(load,t),tip=at(spindle,t,eye)
      const aim=between(at(spindle,t),p,.375)
      const slack=Math.max(0,line.length-Math.hypot(...diff(p,tip)))
      points.push({p:aim,t,subject:stage.id,radius:stage.length*.166},
        {p,t,subject:weight.id,radius,contact:true},
        {p:tip,t,subject:stage.id,radius:.008,contact:true},
        {p:between(stage.pos,p,.632),t,subject:stage.id,radius:.31*slack,contact:true})
      if(!i)for(let j=0;j<8;j++){
        const a=j*Math.PI*.25,r=stage.length*.5
        const rim=localPoint(stage,[r*Math.sin(a),stage.height,r*Math.cos(a)])
        points.push({p:rim,t,subject:stage.id,radius:.004,contact:true})
      }
    }
    const shot:Beat={t:0,end:duration,kind:'stage',label:stage.name,points,reframe:true,thumbnail:duration*.67}
    // A weight starting on the deck may be flung well beyond the
    // rim. Keep the fall in close view before widening for the swing.
    const level=stage.pos[1]+stage.height
    const release=points[1].p[1]>level&&points.find(f=>f.subject===weight.id&&f.p[1]<level&&
      Math.hypot(f.p[0]-stage.pos[0],f.p[2]-stage.pos[2])>stage.length*.5)
    if(release){
      const cut=release.t+.1
      if(cut>.35&&cut<duration-.4){
        const [x,,z]=diff(release.p,stage.pos)
        const departure={stage,yaw:Math.atan2(x,z)+.44}
        return [
          {...shot,points:points.filter(f=>f.t<=cut),end:cut,thumbnail:release.t,departure},
          {...shot,points:points.filter(f=>f.t>=cut-1/60),t:cut,thumbnail:cut+(duration-cut)*.52,
            departure,label:weight.name},
        ]
      }
    }
    return [shot]
  }
  if(cast.some(p=>!['penguin','horse','weight','eraser','magnet','ice','domino','marble','top'].includes(p.kind)))return
  const actors=cast.flatMap(p=>keys.filter(k=>k.startsWith(p.id+':')).map(k=>({p,key:keys.indexOf(k)})))
  if(actors.some(({key})=>{
    if(!stage)return true
    const [x,y,z]=diff(at(key,0),stage.pos)
    return Math.hypot(x,z)>stage.length*.5||y<stage.height-.001
  }))return
  const cuts:Beat[]=[]
  let t=0
  function cut(part:Part,end:number,points:Focus[],label=part.name){
    cuts.push({t,end,kind:part.kind,label,points,reframe:true,thumbnail:t+.68*(end-t)})
    t=end
  }
  if(screen){
    // Use the two bar tracks. A reversed circuit, stalled tie or
    // incomplete stroke must not cut through a closed curtain.
    const left=keys.indexOf(screen.id+':0'),right=keys.indexOf(screen.id+':1')
    if(left<0||right<0)return
    let clear=duration
    for(let i=0;i<duration*fps;i++){
      const gap=Math.hypot(...diff(at(left,i/fps),at(right,i/fps)))-.082*screen.length
      if(gap>fold(screen)*1.69){clear=Math.max(.56,i/fps+.087);break}
    }
    const finish=!stage||clear+.51>=duration?duration:clear
    const radius=Math.max(.435*screen.height+.026,.27*screen.length)
    const p=localPoint(screen,[0,screen.height*.523,0])
    cut(screen,finish,[t,finish].map(t=>({subject:screen.id,p,t,radius})))
    cuts.at(-1)!.span=Math.max(screen.length,2*station(screen)+shoeWidth(screen))+.014
  }
  if(!stage||t===duration)return cuts
  const floor=localPoint(stage,[0,stage.height,0])
  const turn=(end:number,wide=false)=>{
    const points:Focus[]=[]
    const n=Math.max(1,Math.ceil((end-t)*Math.min(fps,60)))
    for(let i=0;i<=n;i++){
      const time=t+i*(end-t)/n
      const fit=(part:Part,p:V3,radius:number,contact=true)=>
        points.push({p,radius,t:time,subject:part.id,contact})
      const subjects=actors.map(({p,key})=>{
        const bird=p.kind==='penguin',pony=p.kind==='horse'
        const centre=at(key,time,[0,bird?.23*p.length:pony?.364*p.length-backRadius(p):p.kind==='top'?.45*p.height:0,0])
        const size=bird?.745*p.length:pony?.655*p.length:p.kind==='ice'?.79*p.length:p.kind==='marble'?.51*p.length:
          Math.max(p.length,p.height,p.width)*.62
        fit(p,centre,size)
        return centre
      })
      const centre=subjects.reduce((q,v,k)=>between(q,v,1/(k+1)),floor)
      fit(stage,between(floor,centre,wide?.51:.776),stage.length*(wide?.262:subjects.length?.15:.31),false)
      if(!actors.length||wide){
        for(let l=0;l<8;l++){
          const a=Math.PI*l*.25,r=stage.length*.5
          fit(stage,localPoint(stage,[r*Math.sin(a),stage.height,r*Math.cos(a)]),.002)
        }
        fit(stage,stage.pos,.005)
      }
    }
    cut(stage,end,points,wide?'Curtain call':stage.name)
  }
  if(score){
    const notes=take.hits.filter(h=>h.a===score.id&&h.type==='signal')
    const start=notes.find(h=>h.t>t+1.17)?.t
    const end=start&&notes.find(h=>h.t>start+.62)?.t
    if(start&&end&&end<duration-.71){
      turn(start-.09)
      const p=localPoint(score,[0,score.height*.632,0]),radius=Math.max(score.length*.358,score.width*.448)
      cut(score,end,[t,end].map(t=>({t,p,radius,subject:score.id})),'The comb')
    }
  }
  turn(duration,cuts.some(c=>c.kind==='musicbox'))
  return cuts
}

/** A word can change at different speeds on seven independent axes.
 * Read it from the audience side, holding the whole bank through the
 * last arrival. On a slate keep both ends of the moving stick in view,
 * including a lift by a line after a closed start. */
export function titles(take:Take):Beat[]|undefined{
  const {machine:{parts},keys,fps,duration,samples,hits}=take
  const signs=parts.filter(p=>p.kind==='sign'),slates=parts.filter(p=>p.kind==='clapper')
  if(!signs.length&&!slates.length||signs.length>1||slates.length>1)return
  if(parts.some(p=>!['sign','clapper','pad','battery','lead','support','cord','pulley','drum',
    'tackle','weight','marble','eraser','pingpong','reed','magnet'].includes(p.kind)))return
  const [sign]=signs,[slate]=slates,boards:Beat[]=[]
  let cut=duration
  if(sign&&slate){
    const j=keys.indexOf(sign.id+':0')
    if(j<0||duration<.94)return
    let at=0
    const c=Math.cos(sign.yaw*.5),s=Math.sin(sign.yaw*.5)
    for(let i=7*j+3;i<samples.length;i+=7*keys.length)if(Math.abs(samples[i]*c-samples[i+2]*s)>.025){
      at=Math.floor(i/(7*keys.length))/fps
      break
    }
    const clap=hits.find(h=>h.a===slate.id&&h.type==='signal')?.t
    cut=Math.min(duration-.51,Math.max(.41,at-.099,(clap??0)+.125))
  }
  if(slate){
    const key=keys.indexOf(slate.id+':0')
    if(key<0)return
    const d=slate.length,h=slate.height,{span,lip}=clapperStock(slate)
    const points:Focus[]=[]
    const add=(p:V3,t=0,radius=.002,subject=slate.id,contact=true)=>
      points.push({p,t,subject,radius,contact})
    const aim=localPoint(slate,[0,.592*h,0])
    add(aim,0,.005,slate.id,false)
    for(const s of [-1,1])for(const y of [0,h])for(const z of [-1,1])
      add(localPoint(slate,[s*d*.5,y,z*(y?.012:slate.width*.5)]))
    const rig=parts.find(p=>p.ends?.some(e=>e?.part===slate.id)&&
      ['pulley','drum','cord','tackle'].includes(p.kind))
    if(rig){
      if(rig.kind!=='cord')add(localPoint(rig,[0,rig.height,0]),0,rig.width*.56,rig.id)
      for(const eye of rig.ends!){
        const anchor=eye&&parts.find(p=>p.id===eye.part)
        if(anchor&&anchor!==slate&&eye!.body==='base')add(localPoint(anchor,eye!.local),0,.017,anchor.id)
      }
    }
    const load=parts.find(p=>isBall(p)||p.kind==='eraser'||p.kind==='weight'||p.kind==='magnet')
    const body=load?keys.indexOf(load.id+':0'):-1
    const n=Math.max(1,Math.ceil(cut*Math.min(120,fps)))
    const rest=points.slice()
    let widest=0,thumbnail=0,arrival=0
    for(let i=0;i<=n;i++){
      const t=cut*i/n,start=Math.round(t*fps)*keys.length*7
      const j=start+key*7
      const angle=deckAngle(samples[j+3],samples[j+4],samples[j+5],samples[j+6],slate.yaw)
      const u=Math.cos(angle),v=Math.sin(angle)
      if(angle>widest){widest=angle;thumbnail=t}
      if(angle>.001)arrival=t+cut/n
      for(const y of [-lip,lip])add(localPoint(slate,[u*span-v*y-.46*d,h+v*span+u*y,0]),t,.011)
      if(load&&body>=0){
        const k=start+body*7
        const p:V3=[samples[k],samples[k+1],samples[k+2]]
        if(rig||Math.hypot(...diff(aim,p))<d+h)
          add(p,t,isBall(load)?load.length*.52:.53*Math.hypot(load.length,load.height),load.id)
      }
    }
    // On a lone slate, wait for the last rebound and ease in to read
    // the number. Preserve the whole frame for a cable or a blocked jaw.
    const destination=!rig&&!load&&widest>.19&&cut-arrival>1.17?
      rest.concat(points.slice(-2)):undefined
    add(aim,cut,.005,slate.id,false)
    boards.push({t:0,end:cut,kind:'clapper',label:slate.name,reframe:true,
      points,thumbnail,arrival,destination})
  }
  if(sign){
    const t=slate?cut:0,subject=sign.id
    const d=sign.length,h=showY(sign),r=flapHeight(sign)
    const aim=localPoint(sign,[0,h,0])
    const points:Focus[]=[{p:aim,t,subject,radius:.005}]
    for(const x of [-.5*d,.5*d])for(const y of [-1.092*r,1.092*r])
      for(const z of [-.0365,.005])points.push({
        p:localPoint(sign,[x,h+y,z]),t,radius:.002,subject,contact:true,
      })
    for(const x of [-.443*d,.443*d])points.push({
      p:localPoint(sign,[x,h,r]),t,radius:.003,subject,contact:true,
    })
    points.push({p:aim,t:duration,subject,radius:.005})
    const stop=hits.find(h=>h.a===subject&&h.type==='signal')?.t
    const thumbnail=stop?Math.min(duration,stop+.067):t+.87*(duration-t)
    boards.push({t,end:duration,kind:'sign',label:sign.name,reframe:true,points,thumbnail})
  }
  return boards
}
