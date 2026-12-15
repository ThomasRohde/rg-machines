import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig.ts'
import { barrel, board, button, clapper, fork, lean, pins, wires } from '../props/music-layout.ts'
import { scale } from '../props/music.ts'
import { Build } from './craft.ts'
import { drive, layer, ring, solid, stock, tube } from './detail.ts'

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material
const trim=(p:Part)=>p.material==='brass'?'bronze':'brass'
function suspended(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material
  const gong=p.kind==='gong'
  if(body.motion==='fixed'){
    stock(b,p,body,{pillar:'walnut',beam:'walnut',shoe:'maple'})
    for(const s of sides){
      for(const a of sides)b.screw([a*d*.17,d*.082,d*s*.626],d*.036)
      for(const y of [d*.123,h-d*.06])
        b.box([d*.122,d*.054,d*.117],[0,y,d*.626*s],'brass')
      b.screw([0,h+d*.09,s*d*.626],d*.038)
      b.box([d*.111,d*.092,d*.037],[0,h+.053*d,d*.201*s],'bronze')
    }
    b.at(zero,face,()=>b.cylinder(d*.011,d*.446,[0,0,-h],'brass'))
    return
  }
  if(!gong){
    const path=wires(d)
    for(const s of body.shapes)solid(b,s,m)
    for(const v of path)b.ball(d*.029,v,m,24)
    tube(b,[[0,0,-d*.044],[d*.039,-d*.11,0],[-d*.036,-d*.104,0],[0,0,d*.044]],d*.011,'bunting')
    return
  }
  b.at([0,-d*.643,0],across,()=>{
    b.turn([[0,-d*.094],[d*.068,-d*.076],[d*.113,-d*.031],[d*.429,-d*.018],[d*.483,-d*.011],
      [d*.497,d*.014],[d*.499,d*.053],[d*.473,d*.053],[d*.459,d*.018],[d*.132,d*.022],
      [d*.079,d*.063],[0,d*.072]],p.material==='brass'?'spunGold':m,72)
    for(const r of [.151,.163,.36,.443,.453])
      ring(b,[0,-d*(.031-.039*(r-.113)),0],d*r,d*.0042,trim(p),face,64)
    for(let i=0;i<24;i++)b.at(zero,yaw(tau*i/24),()=>{
      b.box([d*.012,d*.008,d*(i%3?.031:.057)],[0,-d*.022,d*.402],trim(p))
    })
    ring(b,[0,d*.051,0],d*.49,d*.011,trim(p),face,64)
    ring(b,[0,d*.022,0],d*.32,d*.006,trim(p),face)
  })
  for(const s of sides){
    tube(b,[[0,0,d*.199*s],[-d*.028,-d*.119,d*.244*s],
      [-d*.026,-d*.271,d*.284*s],[d*.024,-d*.268,d*.284*s],[0,0,d*.198*s]],d*.009,'bunting',26)
    b.ball(d*.026,[0,-d*.255,d*.282*s],'bronze',16)
  }
}

function drums(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=colour(p)
  if(p.kind==='snare'){
    if(body.motion!=='fixed'){
      b.cylinder(d*.452,h*.051,zero,'sailcloth',56)
      ring(b,[0,h*.026,0],d*.41,d*.004,'linen',face)
      ring(b,[0,h*.026,0],d*.39,d*.002,'linen',face)
      return
    }
    b.turn([[d*.45,h*.071],[d*.493,h*.071],[d*.493,h*.981],[d*.459,h*.981],[d*.45,h*.071]],m,60)
    b.cylinder(d*.427,h*.084,[0,h*.042,0],'walnut')
    for(const y of [.109,.938]){
      b.at([0,h*y,0],undefined,()=>b.turn([[d*.454,-h*.043],[d*.507,-h*.043],[d*.507,h*.047],
        [d*.451,h*.047],[d*.454,-h*.043]],'steel'))
      ring(b,[0,h*y,0],d*.508,d*.006,'brass',face)
    }
    for(let j=0;j<10;j++)b.at(zero,yaw(tau*j/10),()=>{
      b.cylinder(d*.012,h*.827,[0,h*.523,d*.504],'steel',12)
      b.cylinder(d*.026,h*.256,[0,h*.511,d*.502],'brass',10)
      b.screw([0,h*.989,d*.493],d*.022,undefined,'steel')
      if(j%2===0)b.screw([0,h*.38,d*.499],d*.037,face)
    })
    return
  }
  // Bent wood with ten open slots for the paired brass jingles.
  const n=10
  for(const s of sides){
    const y=s*h*.399
    b.turn([[d*.42,y-h*.101],[d*.496,y-h*.101],[d*.496,y+h*.101],[d*.42,y+h*.101],[d*.42,y-h*.101]],m,56)
    ring(b,[0,y,0],d*.497,d*.007,'brass',face,56)
  }
  for(let i=0;i<n;i++)b.at(zero,yaw(i*tau/n),()=>{
    b.cylinder(d*.008,h*.76,[0,0,d*.464],'bronze')
    b.at(zero,yaw(pi/n),()=>{
      b.box([d*.079,h*.77,d*.077],[0,0,d*.453],m,d*.014)
      b.screw([0,0,d*.494],d*.022,face)
    })
  })
}

