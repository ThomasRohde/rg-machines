import * as T from 'three/webgpu'
import type { BodySpec,Part,Q4,V3 } from '../model.ts'
import { across,face,rotateX,sides,turn,yaw } from '../props/rig.ts'
import { cableRadius,cableway,fallOf,gantry,liftFloor,liftPitch,liftRope,towRing } from '../props/curtain-layout.ts'
import type { Build } from './craft.ts'
import { drive,movingLayer,strand } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

type Pair=[number,number]
const pi=Math.PI,tau=2*pi
const back:Q4=rotateX(-pi*.5)
const circle=(r:number,n:number):Pair[]=>Array.from({length:n},(_,i)=>
  [r*Math.cos(tau*i/n),r*Math.sin(tau*i/n)])

function rosette(p:Plate,r:number,y:number,colour:Surface){
  p.insert(Array.from({length:10},(_,i)=>{
    const a=pi*.2*i,d=r*(i%2?.451:1)
    return [-d*Math.sin(a),y+d*Math.cos(a)]
  }),colour)
}

/** A continuous turned groove with two pierced cheeks. The pitch
 * radius is measured at the centre of the cord or running wire.
 * The central journal belongs to the carriage, not the rim. */
function sheave(b:Build,r:number,wire:number,half:number,bore:number,large=false){
  const n=large?112:72,lip=r+(large?.002:.0017),foot=r-wire
  // The lightening bores must stay below the bottom of the groove,
  // including the smallest trolley running on the same 4 mm wire.
  const gap=wire*1.105,edge=half-gap,flat=Math.min(foot*.954,lip*.808),web=half*.66
  const hub=bore*1.95
  const end:Pair[]=[[foot,0],[foot,gap*.84],[foot+wire*.09,gap],
    [Math.max(foot+wire*.2,lip-edge*.215),gap],[lip-edge*.062,gap+edge*.058],[lip,gap+edge*.2],
    [lip,half-edge*.235],[lip-edge*.055,half-edge*.093],[lip-edge*.192,half],
    [lip*.882,half],[lip*.85,half-edge*.062],[lip*.827,half-edge*.22],[flat,web]]
  const mirror=(points:Pair[]):Pair[]=>points.slice().reverse().map(([x,y])=>[x,-y])
  b.at([0,0,0],face,()=>{
    b.turn([...mirror(end).slice(0,-1),...end],large?'green':'spunGold',n)
    const boss:Pair[]=[[hub,web],[hub*.956,half*.89],[hub*.872,half*.97],[bore,half*.97]]
    b.turn([...boss,[bore,half*.97],...mirror(boss)],'brass',n)
  })
  for(const s of sides){
    b.at([0,0,web*s],yaw(s<0?pi:0),()=>{
      const disk=new Plate(b,0,0,circle(flat,n))
      disk.circle(0,0,hub,n)
      for(let i=0;i<6;i++){
        const a=tau*i/6
        const reach=(hub+flat)*.5
        disk.circle(reach*Math.cos(a),reach*Math.sin(a),(flat-hub)*.31,36)
        const x=reach*Math.cos(a+pi/6),y=reach*Math.sin(a+pi/6)
        disk.disk(x,y,(flat-hub)*.087,i===(s<0?2:0)?'scarlet':'brassRim',undefined,24)
      }
      disk.flat(large?'spunGold':'green')
    })
    b.at([0,0,s*half],s===1?face:back,()=>{
      const a=lip*.94,h=lip*.014
      b.turn([[a+h,-h*.5],[a+h,h*.17],[a,h*.81],[a-h,h*.17],[a-h,-h*.5]],'brassRim',n)
    })
  }
  for(let i=0;i<6;i++){
    const a=tau*i/6,reach=(hub+flat)*.5,hole=(flat-hub)*.31
    b.at([reach*Math.cos(a),reach*Math.sin(a),0],face,
      ()=>b.turn([[hole,web],[hole,-web]],'bronze',36))
  }
}

