import * as T from 'three/webgpu'
import type { BodySpec,Part,Q4,V3 } from '../model.ts'
import { across,face,rotateX,sides,turn,yaw } from '../props/rig.ts'
import { blockTop, cards, flapHeight, fold, radians, showY, station, tiltOf } from '../props/curtain-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { Build } from './craft.ts'
import { connectors, terminals } from './power.ts'
import { drive,layer,own,panel,ring,solid,stock,strand,tube } from './detail.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi
const paint=(p:Part):Surface=>p.material==='red'?'scarlet':'porcelain'
const trim=(p:Part):Surface=>p.material==='red'?'parchment':'green'
const back:Q4=rotateX(-pi*.5)

// A ten-point rosette is the maker's mark on this series.
function star(b:Build,r:number,point:V3,rot?:Q4,coat:Surface='brassRim'){
  b.at(point,rot,()=>{
    const shape=new T.Shape()
    for(let i=0;i<10;i++){
      const radius=r*(i%2?.451:1),a=i*pi/5
      const x=-radius*Math.sin(a),y=radius*Math.cos(a)
      if(!i)shape.moveTo(x,y)
      else shape.lineTo(x,y)
    }
    shape.closePath()
    b.add(new T.ExtrudeGeometry(shape,{depth:r*.049,bevelEnabled:false}),coat)
  })
}

function trolley(b:Build,p:Part,body:BodySpec){
  const w=p.width
  const m=paint(p)
  if(body.motion==='fixed'){
    for(const s of body.shapes){
      const [x,y,z]=s.pos
      if(s.tag==='line'){
        b.at(s.pos,s.rot,()=>b.at([0,0,0],across,()=>b.cylinder(.002,s.size[0],[0,0,0],'steel',12)))
      }else if(s.tag==='anchor'){
        solid(b,s,'brass')
        for(const a of sides)b.screw([x,y,z+a*.022],.012,a===1?face:back,'steel')
      }else if(s.tag==='pier'){
        solid(b,s,'walnut')
        b.box([.009,y*2-.084,.0009],[x,y,z+.0155],'maple',.0004)
        for(const dy of [.033,2*y-.064])b.box([.026,.018,.033],[x,dy,z],'brass',.002)
      }else{
        solid(b,s,'green')
        for(const a of sides)b.screw([x,.018,z+a*w*.516],w*.043)
      }
    }
    return
  }
  for(const s of body.shapes){
    const [x,y,z]=s.pos
    if(s.tag==='roller'){
      // Axle runs through the yoke to the sheave behind it.
      b.at([x,y,-w*.612],face,()=>b.cylinder(.029*w,w*.237,[0,0,0],'steel'))
      b.screw([x,y,-w*.489],w*.038,face)
    }else if(s.tag==='floor'){
      solid(b,s,'walnut')
      b.box([w*1.11,.001,w*.89],[0,.0045,0],'maple',.0004)
    }else if(s.tag==='rim'){
      solid(b,s,m)
      const a=Math.sign(z)
      b.box([w*1.135,w*.03,w*.056],[x,w*.306,z],'brass',.0012)
      b.box([w*1.13,w*.025,w*.055],[x,w*.068,z],trim(p),.00055)
      for(const side of sides){
        b.screw([side*w*.492,w*.182,a*w*.5],w*.022,a<0?back:face)
        for(let i=0;i<2;i++)
          b.box([w*(i?.192:.262),w*.014,w*.003],[side*w*.293,w*(.185+i*.046),a*w*.5],trim(p),0)
      }
      star(b,w*.096,[0,.186*w,a*.5*w],a<0?yaw(pi):undefined,trim(p))
    }else if(s.tag==='cheek'){
      solid(b,s,m)
      b.box([w*.064,w*.03,w*1.003],[x,w*.404,0],'brass',.001)
      if(x>0)ring(b,[w*.627,y,0],.0043,.0013,'steel')
    }else solid(b,s,s.tag==='yoke'?'brass':'green')
  }
}

