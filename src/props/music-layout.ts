import type { BodySpec, Part, V3 } from '../model.ts'
import { across, ball, box, circle, disc, face, rig, sides, turn, yaw } from './rig.ts'
import { tongues } from './music.ts'
import { segment } from './breakfast-layout.ts'

// Each row is a hole in a music-box cylinder, in turns and comb index.
// Simultaneous pins play a chord. Nothing in this pattern refers to time.
export const pins=[
  [1,2],[3,4],[4,2],[6,1],[9,0],[11,2],[12,3],[14,5],
  [17,4],[19,6],[20,5],[22,4],[24,1],[26,0],[26,2],[26,4],[26,6],
].map(([tick,key])=>({turn:tick/30,key}))
export const keys=5
export function barrel(p:Part){
  const r=Math.min(p.width*.202,p.height*.354)
  const hub:V3=[-p.length*.059,p.height*.645,-p.width*.164]
  return {r,hub,lane:(i:number)=>(i-3)*p.length*.083}
}
export const button=(p:Part):V3=>[-p.length*.411,p.height*.782,p.width*.291]
export const lean=Math.asin((.211-.0635)/.731)
export const clapper=(p:Part)=>p.length*.079
export const thumb=(p:Part,i:number):V3=>[-p.length*.355,p.height*1.091,(i-2)*p.width*.172]
export function fork(p:Part,i:number) {
  return p.length*(.819-.059*tongues[i])
}
// Clear the longest tine at its lower stop, including its brass tip.
export function board(p:Part){
  return Math.min(p.height,p.height*1.049-fork(p,2)*.064)
}
export const wires=(d:number):V3[]=>[
  [0,-d*.877,-d*.312],[0,-d*.877,d*.47],[0,-d*.088,0],[0,-d*.877,-d*.47],
]

const wall=(tag:string,r:number,t:number,y:number,h:number,n:number)=>circle(n,a=>
  box(tag,[t,h,2*r*Math.tan(Math.PI/n)],[r*Math.cos(a),y,r*Math.sin(a)],yaw(-a)))
export function musicLayout(p:Part):BodySpec[]{
  const {length:d,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind){
    case 'gong':case 'triangle':{
      const gong=p.kind==='gong'
      const points=wires(d)
      return [base(...sides.flatMap(a=>[
        box('shoe',[d*.54,d*.081,d*.227],[0,d*.0405,d*.626*a]),
        box('pillar',[d*.103,h,d*.094],[0,h*.5,d*.626*a]),
      ]),box('beam',[d*.103,d*.076,d*1.479],[0,h+d*.052,0])),
      hinge([0,h,0],gong?[
        disc('gong',d,d*.046,[0,-d*.643,0],across,12),
        ball('boss',d*.178,[0,-d*.643,0],1),
      ]:points.slice(1).map((b,i)=>segment('steel',points[i],b,.029*d)),[-.986,.986])]
    }
    case 'snare':return [
      base(disc('foot',d*.868,h*.084,[0,h*.042,0]),
        ...wall('shell',d*.477,d*.049,h*.529,h*.922,24)),
      hingeHead(),
    ]
    case 'castanets':{
      const a=clapper(p),x=-d*.371
      return [base(box('foot',[d,a*.95,w],[0,a*.475,0]),
        disc('shell',w*.913,a*1.33,[d*.057,a*1.59,0]),
        disc('pin',a*1.45,w*.72,[x,2.944*a,0],face)),
        hinge([x,2.944*a,0],[
          disc('shell',w*.919,a*1.24,[d*.428,d*.135,0],turn(.304),6),
          box('leaf',[d*.31,a*.78,w*.305],[d*.14,d*.044,0],turn(.304)),
        ],[-.304,.37])]
    }
    case 'tambourine':return [free([0,h*.5,0],wall('bentwood',d*.459,d*.078,0,h,20))]
    case 'cymbal':return [
      base(disc('foot',d*.514,d*.055,[0,d*.0275,0]),disc('mast',d*.042,h,[0,h*.5,0])),
      hinge([0,h,0],[
        disc('brim',d,d*.019,[0,-d*.053,0],undefined,8),
        disc('dome',d*.237,d*.097,[0,0,0]),
      ],[-.374,.374])]
    case 'kalimba':return [
      base(box('soundbox',[d,board(p),w],[0,board(p)*.5,0])),
      ...Array.from({length:keys},(_,i)=>{
        const l=fork(p,i)
        return hinge(thumb(p,i),[box('tongue',[l,h*.05,w*.116],[l*.5,0,0])],[-.064,.047],i)
      })]
    case 'musicbox':{
      const {r,hub}=barrel(p)
      const end=hub[2]+r*1.046,back=w*.344
      return [base(box('case',[d,h*.231,w],[0,h*.1155,0]),
        ...sides.map(a=>box('bearing',[d*.059,h*.526,r*.796],[hub[0]+a*d*.339,h*.456,hub[2]])),
        box('comb',[d*.548,h*.464,w*.199],[hub[0],h*.472,w*.347]),
        box('tines',[d*.542,h*.036,back-end],[hub[0],h*.645,(back+end)*.5])),
        hinge(hub,[disc('cylinder',r*2,d*.606,[0,0,0],across,80),
          disc('handle',r*1.875,d*.041,[d*.438,0,0],across,1)],undefined,0,[1,0,0]),
        {...slide(button(p),[0,1,0],[-h*.195,0],[
          disc('key',d*.144,h*.111,[0,0,0]),
          disc('lever',d*.035,h*.529,[0,-h*.23,0]),
        ],1),massShare:.193}]
    }
    case 'maraca':{
      const orient=(x:number):V3=>[d*x*Math.cos(lean),d*x*Math.sin(lean),0]
      return [free([0,d*(.0635+.44*Math.sin(lean)),0],[
        disc('stick',d*.101,d*.588,orient(-.144),turn(lean-Math.PI/2),3),
        ball('knob',d*.127,orient(-.44),2),
        ball('gourd',d*.422,orient(.291),11),ball('neck',d*.303,orient(.161),5),
      ])]
    }
    case 'singingbowl':return [base(
      disc('foot',d*.66,h*.156,[0,h*.078,0]),
      disc('bowl',d*.819,h*.154,[0,h*.191,0]),
      ...wall('rim',d*.407,d*.048,h*.34,h*.224,28),
      ...wall('rim',d*.447,d*.049,h*.491,h*.182,28),
      ...wall('rim',d*.479,d*.031,h*.779,h*.442,32))]
  }
  throw Error('Missing musical instrument')
  function hingeHead(){
    return slide([0,h*.98,0],[0,1,0],[-h*.264,h*.045],[disc('skin-drum',d*.899,h*.05,[0,0,0])])
  }
}
