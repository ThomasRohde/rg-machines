import type {BodySpec,Part,V3} from '../model.ts'
import {canopy,celluloid,dart,inflation,shrouds} from '../props/flight.ts'
import {sides} from '../props/rig.ts'
import type {Build} from './craft.ts'
import {solid,tube} from './detail.ts'
import {milled} from './gears.ts'
import {inlaid,type Plate} from './joinery.ts'
import {finishTurning} from './turning.ts'

export function flight(b:Build,p:Part,body:BodySpec){
  const d=p.length,w=p.width
  switch(p.kind){
    case 'pingpong':return finishTurning(b,celluloid(p))
    case 'glider':return milled(b,dart(p).s)
    case 'balloon':
      finishTurning(b,inflation(p))
      // Each end disappears into the cinch, clear of the inflated shell.
      for(const sign of sides){
        const path:V3[]=[[.018,-.518,.005],[.069,-.509,.008],[.115,-.506,.007],
          [.126,-.522,.003],[.111,-.541,-.004],[.065,-.54,-.007],[.019,-.526,-.004]]
        tube(b,path.map(([x,y,z])=>[x*d*sign,y*d,z*d]),.0058*d,'brassRim',36)
      }
      break
    case 'parachute':{
      const ribbon=(face:Plate)=>{
        for(const x of sides)face.line(w*.297*x,0,w*.093,w*.87,'brass')
        face.disk(0,0,w*.186,'brass',disc=>disc.disk(0,0,w*.139,'bronze'))
      }
      const mark=(face:Plate)=>{
        face.disk(0,0,w*.211,'brassRim',disc=>{
          disc.disk(0,0,w*.171,p.material==='red'?'bunting':'denim',ink=>{
            ink.insert(Array.from({length:10},(_,i)=>{
              const a=i*Math.PI/5,r=w*(i%2?.064:.143)
              return [Math.sin(a)*r,Math.cos(a)*r]
            }),'sailcloth')
          })
        })
      }
      inlaid(b,[w,w,w],[0,w*.5,0],'walnut',w*.053,{
        top:mark,bottom:mark,left:ribbon,right:ribbon,front:ribbon,back:ribbon,
      })
      for(const s of body.shapes){
        if(s.tag==='ear'||s.tag==='handle'||s.tag==='stay')solid(b,s,'brass')
        if(s.tag==='shroud')solid(b,s,'cord')
      }
      for(const {peg,lug,hem,head} of shrouds(p)){
        b.ball(lug,peg,'brass',24)
        b.ball(d*.0061,hem,'linen',20)
        b.ball(d*.0061,head,'brass',20)
      }
      const h=p.height
      b.at([0,h,0],undefined,()=>{
        b.turn([[0,.234*d],[.061*d,.234*d],[.074*d,.238*d],[.077*d,.243*d],
          [.077*d,.264*d],[.073*d,.268*d],[.066*d,.27*d],[0,.27*d]],'bronze',64)
        b.cylinder(d*.079,d*.004,[0,d*.243,0],'brassRim',64)
      })
      finishTurning(b,canopy(p))
      break
    }
  }
}