function sheaves(g:T.Group,p:Part,body:BodySpec){
  const w=p.width,r=w*.093,a=tiltOf(p)
  const wheels=body.shapes.filter(s=>s.tag==='roller').map(s=>{
    const wheel=layer(g,b=>{
      b.at([0,0,0],face,()=>{
        b.turn([[0,-r*.713],[r*.94,-r*.713],[r*1.071,-r*.651],[r*1.071,-r*.398],
          [r,-r*.278],[r,r*.278],[r*1.071,r*.398],[r*1.071,r*.651],[r*.94,r*.713],[0,r*.713]],'brass')
        b.cylinder(r*.75,r*1.455,[0,0,0],'green')
      })
      for(const side of sides){
        b.screw([0,0,side*r*.732],r*.39,side===1?face:back,'steel')
        for(let k=0;k<6;k++){
          const angle=k*pi/3
          b.at([r*.55*Math.sin(angle),r*.55*Math.cos(angle),side*r*.73],face,()=>
            b.cylinder(r*.121,r*.017,[0,0,0],'brassRim',10))
        }
      }
    })
    wheel.position.set(...s.pos)
    return wheel
  })
  drive(g,p,(part,_,take)=>{
    const dx=(g.position.x-part.pos[0])*Math.cos(part.yaw)-(g.position.z-part.pos[2])*Math.sin(part.yaw)
    for(const wheel of wheels)wheel.rotation.z=take?-(dx+p.length*.5)/(r*Math.cos(a)):0
  })
}

function crossing(b:Build,p:Part,body:BodySpec){
  const {length:d,width:w}=p,drop=p.kind==='trapdoor'
  if(body.motion==='fixed'){
    for(const s of body.shapes){
      if(s.tag==='pin'){
        solid(b,s,'brass')
        const side=Math.sign(s.pos[2])
        b.screw([s.pos[0],s.pos[1],s.pos[2]+side*.011],.008,side<0?back:face,'steel')
      }else {
        solid(b,s,s.tag==='frame'?'green':s.tag==='plinth'?'ebony':'walnut')
        if(s.tag==='pier'){
          b.box([.03,.011,.02],[s.pos[0],.0055,s.pos[2]],'brass',.001)
          b.box([.03,.01,.02],[s.pos[0],p.height-.023,s.pos[2]],'brass',.001)
        }
      }
    }
    if(drop)for(const a of sides){
      const z=a*(w*.5+.011)
      b.box([.03,.024,.021],[d*.44,p.height-.003,z],'brass',.002)
      b.screw([d*.44,p.height,z+a*.0105],.005,a===1?face:back)
    }
    return
  }
  for(const s of body.shapes)if(s.tag!=='leaf')solid(b,s,s.tag==='kerb'?'brass':'steel')
  const count=drop?4:9
  for(let i=0;i<count;i++){
    const x=(i+.5)*d/count
    b.box([d/count-.00045,.012,w],[x,0,0],drop?paint(p):p.material,.0008)
    for(const a of sides)b.screw([x,.00575,w*.368*a],.0023)
  }
  if(drop){
    b.at([d*.5,.0063,0],rotateX(pi*.5),()=>ring(b,[0,0,0],w*.246,.0012,trim(p)))
    star(b,Math.min(w,d)*.164,[d*.5,.00635,0],rotateX(-pi*.5),trim(p))
  }
  for(const side of sides){
    const z=side*w*.275
    b.at([0,0,z],face,()=>b.cylinder(.0086,w*.171,[0,0,0],'brass'))
    b.box([d*.213,.002,w*.085],[d*.117,.0065,z],'brass',.0008)
    b.screw([d*.171,.0075,z],.0022,undefined,'steel')
  }
}

