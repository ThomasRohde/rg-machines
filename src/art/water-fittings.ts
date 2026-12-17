import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { across, face, rotateX, sides, turn } from '../props/rig.ts'
import { distributor, plumbing, spindle, type PipeStation } from '../props/water-forms.ts'
import { channel, lip, nozzle, port, tankDepth, tankFloor } from '../props/water-layout.ts'
import { Build,finishBox } from './craft.ts'
import { inlaid, type Plate } from './joinery.ts'
import { finishTurning } from './turning.ts'
import { solid } from './detail.ts'

const pi=Math.PI

export function tank(b:Build,p:Part){
  const {length:d,height:h,width:w,material:m}=p
  const t=lip(p),f=tankFloor(p),depth=tankDepth(p)
  const {r,cy,bore}=nozzle(p)
  const [x,y]=port(p)
  const trim=Math.min(.91*t,.033*h),glass=h-f-trim
  b.box([d,f,w],[0,f*.5,0],'walnut',t*.168)
  for(const s of sides){
    const u=s*(d-t)*.5,v=s*(w-t)*.5
    for(const a of sides){
      const z=a*(w-t)*.5
      b.box([t,h-f,t],[u,(h+f)*.5,z],m,t*.164)
      b.screw([u,h,z],t*.386,undefined,m)
    }
    b.box([d-2*t,glass,t],[0,f+glass*.5,v],'clear',t*.046)
    if(s<0)b.box([t,glass,w-2*t],[u,f+glass*.5,0],'clear',t*.046)
    else{
      const hole=(plate:Plate)=>plate.circle(0,cy-f-glass*.5,r,48)
      inlaid(b,[t,glass,w-2*t],[u,f+glass*.5,0],'clear',t*.046,{left:hole,right:hole})
    }
    b.box([d-2*t,trim,t],[0,h-trim/2,v],m,t*.119)
    b.box([t,trim,w-2*t],[u,h-trim/2,0],m,t*.119)
    b.box([d-t,.447*t,t*.168],[0,f-.4*t,s*w*.5],m,.049*t)
    b.box([t*.168,.447*t,w-t],[s*d*.5,f-.4*t,0],m,.049*t)

    // Twenty intervals, measured from the inside floor to rated capacity.
    // The graduation, rim and two studs meet on the same face.
    const gauge=Math.min(.144*d,.213*h),edge=Math.min(.018*h,t*.437)
    const decorate=(face:Plate)=>{
      for(let i=0;i<=20;i++){
        const l=gauge*(i%5===0?.752:i%2?.282:.445)
        const y=depth*(i*.05-.5)
        // The two scales read from the same world edge through either pane.
        face.line(s*(gauge*.414-l/2),y,l,h*(i%5?.005:.009),i%5?'ink':'scarlet')
      }
      for(const sign of sides)face.screw(-s*gauge*.27,sign*depth*.422,gauge*.069)
    }
    inlaid(b,[gauge,depth+edge*2,t*.28],[-.321*d,f+depth*.5,s*(w*.5+t*.14)],'parchment',
      Math.min(edge*.368,t*.1),s>0?{front:decorate}:{back:decorate})
  }

  // The delivery bend has a continuous bore from wall to outlet.
  const bend=1.53*r,line:PipeStation[]=[[d*.5-t,cy,0]]
  for(let i=0;i<=18;i++){
    const a=pi*.5*i/18
    line.push([x-bend+bend*Math.sin(a),cy-bend+bend*Math.cos(a),a])
  }
  line.push([x,y,pi*.5])
  finishTurning(b,plumbing(line,r,bore,m,'bronze'))
  b.at([d*.5,cy,0],across,()=>b.turn([[r,0],[r*1.275,0],[r*1.399,r*.144],
    [r*1.399,r*.544],[r*1.31,r*.663],[r,r*.663]],'bronze'))
  b.at([x,y,0],undefined,()=>{
    b.turn([[r,0],[r*1.117,0],[r*1.176,r*.065],[r*1.176,r*.485],[r*1.088,r*.586],[r,r*.586]],'bronze')
    if(!p.tune!.rate){
      b.turn([[0,-r*.222],[r*.89,-r*.222],[r,-r*.111],[r,0],[r*.781,0],[r*.781,r*.165],[0,r*.165]],'scarlet')
    }
  })
}

