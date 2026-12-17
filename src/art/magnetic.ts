import * as T from 'three/webgpu'
import type {Part,V3} from '../model.ts'
import {across,face,sides,turn} from '../props/rig.ts'
import {coilEdge,magnetEdge,sensor} from '../props/power-layout.ts'
import {powerAt} from '../props/power-recording.ts'
import type {Build} from './craft.ts'
import {drive,layer} from './detail.ts'
import {inlaid,type Plate} from './joinery.ts'
import type {Surface} from './materials.ts'

type Pair=[number,number]
const pi=Math.PI,tau=2*pi
const north:Pair[]=[[-3.4,-4.3],[-3.4,4.3],[-2.08,4.3],[1.98,-1.82],[1.98,4.3],
  [3.4,4.3],[3.4,-4.3],[2.08,-4.3],[-1.98,1.82],[-1.98,-4.3]]
const south=new T.Path()
south.moveTo(3.14,3.04)
south.bezierCurveTo(1.93,4.17,.71,4.5,-.4,4.5)
south.bezierCurveTo(-2.01,4.5,-3.15,3.54,-3.15,2.06)
south.bezierCurveTo(-3.15,-1.08,1.73,.02,1.73,-2.01)
south.bezierCurveTo(1.73,-3.53,-1.09,-3.71,-2.57,-1.89)
south.lineTo(-3.54,-2.96)
south.bezierCurveTo(-2.55,-4.09,-1.13,-4.5,.11,-4.5)
south.bezierCurveTo(1.89,-4.5,3.25,-3.6,3.25,-1.96)
south.bezierCurveTo(3.25,1.23,-1.62,.35,-1.62,2.08)
south.bezierCurveTo(-1.62,3.43,.67,3.53,2.16,1.96)
const marks=[south.getPoints(12).map(({x,y}):Pair=>[x,y]),north]

/** One continuous radius across the pole shoes, bands and enamel.
 * The socket is flush with the suspension point and bearing faces.
 * Both inscriptions are laid out in the reader's own face plane. */
export function bar(b:Build,p:Part){
  const {length:d,height:h,width:w}=p,r=magnetEdge
  const centre=Math.max(.004,Math.min(.056*d,.0062)),rim=.0015,band=.00093
  const stop=d*.5-rim,trim=d*.418
  const stripe=(a:number,z:number,coat:Surface,faces:Parameters<typeof inlaid>[5]={})=>{
    const first=a===-d*.5,last=z===d*.5
    const l=first?a:a-r,u=last?z:z+r
    inlaid(b,[u-l,h,w],[(l+u)/2,0,0],coat,r,faces,4,first?'right':last?'left':'both')
  }
  stripe(-centre,centre,p.material==='red'?'ivory':'rubber',{
    top:f=>{
      f.disk(0,0,.00355,'brass',ring=>ring.disk(0,0,.00273,'bronze',
        hole=>hole.disk(0,0,.00222,'soot',lip=>lip.disk(0,0,.00149,'ink'))))
      for(const s of sides)f.screw(0,s*.0077,.00139,'bronze')
    },
  })
  for(const [i,s] of sides.entries()){
    const segment=(a:number,z:number,m:Surface,faces?:Parameters<typeof inlaid>[5])=>
      s>0?stripe(a,z,m,faces):stripe(-z,-a,m,faces)
    const coat=i?'scarlet':p.material==='red'?'cerulean':'steel'
    const write=(f:Plate)=>f.insert(marks[i].map(([x,y])=>[x*.001,y*.001]),coat==='steel'?'ink':'ivory')
    segment(centre,trim,coat,{front:write,back:write})
    segment(trim,trim+band,'brassRim')
    segment(trim+band,stop,coat)
    segment(stop,d*.5,'steel')
  }
}

function wire(b:Build,points:V3[],radius:number,coat:Surface,n=48){
  const path=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)))
  path.arcLengthDivisions=Math.max(200,n*2)
  b.add(new T.TubeGeometry(path,n,radius,14,false),coat)
}

/** The inner wall returns to the same seal as the outer wall. There
 * are only two glass boundaries between the camera and a contact. */
export function capsule(d:number){
  const end=d*.344-.0052
  function crown(r:number){
    const edge:Pair[]=Array.from({length:15},(_,i)=>{
      const a=pi*.5*i/14
      return [.0018+r*Math.cos(a),end+r*Math.sin(a)]
    })
    edge.push([.0009,end+r])
    return [...edge.map(([a,b]):Pair=>[a,-b]).reverse(),...edge]
  }
  const outer=crown(.0052),inner=crown(.00468)
  return [...outer,...inner.reverse(),outer[0]]
}