function terminal(b:Build,pos:V3){
  b.at(pos,undefined,()=>{
    b.turn([[.0065,0],[.0065,.002],[.0062,.0027],[.0042,.0038],[.004,.0081],
      [.0043,.0086],[.0043,.0101],[.0038,.0108],[.00169,.0108],[.00169,0]],'brass',48)
    b.turn([[.00397,.005],[.00416,.00523],[.00416,.00632],[.004,.00647]],'bronze',48)
  })
}

function tower(b:Build,p:Part,body:BodySpec){
  const {z,axle,front,beam:h,post,guide,counter}=gantry(p),{length:d,width:w,material:m}=p
  const sole=body.shapes[0],accent=m==='maple'?'walnut':'maple'
  inlaid(b,sole.size,sole.pos,'ebony',.002,{front:q=>q.line(0,0,d+.038,.0016,'brass'),
    top:q=>{
      for(const s of sides)for(const e of sides)
        q.screw(s*(d*.5+.011),e*(w*.5+.056),.004,'bronze')
    }})
  for(const s of sides){
    const x=post*s
    // Separate iron feet and cap mouldings leave the sliding face open.
    const bottom=.018,top=h-.011
    inlaid(b,[.019,top-bottom,.031],[x,(bottom+top)*.5,z+.012],m,.00145,{
      front:q=>{
        const half=(top-bottom)*.5
        q.insert([[-.0068,-half+.003],[.0068,-half+.003],[.0068,half-.003],[-.0068,half-.003]],'brass',r=>{
          for(let i=0;i<=10;i++)r.line(0,.031+p.height*.1*i-(bottom+top)*.5,
            i%5?.0058:.0105,.0011,i%5?'ink':'scarlet')
          r.screw(0,half-.015,.0038,'bronze')
        })
      },
      back:q=>q.line(0,0,.005,top-bottom-.018,accent),
    })
    b.box([.022,.002,.033],[x,.017,z+.012],'green',.00045)
    // The thin steel tongue and the moving shoe leave a running gap.
    b.box([.001,.018+p.height,.009],[s*(d*.5+.001),.028+p.height*.5,z+.014],'steel',.00025)
    b.box([.021,.013,.012],[x,h-.1035,z+.028],'green',.001)
    for(const side of sides)b.box([.026,.002,.018],[s*(d*.5-.017),.017,side*(w*.5-.017)],'rubber',.0004)
    // The counterweight slides on two rods below a rear cross-member.
    const u=s*guide
    b.cylinder(.003,h-.016,[u,(h+.016)*.5,counter],'steel',40)
    b.at([u,.016,counter],undefined,()=>b.turn([[.007,0],[.007,.004],
      [.0055,.006],[.0046,.01],[.003,.01]],'bronze',48))
    b.box([.0092,.016,.031],[u,h,counter-.0065],'bronze',.0013)
    b.screw([u,h+.008,counter],.0037,undefined,'steel')
    // Bearing arms are fastened at both cross-members.
    for(const i of [s*.022,x]){
      const arm=i===x
      inlaid(b,[arm?.018:.012,arm?.022:.025,.123],[i,h,z-.0475],arm?m:'green',.00165,{
        top:q=>{for(const t of sides)q.screw(0,t*.052,.00345,'bronze')},
      })
    }
    b.at([s*.022,h,axle],across,()=>b.cylinder(.0102,.014,[0,0,0],'brass'))
    b.screw([s*.029,h,axle],.006,s===1?across:turn(pi*.5),'steel')
    for(const r of [front+.0335,z-.128]){
      b.screw([x,h,r],.0048,r>front?face:back)
      b.screw([s*.022,h,r],.0035,r>front?face:back)
    }
  }
  for(const beam of body.shapes.filter(s=>s.tag==='beam')){
    const trim=(q:Plate)=>q.line(0,0,d*.891,.0017,'brassRim')
    inlaid(b,beam.size,beam.pos,'green',.00165,beam.pos[2]>z?{front:trim}:{back:trim})
  }
  b.at([0,h,axle],across,()=>b.cylinder(.0044,.057,[0,0,0],'steel',48))
  b.box([d*.43,.008,.032],[0,.02,counter],'green',.0013)
  b.box([d*.425,.0035,.031],[0,.02575,counter],'rubber',.0008)
}

