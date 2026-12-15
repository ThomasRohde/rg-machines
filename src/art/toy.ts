import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig.ts'
import { backRadius, ballPoint, drumRadius, gauge, jackSeat, rail, reelHeight, rungSeat, steps,
  stringSeat, trainR } from '../props/toy-layout.ts'
import { Build } from './craft.ts'
import { drive, ring, solid, stock, strand, tube } from './detail.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const colour=(p:Part):Surface=>p.material==='red'?'bunting':'porcelain'
const index=(body:BodySpec)=>Number(body.key.split(':').at(-1))
function oval(b:Build,pos:V3,half:V3,m:Surface,n=24){
  b.add(new T.SphereGeometry(1,n,n*.5).scale(...half).translate(...pos),m)
}
function star(b:Build,p:V3,r:number,m:Surface){
  const outline=new T.Shape()
  for(let i=0;i<10;i++){
    const a=pi*.2*i,s=i%2?r*.441:r
    const x=s*Math.sin(a),y=s*Math.cos(a)
    if(i===0)outline.moveTo(x,y)
    else outline.lineTo(x,y)
  }
  outline.closePath()
  b.add(new T.ExtrudeGeometry(outline,{depth:r*.077,bevelEnabled:false}).translate(...p),m)
}
function wheel(b:Build,p:Part,body:BodySpec){
  const engine=p.kind==='locomotive'
  const r=engine?trainR:.0145,m=engine?colour(p):'scarlet'
  const thick=engine?.011:.008
  const offset=!engine && index(body)===1?p.tune!.offset*.001:0
  b.at(zero,face,()=>b.cylinder(.0024,gauge+thick+.003,zero,'steel'))
  for(const s of sides){
    b.at([0,offset,gauge*.5*s],rotateX(pi*.5*s),()=>{
      b.turn([[0,-thick*.48],[r*.89,-thick*.48],[r*.967,-thick*.37],[r,-thick*.193],
        [r,thick*.171],[r*.962,thick*.376],[r*.858,thick*.48],[0,thick*.48]],'soot',32)
      ring(b,[0,thick*.297,0],r*.931,r*.046,'brass',face)
      b.cylinder(r*.82,thick*.219,[0,thick*.423,0],m)
      if(engine){
        b.cylinder(r*.711,thick*.04,[0,thick*.54,0],'ebony')
        for(let i=0;i<10;i++)b.at(zero,yaw(i*tau/10),()=>
          b.box([r*.119,r*.103,r*.66],[0,thick*.567,r*.409],m,.00045,1))
        b.cylinder(.0042,.0027,[0,.0063,0],'bronze')
        b.screw([0,.0078,0],.003)
        b.screw([r*.581,.007,0],.0024,undefined,'steel')
      }else{
        ring(b,[0,thick*.548,0],r*.711,r*.04,'brassRim',face)
        b.screw([0,thick*.578-offset*.02,offset*s],.0034)
        for(let i=0;i<8;i++)b.at(zero,yaw(i*pi*.25),()=>b.ball(.00072,[0,.0044,.0084],'parchment',12))
      }
    })
  }
}

// A pocket watch let into the cab, with both hands pointing to midnight.
function clock(b:Build,r:number){
  b.at(zero,face,()=>b.cylinder(r,.002,zero,'porcelain'))
  ring(b,[0,0,.001],r,r*.102,'brass')
  for(let i=0;i<12;i++)b.at(zero,turn(tau*i/12),()=>
    b.box([r*.068,r*(i%3?.116:.193),r*.042],[0,r*.772,.001],'soot',0))
  b.box([r*.081,r*.733,r*.057],[0,r*.228,.0012],'ink',0)
  b.ball(r*.144,[0,0,.00168],'scarlet',12)
}

