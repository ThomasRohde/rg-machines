import type { BodySpec,Part } from '../model.ts'
import { face,rotateX,sides } from '../props/rig.ts'
import { eyeSpacing,playingSkin,slings } from '../props/resonators.ts'
import type { Build } from './craft.ts'
import { finishTurning } from './turning.ts'

function cradle(b:Build,p:Part){
  const d=p.length,h=p.height,gong=p.kind==='gong'
  for(const a of sides){
    const z=d*.626*a
    b.box([d*.54,d*.081,d*.227],[0,d*.0405,z],'maple',d*.018,4)
    for(const s of sides)b.screw([s*d*.174,d*.081,z],d*.034)
    const start=d*.078,end=h+d*.039
    b.box([d*.103,end-start,d*.094],[0,(start+end)/2,z],'walnut',d*.009,3)
    for(const y of [d*.113,h-d*.009]){
      b.box([d*.122,d*.059,d*.117],[0,y,z],'brass',d*.006,3)
      b.box([d*.124,d*.014,d*.119],[0,y,z],'bronze',d*.004)
    }
    b.screw([0,h+d*.108,z],d*.031)
  }
  b.box([d*.118,d*.076,d*1.479],[0,h+d*.07,0],'walnut',d*.011,3)
  for(const a of sides){
    b.box([d*.12,d*.078,d*.026],[0,h+d*.07,d*.728*a],'brass',d*.007,3)
    b.box([d*.12,d*.078,d*.01],[0,h+d*.07,d*.697*a],'bronze',d*.003)
  }

  // Bifurcated supports leave a slot for each sling. The pin runs
  // through both cheeks on the exact centre line of the revolute joint.
  for(const at of gong?[-eyeSpacing,eyeSpacing]:[0]){
    const z=d*at
    b.at([0,h,z],face,()=>b.cylinder(d*.011,d*.092,[0,0,0],'steel'))
    for(const a of sides){
      b.box([d*.062,d*.067,d*.027],[0,h+d*.009,z+d*.03*a],'bronze',d*.01,4)
      b.screw([0,h,z+d*.0435*a],d*.018,rotateX(a*Math.PI/2))
    }
  }
}

function pedestal(b:Build,p:Part){
  const d=p.length,h=p.height
  b.turn([[0,0],[d*.231,0],[d*.25,d*.004],[d*.257,d*.013],[d*.257,d*.035],
    [d*.252,d*.046],[d*.235,d*.055],[0,d*.055]],'walnut',96)
  for(const s of sides)b.screw([d*.181*s,d*.055,0],d*.031)
  const base=d*.055,top=h-d*.036,y=(u:number)=>base+(top-base)*u
  b.turn([[d*.092,base-d*.003],[d*.092,d*.073],[d*.084,d*.084],[d*.059,d*.094],
    [d*.046,d*.107],[d*.046,y(.54)],[0,y(.54)]],'brass')
  b.cylinder(d*.054,y(.59)-y(.49),[0,y(.54),0],'bronze')
  b.turn([[d*.026,y(.58)],[d*.026,top-d*.042],[d*.023,top-d*.032],
    [d*.017,top-d*.026],[d*.017,top],[0,top]],'satin')
}

export function drawResonator(b:Build,p:Part,body:BodySpec){
  if(p.kind!=='singingbowl'&&body.motion==='fixed'){
    if(p.kind==='cymbal')pedestal(b,p)
    else cradle(b,p)
    return
  }
  finishTurning(b,playingSkin(p)!)
  if(p.kind==='gong'||p.kind==='triangle')
    for(const sling of slings(p))finishTurning(b,sling)
}
