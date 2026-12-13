import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig'
import { gliderWing, liftEye, sailDims, tyreOffset } from '../props/wind-layout'
import { Build } from './craft'
import { drive, layer, ring, solid, stock, tube } from './detail'
import type { Surface } from './materials'

const pi=Math.PI,tau=pi*2,zero:V3=[0,0,0],side=yaw(pi*.5)
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material
const stripe=(p:Part)=>p.material==='red'?'bunting':'denim'

/** One cut panel with a consistent warp and weft, even around a curved edge. */
function panel(b:Build,m:Surface,fn:(u:number,v:number)=>V3,n=12,rows=6){
  const vertices:number[]=[],indices:number[]=[],uv:number[]=[]
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/rows
    vertices.push(...fn(u,v))
    uv.push(u,v)
    if(i<n&&j<rows){
      const k=j*(n+1)+i
      indices.push(k,k+1,k+n+1,k+n+1,k+1,k+n+2)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  b.add(geo,m)
}

function turbine(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h}=p,m=colour(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{cage:false,foot:m,stem:'bronze',motor:m})
    for(const s of sides)b.screw([-d*.164,d*.095,d*.232*s],d*.032)
    b.cylinder(d*.102,d*.102,[-d*.194,d*.144,0],'brass')
    b.cylinder(d*.056,h*.416,[-d*.194,h*.415,0],m)
    ring(b,[-d*.164,d*.033,0],d*.332,d*.009,'brassRim',face)
    b.at([0,h,0],side,()=>{
      for(const z of [-.375,-.297,-.241,-.185,-.112])ring(b,[0,0,d*z],d*.17,d*.007,'brass')
      for(const z of [-.051,.051])ring(b,[0,0,d*z],d*.536,d*.011,'brass')
      for(const z of [.118,-.118])ring(b,[0,0,d*z],d*.389,d*.007,'bronze')
      for(let j=0;j<20;j++)b.at(zero,turn(tau*j/20),()=>{
        tube(b,[[0,d*.139,-d*.121],[0,d*.392,-d*.118],[0,d*.536,-d*.051],
          [0,d*.536,d*.051],[0,d*.392,d*.118],[0,d*.092,d*.151]],d*(j%5?.005:.009),'brass',14)
      })
      b.at([0,0,d*.15],face,()=>b.cylinder(d*.124,d*.033,zero,m))
      ring(b,[0,0,d*.168],d*.105,d*.009,'brass')
      b.screw([0,0,d*.169],d*.051,face)
    })
    return
  }
  b.at(zero,side,()=>{
    b.at(zero,face,()=>b.cylinder(d*.103,d*.2,zero,'brass'))
    for(let i=0;i<4;i++)b.at(zero,turn(i*pi/2),()=>{
      const leaf=new T.Shape()
      leaf.moveTo(-.029*d,.068*d)
      leaf.bezierCurveTo(-.038*d,.166*d,-.219*d,.332*d,-.159*d,.427*d)
      leaf.bezierCurveTo(-.078*d,.545*d,.237*d,.477*d,.237*d,.293*d)
      leaf.bezierCurveTo(.232*d,.197*d,.081*d,.213*d,.047*d,.065*d)
      leaf.closePath()
      const shell=new T.ExtrudeGeometry(leaf,{depth:d*.012,bevelSegments:2,bevelSize:d*.005,bevelThickness:d*.005})
      b.add(shell.rotateY(.268),m)
      b.screw([d*.028,d*.127,d*.007],d*.02,face)
    })
  })
}
function landYacht(b:Build,p:Part,body:BodySpec){
  const {height:h,length:d}=p
  if(body.frame){
    stock(b,p,body,{deck:'walnut',mast:'brass',sail:false})
    b.cylinder(d*.071,d*.111,[0,d*.271,0],'bronze')
    b.ball(d*.043,[0,h,0],'brass')
    const {top,bottom,span}=sailDims(p)
    for(const s of sides){
      b.box([d*.079,d*.052,p.width*.84],[s*d*.338,d*.126,0],'brass')
      b.screw([s*d*.398,d*.236,0],d*.032)
    }
    if(!span)return
    for(const y of [top,bottom])
      b.at([d*.029,y,0],face,()=>b.cylinder(d*.015,span*1.08,zero,'maple'))
    const cut=(v:number,u:number):V3=>[d*(.031+.072*Math.sin(pi*v)*(1-.4*(2*u-1)**2)),
      bottom+v*(top-bottom),(u-.5)*span]
    const rows=[0,.091,.164,.747,.837,.912,1]
    for(let i=0;i<rows.length-1;i++)
      panel(b,[0,3,5].includes(i)?stripe(p):'sailcloth',(u,v)=>cut(rows[i]+(rows[i+1]-rows[i])*v,u))
    for(const edge of [0,1])tube(b,Array.from({length:8},(_,i)=>cut(i/7,edge)),d*.005,'cord')
    for(let j=0;j<3;j++){
      const v=.338+j*.087
      panel(b,stripe(p),(u,y)=>cut(v+y*.043,.5+(u-.5)*(.34-.088*j)).map((x,i)=>i?x:x+.00024) as V3,8,2)
    }
    return
  }
  stock(b,p,body,{tyre:'rubber',axle:'steel'})
  const radius=d*.12
  for(const s of sides){
    const z=tyreOffset(p)*s
    for(const a of [-.19,0,.19])ring(b,[0,0,z+radius*a],radius*Math.sqrt(1-a*a),radius*.028,'soot')
    b.at([0,0,z+radius*.778*s],face,()=>b.cylinder(radius*.68,radius*.291,zero,colour(p)))
    ring(b,[0,0,z+radius*.924*s],radius*.57,radius*.046,'brass')
    b.screw([0,0,z+radius*.998*s],radius*.255,rotateX(s*pi*.5),'brassRim')
  }
}