function engine(b:Build,p:Part,body:BodySpec){
  if(!body.frame)return wheel(b,p,body)
  const m=colour(p)
  stock(b,p,body,{beam:'walnut',cab:false,roof:false,boiler:false,stack:false,buffer:'bunting'})
  b.box([.054,.05,.058],[-.041,.065,0],m,.0028)
  b.box([.064,.008,.069],[-.041,.095,0],'ink',.0021)
  b.box([.058,.003,.064],[-.041,.09,0],'brass')
  b.at([.023,.06,0],across,()=>{
    b.cylinder(.022,.078,zero,m,44)
    for(const y of [-.034,-.012,.013,.031])b.cylinder(.02258,.003,[0,y,0],'brass',44)
    b.cylinder(.023,.007,[0,.039,0],'ink')
    b.cylinder(.019,.003,[0,.043,0],'brass')
    b.cylinder(.016,.004,[0,.045,0],'soot')
    b.screw([0,.047,0],.006)
  })
  b.at([.046,.078,0],undefined,()=>{
    b.turn([[0,0],[.011,0],[.008,.006],[.008,.018],[.014,.028],[.014,.033],
      [.01,.033],[.006,.018],[0,.016]],'ink')
    for(const h of [.006,.029,.032])ring(b,[0,h,0],h>.01?.014:.008,.0009,'brass',face)
  })
  b.cylinder(.009,.011,[.003,.084,0],'spunGold')
  oval(b,[.003,.089,0],[.009,.006,.009],'brass')
  for(const s of sides){
    b.at([-.041,.063,.029*s],yaw(s<0?pi:0),()=>{
      b.box([.042,.029,.0013],[0,.006,0],'brass',.0006)
      b.box([.039,.026,.002],[0,.006,0],'ink',.001)
      b.at([0,.006,.0014],undefined,()=>clock(b,.0106))
      b.box([.049,.0017,.001],[0,-.013,0],'brass',0)
      for(const x of [-.022,.022])b.screw([x,-.018,.0002],.0018,face)
    })
    b.box([.127,.002,.0017],[0,.034,s*.0206],'brass',0)
    tube(b,[[-.017,.047,s*.027],[.045,.047,s*.027],[.054,.041,s*.023]],.00138,'bronze')
    b.at([.076,.027,.02*s],across,()=>b.cylinder(.0063,.006,zero,'bronze'))
  }
  ring(b,[-.079,.024,0],.0039,.001,'brass')
  b.at([.068,.068,0],across,()=>{
    b.cylinder(.008,.009,zero,'bronze')
    oval(b,[0,.004,0],[.006,.003,.006],'sunflower')
    ring(b,[0,.004,0],.006,.001,'brassRim',face)
  })
}

function track(b:Build,p:Part,body:BodySpec){
  const metal=p.material==='maple'?'brass':'steel'
  for(const shape of body.shapes){
    const tie=shape.tag==='tie'
    solid(b,shape,tie?p.material:'bronze',tie?.12:.071)
    b.at(shape.pos,shape.rot,()=>{
      if(tie){
        for(const z of sides)b.screw([0,p.height*.232,z*.032],.00174,undefined,metal)
      }else b.box([shape.size[0],.002,.0084],[0,.00334,0],metal,.00037,1)
    })
  }
  for(const s of sides){
    const {pos,a}=rail(p,s*(p.length*.5-.005))
    b.at([pos[0],.008,pos[2]],yaw(a),()=>{
      for(const lane of sides)b.box([.009,.006,.003],[0,0,lane*.018],'ink',.0004)
    })
  }
}

function duck(b:Build,p:Part,body:BodySpec){
  if(!body.frame)return wheel(b,p,body)
  const m=p.material==='red'?'bunting':'sunflower'
  b.box([.089,.009,.038],[0,.025,0],'maple',.0036)
  oval(b,[0,.047,0],[.039,.028,.027],m,36)
  oval(b,[.022,.069,0],[.017,.02,.017],m)
  b.ball(.0215,[.029,.079,0],m)
  b.at([.052,.075,0],turn(-.074),()=>{
    oval(b,[0,-.0017,0],[.013,.0024,.013],'bunting')
    oval(b,[0,.0013,0],[.014,.0032,.013],'persimmon')
  })
  b.at([-.035,.059,0],turn(-.684),()=>oval(b,zero,[.022,.008,.015],m))
  for(const s of sides){
    oval(b,[.037,.084,s*.0189],[.0036,.0039,.0019],'ink')
    b.ball(.00112,[.0377,.0854,s*.0206],'porcelain',12)
    b.at([-.005,.048,s*.024],turn(-.214),()=>{
      oval(b,zero,[.025,.014,.006],p.material==='red'?'persimmon':'parchment')
      for(let i=0;i<3;i++)oval(b,[-.011,.005-.004*i,s*.0047],[.0085,.00135,.00082],m)
    })
  }
  b.at([.019,.063,0],turn(-.417),()=>{
    ring(b,zero,.021,.00353,'teal',face)
    ring(b,[0,.002,0],.021,.00108,'brass',face)
    for(const s of sides)oval(b,[.021,0,s*.006],[.0036,.0038,.0068],'teal')
    b.ball(.0032,[.023,0,0],'brass')
  })
  ring(b,[.051,.045,0],.005,.0013,'brass')
  tube(b,[[.048,.043,0],[.043,.04,0],[.032,.038,0]],.00155,'bronze')
}

