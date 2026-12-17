import type {Part} from '../model.ts'
import { face,rotateX,yaw } from '../props/rig.ts'
import type {Build} from './craft.ts'
import {Plate} from './joinery.ts'

const tau=2*Math.PI
const segments=192

/** Cut the brass and the enamel into the same flat face that supports
 * the cargo. A proud maker's mark can be higher than a marble's radius
 * on a large ballroom floor. Keep the outside profile on the same
 * stations as the lathe, including at the tick opposite the index. */
function faceplate(b:Build,p:Part,r:number){
  const edge=Array.from({length:segments},(_,i):[number,number]=>{
    const a=i*tau/segments
    return [r*Math.cos(a),r*Math.sin(a)]
  })
  const deck=new Plate(b,0,0,edge)
  deck.disk(0,0,r*.923,'spunGold',outer=>{
    outer.disk(0,0,r*.908,p.material,band=>{
      for(let i=0;i<24;i++){
        const a=tau*i/24
        // Keep the pip edges off the exact common tangent of
        // adjacent inlays when triangulating the narrow outer band.
        band.disk(r*.886*Math.sin(a),r*.886*Math.cos(a),r*.014,i?'brassRim':'scarlet',undefined,32)
      }
      band.disk(0,0,r*.863,'spunGold',inner=>{
        inner.disk(0,0,r*.849,p.material,stock=>{
          for(let i=0;i<24;i++){
            const a=tau*i/24,c=Math.cos(a),s=Math.sin(a)
            const mark=i%3?.059:.113
            stock.insert([[-.006,.819-mark],[.006,.819-mark],[.006,.819],[-.006,.819]]
              .map(([x,y])=>[r*(x*c+y*s),r*(y*c-x*s)]),'bronze')
          }
          const star=Array.from({length:10},(_,i):[number,number]=>{
            const a=tau*i/10,d=r*(i%2?.191:.423)
            return [-d*Math.sin(a),d*Math.cos(a)]
          })
          stock.insert(star,'bronze',rim=>{
            rim.insert(star.map(([x,y])=>[.941*x,.941*y]),'spunGold')
          })
        },segments)
      },segments)
    },segments)
  },segments)
  deck.flat(p.material)
}

export function turntable(b:Build,p:Part,fixed:boolean){
  const h=p.height,r=p.length*.5
  if(fixed){
    const base=r*.923
    b.turn([[0,0],[r*.895,0],[base,h*.088],[base,h*.169]],'ebony',segments)
    b.turn([[base,h*.169],[base,h*.337]],'spunGold',segments)
    b.turn([[base,h*.337],[r*.9,h*.527],[r*.845,h*.631],[r*.136,h*.631]],'ebony',segments)
    // The thrust collar enters a socket in the underside of the platter.
    b.turn([[r*.136,h*.631],[r*.136,h*.642],[r*.106,h*.652],[r*.106,h*.704],[0,h*.704]],'steel',96)
    for(let i=0;i<12;i++){
      const a=i*tau/12
      b.at([0,0,0],yaw(a),()=>b.screw([0,h*.253,base],Math.min(h*.054,r*.052),face,'steel'))
    }
    return
  }
  const top=.173*h,lip=Math.min(.018*r,.031*h)
  b.turn([[0,-top],[r-lip,-top],[r-lip*.29,lip*.29-top],[r,lip-top],[r,-.081*h]],p.material,segments)
  b.turn([[r,-.081*h],[r,-.024*h]],'brass',segments)
  b.turn([[r,-.024*h],[r,top-lip],[r-lip*.29,top-lip*.29],[r-lip,top]],p.material,segments)
  b.at([0,top,0],rotateX(-Math.PI*.5),()=>faceplate(b,p,r-lip))
}