function jump(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,width:w}=p
  const n=12,vent=Math.asin(Math.sqrt(p.tune!.vent*.01))*2/pi
  for(const s of body.shapes) {
    if(s.tag==='parcel')solid(b,s,'walnut')
    if(s.tag==='ear'||s.tag==='handle')solid(b,s,'brass')
  }
  for(const angle of [0,pi/2])b.at(zero,yaw(angle),()=>{
    b.box([w*1.013,w*1.012,w*.178],[0,w*.5,0],'brass')
  })
  const hook=liftEye(p)
  for(let j=0;j<n;j++){
    const edge=(u:number,v:number):V3=>{
      const a=tau*(u+j)/n
      const t=pi*.5*(v*(1-vent)+vent)
      const bulge=.018*Math.sin(pi*u)*Math.sin(pi*v)
      const r=d*(.49+bulge)*Math.sin(t)
      return [r*Math.cos(a),h+d*(.035+.186*Math.cos(t)+bulge-.026*Math.sin(pi*u)*v**3),r*Math.sin(a)]
    }
    panel(b,j%2?'sailcloth':stripe(p),edge,7,9)
    const seam=Array.from({length:10},(_,i)=>edge(0,i/9))
    tube(b,seam,d*.00276,'linen',14)
    const foot=seam.at(-1)!
    tube(b,[foot,[foot[0]*.63,h*.61+w*.4,foot[2]*.63],[w*.48*Math.sign(foot[0]),w*.94,w*.48*Math.sign(foot[2])]],d*.00292,'cord',8)
    if(j%2===0)tube(b,[seam[0],[seam[0][0]*.41,hook-d*.089,seam[0][2]*.41],[0,hook-d*.117,0]],d*.0049,'brass',7)
  }
  ring(b,[0,h+d*(.035+.186*Math.cos(vent*pi*.5)),0],d*.49*Math.sin(vent*pi*.5),d*.0054,'linen',face)
  b.cylinder(d*.081,d*.037,[0,hook-d*.109,0],'bronze')
}