function penguin(b:Build,p:Part){
  const d=p.length
  const scarf=p.material==='red'?'bunting':'teal'
  b.ball(d*.5,zero,'ink')
  oval(b,[d*.263,-d*.03,0],[d*.262,d*.406,d*.397],'porcelain',32)
  b.ball(d*.362,[0,d*.596,0],'ink',36)
  for(const s of sides){
    oval(b,[d*.241,d*.575,d*.134*s],[d*.138,d*.215,d*.163],'porcelain')
    b.ball(d*.048,[d*.369,d*.607,d*.123*s],'soot',20)
    b.ball(d*.014,[d*.402,d*.627,d*.14*s],'ivory',14)
    b.at([0,d*.105,s*d*.436],rotateX(.211*s),()=>
      oval(b,zero,[d*.136,d*.227,d*.114],'ink'))
    oval(b,[d*.248,-d*.363,s*d*.145],[d*.159,d*.067,d*.102],'persimmon')
  }
  b.at([d*.349,d*.534,0],across,()=>b.turn([[0,0],[d*.086,0],[d*.089,d*.04],[d*.009,d*.164],[0,d*.166]],'sunflower',20))
  for(const i of [0,1,2])ring(b,[0,d*(.319+.037*i),0],d*(.383-.019*i),d*.042,i===1?'sunflower':scarf,face)
  b.at([d*.346,d*.227,d*.212],turn(-.47),()=>{
    b.box([d*.069,d*.336,d*.122],zero,scarf,d*.026)
    b.box([d*.072,d*.041,d*.123],[0,-d*.106,0],'sunflower')
  })
}

function spinning(b:Build,p:Part){
  const r=p.length*.5,h=p.height,m=colour(p)
  b.ball(r*.082,zero,'brass')
  b.turn([[0,0],[r*.083,0],[r*.164,h*.087],[r*.644,h*.324],[r*.93,h*.487],
    [r,h*.556],[r,h*.603],[r*.947,h*.659],[r*.672,h*.697],[r*.189,h*.706],[0,h*.706]],m)
  for(const [w,y,s] of [[.474,.237,.036],[.929,.493,.033],[.997,.564,.028],[.956,.642,.042],[.697,.694,.024]])
    ring(b,[0,h*y,0],r*w,r*s,y<.5?'parchment':'brassRim',face)
  b.turn([[0,h*.674],[r*.207,h*.674],[r*.122,h*.746],[r*.126,h*.854],
    [r*.204,h*.876],[r*.211,h*.929],[r*.146,h*.962],[0,h*.965]],'maple')
  for(let i=0;i<9;i++)b.at(zero,yaw(i*tau/9),()=>
    oval(b,[0,h*.704,.499*r],[r*.093,h*.012,r*.119],'sunflower',14))
  b.screw([0,h*.962,0],r*.106)
}

function reel(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed'){
    stock(b,p,body,{rail:'maple',foot:'walnut',arm:'brass'})
    ring(b,stringSeat(p),p.length*.059,.00116,'bronze')
    return
  }
  const r=p.length*.5,w=p.width,m=colour(p)
  b.at(zero,face,()=>b.cylinder(p.tune!.axle*.001,w*.598,zero,'brass'))
  for(const s of sides)b.at(zero,rotateX(s*pi*.5),()=>{
    b.turn([[0,w*.09],[r*.77,w*.09],[r*.937,w*.137],[r,w*.239],
      [r,w*.396],[r*.912,w*.482],[r*.69,w*.49],[r*.566,w*.44],[0,w*.44]],m)
    ring(b,[0,w*.481,0],r*.856,r*.04,'brass',face)
    b.at([0,w*.447,0],rotateX(-pi*.5),()=>star(b,zero,r*.503,'sunflower'))
    b.screw([0,w*.468,0],r*.122)
  })
}