function platform(b:Build,p:Part,body:BodySpec){
  const {length:d,width:w,material:m}=p
  const {front,z}=gantry(p)
  const [base,left,right,rail]=body.shapes
  // Flush seam lines and a countersunk centre towing point. They
  // share the collision plane so a small marble rolls through cleanly.
  inlaid(b,base.size,base.pos,m,.0017,{top:q=>{
    for(const i of [-2,-1,1,2])q.line(0,w*i*.164,d-.022,.00065,'ebony')
    q.disk(0,0,.0067,'bronze',r=>r.disk(0,0,.0056,'brassRim',s=>s.disk(0,0,.0023,'soot')))
  },front:q=>{
    for(const s of sides)q.screw(s*(d*.5-.011),0,.0036,'brass')
    q.line(0,0,d-.041,.0011,'brass')
  }})
  for(const runner of [left,right]){
    const [x,,u]=runner.pos,t=Math.sign(x)
    b.box([.01,.021,w-.013],[x,.0195,u],'green',.0011)
    inlaid(b,[.01,.003,w-.013],[x,.0315,u],'brass',.0006,{
      top:q=>{for(const s of sides)q.screw(0,(w-.031)*s*.5,.00245,'bronze')},
    })
    // A folded shoe wraps the rail without fouling the ruler.
    b.box([.001,.025,.026],[t*(d*.5-.0001),.0045,z+.0155],'bronze',.00022)
    b.box([.007,.028,.004],[t*(d*.5+.0015),.006,z+.0305],'green',.00072)
    b.screw([t*(d*.5+.0013),.006,z+.0325],.0025,face)
    b.box([.0055,.0031,.0026],[t*(d*.5+.00765),.004,z+.0305],'scarlet',.00052)
  }
  const decorate=(q:Plate)=>{
    for(const s of sides){
      q.screw(s*(d*.5-.0165),0,.0036,'bronze')
      q.line(s*(d*.25-.005),0,d*.5-.034,.00125,'brass')
    }
    q.disk(0,0,.0095,'brass',r=>rosette(r,.007,0,'green'))
  }
  inlaid(b,rail.size,rail.pos,'green',.0015,{front:decorate,back:decorate})
  terminal(b,[0,.049,front])
}

function ingot(b:Build,p:Part){
  const half=.281*p.length,{guide}=gantry(p)
  const stamp=(q:Plate)=>{
    for(const s of sides)q.screw(s*half*.713,0,.00325,'bronze')
    q.disk(0,0,.0102,'bronze',r=>r.disk(0,0,.009,'green',s=>rosette(s,.0068,0,'brassRim')))
  }
  inlaid(b,[half*2,.031,.043],[0,0,0],'spunGold',.002,{front:stamp,back:stamp})
  for(const s of sides){
    b.box([2*half,.0028,.043],[0,s*.0169,0],'bronze',.00066)
    b.box([2*half,.0062,.043],[0,s*.0214,0],'brass',.0014)
    b.at([s*guide,0,0],undefined,()=>{
      b.turn([[.0032,-.0175],[.00665,-.0175],[.0072,-.0167],[.0072,-.0131],
        [.006,-.0124],[.006,.0124],[.0072,.0131],[.0072,.0167],[.00665,.0175],
        [.0032,.0175],[.0032,-.0175]],'green',48)
      b.box([.0045,.024,.009],[-s*.006,0,0],'bronze',.0009)
    })
  }
  terminal(b,[0,.0245,.0005])
}

export function lift(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')tower(b,p,body)
  else if(body.key.endsWith(':0'))platform(b,p,body)
  else ingot(b,p)
}

const wrap=96,run=48
/** A sharp landing can send the counterweight upwards after the car
 * slows. Store spare cable in two symmetric bends behind the guides.
 * Four arcs and two tangent runs keep the line vertical at both ends,
 * even when the slack exceeds the remaining height of the free run. */