function vane(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,m=p.material
  if(body.motion==='fixed'){
    stock(b,p,body,{foot:'walnut',stem:'bronze'})
    ring(b,[0,d*.064,0],d*.177,d*.014,m,face)
    b.ball(d*.049,[0,h-d*.057,0],m)
    for(let i=0;i<4;i++)b.at(zero,yaw(i*pi*.5),()=>{
      b.box([d*.014,d*.02,d*.29],[0,h-d*.23,d*.139],m)
      b.box([d*.14,d*.151,d*.016],[0,h-d*.23,d*.254],'green',d*.013)
      const marks=[
        [[.44,.55],[-.44,.55],[-.44,0],[.44,0],[.44,-.55],[-.44,-.55]],
        [[.44,.55],[-.44,.55],[-.44,0],[.29,0],[-.44,0],[-.44,-.55],[.44,-.55]],
        [[-.44,-.55],[-.44,.55],[.44,-.55],[.44,.55]],
        [[-.52,.55],[-.29,-.55],[0,.16],[.29,-.55],[.52,.55]],
      ][i]
      for(let j=1;j<marks.length;j++){
        const [x,y]=marks[j-1],[u,v]=marks[j],l=d*.087
        b.at([(x+u)*l*.5,h-d*.23+(y+v)*l*.5,d*.263],turn(Math.atan2(v-y,u-x)),()=>
          b.box([Math.hypot(u-x,v-y)*l+.006*d,d*.012,d*.006],zero,'warmWhite',0))
      }
    })
    return
  }
  b.at(zero,across,()=>b.cylinder(d*.011,d*.88,zero,m))
  b.cylinder(d*.051,d*.116,zero,'brass')
  b.screw([0,d*.061,0],d*.03)
  const blade=(uv:number[][],material:Surface)=>{
    const shape=new T.Shape(uv.map(([x,y])=>new T.Vector2(d*x,d*y)))
    b.add(new T.ExtrudeGeometry(shape,{depth:.021*d,bevelSize:.003*d,bevelThickness:.004*d,bevelSegments:1}).translate(0,0,-.01*d),material)
  }
  blade([[-.5,0],[-.313,.087],[-.351,0],[-.313,-.087]],'scarlet')
  blade([[.279,0],[.197,.129],[.49,.129],[.419,0],[.49,-.129],[.197,-.129]],m)
  for(const a of sides)for(let i=0;i<3;i++)
    b.at([d*(.284+i*.059),a*d*.066,0],turn(a*.536),()=>b.box([d*.013,d*.113,d*.033],zero,'bronze'))
}

