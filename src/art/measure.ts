import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { carriage,tapeStock } from '../props/wire-layout.ts'
import { rotateX,sides } from '../props/rig.ts'
import { Build } from './craft.ts'
import { drive,layer,panel } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'
import { numerals } from './gauge.ts'
import type { Surface } from './materials.ts'

type Pair=[number,number]
const rectangle=(r:number,h:number,y=0):Pair[]=>[[-r,y-h],[r,y-h],[r,y+h],[-r,y+h]]
const pi=Math.PI

export function drawMeasure(b:Build,p:Part,body:BodySpec){
  const h=p.height,w=p.width
  const {tab,blade,slot,thick,outlet,lip:r}=tapeStock(p)
  if(body.motion!=='fixed'){
    // Rolled edges and flush rivets leave the stop face flat. The tab
    // eye is the original point on its centre line.
    const {size,pos}=body.shapes[0]
    const rivet=Math.min(h*.047,tab*.064)
    inlaid(b,size,pos,'satin',r,{
      right:q=>{
        q.disk(0,-pos[1],Math.min(tab*.194,h*.125),'bronze',face=>
          face.disk(0,-pos[1],Math.min(tab*.136,h*.088),'brassRim',pin=>
            pin.disk(0,-pos[1],Math.min(tab*.081,h*.056),'ink')))
        for(const s of sides)q.screw(s*.311*tab,slot-.3665*h,rivet,'bronze')
      },
    })
    return
  }
  const coat=p.material==='red'?'scarlet':'sunflower'
  const lip=Math.min(w*.122,h*.09)
  const half=blade*.5+Math.min(.014*w,.018*h),height=thick*.5+.011*h
  const base=h*.151,top=h*.956,centre=(base+top)*.5
  const face=(q:Plate,back:boolean)=>{
    for(const s of sides)for(const d of sides)q.screw(s*.406*h,d*.251*h,.027*h,'bronze')
    q.disk(0,0,.298*h,'rubber',e=>e.disk(0,0,.267*h,'brassRim',r=>
      r.disk(0,0,.247*h,back?'ink':'ivory',label=>{
        if(back){
          numerals(label,String(Math.round(p.length*1000)),0,0,h*.057,'ivory')
        }else for(const s of [-1,0,1]){
          label.line(s*h*.102,0,h*.039,h*(s?.147:.268),s?'ink':'scarlet')
        }
      },96),96),96)
  }
  inlaid(b,[1.1*h,top-base,w],[0,centre,0],coat,lip,{
    front:q=>face(q,false),back:q=>face(q,true),
    right:q=>q.cut(rectangle(half,height,slot-centre)),
  })
  inlaid(b,[1.1*h,base,w],[0,base*.5,0],'rubber',Math.min(lip,.026*h),{
    front:q=>q.line(0,0,.864*h,.021*h,'bronze'),
    back:q=>q.line(0,0,.864*h,.021*h,'bronze'),
  })
  const pad=.045*h
  const button=Math.min(.497*w,.49*h)
  inlaid(b,[.331*h,pad,button],[.226*h,top+.5*pad,0],'ink',Math.min(.014*h,.07*w),{
    top:q=>{for(let i=-2;i<=2;i++)q.line(i*.057*h,0,.022*h,.56*button,'rubber')},
  })

  // Four inner walls carry the blade through a lined slot, all the
  // way from the shadow inside the case to the brass mouth.
  const x0=.482*h,d=outlet-.55*h,outer=.5*blade+.049*w,rise=.5*thick+.056*h
  for(const s of sides){
    b.box([d,rise-height,2*outer],[(outlet+.55*h)*.5,slot+s*.5*(height+rise),0],
      'bronze',Math.min(.005*h,.007*w))
    b.box([d,height*2,outer-half],[(outlet+.55*h)*.5,slot,s*(outer+half)*.5],
      'brass',Math.min(.003*h,.005*w))
    panel(b,'rubber',(u,v)=>[x0+(.55*h-x0)*u,slot+s*height,s*half*(2*v-1)],1,1)
    panel(b,'rubber',(u,v)=>[x0+(.55*h-x0)*u,slot+s*height*(1-2*v),s*half],1,1)
  }
  panel(b,'soot',(u,v)=>[x0,slot+height*(2*u-1),half*(2*v-1)],1,1)
}

/** A continuous, two-sided ribbon. The cut lines are real changes of
 * finish on its surface. Each half-centimetre division has independent
 * edges so the slot can crop any cell without stretching the others. */
function rule(b:Build,p:Part){
  const {thick,blade}=tapeStock(p)
  const half=blade*.5,h=thick*.5,length=p.length+p.height*.21
  const strip=(a:number,z:number,from:number,to:number,coat:Surface)=>{
    if(z>a)panel(b,coat,(u,v)=>[a+u*(z-a),h,to+v*(from-to)],1,1)
  }
  const step=.005
  let next=0
  for(let i=1;i*step<length-.001;i++){
    const x=-i*step,major=i%10===0,cm=i%2===0
    const width=major?.00048:cm?.00032:.000217
    const stop=blade*(major?.037:cm?-.067:-.212)
    const a=major?.00241:width
    strip(x+a,next,-half,half,'sunflower')
    strip(x-width,x+width,-half,stop,major?'scarlet':'ink')
    if(major){
      strip(x-a,x-width,-half,stop,'sunflower')
      strip(x+width,x+a,-half,stop,'sunflower')
      b.at([x,h,(stop+half)*.5],rotateX(-pi*.5),()=>{
        const label=new Plate(b,a,(half-stop)*.5)
        numerals(label,String(i/2),0,0,Math.min(blade*.081,.00135))
        label.flat('sunflower')
      })
    }else strip(x-width,x+width,stop,half,'sunflower')
    next=x-a
  }
  strip(-length,next,-half,half,'sunflower')
  panel(b,'steel',(u,v)=>[-length*(1-u),-h,blade*(v-.5)],1,1)
  for(const s of sides)panel(b,'brassRim',(u,v)=>[-length*(1-u),s*thick*(v-.5),s*half],1,1)
}

export function playMeasure(g:T.Group,p:Part){
  const {depth,slot}=tapeStock(p)
  const ribbon=layer(g,b=>rule(b,p))
  ribbon.position.y=slot
  const layers=ribbon.children.map(node=>{
    const mesh=node as T.Mesh
    mesh.frustumCulled=false
    const geo=mesh.geometry,position=geo.getAttribute('position')
    const xs=Float32Array.from({length:position.count},(_,i)=>position.getX(i))
    return (end:number)=>{
      for(let i=0;i<xs.length;i++)position.setX(i,Math.max(.482*p.height,end+xs[i]))
      position.needsUpdate=true
      geo.computeBoundingSphere()
      if(geo.boundingBox)geo.computeBoundingBox()
    }
  })
  const v=new T.Vector3(),q=new T.Quaternion()
  drive(g,p,(part,groups)=>{
    const tip=groups.get(part.id+':0')
    const x=tip?v.copy(tip.position).sub(g.position).applyQuaternion(q.copy(g.quaternion).invert()).x:carriage(p)+p.length
    for(const update of layers)update(x-.5*depth)
  })
}