function lift(b:Build,p:Part,body:BodySpec){
  const d=p.length,w=p.width,j=blockTop(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{head:false,shoe:'ebony',bearing:'green',beam:'brass'})
    b.at([0,j,-w*.5-.04],across,()=>b.cylinder(.005,.062,[0,0,0],'steel'))
    for(const a of sides){
      const x=a*(d*.5+.011)
      b.box([.009,j-.031,.001],[x,j*.5+.004,-w*.5+.0275],'brass',.00045)
      for(let i=0;i<11;i++)b.box([i%5?.005:.012,.0013,.0009],[x,.027+p.height*.1*i,-w*.5+.0285],'ink',0)
      b.screw([x,j,-w*.5+.039],.0051,face)
      b.box([.024,.018,.039],[x,.024,-w*.5+.012],'green',.0021)
    }
  }else if(body.key.endsWith(':0')){
    stock(b,p,body,{runner:'green',rail:'green'})
    for(const s of sides){
      b.box([.006,.002,w-.003],[s*(d-.01)*.5,.032,0],'brass',.0008)
      for(const z of sides)b.screw([s*(d-.01)*.5,.033,z*w*.365],.0023)
    }
    for(let i=1;i<5;i++)b.box([d-.022,.0005,.00075],[0,.009,(i/5-.5)*w],'ebony',0)
    ring(b,[0,.052,-w*.5+.0065],.006,.0016,'brass')
  }else{
    stock(b,p,body,{ingot:'spunGold'})
    for(const s of sides){
      b.box([.559*d,.004,.0438],[0,s*.017,0],'bronze',.001)
      b.screw([d*.194*s,0,.0215],.0042,face,'steel')
    }
    ring(b,[0,.0285,0],.006,.0016,'brass')
  }
}

function hoist(g:T.Group,p:Part){
  const h=blockTop(p),z=-p.width*.5-.04,r=.0465
  const lines=sides.map(()=>strand(g,'cord',4))
  const wheel=layer(g,b=>b.at([0,0,0],across,()=>{
    b.turn([[.005,-.011],[.045,-.011],[.047,-.009],[.047,-.004],[.045,-.002],
      [.045,.002],[.047,.004],[.047,.009],[.045,.011],[.005,.011]],'green')
    for(const s of sides){
      ring(b,[0,s*.011,0],.042,.002,'brass',face)
      b.cylinder(.013,.023,[0,0,0],'brass')
      for(let i=0;i<8;i++){
        const a=i*pi/4
        b.cylinder(.007,.001,[.029*Math.sin(a),s*.011,.029*Math.cos(a)],'midnight',14)
      }
    }
  }))
  wheel.position.set(0,h,z)
  drive(g,p,(part,groups)=>{
    const y=groups.get(part.id+':0')?.position.y
    const front=y===undefined?.027+part.height*part.tune!.start*.01:y-part.pos[1]
    const rear=(groups.get(part.id+':1')?.position.y??(part.pos[1]+part.height+.079-front))-part.pos[1]
    wheel.rotation.x=-front/r
    lines[0](.0016,(v,u)=>v.set(0,T.MathUtils.lerp(rear+.034,h,u),z-r))
    lines[1](.0016,(v,u)=>v.set(0,T.MathUtils.lerp(front+.057,h,u),z+r))
  })
}

function turntable(b:Build,p:Part,fixed:boolean){
  const h=p.height,r=p.length*.5
  if(fixed){
    b.turn([[0,0],[r*.895,0],[r*.923,h*.088],[r*.923,h*.299],[r*.9,h*.527],
      [r*.845,h*.631],[r*.118,h*.631],[r*.118,h*.73],[0,h*.73]],'ebony',72)
    b.cylinder(r*.918,h*.14,[0,h*.259,0],'spunGold',72)
    for(let i=0;i<12;i++){
      const a=i*pi/6
      b.at([0,0,0],yaw(a),()=>b.screw([0,h*.26,r*.917],h*.057,face,'steel'))
    }
    return
  }
  b.cylinder(r,.345*h,[0,0,0],p.material,80)
  b.cylinder(r*1.001,h*.061,[0,-h*.051,0],'brass',80)
  for(const s of sides)ring(b,[0,.171*h,0],r*(s>0?.913:.855),r*.008,'spunGold',face,80)
  star(b,r*.418,[0,h*.173,0],rotateX(-pi*.5),'spunGold')
  for(let i=0;i<24;i++){
    const a=pi*i/12
    b.at([0,0,0],yaw(a),()=>{
      b.box([r*.012,.0006,r*(i%3?.06:.115)],[0,h*.173,r*.762],'bronze',0)
      b.cylinder(.015*r,.0007,[0,h*.173,r*.885],i?'brassRim':'scarlet',10)
    })
  }
}