function shells(b:Build,p:Part,body:BodySpec){
  const d=p.length,a=clapper(p),w=p.width,m=colour(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{shell:false,foot:'ebony',pin:'steel'})
    b.at([d*.057,a*1.59,0],undefined,()=>{
      b.turn([[0,-a*.66],[w*.219,-a*.666],[w*.341,-a*.47],[w*.429,-a*.016],
        [w*.456,a*.538],[w*.45,a*.72],[w*.374,a*.72],[w*.366,a*.462],
        [w*.291,a*.081],[w*.175,-a*.311],[0,-a*.32]],m)
      ring(b,[0,a*.33,0],w*.448,a*.059,'brass',face)
    })
    for(const s of sides){
      b.box([d*.091,a*2.311,w*.092],[-d*.371,a*1.979,w*.296*s],'brass')
      b.screw([-d*.371,a*2.944,w*.358*s],d*.049,rotateX(s*pi*.5),'bronze')
      b.screw([d*.427,a*.948,w*.384*s],d*.026)
    }
  }else{
    stock(b,p,body,{leaf:m,shell:false})
    b.at(zero,face,()=>b.cylinder(d*.066,w*.388,zero,m))
    b.at([d*.428,d*.135,0],turn(.304),()=>{
      b.turn([[0,a*.223],[w*.234,a*.163],[w*.32,-a*.182],[w*.36,-a*.631],
        [w*.443,-a*.631],[w*.458,-a*.512],[w*.42,-a*.064],[w*.344,a*.342],
        [w*.244,a*.547],[w*.11,a*.624],[0,a*.64]],m)
      ring(b,[0,-a*.464,0],w*.451,a*.047,'brass',face)
      for(const r of [.134,.161])ring(b,[0,a*.609,0],w*r,w*.009,'maple',face)
      b.screw([0,a*.619,0],w*.058)
    })
  }
}

function cymbal(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material==='brass'?'spunGold':'satin'
  if(body.motion==='fixed'){
    stock(b,p,body,{mast:'steel',foot:'walnut'})
    for(const s of sides)b.screw([d*.181*s,d*.054,0],d*.031)
    b.cylinder(d*.046,h*.538,[0,h*.314,0],'brass')
    b.cylinder(d*.054,h*.072,[0,h*.568,0],'bronze')
    return
  }
  b.turn([[d*.023,-d*.007],[d*.091,-d*.011],[d*.188,-d*.042],[d*.494,-d*.062],
    [d*.498,-d*.056],[d*.493,-d*.047],[d*.373,-d*.037],[d*.165,-d*.007],
    [d*.115,d*.009],[d*.088,d*.039],[d*.055,d*.048],[d*.023,d*.048]],m,68)
  for(const a of [.18,.21,.23,.26,.29,.311,.38,.413,.45,.46,.472])
    ring(b,[0,d*(.016-a*.129),0],a*d,d*.00245,trim(p),face,60)
  b.cylinder(d*.046,d*.026,[0,d*.057,0],'rubber')
  b.screw([0,d*.069,0],d*.037,undefined,'steel')
}

function shaker(b:Build,p:Part){
  const d=p.length,m=colour(p)
  b.at(zero,turn(lean),()=>b.at(zero,across,()=>{
    b.turn([[0,-d*.501],[d*.038,-d*.491],[d*.06,-d*.46],[d*.063,-d*.431],
      [d*.05,-d*.387],[d*.048,-d*.309],[d*.051,d*.119],[0,d*.146]],'maple')
    for(const j of [0,1,6,7])ring(b,[0,d*(-.373+.034*j),0],d*.049,d*.008,m,face)
    b.cylinder(d*.068,d*.081,[0,d*.018,0],'brass')
    b.turn([[0,d*.039],[d*.096,d*.043],[d*.131,d*.076],[d*.194,d*.18],[d*.208,d*.247],
      [d*.211,d*.295],[d*.205,d*.342],[d*.178,d*.404],[d*.124,d*.459],[d*.063,d*.489],
      [0,d*.502]],m,48)
    b.turn([[d*.202,d*.211],[d*.213,d*.274],[d*.212,d*.321],[d*.2,d*.361]],'sunflower')
    for(const y of [.205,.355])ring(b,[0,d*y,0],d*.201,d*.008,'ivory',face)
    for(let i=0;i<14;i++)b.at(zero,yaw(i*tau/14),()=>{
      b.at([0,d*.282,d*.213],turn(pi*.25),()=>{
        b.box([d*.052,d*.052,d*.006],zero,i%2?'scarlet':'teal')
      })
    })
  }))
}