export function drawWind(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,width:w}=p,m=colour(p)
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'fan':return turbine(b,p,body)
    case 'sailcart':return landYacht(b,p,body)
    case 'parachute':return jump(b,p,body)
    case 'vane':return vane(b,p,body)
    case 'windsock':
      if(fixed){
        stock(b,p,body,{foot:'maple',stem:'bronze',arm:'brass'})
        ring(b,[-w*.737,d*.064,0],d*.174,d*.008,'brass',face)
        b.ball(d*.055,[-w*.737,h,0],'brass')
        b.screw([0,h,w*.526],w*.061,face)
      }else{
        ring(b,zero,w*.5,w*.036,'brass',side)
        b.at(zero,face,()=>b.cylinder(w*.023,w,zero,'steel'))
        for(let i=0;i<5;i++){
          const sleeve=(u:number,v:number):V3=>{
            const t=(i+v)*.2
            const r=w*(.5-.337*t)*(1+.018*Math.sin(tau*u*7)*Math.sin(t*pi))
            return [d*t,Math.cos(u*tau)*r,Math.sin(u*tau)*r]
          }
          panel(b,i%2?'sailcloth':stripe(p),sleeve,40,5)
          ring(b,[d*i*.2,0,0],w*(.5-.337*i*.2),w*.009,'linen',side)
        }
      }
      break
    case 'whistle':
      stock(b,p,body,{foot:'walnut',stem:'brass',pipe:false,reed:'ebony'})
      b.at([0,h,0],across,()=>b.turn([[w*.28,-d*.347],[w*.44,-d*.347],[w*.47,-d*.311],[w*.43,.308*d],
        [w*.573,d*.466],[w*.59,d*.5],[w*.51,d*.5],[w*.344,.308*d],[w*.28,-d*.347]],m))
      for(const x of [-.308,-.164,.286,.477])ring(b,[d*x,h,0],w*(x>.4?.546:.441),w*.047,'brass',side)
      for(const x of [-.052,.049,.15]){
        b.at([x*d,h+w*.367,w*.222],rotateX(.535),()=>b.cylinder(w*.129,w*.018,zero,'soot'))
      }
      b.box([w*.012,w*.14,w*.57],[-d*.5,h,0],'soot')
      break
    case 'balloon':
      b.turn(Array.from({length:26},(_,i):[number,number]=>{
        const a=i/25*pi
        return [d*.489*Math.sin(a)*(1-.18*Math.cos(a)),d*(.507*Math.sin(a-pi*.5)-.007)]
      }),p.material==='red'?'tomato':'porcelain',48)
      b.turn([[0,-d*.57],[d*.054,-d*.568],[d*.018,-d*.526],[d*.029,-d*.488],[0,-d*.48]],m)
      ring(b,[0,-d*.519,0],d*.022,d*.015,m,face)
      for(const s of sides)tube(b,[[0,-.52*d,0],[s*.109*d,-.487*d,d*.009],[s*.125*d,-.524*d,0],
        [s*.079*d,-.546*d,-.007*d],[0,-.524*d,0]],d*.008,'brassRim',16)
      break
    case 'pingpong':{
      const ink=p.material==='red'?'sailcloth':'ink'
      b.ball(d*.5,zero,p.material==='red'?'persimmon':'warmWhite')
      ring(b,zero,d*.499,d*.00245,'linen',face)
      ring(b,[0,0,d*.493],d*.076,d*.007,ink)
      for(const i of [-1,0,1])b.ball(d*.013,[d*.039*i,0,d*.497],ink,12)
      break
    }
    case 'glider':
      for(const s of sides){
        const [tip,end,rear]=gliderWing(p,s)
        const paper=(u:number,v:number)=>tip.map((x,i)=>x*u+(1-u)*(rear[i]+(end[i]-rear[i])*v)) as V3
        const base=p.material==='red'?'bunting':'sailcloth'
        for(const [a,c,color] of [[0,.688,base],[.688,.751,'denim'],[.751,.824,'sailcloth'],[.824,.89,'bunting'],[.89,1,base]] as const)
          panel(b,color,(u,v)=>paper(u,a+v*(c-a)),2,1)
        panel(b,base,(u,v)=>[-.386*d+(.852-v*.139)*d*u,-d*v*.134,s*.0009],2,1)
        tube(b,[rear,tip],d*.004,'linen')
      }
      break
    case 'shutter':
      if(fixed){
        stock(b,p,body,{shoe:'walnut',jamb:'walnut',lintel:'walnut'})
        for(const a of sides){
          for(const s of sides)b.screw([s*d*.214,h*.062,a*d*.519],d*.026)
          b.box([d*.177,h*.042,d*.068],[0,h*.905,a*d*.528],'brass')
        }
        for(const s of [-.375,-.125,.125,.375])b.screw([0,h,d*s],d*.03)
      }else{
        const [thick,l,span]=body.shapes[0].size
        b.box([thick,l,span],zero,m,thick*.37)
        for(const a of sides){
          b.box([thick*1.11,l*.058,span*1.01],[0,l*.435*a,0],'brass',thick*.24)
          b.cylinder(thick*.49,h*.064,[0,l*.5*a,0],'bronze')
        }
        b.box([thick*1.013,l*.751,span*.061],[0,0,span*.341],p.material==='red'?'parchment':'scarlet')
      }
  }
}

export function playWind(g:T.Group,p:Part,_body:BodySpec){
  if(p.kind!=='whistle')return
  const d=p.length
  const reed=layer(g,b=>b.box([d*.208,d*.01,p.width*.42],[d*.104,0,0],'brass',d*.003))
  reed.position.set(-d*.48,p.height+p.width*.291,0)
  drive(g,p,(_,__,take,t)=>{
    const start=take?.hits.find(e=>e.a===p.id&&e.type==='signal')?.t
    const age=start===undefined?-1:t-start
    reed.rotation.z=age<0?0:Math.exp(-age*3)*.131*Math.sin(age*148)
  })
}