function returnRun(){
  const n=10,straight=3,lead=.007
  const path=Array.from({length:run+1},():Pair=>[0,0])
  return (height:number,excess:number)=>{
    const gap=height-2*lead,r=gap*.2
    const length=gap+Math.max(0,excess)
    // Fit the rendered chords, not the longer mathematical arcs.
    const extra=(angle:number)=>length-8*n*r*Math.sin(angle/(2*n))
    let hi=pi*.5,lo=0
    if(excess>1e-6)for(let i=0;i<24;i++){
      const a=(hi+lo)/2
      if(4*r*Math.sin(a)+extra(a)*Math.cos(a)>gap)lo=a
      else hi=a
    }
    const a=lo,leg=extra(a)*.5
    for(let i=0;i<=n;i++){
      const t=a*i/n,x=r*(1-Math.cos(t)),y=r*Math.sin(t)
      for(const s of sides){
        const j=s>0?1+i:run-1-i
        path[j][0]=x
        path[j][1]=s>0?lead+y:height-lead-y
        const k=run/2-s*i
        path[k][0]=2*r*(1-Math.cos(a))+leg*Math.sin(a)-x
        path[k][1]=height*.5-s*y
      }
    }
    for(let i=1;i<straight;i++){
      const d=leg*i/straight,j=n+1+i
      path[j][0]=path[run-j][0]=r*(1-Math.cos(a))+d*Math.sin(a)
      path[j][1]=lead+r*Math.sin(a)+d*Math.cos(a)
      path[run-j][1]=height-path[j][1]
    }
    path[run][1]=height
    return path
  }
}

export function hoist(g:T.Group,p:Part){
  const {front,back,axle,beam}=gantry(p)
  const wheel=movingLayer(g,b=>b.at([0,0,0],yaw(pi*.5),()=>
    sheave(b,liftPitch,liftRope,.011,.00453,true)))
  wheel.position.set(0,beam,axle)
  const rope=strand(g,'cord',run*2+wrap,12)
  const fit=returnRun()
  drive(g,p,(part,groups)=>{
    const at=(i:number,initial:number)=>(groups.get(part.id+':'+i)?.position.y??(part.pos[1]+initial))-part.pos[1]
    const y=at(0,liftFloor(part)),block=at(1,p.height+.079-liftFloor(part))
    const excess=y+block-p.height-.079
    const a=beam-y-.057,b=beam-block-.033
    const tail=fit(b,excess)
    wheel.rotation.x=(liftFloor(part)-y)/liftPitch
    rope(liftRope,(v,u)=>{
      const i=Math.round(u*(2*run+wrap))-run
      if(i<0)v.set(0,beam+i*a/run,front)
      else if(i>wrap){
        const [bow,drop]=tail[i-wrap]
        v.set(0,beam-drop,back-bow)
      }
      else v.set(0,beam+liftPitch*Math.sin(pi*i/wrap),axle+liftPitch*Math.cos(pi*i/wrap))
    })
  })
}

