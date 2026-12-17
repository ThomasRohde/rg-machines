import type * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, rotateX, sides, turn } from '../props/rig.ts'
import { board, castanet, clack, clapAngle, fork, saddle, soundboard } from '../props/music-layout.ts'
import { drawBox,playBox } from './music-box.ts'
import { drawPercussion,playJingles } from './percussion.ts'
import { drawResonator } from './resonators.ts'
import { finishTurning } from './turning.ts'
import { Build } from './craft.ts'

const pi=Math.PI,zero:V3=[0,0,0]
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material
function shells(b:Build,p:Part,body:BodySpec){
  const d=p.length,w=p.width,m=colour(p)
  const {a,x,pivot,reach}=clack(p)
  const upper=body.motion!=='fixed'
  finishTurning(b,castanet(p,upper))
  if(!upper){
    const y=pivot[1]
    b.box([d,a*.95,w],[0,a*.475,0],'ebony',a*.137,4)
    b.box([d*1.001,a*.071,w*1.001],[0,a*.309,0],m,a*.029)
    b.at(pivot,face,()=>b.cylinder(d*.036,w*.708,zero,'steel',56))
    for(const s of sides){
      const z=w*.304*s
      b.box([d*.099,y-a*.945,w*.097],[x,(y+a*.945)/2,z],'brass',a*.124,3)
      b.at([x,y,z],face,()=>b.cylinder(d*.054,w*.101,zero,'brass',56))
      b.screw([x,y,w*.354*s],d*.049,rotateX(s*pi*.5),'bronze')
      b.box([d*.148,a*.17,w*.165],[x,a*1.034,z],'bronze',a*.051,3)
      for(const u of [-.443,.427])b.screw([u*d,a*.95,w*.411*s],d*.022)
    }
    return
  }
  // The tenon ends inside the outer wall, short of the hollow.
  const length=reach-d*.02
  b.at(zero,turn(clapAngle),()=>{
    b.box([length,a*.512,w*.201],[d*.02+length/2,-a*.143,0],m,a*.083,3)
  })
  b.at(zero,face,()=>{
    b.cylinder(d*.07,w*.443,zero,m,64)
    for(const s of sides){
      b.cylinder(d*.071,w*.018,[0,s*w*.197,0],'brass',64)
      b.cylinder(d*.053,w*.034,[0,s*w*.237,0],'bronze',48)
    }
  })
}

function thumbPiano(b:Build,p:Part,body:BodySpec){
  const h=p.height,w=p.width
  const {x,y,pin,top,face:width,key}=saddle(p)
  if(body.motion==='fixed'){
    finishTurning(b,soundboard(p))
    const deck=board(p)
    b.box([width,top-deck,w*.941],[x,(top+deck)*.5,0],'bronze',pin*.48,3)
    b.box([width*1.007,(top-deck)*.103,w*.943],[x,deck+(top-deck)*.29,0],'brass',pin*.19)
    b.at([x,y,0],face,()=>b.cylinder(pin,w*.893,zero,'steel',40))
    // Six bearings leave five independent gaps for the moving steels.
    for(let i=0;i<6;i++){
      const z=(i-2.5)*w*.172
      b.box([width*.635,y-top,w*.038],[x,(top+y)/2,z],'brass',pin*.24)
      b.at([x,y,z],face,()=>b.cylinder(width*.3175,w*.038,zero,'brass',48))
    }
    for(const a of sides)b.screw([x,y,w*.449*a],Math.min(width*.26,pin*1.4),rotateX(a*pi*.5),'steel')
    return
  }
  const i=Number(body.key.split(':').at(-1)),l=fork(p,i)
  const cap=Math.min(l*.118,w*.097),radius=Math.min(h*.011,key*.132,cap*.106)
  const border=i===2?'bunting':'brass'
  const split=l-cap
  const root=Math.max(pin*1.4,Math.min(h*.027,p.length*.022))
  b.at(zero,face,()=>b.cylinder(root,key,zero,'satin',48))
  b.box([split,h*.05,key],[split/2,0,0],'satin',radius,3)
  b.box([cap,h*.05,key],[l-cap/2,0,0],border,radius,3)
  // Scored marks sit flush across the playing end of each tongue.
  const stripe=Math.min(.01*l,key*.058)
  for(const a of [0,1,2])
    b.box([stripe,radius*.14,key*.634],[l*.162+3*a*stripe,h*.0249,0],'bronze',0)
}

export function drawMusic(b:Build,p:Part,body:BodySpec){
  switch(p.kind){
    case 'gong':case 'triangle':case 'singingbowl':case 'cymbal':return drawResonator(b,p,body)
    case 'snare':case 'tambourine':case 'maraca':return drawPercussion(b,p,body)
    case 'castanets':return shells(b,p,body)
    case 'kalimba':return thumbPiano(b,p,body)
    case 'musicbox':return drawBox(b,p,body)
  }
}

export function playMusic(g:T.Group,p:Part,body:BodySpec){
  if(p.kind==='tambourine')return playJingles(g,p)
  if(p.kind==='musicbox'&&body.motion==='fixed')playBox(g,p)
}