function globe(b:Build,p:Part,body:BodySpec){
  const h=p.height,d=p.length,r=d*.5
  if(body.motion==='fixed'){
    stock(b,p,body,{shoe:'ebony',stem:'steel'})
    ring(b,[0,.017,0],d*.411,.0018,p.material,face)
    b.box([.026,.041,.025],[0,.026,-d*.61],'green',.003)
    b.box([.016,.009,.29*d],[0,.012,-d*.522],p.material)
    b.cylinder(.011,.013,[0,h+.534*d,0],'brass')
    return
  }
  b.ball(r*.975,[0,0,0],'midnight',48)
  // Tangent-plane glass tiles catch the room at different angles. A half
  // tile offset between bands breaks up the reflected verticals.
  const n=19
  for(let row=0;row<n;row++){
    const a=pi*((row+.5)/n-.5)
    const columns=Math.max(4,Math.round(n*2*Math.cos(a)))
    const width=2*r*Math.cos(a)*Math.sin(pi/columns)
    for(let i=0;i<columns;i++){
      const angle=(i+(row%2)*.5)*tau/columns
      b.at([0,0,0],yaw(angle),()=>b.at([0,0,0],rotateX(-a),()=>{
        b.box([width*.908,r*pi/n*.912,r*.017],[0,0,r*.99],p.material==='brass'?'mirrorGold':'mirror',0)
      }))
    }
  }
  for(const s of sides)b.cylinder(r*.141,r*.058,[0,r*s*.993,0],p.material)
}

// Original five-column type. The split falls between rows four and five.
// Each glyph has two separate physical halves, including during a flip.
const alphabet:Record<string,number[]>={
  A:[14,17,17,17,31,17,17,17],B:[30,17,17,30,17,17,17,30],C:[14,17,16,16,16,16,17,14],
  D:[30,17,17,17,17,17,17,30],E:[31,16,16,30,16,16,16,31],F:[31,16,16,30,16,16,16,16],
  G:[14,17,16,16,23,17,17,14],H:[17,17,17,31,17,17,17,17],I:[31,4,4,4,4,4,4,31],
  J:[7,2,2,2,2,2,18,12],K:[17,18,20,24,24,20,18,17],L:[16,16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17,17],N:[17,25,25,21,21,19,19,17],O:[14,17,17,17,17,17,17,14],
  P:[30,17,17,17,30,16,16,16],Q:[14,17,17,17,17,21,18,13],R:[30,17,17,30,20,18,17,17],
  S:[15,16,16,14,1,1,1,30],T:[31,4,4,4,4,4,4,4],U:[17,17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,10,4],W:[17,17,17,17,21,21,27,17],X:[17,17,10,4,4,10,17,17],
  Y:[17,17,17,10,4,4,4,4],Z:[31,1,2,4,4,8,16,31],
  0:[14,17,19,21,21,25,17,14],1:[4,12,4,4,4,4,4,14],2:[14,17,1,2,4,8,16,31],
  3:[30,1,1,14,1,1,1,30],4:[2,6,10,18,31,2,2,2],5:[31,16,16,30,1,1,1,30],
  6:[6,8,16,30,17,17,17,14],7:[31,1,2,2,4,4,8,8],8:[14,17,17,14,17,17,17,14],
  9:[14,17,17,17,15,1,2,12],'!':[4,4,4,4,4,0,4,4],'?':[14,17,1,2,4,4,0,4],
  '.':[0,0,0,0,0,0,0,4],'-':[0,0,0,14,14,0,0,0],'*':[0,4,21,14,14,21,4,0],
}
function type(b:Build,char:string,size:number,m:Surface,half=0,inverted=false){
  const marks=alphabet[char]
  if(!marks)return
  for(let i=0;i<8;i++){
    const side=i<4?1:-1
    if(half && side!==half)continue
    for(let j=0;j<5;j++){
      if(!(marks[i]&(16>>j)))continue
      const x=j
      while(j<4 && (marks[i]&(8>>j)))j++
      const y=(3.5-i)*size+(half?side*.00113:0)
      b.box([size*(j-x+.93),size*.947,.00071],[size*((x+j)*.5-2),inverted?-y:y,0],m,0)
    }
  }
}