function cradle(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed'){
    stock(b,p,body,{tray:'walnut',arm:'brass',post:'brass'})
    for(const shape of body.shapes.filter(q=>q.tag==='post')){
      const [x,,z]=shape.pos
      b.ball(.00372,[x,p.height,z],'bronze',16)
      b.cylinder(.00475,p.length*.188,[x,p.length*.278,z],'brass')
    }
    return
  }
  const at=ballPoint(p,index(body))
  b.ball(p.length*.5,at,p.material)
  for(const shape of body.shapes)if(shape.tag==='string')solid(b,shape,'ink')
  for(const s of sides)b.at([0,0,p.width*.414*s],yaw(pi*.5),()=>ring(b,zero,.00352,.000874,'bronze'))
}

function horse(b:Build,p:Part,body:BodySpec){
  const d=p.length,r=backRadius(p),m=p.material
  const paint=m==='maple'?'bunting':'teal'
  const point=(x:number,y:number,z=0):V3=>[x*d,y*d-r,z*d]
  for(const shape of body.shapes){
    const tag=shape.tag
    if(tag==='leg'||tag==='tie'||tag==='grip')solid(b,shape,tag==='leg'?m:'bronze')
    if(tag==='leg'){
      const [x,y,z]=shape.pos
      b.at([x,y,z],shape.rot,()=>b.box([d*.079,d*.052,d*.06],[0,-d*.115,0],'ebony'))
    }
  }
  const edge=(a:number,t:number)=>[r*t*Math.sin(a),-r*t*Math.cos(a)]
  for(const s of sides){
    const path=new T.Shape()
    for(let i=0;i<=32;i++){
      const [x,y]=edge((i-16)*.0304,.995)
      if(!i)path.moveTo(x,y)
      else path.lineTo(x,y)
    }
    for(let i=32;i>=0;i--){
      const [x,y]=edge((i-16)*.0304,.951)
      path.lineTo(x,y)
    }
    path.closePath()
    b.add(new T.ExtrudeGeometry(path,{depth:d*.053,bevelSegments:2,bevelSize:d*.005,bevelThickness:d*.005})
      .translate(0,0,d*(s*.194-.0265)),paint)
    for(const t of sides)b.screw(point(t*.255,.067,s*.226),d*.021,rotateX(s*pi*.5))
  }
  oval(b,point(0,.363),[d*.301,d*.116,d*.146],m,36)
  b.at(point(.224,.493),turn(-.489),()=>oval(b,zero,[d*.095,d*.206,d*.107],m))
  b.at(point(.321,.615),turn(-.266),()=>{
    oval(b,zero,[d*.153,d*.084,d*.092],m)
    oval(b,[d*.111,-d*.019,0],[d*.062,d*.059,d*.082],'parchment')
    for(const s of sides){
      const z=s*d
      b.ball(.013*d,[.131*d,.004*d,z*.069],'ebony',12)
      b.ball(.019*d,[-.017*d,.017*d,z*.088],'ink',16)
      b.ball(.005*d,[-.009*d,.024*d,z*.103],'ivory',10)
      oval(b,[-d*.056,.071*d,z*.046],[d*.026,d*.062,d*.023],m)
    }
  })
  for(let i=0;i<6;i++)oval(b,point(.197-i*.022,.667-i*.034),[d*.062,d*.043,d*.066],'ebony')
  for(const i of [-1,0,1])tube(b,[point(-.248,.402),point(-.347,.422,i*.028),
    point(-.395,.353,i*.041),point(-.418,.272,i*.035)],d*.031,'ebony')
  oval(b,point(-.039,.455),[d*.161,d*.049,d*.152],paint)
  for(const s of sides){
    const z=s*.136
    oval(b,point(-.027,.387,z),[d*.104,d*.096,d*.017],paint)
    b.at(point(-.027,.39,s*.153),yaw(s<0?pi:0),()=>star(b,zero,d*.067,'brass'))
    b.ball(d*.029,point(.235,.594,s*.236),'brass',16)
  }
}