function bowl(b:Build,p:Part){
  const d=p.length,h=p.height,m=p.material
  b.cylinder(d*.328,h*.15,[0,h*.075,0],'bunting',48)
  ring(b,[0,h*.075,0],d*.302,h*.073,'bunting',face)
  b.turn([[0,h*.123],[d*.334,h*.122],[d*.397,h*.18],[d*.451,h*.355],[d*.479,h*.521],
    [d*.496,h*.84],[d*.493,h*.978],[d*.484,h],[d*.467,h],[d*.459,h*.969],[d*.46,h*.76],
    [d*.438,h*.535],[d*.387,h*.351],[d*.352,h*.285],[d*.278,h*.259],[0,h*.235]],m,72)
  for(const a of [.614,.647,.882,.921,.953]){
    const r=d*(a>.78?.495:.485)
    ring(b,[0,h*a,0],r,d*.0046,trim(p),face,64)
  }
  for(const r of [.093,.107,.253])ring(b,[0,h*(.236+r*.084),0],r*d,d*.0055,trim(p),face)
  for(let i=0;i<16;i++)b.at(zero,yaw(i*tau/16),()=>{
    ring(b,[0,h*.776,d*.493],Math.min(d*.047,h*.083),d*.004,trim(p))
    b.screw([0,h*.776,d*.493],d*.014,face,trim(p))
  })
}

function thumbPiano(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,w=p.width,m=colour(p)
  if(body.motion==='fixed'){
    const y=board(p),lip=Math.min(y*.031,w*.019),r=Math.min(w*.302,d*.228)
    b.box([d,y*.806,w],[0,y*.403,0],m,lip*2)
    const plate=new T.Shape()
    const x=d*.495-lip,z=w*.495-lip
    plate.moveTo(-x,-z)
    plate.lineTo(x,-z)
    plate.lineTo(x,z)
    plate.lineTo(-x,z)
    plate.closePath()
    const vent=new T.Path()
    vent.absarc(d*.091,0,r,0,tau,true)
    plate.holes.push(vent)
    b.add(new T.ExtrudeGeometry(plate,{depth:y*.198-2*lip,bevelSegments:2,bevelSize:lip,bevelThickness:lip})
      .rotateX(-pi*.5).translate(0,y*.802+lip,0),m)
    b.cylinder(r,y*.017,[d*.091,y*.806,0],'soot',48)
    b.box([d*1.001,y*.041,w*1.001],[0,y*.118,0],'maple',d*.021)
    for(const s of sides)b.box([d*.918,y*.013,w*.013],[0,y,w*s*.455],'brass')
    for(const f of [1.029,1.122,1.18])ring(b,[d*.091,y,0],r*f,r*.023,'maple',face)
    const top=h*1.069
    b.box([d*.097,top-y,w*.924],[-d*.362,(y+top)*.5,0],'bronze',h*.017)
    for(const s of sides)b.screw([-d*.362,top,w*.439*s],d*.019)
    b.at([-d*.355,h*1.091,0],face,()=>b.cylinder(h*.024,w*.886,zero,'brass'))
  }else{
    const i=Number(body.key.split(':').at(-1))
    const l=fork(p,i)
    b.box([l,h*.049,w*.115],[l*.5,0,0],'satin',h*.019)
    b.box([w*.071,h*.051,w*.116],[l-w*.047,0,0],i===2?'bunting':'brass')
    for(let n=0;n<3;n++)b.box([d*.006,h*.056,w*.108],[d*(.079+n*.015),0,0],'bronze')
  }
}