function display(b:Build,p:Part,body:BodySpec){
  const text=p.message!,ready='*READY*'
  const {length:d}=p,h=showY(p),r=flapHeight(p)
  const size=Math.min(.0164*d,r*.179),start=Math.floor((cards-text.length)/2)
  const x=(i:number)=>d*.127*(i-3)
  if(body.motion==='fixed'){
    connectors(b,p)
    for(const s of sides){
      b.box([.023,h-r*.88,.025],[s*d*.439,(h-r*.88)*.5,-.021],p.material,.002)
      b.box([.029,.017,.031],[s*d*.439,.019,-.021],'brass',.002)
      b.box([d*.976,r*.053,.042],[0,h+s*r*1.038,-.014],'brass',.0008)
      b.box([d*.033,2*r,.042],[s*d*.473,h,-.014],p.material,.002)
      for(const a of sides)b.screw([s*d*.473,h+a*r*.898,.007],d*.0067,face)
    }
    b.box([d,r*2.166,.021],[0,h,-.026],p.material,.004)
    b.box([d*.918,r*2,.011],[0,h,-.01],'soot',.002)
    for(let i=0;i<cards;i++){
      for(const s of sides){
        b.box([d*.121,r*.972,.004],[x(i),h+s*r*.5,-.0067],'midnight',.0012)
        b.at([x(i),h,-.00407],undefined,()=>type(b,s>0?text[i-start]:ready[i],size,s>0?'warmWhite':'sunflower',s))
        b.at([x(i)+s*d*.056,h,-.0002],across,()=>b.cylinder(.00228,d*.01,[0,0,0],'brass',10))
      }
    }
  }else{
    const i=Number(body.key.split(':').at(-1))
    b.box([d*.121,r*.981,.0021],[0,r*.5,0],'midnight',.00069)
    b.at([0,0,.00174],undefined,()=>type(b,ready[i],size,'sunflower',1))
    b.at([0,0,-.00174],undefined,()=>type(b,text[i-start],size,'warmWhite',-1,true))
    b.at([0,0,0],across,()=>b.cylinder(.00119,d*.122,[0,0,0],'rubber',10))
  }
}

function slate(b:Build,p:Part,fixed:boolean){
  const d=p.length,h=p.height
  const stripes=(x:number,y:number,z:number,dir:number)=>{
    for(let i=0;i<6;i++)panel(b,'warmWhite',(u,v)=>[
      x+d*((i+.5)*.136-.38+u*.068+dir*(v-.5)*.053),y+h*(v-.5)*.129,z
    ],1,1)
  }
  if(fixed){
    b.box([d,h*.926,.016],[0,h*.463,0],p.material,.0021)
    b.box([d*.952,h*.709,.001],[0,h*.447,.008],'midnight',.0004)
    b.box([d,.009,.054],[0,.0045,0],'ebony',.002)
    b.box([d*.9,h*.144,.017],[d*.039,h*.853,0],'soot')
    stripes(d*.018,h*.854,.0086,-1)
    for(let i=0;i<4;i++)b.box([d*.866,.0011,.00038],[0,h*(.195+i*.131),.0085],'warmWhite',0)
    for(const s of sides)b.box([.001,h*.265,.00038],[s*d*.151,h*.325,.0085],'warmWhite',0)
    for(const [i,c] of [...'TAKE 01'].entries())
      b.at([(i-3)*d*.088,h*.687,.00857],undefined,()=>type(b,c,Math.min(d*.0116,h*.0165),'warmWhite'))
    b.box([d*.089,h*.189,.025],[-d*.454,h*.89,0],'green',.002)
    b.at([-.46*d,h,0],face,()=>b.cylinder(.0056,.03,[0,0,0],'brass'))
    b.screw([-.46*d,h,.015],.0042,face,'steel')
    b.screw([-.46*d,h*.866,.013],.0035,face)
  }else{
    b.box([d,h*.147,.021],[d*.46,0,0],'soot',.0016)
    stripes(d*.43,0,.01068,1)
    b.box([d*.136,.001,.02],[d*.878,h*.071,0],p.material)
  }
}

