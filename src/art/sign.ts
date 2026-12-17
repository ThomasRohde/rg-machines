import type { BodySpec,Part } from '../model.ts'
import { cards,showY,signStock } from '../props/curtain-layout.ts'
import { across,sides } from '../props/rig.ts'
import { connectors } from './circuit.ts'
import type { Build } from './craft.ts'
import { inlaid,type Plate } from './joinery.ts'
import { letter } from './lettering.ts'

/** One pawl and one two-sided leaf per character. At the top the front
 * finishes READY. At the bottom the reverse finishes the new word. */
export function display(b:Build,p:Part,body:BodySpec){
  const text=p.message!,ready='*READY*'
  const {length:d}=p,h=showY(p)
  const {r,width,pitch,half,axle,gap,lip,slot,shoulder,x}=signStock(p)
  const start=Math.floor((cards-text.length)/2)
  const size=Math.min(.762*width,1.58*r)
  const height=Math.min(1.52*r,1.9*size),split=half*2.25
  const print=(i:number,side:1|-1,offset:number,showing:boolean,reverse=false)=>(f:Plate)=>{
    const scale=reverse?-1:1
    letter(f,showing?ready[i]:text[i-start],0,side*(split-offset)*scale,
      size*scale,height*scale,showing?'sunflower':'warmWhite','midnight',side)
  }
  if(body.motion!=='fixed'){
    const i=Number(body.key.split(':').at(-1)),a=(gap+r)*.5
    inlaid(b,[width,r-gap,half*2],[0,a,0],'midnight',half*.33,{
      front:print(i,1,a,true),back:print(i,-1,a,false,true),
    })
    b.at([0,0,0],across,()=>b.cylinder(axle,pitch-.00084,[0,0,0],'midnight',36))
    return
  }

  connectors(b,p)
  const m=p.material,foot=h-r*1.092
  // The tenons enter the bottom rail. The caps reach the shelf, clear of
  // its four corner bolts, even on the narrowest board.
  for(const s of sides){
    const u=d*.439*s
    b.box([.023,foot-.012,.025],[u,(foot+.012)*.5,-.021],m,.00145)
    const cap=Math.min(.014,(foot-.012)*.32)
    for(const y of [.012+cap*.5,foot-cap*.5]){
      b.box([.028,cap,.031],[u,y,-.021],'brass',.00135)
      b.box([.0284,cap*.345,.0314],[u,y,-.021],'green',.0007)
    }
    const ends=(f:Plate)=>{
      const bolt=Math.min(.0066*d,r*.066)
      for(const a of sides)f.screw(0,a*.907*r,bolt,'bronze')
      f.line(0,0,bolt*.48,r*1.443,'brass')
    }
    inlaid(b,[d*.047,2.184*r,.0415],[s*d*.4765,h,-.01575],m,.0018,{front:ends,back:ends},3)
    const rim=(f:Plate)=>f.line(0,0,d*.891,r*.018,'brassRim')
    inlaid(b,[d*.906,r*.078,.0415],[0,h+s*r*1.053,-.01575],'brass',
      .008*r,{front:rim,back:rim})
  }
  inlaid(b,[d*.906,r*2.028,.021],[0,h,-.026],m,.0015,{
    back:f=>{
      for(const s of sides)for(const a of sides)f.screw(s*.411*d,a*r*.787,.0048*d,'brass')
      f.line(0,0,d*.664,r*.025,'ebony')
    },
  })
  b.box([d*.903,2*r,.0095],[0,h,-.01075],'soot',.00053)
  for(let i=0;i<cards;i++){
    const a=(r+slot)*.5
    for(const s of [-1,1] as const)inlaid(b,[width,r-slot,.006-lip],[x(i),h+s*a,-(.006+lip)*.5],
      'midnight',.33*half,{front:print(i,s,a,s<0)})
  }
  // Common brass stiles carry the ends of two neighbouring pins. The
  // bearing is on the centre line rather than hanging on a moving flap.
  for(let i=0;i<=cards;i++){
    const u=x(i-.5)
    b.box([2*shoulder,r*2.028,.006+half*.54],[u,h,(-.006+half*.54)*.5],
      'bronze',Math.min(.00034,shoulder*.32))
    b.at([u,h,0],across,()=>{
      b.cylinder(1.75*axle,shoulder*2,[0,0,0],'brass',40)
      b.cylinder(1.82*axle,shoulder*.73,[0,0,0],'brassRim',40)
    })
  }
}