function jack(b:Build,p:Part,body:BodySpec){
  const d=p.length,m=colour(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{floor:'walnut',wall:m,side:m})
    for(const s of sides){
      for(const v of sides){
        b.box([d*.087,d*.936,d*.087],[s*d*.463,d*.466,v*d*.463],'brass',d*.011)
        for(const y of [.133,.813])b.screw([s*d*.462,d*y,v*d*.508],d*.019,rotateX(v*pi*.5))
      }
      b.at([0,d*.474,s*d*.502],yaw(s<0?pi:0),()=>{
        b.at(zero,face,()=>b.cylinder(d*.267,d*.008,zero,'walnut'))
        ring(b,[0,0,d*.004],d*.267,d*.012,'brassRim')
        star(b,[0,0,d*.006],d*.204,'brass')
        for(let i=0;i<12;i++)b.at(zero,turn(tau*i/12),()=>b.ball(d*.015,[0,d*.334,0],'porcelain',10))
      })
      for(const y of [.051,.892]){
        b.box([d*.918,d*.049,d*.014],[0,d*y,s*d*.5],'brass')
        b.box([d*.014,d*.049,d*.921],[s*d*.5,d*y,0],'brass')
      }
    }
    b.at([-d*.499,d*.293,0],across,()=>b.cylinder(d*.171,d*.044,zero,'brass'))
    b.cylinder(d*.216,d*.049,[0,d*.088,0],'bronze')
    return
  }
  switch(index(body)){
    case 0:
      stock(b,p,body,{button:'scarlet',pin:'steel'})
      b.at([-.008,d*.293,0],turn(pi*.5),()=>b.cylinder(.116*d,.002,zero,'bunting'))
      break
    case 1:
      stock(b,p,body,{lid:m})
      b.at(zero,face,()=>b.cylinder(d*.049,d*1.038,zero,'bronze'))
      b.at([-d*.464,-d*.034,0],rotateX(pi*.5),()=>{
        b.box([d*.804,d*.804,d*.011],[0,0,0],'walnut',.001)
        ring(b,[0,0,d*.009],d*.271,d*.01,'spunGold')
        star(b,[0,0,d*.009],d*.189,'sunflower')
        for(let i=0;i<8;i++)b.at(zero,turn(tau*i/8),()=>star(b,[0,d*.332,d*.009],d*.032,'brass'))
      })
      ring(b,[-d*.969,0,-d*.399],d*.034,d*.008,'brass')
      for(let i=0;i<4;i++)b.at([0,0,(i-1.5)*d*.254],face,()=>b.cylinder(d*.052,d*.121,zero,'brass'))
      b.at([-d*.464,d*.034,0],rotateX(-pi*.5),()=>{
        ring(b,zero,d*.337,d*.018,'brass')
        star(b,[0,0,d*.003],d*.266,'parchment')
      })
      for(const s of sides){
        b.box([d*.96,d*.032,d*.01],[-d*.472,0,d*.499*s],'brass')
        b.screw([0,0,s*d*.525],d*.041,rotateX(pi*.5*s))
      }
      break
    case 2:
      stock(b,p,body,{platform:'brass'})
      b.cylinder(d*.053,d*.096,[0,jackSeat(p)-d*.017,0],'bronze')
      b.at([0,jackSeat(p),0],face,()=>b.cylinder(d*.046,d*.396,zero,'bronze'))
      break
    case 3:{
      b.turn([[0,0],[d*.169,0],[d*.173,d*.035],[d*.137,d*.136],[0,d*.141]],'teal')
      b.ball(d*.188,[0,d*.277,0],'maple',36)
      b.ball(d*.046,[-d*.182,d*.267,0],'bunting',20)
      for(const s of sides){
        const z=s*d
        oval(b,[-d*.166,d*.318,z*.068],[d*.011,d*.026,d*.016],'soot')
        b.ball(.005*d,[-d*.176,d*.328,z*.069],'porcelain',10)
        oval(b,[-d*.138,d*.248,z*.123],[d*.013,d*.026,d*.023],'scarlet')
        oval(b,[-d*.149,d*.112,z*.066],[d*.043,d*.041,d*.063],'scarlet')
        b.screw([0,0,z*.2],d*.038,rotateX(s*pi*.5))
      }
      tube(b,[[-d*.164,d*.229,-d*.073],[-d*.174,d*.207,0],[-d*.164,d*.229,d*.073]],d*.006,'soot')
      b.cylinder(d*.194,d*.021,[0,d*.133,0],'porcelain')
      b.cylinder(d*.156,d*.023,[0,d*.429,0],'ink')
      b.cylinder(d*.106,d*.046,[0,d*.456,0],m)
      ring(b,[0,d*.456,0],d*.108,d*.008,'sunflower',face)
      b.ball(d*.034,[0,d*.482,0],'sunflower',18)
      break
    }
  }
}