const root=.00262,button=.00094
export function reed(b:Build,p:Part){
  const d=p.length
  b.at(sensor,across,()=>b.turn(capsule(d),'tubeGlass',80))
  for(const s of sides){
    const x=s*d*.382
    inlaid(b,[d*.074,.026,.017],[x,.025,sensor[2]],'brass',.00125,{
      top:f=>f.screw(0,0,Math.min(.019*d,.00272),'bronze'),
    },3)
    b.at([x,.031,sensor[2]],across,()=>{
      b.cylinder(.00231,d*.079,[0,0,0],'bronze',40)
      b.cylinder(.00148,.00054,[0,s*(d*.0395+.0002),0],'steel',40)
    })
    b.at([x,.021,-.00051],face,()=>{
      b.cylinder(.00228,.00122,[0,0,0],'bronze',40)
      b.cylinder(.00143,.00115,[0,.00091,0],'brassRim',36)
    })
    wire(b,[[x,.021,0],[x,.021,.004],[x,.018,.009],
      [s*(.026+.1*(Math.abs(x)-.026)),.0142,.02],[s*.026,.01315,.029]],.00087,'bronze')
    // Bend each feed through its pressed sleeve to the blade root.
    b.at(sensor,s>0?undefined:turn(pi),()=>{
      wire(b,[[d*.368,0,0],[d*.328,0,0],[d*.297,0,0],[d*.28,.00024,0],
        [d*.262,.00232,0],[d*.247,root,0],[d*.232,root,0]],.0009,'brassRim')
      b.at([d*.229,root,0],across,()=>{
        b.turn([[0,-.00156],[.00118,-.00156],[.00134,-.00136],[.00134,.00139],
          [.00112,.00167],[0,.00167]],'bronze',40)
      })
    })
  }
}

// A leaf clamped at the feed flexes up to the little flat spot under
// its contact. The two silver faces meet on the sensor's centre plane.
function blade(b:Build,d:number,closed:boolean){
  const y=closed?button:root,far=d*.229
  const outline=new T.Shape()
  const a=.000253
  outline.moveTo(-.00217,y-a)
  outline.lineTo(.00255,y-a)
  outline.bezierCurveTo(far*.51,y-a,far*.69,root-a,far,root-a)
  outline.lineTo(far,root+a)
  outline.bezierCurveTo(far*.69,root+a,far*.51,y+a,.00255,y+a)
  outline.lineTo(-.00217,y+a)
  outline.closePath()
  b.add(new T.ExtrudeGeometry(outline,{depth:.00338,curveSegments:18,steps:1,
    bevelSegments:3,bevelSize:.000067,bevelThickness:.000067}).translate(0,0,-.00169),'brass')
  b.at([0,y-button,0],undefined,()=>{
    b.turn([[0,0],[.00115,0],[.00132,.000037],[.00144,.00013],
      [.0015,.00025],[.0015,.0005],[.00139,.00065],[0,.00065]],'steel',48)
  })
}

export function playReed(g:T.Group,p:Part){
  const leaves=[false,true].map(on=>layer(g,b=>{
    for(const s of sides)b.at(sensor,s>0?undefined:turn(pi),()=>blade(b,p.length,on))
  }))
  drive(g,p,(part,_,take,t)=>{
    const on=powerAt(take,part.id,t)>.5
    leaves[0].visible=!on
    leaves[1].visible=on
  })
}

/** A single enamelled wire, including both tails. At the positive end
 * the tangent points down and out towards the socket. At the negative
 * end it leaves the bottom turn, clear of the cheek and the next turn. */
export function bobbin(p:Part){
  const coil=p.kind==='coil',d=p.length
  const origin:V3=coil?[0,.037,-.011]:[-d*.096,.036,-.012]
  const [x,y,z]=origin
  const end=d*(coil?.361:.3095),rim=coil?.023:.022,bore=coil?.0125:.00747
  const flange=Math.min(.0056,end*.118)
  // Reserve room for the flare into each terminal on the long bobbins.
  const half=end-flange-.00245-Math.max(0,end-.04)*.027
  const a=.93,b=.21,n=Math.round(half*2/.0036+(a-b)/2)-(a-b)/2
  const pitch=half*2/n,wireR=Math.min(.00168,pitch*.462)
  const r=rim-.001-wireR,hub=r-wireR
  const wrap=(u:number):V3=>{
    const angle=a*pi+tau*n*u
    return [x+half*(2*u-1),y+r*Math.cos(angle),z+r*Math.sin(angle)]
  }
  const tail=(s:number):V3[]=>{
    const [u,v,w]=wrap(s>0?1:0),angle=(s>0?b:a)*pi
    const to=(step:number):V3=>[u+s*step*pitch/(tau*r),v-s*step*Math.sin(angle),w+s*step*Math.cos(angle)]
    return [to(.004),to(.009),[u,.022,.016],
      [u*.73+s*.026*.27,.0166,.0205],[s*.026,.01446,.0255],[s*.026,.0145,.0302]]
  }
  const steps=Math.ceil(n*22)
  const path:V3[]=[...tail(-1).reverse(),...Array.from({length:steps+1},(_,i)=>wrap(i/steps)),...tail(1)]
  return {origin,end,flange,rim,bore,hub,n,pitch,wireR,path}
}