const velvet=(p:Part):Surface=>p.material==='red'?'velvet':'champagne'
function frame(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h}=p
  if(body.motion==='fixed'){
    stock(b,p,body,{terminal:false,plate:'ebony',shoe:'walnut',pier:'ebony',beam:'green'})
    terminals(b)
    b.box([.013,.011,.078],[0,.006,-.028],'green',.002)
    b.box([d*.928,.009,.007],[0,.005,-.059],'brass',.002)
    for(const s of sides){
      const x=station(p)*s
      for(const y of [.028,h-.032])
        b.box([d*.049,.023,.039],[x,y,-.047],'brass',.002)
      for(const a of sides)b.box([d*.006,h-.072,.002],[x+d*.015*a,h*.5,-.03],'brass',.0006)
      b.at([x,h+.019,-.026],undefined,()=>{
        b.cylinder(.011,.026,[0,0,0],'brass')
        b.ball(.018,[0,.016,0],'brass',24)
      })
    }
    // A scalloped pelmet with a fine gilded braid, finished on both sides.
    for(const side of sides){
      const point=(u:number,v:number,z=0):V3=>{
        const arc=Math.sin(5*pi*u)**2
        return [d*(u-.5),h+.009-v*(h*(.081+.058*arc)+.023),side*(.053+z+.0038*Math.cos(54*pi*u))]
      }
      panel(b,velvet(p),(u,v)=>point(u,v),160,4)
      panel(b,'sunflower',(u,v)=>point(u,.877+.057*v,.00081),160,1)
      for(let i=0;i<5;i++){
        const [x,y,z]=point(i*.2+.1,1)
        b.ball(.0065,[x,y-.002,z],'brassRim',12)
        b.cylinder(.003,.014,[x,y-.012,z],'spunGold',12)
      }
      const center:V3=[0,h-.039,side*.063]
      b.at(center,face,()=>{
        b.cylinder(.039,.011,[0,0,0],'green')
        ring(b,[0,side*.006,0],.035,.0026,'brass',face)
      })
      star(b,.028,[0,h-.039,side*.069],side>0?undefined:yaw(pi))
    }
    return
  }
  stock(b,p,body,{runner:'brass',stile:'brass'})
  const edge=body.shapes[1].pos[0]
  for(const s of sides){
    b.at([edge,h*(.273-.5),.006*s],yaw(pi*.5),()=>ring(b,[0,0,0],.005,.0013,'brass'))
  }
}

function drape(g:T.Group,p:Part,body:BodySpec){
  const {length:d,height:h}=p
  const side=body.key.endsWith(':0')?-1:1
  const span=d*.469
  const sheet=layer(g,b=>{
    // Keep the outside selvage at the post. Each pleat takes up the
    // changing amount of cloth as the two leading bars move apart.
    const point=(u:number,v:number,offset=0):V3=>{
      const phase=tau*(u*11+.054*v*Math.sin(u*4*pi))
      const hem=.022+.0038*Math.cos(phase)
      return [side*u*span,h*.5-.026-v*(h-.026-hem),
        Math.min(.017,d*.022)*(.839*Math.sin(phase)+.162*Math.sin(phase*2))*(.787+.213*v)+offset]
    }
    panel(b,velvet(p),(u,v)=>point(u,v),154,22)
    for(const a of sides){
      const m=p.material==='red'?'sunflower':'scarlet'
      for(const step of [.938,.961])
        panel(b,m,(u,v)=>point(u,step+v*.011,a*.00064),154,1)
      panel(b,m,(u,v)=>point(.015+.009*u,v,a*.00066),6,8)
    }
  })
  sheet.position.x=-side*(d*.041-.004)
  drive(g,p,(part,_,take)=>{
    let amount=0
    if(take){
      const x=(g.position.x-part.pos[0])*Math.cos(part.yaw)-(g.position.z-part.pos[2])*Math.sin(part.yaw)
      amount=T.MathUtils.clamp(side*x-.041*d,0,fold(p))
    }
    sheet.scale.x=(span-amount)/span
  })
}