export function tap(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material
  const [x,y,z]=spindle(p)
  finishTurning(b,distributor(p))
  for(const s of body.shapes){
    if(s.tag==='staff')solid(b,s,'bronze')
    if(s.tag==='shoe')solid(b,s,'walnut')
    if(s.tag==='strainer')solid(b,s,'steel',.3)
  }
  for(const a of sides){
    b.box([d*.109,h*.058,d*.099],[-.107*d,.093*h,.344*d*a],m,.01*d)
    b.screw([-.036*d,.072*h,.391*d*a],.029*d,undefined,m)
  }
  const theta=p.tune!.open*pi/200
  // Butterfly and handle turn together about Z. The spindle extends
  // past the two uprights before the lever begins, even at full lift.
  b.at([x,y,0],turn(theta),()=>b.cylinder(d*.106,d*.014,[0,0,0],'steel',64))
  b.at([0,y,(z-.152*d)*.5],face,()=>b.cylinder(d*.021,z+.152*d,[0,0,0],'bronze'))
  b.at([0,y,.163*d],face,()=>{
    b.cylinder(d*.073,d*.127,[0,d*.044,0],'bronze')
    b.cylinder(d*.061,d*.046,[0,d*.12,0],m,8)
    b.cylinder(d*.039,d*.19,[0,d*.237,0],m,40)
  })
  b.at([x,y,z],turn(theta),()=>{
    b.box([d*.429,d*.062,d*.063],[0,0,0],'scarlet',d*.021,3)
    for(const s of sides)b.ball(d*.049,[d*.213*s,0,0],'scarlet',32)
    b.at([0,0,0],face,()=>b.cylinder(d*.069,d*.091,[0,0,0],'scarlet',48))
    b.screw([0,0,d*.045],d*.05,face,'steel')
  })
}

export function river(b:Build,p:Part,body:BodySpec){
  const {length:d,width:w}=p
  const {long,pitch,y,wall}=channel(p)
  const t=w*.059,m=p.material==='red'?'tomato':'porcelain'
  // Plane the top of each trestle to the underside of the chute.
  for(const shoe of body.shapes)if(shoe.tag==='shoe'){
    const [l,h,a]=shoe.size
    const wood=finishBox(new T.BoxGeometry(l,h,a),shoe.size,shoe.pos[0])
    const v=wood.getAttribute('position')
    for(let i=0;i<v.count;i++)if(v.getY(i)>0)
      v.setY(i,h*.5+v.getX(i)*Math.tan(pitch))
    wood.computeVertexNormals()
    b.add(wood.translate(...shoe.pos),'walnut')
  }
  b.at([0,y,0],turn(pitch),()=>{
    inlaid(b,[long,t,w],[0,0,0],m,t*.214,{top:plate=>{
      // Single flush chevrons leave the rolling surface unbroken.
      const unit=Math.min(w,long*.472)
      for(const i of [-1,0,1])plate.insert([[-.12,.226],[-.07,.226],[.11,0],[-.07,-.226],
        [-.12,-.226],[.06,0]].map(([x,z])=>[i*long*.24+x*unit,z*unit]),'brass')
    }})
    for(const s of sides){
      const z=s*(w-t)*.5,high=wall+t*.5
      b.box([long,wall,t],[0,(wall+t)*.5,z],m,t*.216)
      b.at([0,high,z],across,()=>b.cylinder(t*.598,long,[0,0,0],'brass',40))
      for(const a of sides){
        // Locate the straps on the pitched plane over each vertical foot.
        const x=long*a*.353-t*.5*Math.tan(pitch)
        const width=Math.min(d*.047,w*.294)
        b.box([width,wall+t*.648,t*.388],[x,wall*.47,s*(w*.5+t*.193)],'bronze',t*.139)
        for(const y of [.128,.792])b.screw([x,wall*y,s*(w*.5+t*.388)],Math.min(.046*w,width*.316),rotateX(s*pi*.5))
      }
    }
  })
}