function stations(b:Build,p:Part){
  const w=p.width
  const {end,z,slant,yokeZ,r,buffer,at}=cableway(p)
  for(const s of sides){
    const x=s*end,y=at(x),top=y-.013
    const shoe:V3=[x,.009,z*.5]
    inlaid(b,[w*.46,.018,w*1.35],shoe,'green',.0021,{
      top:q=>{
        for(const t of sides){
          q.screw(t*w*.116,-w*.567,Math.min(w*.046,.0063),'bronze')
          q.line(t*w*.156,.018*w,.015*w,.78*w,'brass')
        }
        q.screw(0,.587*w,.033*w,'bronze')
        q.disk(0,-w*.241,.103*w,'brass',u=>rosette(u,.076*w,-w*.241,'green'))
      },
    })
    // Shorten the neck and its bindings together on a low station.
    const wrap=Math.min(.016,.265*(top-.018)),stem=top-.018-wrap*2
    for(const a of [.018+wrap*.5,top-wrap*.5])
      b.box([.027,wrap,.032],[x,a,z],'brass',wrap*.105)
    const stripe=(q:Plate)=>q.line(0,0,.006,stem-.0038,'maple')
    inlaid(b,[.024,stem,.031],[x,(top+.018)*.5,z],'walnut',.0013,{front:stripe,back:stripe})
    b.box([.021,.014,.028],[x,y+.023,z],'walnut',.002)
    b.at([x,y,z],face,()=>{
      b.turn([[0,-.022],[.016,-.022],[.0182,-.0215],[.0188,-.019],
        [.0188,.019],[.0182,.0215],[.016,.022],[0,.022]],'spunGold',72)
      b.screw([0,-.022,0],.011,rotateX(pi),'steel')
    })
    const {length,point}=buffer(s),tip=.049*w
    // A cantilever on the front face holds the end stop parallel to
    // the cable. The two rubber faces meet the ends of the yoke.
    b.at([x,y,yokeZ],turn(slant),()=>{
      b.box([.077*w,r+cableRadius,.053*w],[0,(r+cableRadius)*.5,0],'bronze',.006*w)
      b.box([.077*w,.07*w,.109*w],[0,.035*w,(z-yokeZ)*.5],'bronze',.006*w)
    })
    b.at(point((length-tip)*.5),turn(slant),()=>b.at([0,0,0],across,()=>{
      b.cylinder(.029*w,length-tip,[0,0,0],'steel',36)
      b.cylinder(.039*w,w*.087,[0,s*((length-tip)*.5-w*.0435),0],'brass',40)
      b.cylinder(.036*w,w*.032,[0,s*(w*.016-(length-tip)*.5),0],'brass',40)
    }))
    b.at(point(length-tip*.5),turn(slant),()=>
      b.box([tip,.079*w,.064*w],[0,0,0],'rubber',.007*w))
  }
  b.at([0,at(0),z],turn(slant),()=>b.at([0,0,0],across,()=>{
    b.cylinder(cableRadius,2*end/Math.cos(slant),[0,0,0],'steel',40)
    const half=end/Math.cos(slant)
    for(const s of sides){
      const stock:Pair[]=[[.0022,0],[.0036,0],[.0042,.002],[.0042,.004],
        [.00365,.00465],[.00365,.009],[.005,.011],[.005,.016],[.0039,.018]]
      // The nipple enters the anchor barrel by 3.5 mm.
      const values=stock.map(([a,d]):Pair=>[a,s*(half-.034+d)])
      b.turn(s<0?values.reverse():values,'bronze',44)
    }
  }))
}