function lamp(b:Build,p:Part){
  const {height:h,length:d}=p
  connectors(b,{...p,length:Math.max(d,.094),width:.094})
  const m=p.material
  const beam=turn(-pi*.5-p.tune!.tilt*radians)
  b.cylinder(d*.081,h-d*.597,[0,(h-d*.597)*.5,0],'green')
  b.cylinder(d*.058,h-d*.498,[0,(h-d*.498)*.5,0],m)
  for(const y of [.02,.46*h,h-d*.56])b.cylinder(d*.096,d*.077,[0,y,0],'brass')
  b.box([.136*d,.094*d,1.16*d],[0,h-.619*d,0],m,.012*d)
  for(const s of sides){
    b.box([d*.086,d*.665,d*.073],[0,h-d*.306,s*.56*d],m,.009*d)
    b.at([0,h,d*.541*s],face,()=>b.cylinder(.134*d,.19*d,[0,0,0],'green'))
    b.screw([0,h,d*.635*s],d*.073,s<0?back:face)
  }
  b.at([0,h,0],beam,()=>{
    b.turn([[0,-.685],[.269,-.685],[.378,-.63],[.486,-.485],[.5,-.419],[.5,.586],
      [.461,.684],[.405,.684],[.405,.556],[0,.556]].map(([r,y])=>[r*d,y*d]),'midnight',56)
    for(const y of [-.39,.522])ring(b,[0,d*y,0],d*.494,d*.028,m,face)
    for(let i=0;i<18;i++)b.at([0,0,0],yaw(i*tau/18),()=>{
      b.box([d*.038,d*.614,d*.029],[0,0,d*.501],'green',d*.004)
    })
    b.cylinder(d*.398,d*.031,[0,d*.578,0],'satin',56)
    for(let i=1;i<=8;i++)ring(b,[0,d*.6,0],d*.048*i,d*.0098,'mirror',face)
    ring(b,[0,d*.666,0],d*.421,d*.023,m,face)
  })
}

function shine(g:T.Group,p:Part){
  const d=p.length,k=p.tune!
  const a=k.tilt*radians,x=Math.cos(a),y=-Math.sin(a)
  const lens=layer(g,b=>{
    b.at([0,p.height,0],turn(-pi*.5-a),()=>{
      b.cylinder(d*.398,d*.014,[0,d*.619,0],'core',48)
      b.cylinder(d*.436,d*.07,[0,d*.662,0],'glow',48)
    })
  },true)
  const light=new T.SpotLight(0xffdf9d,0,Math.max(1.6,p.height*3.4),k.focus*radians*.5,.356,2)
  light.position.set(d*x*.68,p.height+d*y*.68,0)
  light.target.position.set(x,p.height+y,0)
  g.add(light,light.target)
  own(g,()=>light.dispose())
  drive(g,p,(part,_,take,t)=>{
    const strength=powerAt(take,part.id,t)
    lens.visible=strength>.005
    light.intensity=strength*9.2*Math.max(.081,part.height**2)
  })
}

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
  if(p.kind==='trolley' && !fixed)sheaves(g,p,body)
  if(p.kind==='lift' && fixed){
    const y=blockTop(p),z=-p.width*.5-.04
    layer(g,b=>tube(b,Array.from({length:25},(_,i)=>[0,y+.0465*Math.sin(i*pi/24),
      z+.0465*Math.cos(i*pi/24)]),.0016,'cord',30))
    hoist(g,p)
  }
  if(p.kind==='curtains' && !fixed)drape(g,p,body)
  if(p.kind==='spotlight')shine(g,p)
}