function cylinder(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,w=p.width
  const {r,hub,lane}=barrel(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{comb:false,tines:false,bearing:'brass'})
    b.box([d*.541,h*.292,w*.192],[hub[0],h*.369,w*.347],'bronze')
    for(const s of sides){
      b.box([d*1.001,h*.014,w*1.001],[0,h*(.112+.076*s),0],'brass',h*.006)
      for(const z of sides)b.screw([s*d*.437,h*.231,z*w*.418],d*.021)
      const x=hub[0]+s*d*.339
      b.at([x,hub[1],hub[2]],across,()=>b.cylinder(r*.402,d*.064,zero,'bronze'))
      b.box([d*.077,h*.066,r*.912],[x,h*.248,hub[2]],'bronze')
    }
    const [x,,z]=button(p)
    b.cylinder(d*.036,h*.313,[x,h*.381,z],'brass')
    b.cylinder(d*.049,h*.069,[x,h*.264,z],'bronze')
    b.box([d*.547,h*.122,w*.143],[hub[0],h*.569,w*.346],'steel')
    b.box([d*.533,h*.066,w*.073],[hub[0],h*.678,w*.363],'brass')
    for(const s of [-1,0,1])b.screw([hub[0]+s*d*.244,h*.71,w*.363],d*.024,undefined,'steel')
    return
  }
  if(body.motion==='slide'){
    stock(b,p,body,{lever:'steel',key:'scarlet'})
    ring(b,[0,h*.055,0],d*.061,d*.006,'brass',face)
    b.cylinder(d*.026,h*.009,[0,h*.056,0],'ivory')
    return
  }
  b.at(zero,across,()=>{
    b.cylinder(r,d*.605,zero,'brass',72)
    b.cylinder(r*.175,d*.744,zero,'steel')
    for(const s of sides){
      b.cylinder(r*1.048,d*.014,[0,s*d*.292,0],'bronze',72)
      b.cylinder(r*.873,d*.022,[0,s*d*.296,0],'brassRim',60)
      for(const a of [.84,.65,.345])ring(b,[0,d*s*.308,0],r*a,r*.022,'brass',face)
    }
    for(let i=0;i<scale.length+1;i++)ring(b,[0,lane(i-.5),0],r,r*.009,'brassRim',face)
    // The bow of the winding key sits beyond the outboard bearing.
    b.cylinder(r*.139,d*.074,[0,d*.406,0],'steel')
    b.box([r*1.17,d*.034,r*.159],[0,d*.438,0],'brass')
    for(const s of sides)ring(b,[s*r*.622,d*.438,0],r*.281,r*.089,'brass',face)
  })
  const stud=Math.min(d*.009,r*.053)
  for(const pin of pins)b.at([lane(pin.key),0,0],rotateX(-pin.turn*tau),()=>{
    b.at([0,0,r*1.042],face,()=>b.cylinder(stud,r*.124,zero,'steel',12))
    b.ball(stud,[0,0,r*1.1],'steel',12)
  })
}

export function drawMusic(b:Build,p:Part,body:BodySpec){
  switch(p.kind){
    case 'gong':case 'triangle':return suspended(b,p,body)
    case 'snare':case 'tambourine':return drums(b,p,body)
    case 'castanets':return shells(b,p,body)
    case 'cymbal':return cymbal(b,p,body)
    case 'kalimba':return thumbPiano(b,p,body)
    case 'musicbox':return cylinder(b,p,body)
    case 'maraca':return shaker(b,p)
    case 'singingbowl':return bowl(b,p)
  }
}

export function playMusic(g:T.Group,p:Part,body:BodySpec){
  const box=p.kind==='musicbox'
  if(box ? body.motion!=='fixed' : p.kind!=='tambourine')return
  const d=p.length,h=p.height,w=p.width
  const {r,hub,lane}=barrel(p)
  const span=w*.33-hub[2]-r*1.046
  const pieces=Array.from({length:box?scale.length:10},(_,i)=>{
    const piece=layer(g,b=>{
      if(box){
        b.box([d*.046,h*.032,span],[0,0,-span*.5],'satin',h*.009)
        b.box([d*.046,h*.046,span*.061],[0,0,-span*.964],'brassRim',h*.007)
      }else for(const s of sides){
        b.at([0,h*.048*s,d*.464],rotateX(pi*(s-1)*.5),()=>{
          b.turn([[d*.009,0],[d*.039,h*.021],[d*.095,-h*.051],[d*.095,-h*.02],
            [d*.04,h*.061],[d*.009,h*.042],[d*.009,0]],'brass',24)
        })
      }
    })
    if(box)piece.position.set(hub[0]+lane(i),hub[1],w*.33)
    else piece.rotation.y=i*tau/10
    return piece
  })
  const gap=Math.min(h*.156,(p.tune!.gap??0)*.0005)
  drive(g,p,(_,__,take,t)=>{
    pieces.forEach((piece,i)=>{
      const hit=take?.hits.findLast(e=>e.t<=t&&e.a===p.id&&e.type==='signal'&&(!box||e.note===i))
      const age=hit?t-hit.t:0
      if(box)piece.rotation.x=hit?-.127*Math.cos(age*134)*Math.exp(-age*18):0
      else piece.position.y=hit?gap*Math.cos(age*144+i*.8)*Math.exp(-age*16):0
    })
  })
}
