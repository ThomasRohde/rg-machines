import type * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { lamp,shine } from './spotlight.ts'
import { globe } from './mirrors.ts'
import type { Build } from './craft.ts'
import { drape,frame } from './drapery.ts'
import { display } from './sign.ts'
import { turntable } from './turntable.ts'
import { bolts,crossing,tip } from './crossings.ts'
import { hoist,lift,sheaves,trolley } from './cableway.ts'
import { grips,slate } from './slate.ts'

export function drawCurtain(b:Build,p:Part,body:BodySpec){
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'trolley':return trolley(b,p,body)
    case 'lift':return lift(b,p,body)
    case 'drawbridge':case 'trapdoor':return crossing(b,p,body)
    case 'stage':return turntable(b,p,fixed)
    case 'disco':return globe(b,p,body)
    case 'curtains':return frame(b,p,body)
    case 'sign':return display(b,p,body)
    case 'clapper':return slate(b,p,fixed)
    case 'spotlight':return lamp(b,p)
  }
}

export function playCurtain(g:T.Group,p:Part,body:BodySpec){
  const fixed=body.motion==='fixed'
  if(p.kind==='trapdoor'&&fixed)bolts(g,p)
  if((p.kind==='trapdoor'||p.kind==='drawbridge'||p.kind==='stage')&&!fixed)tip(g,p)
  if(p.kind==='clapper'&&!fixed)grips(g,p)
  if(p.kind==='trolley' && !fixed)sheaves(g,p,body)
  if(p.kind==='lift' && fixed)hoist(g,p)
  if(p.kind==='curtains' && !fixed)drape(g,p,body)
  if(p.kind==='spotlight')shine(g,p)
}
