import type { BodySpec, Part, V3 } from '../model.ts'
import { across, ball, box, circle, disc, face, rig, sides, turn, yaw } from './rig.ts'
import type { Surface } from '../art/materials.ts'
import { Turning } from './turning.ts'
import { tongues } from './music.ts'
import { arcCount,jingle,join,joinRadius,lean,neckStart,stations } from './percussion.ts'
import { triangleBounds } from './resonators.ts'

import { musicBox } from './comb.ts'
export { barrel, button, pins } from './comb.ts'

export const keys=5
export const clapper=(p:Part)=>p.length*.079
export const clapAngle=.304
export function clack(p:Part){
  const d=p.length,a=clapper(p),x=-d*.371,lever=d*.449
  const mounted=(u:number,y:number):V3=>[u*Math.cos(clapAngle)-y*Math.sin(clapAngle),
    u*Math.sin(clapAngle)+y*Math.cos(clapAngle),0]
  return {x,a,lever,pivot:[x,2.944*a,0] as V3,mounted,reach:lever-p.width*.368}
}

/** Turn both castanets from the contact plane, then mount the upper one
 * at the spring's rest angle. Radius, alignment and the hollow underneath
 * are shared by the striker, the collision mesh and both camera workers. */
export function castanet(p:Part,upper:boolean){
  const {a,x,lever,pivot,mounted}=clack(p)
  const s=new Turning(96),twin=p.material==='maple'?'walnut':'maple'
  type Section=[number,number,Surface?]
  const top:Section[]=[
    [0,.182],[.133,.128],[.223,.022],[.293,-.128],[.343,-.326],[.36,-.483],
    [.363,-.565],[.368,-.602],[.377,-.626],[.386,-.634],[.435,-.634],
    [.445,-.626],[.453,-.605],[.457,-.57],[.458,-.518],
    [.457,-.449,'brass'],[.451,-.366],[.439,-.254],[.417,-.096],[.388,.07],
    [.356,.206],[.314,.343],[.261,.458],[.205,.542],[.175,.572],
    [.161,.585,twin],[.14,.6],[.127,.608,twin],[.09,.624],[.066,.631],
    [.057,.635,'brass'],[0,.64],
  ]
  const bottom:Section[]=[
    [0,-1.994],[.194,-1.994],[.227,-1.969],[.278,-1.883],[.32,-1.779],
    [.362,-1.64],[.398,-1.477],[.425,-1.311],[.443,-1.168],[.454,-1.031],
    [.458,-.934],[.458,-.861,'brass'],[.457,-.749],[.455,-.688],[.449,-.654],
    [.439,-.638],[.434,-.634],[.386,-.634],[.375,-.645],[.367,-.673],
    [.361,-.747],[.352,-.869],[.339,-.985],[.314,-1.115],[.284,-1.232],
    [.24,-1.354],[.19,-1.451],[.124,-1.532],[.067,-1.563],[0,-1.58],
  ]
  let prev:number[]|undefined
  for(const [r,y,coat=p.material] of upper?top:bottom){
    const row=s.row(r*p.width,y*a)
    if(prev)s.strip(prev,row,coat)
    prev=row
  }
  for(let i=0;i<s.vertices.length;i+=3){
    const dx=s.vertices[i],dy=s.vertices[i+1],z=s.vertices[i+2]
    s.uv[2*i/3]=dx/.31
    s.uv[2*i/3+1]=z/.096
    const [u,v]=upper?mounted(lever+dx,dy):[x+lever+dx,pivot[1]+dy]
    s.vertices[i]=u
    s.vertices[i+1]=v
  }
  return s
}

export const thumb=(p:Part,i:number):V3=>[-p.length*.355,p.height*1.091,(i-2)*p.width*.172]
export function fork(p:Part,i:number) {
  return p.length*(.819-.059*tongues[i])
}
// Clear the longest tine at its lower stop, including its brass tip.
export function board(p:Part){
  return Math.min(p.height,p.height*1.049-fork(p,2)*.064)
}
/** Bound chamber with an open sound hole. Follow a rectangle around
 * the outside and the return inside, winding down the bore between them.
 * Both the rosette and side purfling are flush changes of finish. */
export function soundboard(p:Part){
  const n=128,s=new Turning(n),w=p.width,d=p.length,y=board(p)
  const edge=Math.min(y*.048,w*.021,d*.018),hole=Math.min(w*.265,d*.226)
  const line=p.material==='walnut'?'maple':'walnut'
  let prev=s.row(0,0)
  function ring(radius:number,h:number,inset:number,coat:Surface=p.material){
    const row=Array.from({length:n},(_,i)=>{
      const theta=i*2*Math.PI/n,c=Math.cos(theta),t=-Math.sin(theta)
      const reach=Math.max(Math.abs(c),Math.abs(t))
      const x=radius?d*.091+c*radius:c*(d/2-inset)/reach
      const z=radius?t*radius:t*(w/2-inset)/reach
      return s.point([x,h,z],x/.37,(z+h*.5)/.14)
    })
    s.strip(prev,row,coat)
    prev=row
  }
  ring(0,0,edge)
  ring(0,edge*.28,edge*.28)
  ring(0,edge,0)
  ring(0,y*.108,0)
  ring(0,y*.153,0,line)
  ring(0,y*.79,0)
  ring(0,y*.814,0,'brass')
  ring(0,y-edge,0)
  ring(0,y-edge*.28,edge*.28)
  ring(0,y,edge)
  ring(0,y,edge*1.35)
  ring(0,y,edge*1.73,line)
  ring(hole*1.29,y,0)
  ring(hole*1.246,y,0,line)
  ring(hole*1.159,y,0)
  ring(hole*1.12,y,0,'brass')
  ring(hole*1.044,y,0,line)
  ring(hole*1.012,y,0)
  ring(hole,y-edge*.218,0)
  ring(hole,y*.748,0)
  ring(0,y*.748,edge*2.65,'walnut')
  ring(0,y*.18,edge*2.65,'walnut')
  s.strip(prev,s.row(0,y*.18),'ebony')
  return s
}