function ladder(b:Build,p:Part,body:BodySpec){
  const w=p.width,r=drumRadius(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{rail:'walnut',post:p.material,arm:'brass'})
    for(const s of sides){
      b.screw([0,p.height+.004,s*w*.554],.0032)
      for(const a of sides)b.screw([a*w*.588,.009,s*w*.494],.0031)
    }
    // A crossed belt on the two little brass rollers reverses the sense
    // of each following hinge. Three coloured tapes carry across the face.
    for(let i=1;i<steps;i++){
      const a=rungSeat(p,i-1),c=rungSeat(p,i)
      for(const s of sides){
        const z=w*s*.48
        for(const f of sides){
          const x=r*f
          tube(b,[[a[0]+x,a[1],z],[(a[0]+c[0])*.5,(a[1]+c[1])*.5,z+f*w*.014],
            [c[0]-x,c[1],z]],.00074,'cord',8)
        }
      }
    }
    return
  }
  const i=index(body)
  const colour:Surface[]=['bunting','sunflower','teal','denim','scarlet','jade']
  stock(b,p,body,{rung:p.material,pin:'bronze'})
  for(const s of sides){
    b.at([0,0,w*.479*s],face,()=>b.cylinder(r,w*.086,zero,'brass'))
    b.screw([0,0,w*.63*s],r*.692,rotateX(s*pi*.5))
  }
  const plank=body.shapes[1]
  if(!i)b.at(plank.pos,plank.rot,()=>ring(b,[0,plank.size[1]*.476,0],r*.536,r*.114,'bronze'))
  const [d,h]=plank.size
  b.at(plank.pos,plank.rot,()=>{
    for(const side of sides){
      for(const j of [-1,0,1])b.box([d*.123,h,w*.094],[d*.491*side,0,w*.253*j],
        j?colour[i]:'sailcloth',d*.054)
      b.at([side*d*.577,0,0],yaw(side*pi*.5),()=>star(b,zero,h*.232,'spunGold'))
    }
  })
}

export function drawToy(b:Build,p:Part,body:BodySpec){
  switch(p.kind){
    case 'locomotive':return engine(b,p,body)
    case 'railway':return track(b,p,body)
    case 'duck':return duck(b,p,body)
    case 'top':return spinning(b,p)
    case 'penguin':return penguin(b,p)
    case 'yoyo':return reel(b,p,body)
    case 'cradle':return cradle(b,p,body)
    case 'horse':return horse(b,p,body)
    case 'jackbox':return jack(b,p,body)
    case 'ladder':return ladder(b,p,body)
  }
}

export function playToy(g:T.Group,p:Part,body:BodySpec){
  if(body.motion!=='fixed')return
  const inverse=new T.Quaternion().fromArray(yaw(-p.yaw))
  const v=new T.Vector3(),start=new T.Vector3(...p.pos)
  if(p.kind==='yoyo'){
    const line=strand(g,'cord')
    drive(g,p,(_,groups)=>{
      const bob=groups.get(p.id+':0')
      if(bob)v.copy(bob.position).sub(start).applyQuaternion(inverse)
      else v.set(0,reelHeight(p),0)
      const exit=v.x-p.tune!.axle*.001
      line(.0006,(a,u)=>a.set(u*exit,p.height*(1-u)+v.y*u,v.z*u))
    })
  }
  if(p.kind==='jackbox'){
    const d=p.length
    const spring=strand(g,'steel',124,8)
    drive(g,p,(_,groups)=>{
      const plate=groups.get(p.id+':2')
      const lift=plate?plate.position.y-p.pos[1]:0
      const low=.123*d,high=lift+jackSeat(p)-.092*d
      spring(d*.011,(a,u)=>a.set(d*.173*Math.sin(u*tau*7),low+(high-low)*u,d*.173*Math.cos(u*tau*7)))
    })
  }
}