export function winding(b:Build,p:Part){
  const {origin,end,flange,rim,bore,hub,n,wireR,path}=bobbin(p)
  const [x,y,z]=origin
  wire(b,path,wireR,'bronze',Math.ceil(48*n)+42)
  const pole=p.kind==='coil',d=p.length
  b.at(origin,across,()=>{
    b.turn([[hub,-end+flange],[hub,end-flange]],'rubber',96)
    b.turn([[bore,end],[bore,-end]],'ink',96)
    for(const s of sides){
      const lathe=(profile:Pair[],coat:Surface)=>{
        if(s<0)profile.reverse()
        b.turn(profile.map(([r,a])=>[r,a*s]),coat,96)
      }
      const start=end-flange,h=coilEdge
      lathe([[hub,start],[rim-h,start],[rim-.29*h,start+.29*h],[rim,start+h],
        [rim,end-h],[rim-.29*h,end-.29*h],[rim-h,end],[rim-.00238,end]],p.material)
      lathe([[rim-.00238,end],[rim-.00269,end-.00019],[rim-.00306,end-.00019],[rim-.00341,end]],'bronze')
      lathe([[rim-.00341,end],[bore+.00222,end]],p.material)
      lathe([[bore+.00222,end],[bore+.00222,end+.00041],[bore+.00192,end+.00076],
        [bore+.00038,end+.00076],[bore,end+.00038],[bore,end]],'rubber')
      if(pole){
        const edge=d*.498,r=bore
        lathe([[r,end+.00038],[r,.414*d]],'steel')
        lathe([[r,.452*d],[r,edge-h],[r-.076*h,edge-.617*h],[r-.293*h,edge-.293*h],
          [r-.617*h,edge-.076*h],[r-h,edge],[r-.00203,edge]],'steel')
        lathe([[r-.00203,edge],[r-.00227,edge-.00011],[r-.00256,edge-.00011],
          [r-.00279,edge]],'bronze')
        lathe([[r-.00279,edge],[0,edge]],'steel')
      }
    }
  })
  // Each flange seats in a radiused shoe. No mounting block can
  // intrude into the winding or jut out beyond the support.
  for(const s of sides){
    const cheek=new T.Shape()
    cheek.moveTo(-.013,.012)
    cheek.lineTo(.013,.012)
    cheek.lineTo(.013,.0168)
    for(let i=0;i<=24;i++){
      const a=(12-i)*.041
      cheek.lineTo(rim*Math.sin(a),y-rim*Math.cos(a)-.00012)
    }
    cheek.lineTo(-.013,.0168)
    cheek.closePath()
    const foot=new T.ExtrudeGeometry(cheek,{depth:flange-.00138,bevelSize:.00012,
      bevelThickness:.00017,bevelSegments:3})
    b.add(foot.translate(0,0,-(flange-.00138)/2).rotateY(-pi/2)
      .translate(x+s*(end-flange*.5),0,z),p.material)
  }
}

export function pilot(b:Build){
  b.at([0,.012,.034],undefined,()=>{
    b.turn([[.00439,0],[.00439,.00091],[.00414,.00133],[.0036,.00158],
      [.00313,.00158],[.00289,.00129],[.00289,.00052]],'brassRim',48)
    b.turn([[.00289,.00052],[0,.00052]],'rubber',48)
  })
}

export function indicator(g:T.Group){
  return [false,true].map(on=>layer(g,b=>{
    b.at([0,.012,.034],undefined,()=>b.turn([[.00289,.00053],[.00289,.0013],
      [.00275,.00156],[.00243,.00188],[.00191,.00214],[.00114,.00231],[0,.00239]],
      on?'core':'persimmon',36))
  },on))
}

export function playCoil(g:T.Group,p:Part){
  const pilot=indicator(g)
  const [off,forward,reverse]=[0,1,-1].map(state=>layer(g,b=>{
    b.at([0,.037,-.011],across,()=>{
      for(const s of sides)b.turn([[.0125,(s>0?.414:-.452)*p.length],[.0125,(s>0?.452:-.414)*p.length]],
        state===0?'ink':state*s>0?'scarlet':'cerulean',96)
    })
  }))
  drive(g,p,(part,_,take,t)=>{
    const on=powerAt(take,part.id,t)>.5,i=powerAt(take,part.id,t,1)
    const direction=on&&Math.abs(i)>.001?Math.sign(i)*part.tune!.strength:0
    pilot[0].visible=!on
    pilot[1].visible=on
    off.visible=direction===0
    forward.visible=direction>0
    reverse.visible=direction<0
  })
}