export function saddle(p:Part){
  const {length:d,height:h,width:w}=p
  const [x,y]=thumb(p,2)
  const pin=Math.min(h*.016,w*.014,d*.012),top=y-h*.037-d*.004
  return {x,y,pin,top,face:Math.min(d*.1,w*.223),key:w*.116}
}

const wall=(tag:string,r:number,t:number,y:number,h:number,n:number)=>circle(n,a=>
  box(tag,[t,h,2*r*Math.tan(Math.PI/n)],[r*Math.cos(a),y,r*Math.sin(a)],yaw(-a)))
export function musicLayout(p:Part):BodySpec[]{
  const {length:d,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind){
    case 'gong':case 'triangle':{
      const gong=p.kind==='gong'
      return [base(...sides.flatMap(a=>[
        box('shoe',[d*.54,d*.081,d*.227],[0,d*.0405,d*.626*a]),
        box('pillar',[d*.103,h-d*.049,d*.094],[0,(h+d*.113)*.5,d*.626*a]),
      ]),box('beam',[d*.118,d*.076,d*1.481],[0,h+d*.07,0])),
      hinge([0,h,0],gong?[
        disc('gong',d,d*.136,[-d*.015,-d*.643,0],across),
      ]:triangleBounds(d).map(({size,pos})=>box('steel',size,pos)),[-.986,.986])]
    }
    case 'snare':return [
      base(disc('foot',d*.946,h*.084,[0,h*.042,0]),
        ...wall('shell',d*.481,d*.054,h*.532,h*.91,48)),
      hingeHead(),
    ]
    case 'castanets':{
      const {x,a,lever,pivot,mounted,reach}=clack(p)
      return [base(box('foot',[d,a*.95,w],[0,a*.475,0]),
        disc('shell',w*.916,a*1.36,[x+lever,a*1.63,0]),
        ...sides.map(s=>box('ear',[d*.099,2.1*a,w*.097],[x,2*a,w*.304*s])),
        disc('pin',d*.081,w*.703,pivot,face)),
        hinge(pivot,[
          disc('shell',w*.916,a*1.274,mounted(lever,0),turn(clapAngle),6),
          box('leaf',[reach-d*.02,a*.512,w*.201],mounted((reach+d*.02)/2,-a*.143),turn(clapAngle)),
          disc('knuckle',d*.14,w*.443,[0,0,0],face,.68),
        ],[-clapAngle,.37])]
    }
    case 'tambourine':{
      const {rail,pin,radius,gap,depth}=jingle(p),slot=h-2*rail
      return [free([0,h*.5,0],[
        ...sides.flatMap(s=>wall('bentwood',d*.458,d*.108,(h-rail)*.5*s,rail,arcCount)),
        ...circle(stations,(_,i)=>box('block',[d*.069,slot,d*.094],pin(i+.5),yaw((i+.5)*Math.PI*2/stations))),
        ...circle(stations,(_,i)=>disc('spindle',d*.015,slot,pin(i))),
        ...sides.flatMap(side=>circle(stations,(_,i)=>{
          const [x,,z]=pin(i)
          return disc('jingle',2*radius,depth*.24,[x,-gap*.5+side*depth*.12,z])
        })),
      ])]
    }
    case 'cymbal':return [
      base(disc('foot',d*.514,d*.055,[0,d*.0275,0]),
        disc('mast',d*.052,h-d*.091,[0,h*.5+d*.0095,0]),
        disc('sleeve',d*.092,(h-d*.091)*.59,[0,d*.055+(h-d*.091)*.295,0])),
      hinge([0,h,0],[
        disc('brim',d,d*.061,[0,-d*.0315,0]),
        disc('dome',d*.338,d*.102,[0,d*.025,0]),
      ],[-.374,.374])]
    case 'kalimba':{
      const {x,y,face,pin}=saddle(p),deck=board(p)
      return [base(box('soundbox',[d,deck,w],[0,deck*.5,0]),
        box('bridge',[face,y-deck-pin,w*.938],[x,(y+deck-pin)/2,0])),
      ...Array.from({length:keys},(_,i)=>{
        const l=fork(p,i)
        return hinge(thumb(p,i),[box('tongue',[l,h*.05,w*.116],[l*.5,0,0])],[-.064,.047],i)
      })]
    }
    case 'musicbox':return musicBox(p)
    case 'maraca':{
      const orient=(x:number):V3=>[d*x*Math.cos(lean),d*x*Math.sin(lean),0]
      return [free([0,d*(.0635+.44*Math.sin(lean)),0],[
        disc('stick',d*.1,d*.424,orient(-.228),turn(lean-Math.PI/2),3),
        disc('ferrule',d*.134,d*.054,orient(.006),turn(lean-Math.PI/2),1),
        ball('knob',d*.127,orient(-.44),2),
        ball('gourd',d*.422,orient(.291),12),
        disc('neck',d*(joinRadius+.067),d*(join-neckStart),orient((join+neckStart)*.5),turn(lean-Math.PI/2),3),
      ])]
    }
    case 'singingbowl':return [base(disc('bowl',d,h,[0,h*.5,0]))]
  }
  throw Error('Missing musical instrument')
  function hingeHead(){
    return slide([0,h*.98,0],[0,1,0],[-h*.264,h*.045],[disc('skin-drum',d*.899,h*.05,[0,0,0])])
  }
}
