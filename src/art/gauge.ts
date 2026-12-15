import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { dialStop,dialTurn,dialY,peakForce,ringHeight } from '../props/wire-layout.ts'
import { sides,yaw } from '../props/rig.ts'
import { Build,front } from './craft.ts'
import { drive,layer } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

type Pair=[number,number]
const pi=Math.PI
const circle=(r:number):Pair[]=>Array.from({length:128},(_,i)=>
  [r*Math.cos(i*pi/64),r*Math.sin(i*pi/64)])

/** Cut the graduations and lettering into one face. Short, mitred strokes
 * share no overlapping corners, even at the smallest dial diameter. */
export function numerals(panel:Plate,text:string,x:number,y:number,width:number,ink:Surface='ink'){
  const glyphs=['abcefg','cf','acdeg','acdfg','bcdf','abdfg','abdefg','acf','abcdefg','abcdfg']
  const lines=[[0,1],[-.475,.5],[.475,.5],[0,0],[-.475,-.5],[.475,-.5],[0,-1]]
  const step=(c:string)=>c==='.'?.562:1.415
  let at=x-.5*width*Array.from(text).reduce((n,c)=>n+step(c),0)
  for(const digit of text){
    const dx=width*step(digit)*.5
    at+=dx
    if(digit==='.')panel.disk(at,y-width*.949,width*.121,ink,undefined,12)
    else for(const stroke of glyphs[Number(digit)]){
      const [a,c]=lines[stroke.charCodeAt(0)-97]
      const path:Pair[]=[[-.441,0],[-.346,.095],[.346,.095],[.441,0],[.346,-.095],[-.346,-.095]]
      panel.insert(path.map(([u,v])=>[at+width*(a+(a?v:u)),y+width*(c+(a?u:v))]),ink)
    }
    at+=dx
  }
}

function scale(b:Build,p:Part){
  const l=p.length
  const face=new Plate(b,0,0,circle(l*.445))
  for(let i=0;i<=40;i++){
    const a=pi*1.5*(i/40-.5),x=Math.sin(a),y=Math.cos(a)
    const r=i%5?.395:i%10?.374:.348,d=i%5?.0037:.009
    face.insert(([[-d,r],[d,r],[d,.425],[-d,.425]] as Pair[])
      .map(([u,v])=>[l*(v*x+u*y),l*(v*y-u*x)]),i>=34?'scarlet':'ink')
  }
  for(const s of [-1,0,1]){
    const value=(s+1)*peakForce(p)*.5
    const text=String(Number(value.toPrecision(3)))
    numerals(face,text,l*s*.136,l*(s?-.307:.249),l*Math.min(.034,(s?.129:.20)/text.length))
  }
  // Newton symbol and mounting screws, below the short counterbalance.
  face.insert(([[0,0],[0,1],[.18,1],[.59,.334],[.59,1],[.78,1],[.78,0],[.6,0],[.19,.67],[.19,0]] as Pair[])
    .map(([x,y])=>[(x-.39)*l*.082,(y*.082-.216)*l]),'ink')
  for(const s of sides)face.screw(s*l*.076,-l*.238,l*.016,'bronze')
  face.circle(0,0,.026*l)
  face.flat('parchment')
}

export function drawScale(b:Build,p:Part,body:BodySpec){
  const l=p.length,y=dialY(p)
  if(body.motion!=='fixed'){
    // A transverse pin carries the cord at its recorded eye. The cord
    // hangs between the cheeks instead of passing through a closed ring.
    const tip=p.height*.447
    b.turn([[.041*l,.114*l],[.041*l,tip],[0,tip]],'brass',64)
    b.turn([[0,.073*l],[.056*l,.073*l],[.061*l,.08*l],
      [.061*l,.103*l],[.052*l,.114*l],[.041*l,.114*l]],'bronze')
    for(const s of sides){
      b.at([s*l*.095,0,0],yaw(s*pi/2),()=>{
        inlaid(b,[l*.087,l*.139,.048*l],[0,.0285*l,0],'brass',.011*l,{
          front:plate=>plate.screw(0,-l*.0285,l*.024,'bronze'),
        })
      })
    }
    b.box([l*.211,.034*l,.086*l],[0,.085*l,0],'brass',.009*l)
    b.at([0,0,0],yaw(pi/2),()=>b.at([0,0,0],front,()=>{
      b.turn([[.022*l,-.073*l],[.022*l,.073*l]],'steel')
    }))
    return
  }
  const coat=p.material==='red'?'scarlet':'brass'
  const lower=dialStop(p)
  // Bored guide, lip and sliding brass rod. The barrel seats into
  // the back of the dial and never travels across the printed face.
  b.turn([[.044*l,lower+.066*l],[.044*l,lower],[.123*l,lower],
    [.132*l,lower+.012*l],[.132*l,lower+.038*l],[.117*l,lower+.046*l]],'bronze',64)
  b.turn([[.117*l,lower+.046*l],[.117*l,y-.465*l]],'satin',64)
  b.at([0,y,0],front,()=>{
    b.turn([[.434*l,-.265*l],[.455*l,-.265*l],[.481*l,-.254*l],[.5*l,-.226*l],
      [.5*l,-.148*l]],'bronze',128)
    b.turn([[.5*l,-.148*l],[.5*l,.152*l]],coat,128)
    b.turn([[.5*l,.152*l],[.5*l,.214*l],[.493*l,.243*l],[.472*l,.265*l],
      [.457*l,.265*l],[.445*l,.249*l],[.445*l,.186*l]],'spunGold',128)
    b.turn([[.026*l,.18*l],[.026*l,.211*l]],'bronze')
  })
  b.at([0,y,-.265*l],yaw(pi),()=>{
    const rear=new Plate(b,0,0,circle(.434*l))
    rear.disk(0,0,.329*l,'bronze',rim=>rim.disk(0,0,.303*l,coat,undefined,96),96)
    for(let i=0;i<6;i++)rear.screw(.381*l*Math.sin(i*pi/3),.381*l*Math.cos(i*pi/3),.021*l,'satin')
    rear.flat(coat)
  })
  b.at([0,y,.186*l],undefined,()=>scale(b,p))
  b.turn([[.044*l,y+l*.481],[.044*l,y+l*.552],[0,y+l*.552]],'bronze')
  b.at([0,y+l*.638,0],front,()=>{
    b.turn(([[.074,-.014],[.081,-.025],[.099,-.025],[.112,-.013],
      [.112,.014],[.101,.025],[.081,.025],[.074,.015],[.074,-.014]] as Pair[])
      .map(([r,v])=>[r*l,v*l]),'satin',72)
  })
}

/** Indexed from the recorded hook, independent of playback direction. */
export function playScale(g:T.Group,p:Part){
  const l=p.length
  const needle=layer(g,b=>{
    // Two tapered halves on a single arbor, with room in front of the ink.
    const path=new T.Shape()
    path.moveTo(-.016*l,-.105*l)
    path.lineTo(.016*l,-.105*l)
    path.lineTo(.012*l,.078*l)
    path.lineTo(0,.387*l)
    path.lineTo(-.012*l,.078*l)
    path.closePath()
    b.add(new T.ExtrudeGeometry(path,{depth:.012*l,bevelEnabled:false}),'scarlet')
    b.screw([0,0,l*.012],.043*l,front,'brassRim')
  })
  needle.position.set(0,dialY(p),l*.211)
  drive(g,p,(part,groups)=>{
    const hook=groups.get(part.id+':0')
    const y=hook?hook.position.y-g.position.y:ringHeight(p)
    needle.rotation.z=dialTurn(part,y)
  })
}