function cabin(b:Build,p:Part,body:BodySpec){
  const w=p.width,red=p.material==='red'
  const m=red?'scarlet':'porcelain',trim=red?'parchment':'green'
  const {slant,z,yokeZ,shoulder,level,barrel}=cableway(p)
  const base=body.shapes[0],sole=.0045
  const deck=(q:Plate)=>{
    for(const side of sides){
      q.line(0,side*w*.402,1.055*w,.007*w,'walnut')
      for(let i=1;i<=3;i++)q.line(0,side*w*(i-.5)*.136,1.092*w,.003*w,'oak')
      for(const t of sides)q.screw(side*w*.513,t*w*.34,w*.018,'bronze')
    }
  }
  inlaid(b,base.size,base.pos,'maple',.00125,{top:deck,bottom:q=>{
    for(const side of sides)for(const t of sides)q.screw(side*w*.546,t*w*.424,.015*w)
  }})
  const band=.029*w
  for(const s of sides){
    const high=.4155*w,low=.3165*w
    const y=(sole+low-band)*.5
    b.at([0,0,0],yaw(s<0?pi:0),()=>{
      const pin=(q:Plate)=>{
        for(const side of sides){
          q.screw(side*.493*w,.166*w-y,.022*w,'bronze')
          q.line(side*.302*w,.153*w-y,.278*w,.012*w,trim)
          q.line(side*.302*w,.195*w-y,.196*w,.012*w,trim)
        }
        rosette(q,.087*w,.171*w-y,trim)
      }
      inlaid(b,[1.118*w,low-band-sole,.051*w],[0,y,w*.4745],m,.006*w,{
        front:pin,back:q=>q.line(0,.248*w-y,1.04*w,.014*w,trim),
      })
      b.box([1.118*w,band,.051*w],[0,low-band*.5,.4745*w],'brass',.006*w)
      const mid=(high+sole-band)*.5
      inlaid(b,[.056*w,high-band-sole,w],[.587*w,mid,0],m,.006*w,{
        right:q=>{
          q.line(0,.331*w-mid,.916*w,.017*w,trim)
          for(const side of sides){
            q.line(side*.422*w,.205*w-mid,.018*w,.187*w,trim)
            q.screw(side*.336*w,.212*w-mid,.025*w,'bronze')
          }
          if(s<0)rosette(q,.088*w,.205*w-mid,trim)
        },
      })
      inlaid(b,[.056*w,band,w],[.587*w,high-band*.5,0],'brass',.006*w,{
        top:q=>{for(const t of sides)q.screw(0,.407*w*t,.0142*w)},
      })
    })
    const x=s*w*.276,yPin=shoulder(s)
    const highPin=yPin-.041*w
    b.box([.069*w,highPin-.066*w,.061*w],[x,(highPin+.066*w)*.5,-w*.53],'green',.008*w)
    for(const u of [.115,.247])b.screw([x,w*u,-w*.5605],w*.021,back,'brass')
    b.at([x,yPin,z],face,()=>{
      b.cylinder(.0195*w,.191*w,[0,.0235*w,0],'steel',48)
      b.cylinder(.033*w,.009*w,[0,.0669*w,0],'bronze',40)
      b.cylinder(.041*w,.013*w,[0,-.071*w,0],'bronze',48)
    })
    b.screw([x,yPin,z-.0775*w],.031*w,back,'steel')
    b.screw([x,yPin,yokeZ+.0375*w],.033*w,face,'steel')
  }
  b.at([0,level,yokeZ],turn(slant),()=>{
    const inset=(q:Plate)=>q.line(0,0,barrel-w*.312,.011*w,'bronze')
    inlaid(b,[barrel,.104*w,.075*w],[0,0,0],'brass',.009*w,{front:inset,back:inset})
  })
  // A horizontal bow gives the line room to swing up or down.
  // The brass swivel on its nose is the named Tow ring anchor.
  const {root,r,eye}=towRing(p),a=.046*w
  b.at([w*.615,eye[1],0],across,()=>{
    b.turn([[0,0],[a,0],[a,.009*w],[a*.91,.014*w],[0,.014*w]],'bronze',40)
  })
  b.add(new T.TorusGeometry(r,.008*w,12,32,pi).rotateZ(-pi*.5).rotateX(pi*.5)
    .translate(root,eye[1],0),'steel')
  b.ball(.013*w,eye,'brassRim',32)
}

export function trolley(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')stations(b,p)
  else cabin(b,p,body)
}

export function sheaves(g:T.Group,p:Part,body:BodySpec){
  const w=p.width,{r,slant}=cableway(p)
  const rollers=body.shapes.filter(s=>s.tag==='roller').map(s=>{
    const wheel=movingLayer(g,b=>sheave(b,r,cableRadius,w*.062,.0203*w))
    wheel.position.set(...s.pos)
    return wheel
  })
  drive(g,p,(part,_,take)=>{
    const dx=(g.position.x-part.pos[0])*Math.cos(part.yaw)-(g.position.z-part.pos[2])*Math.sin(part.yaw)
    const dy=g.position.y-part.pos[1]-p.height-fallOf(p)
    const distance=(dx+p.length*.5)*Math.cos(slant)+dy*Math.sin(slant)
    for(const wheel of rollers)wheel.rotation.z=take?-distance/r:0
  })
}
