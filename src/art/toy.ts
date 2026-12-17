import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { across, face, rotateX, sides, turn, yaw } from '../props/rig.ts'
import { backRadius, ballPoint, cradleAnchor, cradleEye, cradleSpread, drumRadius, duckRing, gauge, horseScarf, jackDeck, jackHead, jackPlate, jackSeat, rail, reelHeight, rungSeat, steps,
  ladderStock, stringSeat, topStock, trainR, wheelbase } from '../props/toy-layout.ts'
import { Build } from './craft.ts'
import { drive, panel, ring, solid, stock, strand, tube } from './detail.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,tau=2*pi,zero:V3=[0,0,0]
const colour=(p:Part):Surface=>p.material==='red'?'bunting':'porcelain'
const index=(body:BodySpec)=>Number(body.key.split(':').at(-1))
function oval(b:Build,pos:V3,half:V3,m:Surface,n=24){
  b.add(new T.SphereGeometry(1,n,n*.5).scale(...half).translate(...pos),m)
}
function star(b:Build,p:V3,r:number,m:Surface,depth=r*.077){
  const outline=new T.Shape()
  for(let i=0;i<10;i++){
    const a=pi*.2*i,s=i%2?r*.441:r
    const x=s*Math.sin(a),y=s*Math.cos(a)
    if(i===0)outline.moveTo(x,y)
    else outline.lineTo(x,y)
  }
  outline.closePath()
  b.add(new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false}).translate(...p),m)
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
        [r,thick*.171],[r*.962,thick*.376],[r*.858,thick*.48],[0,thick*.48]],'soot',64)
      ring(b,[0,thick*.297,0],r*.931,r*.046,'brass',face)
      b.cylinder(r*.82,thick*.219,[0,thick*.423,0],m)
      if(engine){
        b.cylinder(r*.711,thick*.04,[0,thick*.54,0],'ebony')
        for(let i=0;i<10;i++)b.at(zero,yaw(i*tau/10),()=>
          b.box([r*.119,r*.103,r*.66],[0,thick*.567,r*.409],m,.00045,1))
        b.cylinder(.0042,.0027,[0,.0063,0],'bronze')
        b.screw([0,.0076,0],.003)
        b.cylinder(.00265,.0012,[r*.581,.0065,0],'bronze',32)
        b.screw([r*.581,.007,0],.0024,undefined,'steel')
      }else{
        ring(b,[0,thick*.548,0],r*.711,r*.04,'brassRim',face)
        // The retaining screw follows the actual eccentric spindle.
        b.cylinder(.00391,.00163,[0,.00504,offset*s],'bronze',36)
        b.screw([0,.00581,offset*s],.00331)
        for(let i=0;i<8;i++){
          const a=i*pi*.25
          if(Math.hypot(.0084*Math.sin(a),.0084*Math.cos(a)-offset*s)>.00468)
            b.at(zero,yaw(a),()=>b.ball(.00072,[0,.0044,.0084],'parchment',12))
        }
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
  stock(b,p,body,{beam:'walnut',cab:false,roof:false,boiler:false,stack:false,buffer:false})
  // Leave the centre of the rear buffer open below the coupling. A
  // dangling line can point straight down once the following car stops.
  for(const s of body.shapes)if(s.tag==='buffer'&&s.pos[0]>0)solid(b,s,'bunting')
  b.box([.007,.015,.062],[-.0705,.027,0],'bunting',.0012)
  for(const s of sides)b.box([.006,.015,.021],[-.076,.027,.0205*s],'bunting',.00115)
  // A through axle needs a bearing on each side, with a running gap to
  // the inside tyre face. Keep the wide cab above the wheel envelope.
  for(const x of sides)for(const z of sides){
    const axle=x*wheelbase/2
    b.box([.015,.009,.0075],[axle,.022,z*.0125],'walnut',.0012)
    b.at([axle,trainR,z*.0125],face,()=>b.cylinder(.0051,.008,zero,'bronze',40))
    b.at([axle,trainR,z*.0166],face,()=>b.cylinder(.0038,.0008,zero,'brass',40))
  }
  b.box([.136,.002,.048],[0,.0384,0],'brass',.00055)
  b.box([.054,.0518,.058],[-.041,.0648,0],m,.0028)
  for(const s of sides)b.at([-.068,.07,.012*s],yaw(-pi/2),()=>{
    b.box([.018,.027,.0015],zero,'brass',.0007)
    b.box([.015,.024,.0021],zero,'ink',.001)
    b.box([.015,.0016,.00085],[0,.002,.0012],'brass',.00031)
  })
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
    b.box([.127,.0014,.0017],[0,.0378,s*.0237],'brassRim',.0003)
    tube(b,[[-.017,.047,s*.027],[.045,.047,s*.027],[.054,.042,s*.023],
      [.054,.0387,s*.021]],.00138,'bronze')
    b.at([.078,.027,.02*s],across,()=>b.cylinder(.0063,.0046,zero,'bronze'))
  }
  b.at([-.074,.027,0],across,()=>b.cylinder(.0039,.0026,zero,'bronze'))
  ring(b,[-.078,.027,0],.00334,.00112,'brass')
  b.at([.068,.0738,0],across,()=>{
    b.cylinder(.008,.009,zero,'bronze')
    oval(b,[0,.004,0],[.006,.003,.006],'sunflower')
    ring(b,[0,.004,0],.006,.001,'brassRim',face)
  })
}

// Mill the rail as one curved extrusion. Bend both positions and normals
// about the same signed centre as the physics guide, including the inner
// and outer gauge offsets. Only the two snap ends have cut faces.
function railStock(b:Build,p:Part,lane:number,profile:[number,number][],m:Surface){
  const section=new T.Shape(profile.map(([z,y])=>new T.Vector2(-z,y)))
  const steps=Math.max(1,Math.ceil(Math.abs(p.tune!.curve)))
  const g=new T.ExtrudeGeometry(section,{depth:1,steps,bevelEnabled:false})
  const v=g.getAttribute('position'),n=g.getAttribute('normal')
  for(let i=0;i<v.count;i++){
    const t=(v.getZ(i)-.5)*(p.length-.00008)
    const {pos,a}=rail(p,t,lane-v.getX(i))
    const c=Math.cos(a),s=Math.sin(a),x=n.getZ(i),z=-n.getX(i)
    v.setXYZ(i,pos[0],v.getY(i),pos[2])
    n.setXYZ(i,x*c+z*s,n.getY(i),z*c-x*s)
  }
  b.add(g,m)
}

function track(b:Build,p:Part,body:BodySpec){
  const metal=p.material==='maple'?'brass':'steel'
  const h=p.height,foot=h*.46
  for(const s of sides){
    const lane=s*gauge*.5
    railStock(b,p,lane,[[-.0042,foot],[-.0042,foot+.0008],[-.0039,foot+.0012],
      [-.0018,foot+.0019],[-.0018,h-.0026],[-.0034,h-.002],[.0034,h-.002],
      [.0018,h-.0026],[.0018,foot+.0019],[.0039,foot+.0012],[.0042,foot+.0008],[.0042,foot]],'bronze')
    railStock(b,p,lane,[[-.0042,h-.002],[-.0042,h-.00044],[-.00409,h-.00016],
      [-.00379,h],[.00379,h],[.00409,h-.00016],[.0042,h-.00044],[.0042,h-.002]],metal)
  }
  for(const shape of body.shapes){
    if(shape.tag!=='tie')continue
    solid(b,shape,p.material,.12)
    b.at(shape.pos,shape.rot,()=>{
      for(const s of sides){
        b.box([.008,.0013,.007],[0,foot*.5,s*.0306],'bronze',.00045)
        b.screw([0,foot*.5+.00061,s*.032],.00174,undefined,metal)
      }
    })
  }
  for(const s of sides)for(const lane of sides){
    const {pos,a}=rail(p,s*(p.length*.5-.005),lane*(gauge*.5-.0026))
    b.at([pos[0],h-.0046,pos[2]],yaw(a),()=>{
      b.box([.009,.0039,.0026],zero,'ink',.0004)
      b.screw([0,0,-lane*.0013],.00116,rotateX(-lane*pi/2),metal)
    })
  }
}

function duck(b:Build,p:Part,body:BodySpec){
  if(!body.frame)return wheel(b,p,body)
  const m=p.material==='red'?'bunting':'sunflower'
  b.box([.089,.009,.034],[0,.025,0],'maple',.0031)
  for(const s of sides)for(const z of sides){
    // On the rear wheelset the axle is below the hub by the authored
    // offset. Lengthen the hangers, never the wheel's point of rotation.
    const x=s*.031,y=.0145-(s<0?p.tune!.offset*.001:0)
    b.box([.012,.024-y,.006],[x,(y+.024)/2,z*.013],'maple',.0013)
    b.at([x,y,z*.013],rotateX(z*pi/2),()=>{
      b.cylinder(.00455,.0075,zero,'bronze',36)
      b.cylinder(.00356,.0012,[0,.004,0],'brass',36)
    })
  }
  oval(b,[0,.047,0],[.039,.028,.027],m,52)
  oval(b,[.022,.069,0],[.017,.02,.017],m)
  b.ball(.0215,[.029,.079,0],m,52)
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
  ring(b,duckRing.at,duckRing.r,duckRing.wire,'brass')
  b.at([.036,.039,0],across,()=>b.cylinder(.00337,.0048,zero,'brass',32))
  tube(b,[[.048,.043,0],[.043,.04,0],[.032,.038,0]],.00155,'bronze')
}

function penguin(b:Build,p:Part){
  const d=p.length
  const scarf=p.material==='red'?'bunting':'teal'
  // Paint follows the turned stock. A second intersecting ellipsoid left
  // a sawtooth along the bib and made the feet dig into the bench on a roll.
  const patch=(r:number,y:number,az:number,el:number,w:number,h:number,m:Surface)=>{
    b.at([0,y*d,0],yaw(-az),()=>b.at(zero,turn(el),()=>{
      panel(b,m,(u,v)=>{
        const a=tau*u,lat=h*v*Math.sin(a),lon=w*v*Math.cos(a)
        const radius=d*(r+.0035)
        return [radius*Math.cos(lat)*Math.cos(lon),radius*Math.sin(lat),radius*Math.cos(lat)*Math.sin(lon)]
      },64,16)
    }))
  }
  b.ball(d*.5,zero,'ink',80)
  patch(.5,0,0,-.045,.815,.77,'porcelain')
  b.ball(d*.362,[0,d*.596,0],'ink',72)
  for(const s of sides){
    patch(.362,.596,.407*s,-.053,.397,.601,'porcelain')
    b.ball(d*.046,[d*.342,d*.607,d*.123*s],'soot',32)
    b.ball(d*.012,[d*.376,d*.63,d*.141*s],'ivory',20)
    b.at([0,d*.105,s*d*.436],rotateX(.211*s),()=>
      oval(b,zero,[d*.136,d*.227,d*.114],'ink',40))
    patch(.5,0,.49*s,-1.025,.345,.184,'persimmon')
  }
  b.at([d*.349,d*.534,0],across,()=>b.turn([[0,0],[d*.081,0],[d*.087,d*.027],
    [d*.084,d*.042],[d*.019,d*.151],[d*.011,d*.16],[0,d*.162]],'sunflower',48))
  for(const i of [0,1,2])ring(b,[0,d*(.319+.037*i),0],d*(.383-.019*i),d*.042,i===1?'sunflower':scarf,face,72)
  b.at(zero,yaw(-.47),()=>b.at([d*.441,d*.217,0],turn(.46),()=>{
    b.box([d*.074,d*.283,d*.12],zero,scarf,d*.026)
    b.box([d*.078,d*.034,d*.122],[0,-d*.087,0],'sunflower',d*.011)
  }))
}

function spinning(b:Build,p:Part){
  const r=p.length*.5,h=p.height,m=colour(p)
  const {body,handle,rings,pivot}=topStock(p)
  b.ball(pivot,zero,'brass',48)
  b.turn(body,m,96)
  for(const [w,y,s] of rings)ring(b,[0,y,0],w,s,y<h*.5?'parchment':'brassRim',face,96)
  b.turn(handle,'maple',64)
  for(let i=0;i<9;i++)b.at(zero,yaw(i*tau/9),()=>
    oval(b,[0,h*.7,.499*r],[r*.093,Math.min(h*.012,r*.031),r*.119],'sunflower',28))
  b.screw([0,h*.964,0],r*.106)
}

// From the string groove to the recessed face, in radius and width units.
const reelLip=[[.77,.09],[.937,.137],[1,.239],[1,.396],[.962,.452],[.912,.482]]

function reel(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed'){
    stock(b,p,body,{rail:'maple',foot:'walnut',arm:'brass'})
    const d=p.length
    ring(b,stringSeat(p),d*.042,Math.min(.00088,d*.0145),'bronze',undefined,56)
    b.cylinder(.051*d,.034*d,[0,p.height+.012*d,0],'brassRim',40)
    for(const s of sides)b.screw([s*d*.49,d*.127,-p.width*1.227],d*.049)
    b.box([d*.332,d*.045,p.width*.326],[0,d*.141,-p.width*1.227],'bronze',d*.009)
    return
  }
  const r=p.length*.5,w=p.width,m=colour(p)
  const axle=p.tune!.axle*.001
  b.at(zero,face,()=>{
    b.cylinder(axle,w*.598,zero,'brass',56)
    // The string is secured in the central groove between the two collars.
    for(const s of sides)ring(b,[0,s*w*.047,0],axle,.00055,'bronze',face,48)
    ring(b,zero,axle+.00034,.00049,'cord',face,64)
  })
  for(const s of sides)b.at(zero,rotateX(s*pi*.5),()=>{
    b.turn([[0,w*.09],...reelLip.map(([x,y]):[number,number]=>[r*x,w*y]),
      [r*.69,w*.49],[r*.566,w*.44],[0,w*.44]],m,96)
    ring(b,[0,w*.483,0],r*.856,Math.min(r*.029,w*.022),'brass',face,96)
    const relief=Math.min(w*.024,r*.041)
    b.at([0,w*.44-relief*.08,0],rotateX(-pi*.5),()=>star(b,zero,r*.503,'sunflower',relief))
    b.screw([0,w*.44+relief*.91,0],Math.min(w*.095,r*.123))
  })
}

function cradle(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed'){
    stock(b,p,body,{tray:'walnut',arm:'brass',post:'brass'})
    for(const shape of body.shapes.filter(q=>q.tag==='post')){
      const [x,,z]=shape.pos
      b.ball(.00378,[x,p.height,z],'bronze',32)
      b.at([x,p.length*.189,z],undefined,()=>{
        const h=p.length*.188
        b.turn([[0,-.00015],[.00475,-.00015],[.00475,h*.38],
          [.00439,h*.54],[.00343,h*.64],[.00331,h],[0,h]],'brass',48)
      })
    }
    // The sleeves stay fixed on the long rail. The pivot pins face in,
    // normal to the swing, so no loop tries to rotate through the rail.
    for(let i=0;i<5;i++)for(const s of sides){
      const [x,y]=cradleAnchor(p,i)
      b.at([x,y,s*cradleSpread(p)],across,()=>b.turn([[.00265,-.002],[.00362,-.002],
        [.00406,-.00145],[.00406,.00145],[.00362,.002],[.00265,.002],[.00265,-.002]],'bronze'))
      b.at([x,y,s*cradleEye(p)],rotateX(-s*pi/2),()=>{
        b.cylinder(.00138,.0059,[0,-.0014,0],'brass')
        b.screw([0,.00151,0],.00206)
      })
    }
    return
  }
  const at=ballPoint(p,index(body))
  b.ball(p.length*.5,at,p.material,72)
  for(const shape of body.shapes)if(shape.tag==='string'){
    const half=shape.size[1]/2
    b.at(shape.pos,shape.rot,()=>{
      const bore=half-p.length*.5
      b.cylinder(.00037,bore+half-.0018,[0,(bore-half+.0018)/2,0],'ink',16)
      b.cylinder(.00087,.0023,[0,bore-.00086,0],'bronze')
      b.cylinder(.00089,.0026,[0,-half+.0031,0],'brass')
    })
  }
  for(const s of sides)b.at([0,0,cradleEye(p)*s],face,()=>{
    b.turn([[.00142,-.00134],[.00254,-.00134],[.00276,-.00108],
      [.00276,.00108],[.00254,.00134],[.00142,.00134],[.00142,-.00134]],'brassRim')
  })
}

function horse(b:Build,p:Part,body:BodySpec){
  const d=p.length,r=backRadius(p),m=p.material
  const paint=m==='maple'?'bunting':'teal'
  const point=(x:number,y:number,z=0):V3=>[x*d,y*d-r,z*d]
  for(const shape of body.shapes){
    const tag=shape.tag
    if(tag==='tie'||tag==='grip')solid(b,shape,'bronze')
    if(tag==='leg'){
      const [x,y,z]=shape.pos
      b.at([x,y,z],shape.rot,()=>{
        b.box([d*.073,d*.211,d*.058],[0,d*.031,0],m,d*.006)
        b.box([d*.078,d*.058,d*.061],[0,-d*.091,0],'ebony',d*.006)
        b.screw([0,d*.092,Math.sign(z)*d*.029],d*.021,rotateX(Math.sign(z)*pi*.5))
      })
    }
  }
  const edge=(a:number,t:number)=>[r*t*Math.sin(a),-r*t*Math.cos(a)]
  for(const s of sides){
    const path=new T.Shape()
    for(let i=0;i<=64;i++){
      const [x,y]=edge((i-32)*.0152,.99527)
      if(!i)path.moveTo(x,y)
      else path.lineTo(x,y)
    }
    for(let i=64;i>=0;i--){
      const [x,y]=edge((i-32)*.0152,.951)
      path.lineTo(x,y)
    }
    path.closePath()
    b.add(new T.ExtrudeGeometry(path,{depth:d*.053,bevelSegments:2,bevelSize:d*.005,bevelThickness:d*.005})
      .translate(0,0,d*(s*.194-.0265)),paint)
    for(const t of sides)b.screw(point(t*.255,.067,s*.226),d*.021,rotateX(s*pi*.5))
  }
  oval(b,point(0,.363),[d*.301,d*.116,d*.146],m,56)
  // Through-dowels seat the outboard legs into the carved shoulders.
  for(const end of sides){
    b.at(point(end*.214,.275),face,()=>b.cylinder(d*.029,d*.386,zero,'walnut',36))
    for(const s of sides)oval(b,point(end*.193,.334,s*.109),[d*.089,d*.089,d*.069],m,40)
  }
  b.at(point(.224,.493),turn(-.489),()=>oval(b,zero,[d*.095,d*.206,d*.107],m))
  b.at(point(.321,.615),turn(-.266),()=>{
    oval(b,zero,[d*.153,d*.084,d*.092],m,48)
    oval(b,[d*.111,-d*.019,0],[d*.062,d*.059,d*.082],'parchment',44)
    for(const s of sides){
      const z=s*d
      b.ball(.013*d,[.131*d,.004*d,z*.069],'ebony',24)
      b.ball(.019*d,[-.017*d,.017*d,z*.088],'ink',32)
      b.ball(.005*d,[-.009*d,.024*d,z*.103],'ivory',10)
      oval(b,[-d*.056,.071*d,z*.046],[d*.026,d*.062,d*.023],m)
    }
  })
  // A bit under the muzzle gives the named attachment a real landing.
  b.at(point(.435,.513),turn(.17),()=>b.cylinder(d*.012,d*.036,zero,'bronze'))
  ring(b,horseScarf(p),d*.024,d*.0055,'brassRim',undefined,56)
  for(let i=0;i<6;i++)oval(b,point(.197-i*.022,.667-i*.034),[d*.062,d*.043,d*.066],'ebony')
  for(const i of [-1,0,1])tube(b,[point(-.248,.402),point(-.347,.422,i*.028),
    point(-.395,.353,i*.041),point(-.418,.272,i*.035)],d*.031,'ebony')
  oval(b,point(-.039,.455),[d*.161,d*.049,d*.152],paint)
  for(const s of sides){
    const z=s*.136
    oval(b,point(-.027,.387,z),[d*.104,d*.096,d*.017],paint)
    b.at(point(-.027,.39,s*.149),yaw(s<0?pi:0),()=>{
      b.at(zero,face,()=>b.cylinder(d*.075,d*.013,zero,paint,56))
      ring(b,[0,0,d*.0064],d*.071,d*.0021,'brassRim',undefined,64)
      star(b,[0,0,d*.0063],d*.063,'brass',d*.0036)
    })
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
    case 1:{
      // Mill an open mortise around the pull eye. In the closed pose
      // the cord leaves through the edge, then swings up with the lid.
      const recess=new T.Shape()
      recess.moveTo(-.958,-.494)
      for(const [x,z] of [[.03,-.494],[.03,.494],[-.958,.494],[-.958,-.348],
        [-.89,-.348],[-.89,-.446],[-.958,-.446]])recess.lineTo(x,z)
      recess.closePath()
      b.add(new T.ExtrudeGeometry(recess,{depth:.054,bevelSegments:3,bevelSize:.006,bevelThickness:.006})
        .translate(0,0,-.027).rotateX(pi/2).scale(d,d,d),m)
      b.at(zero,face,()=>b.cylinder(d*.049,d*1.038,zero,'bronze'))
      b.at([-d*.464,-d*.034,0],rotateX(pi*.5),()=>{
        b.box([d*.804,d*.804,d*.011],[0,0,0],'walnut',.001)
        ring(b,[0,0,d*.009],d*.271,d*.01,'spunGold')
        star(b,[0,0,d*.009],d*.189,'sunflower')
        for(let i=0;i<8;i++)b.at(zero,turn(tau*i/8),()=>star(b,[0,d*.332,d*.009],d*.032,'brass'))
      })
      b.at([-d*.898,0,-d*.397],across,()=>b.cylinder(d*.019,d*.018,zero,'bronze'))
      ring(b,[-d*.924,0,-d*.397],d*.022,d*.0064,'brass')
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
    }
    case 2:{
      const top=jackDeck(p),height=jackPlate(p)
      b.at([0,top,0],undefined,()=>b.turn([[0,-height],[d*.25,-height],[d*.26,-height*.79],
        [d*.26,-height*.22],[d*.25,0],[0,0]],'brass',72))
      b.cylinder(d*.236,d*.007,[0,top,0],'walnut',72)
      ring(b,[0,top,0],d*.242,d*.004,'brassRim',face)
      for(const s of sides){
        const z=s*d*.176
        b.box([d*.081,d*.124,d*.033],[0,top+d*.059,z],'bronze',d*.01)
        b.at([0,jackSeat(p),z],face,()=>b.cylinder(d*.041,d*.034,zero,'brass'))
      }
      b.at([0,jackSeat(p),0],face,()=>b.cylinder(d*.021,d*.392,zero,'steel'))
      break
    }
    case 3:{
      b.at(zero,face,()=>b.cylinder(d*.042,d*.306,zero,'brass'))
      b.turn([[0,-d*.023],[d*.054,-d*.023],[d*.084,d*.006],[d*.107,d*.057],
        [d*.123,d*.118],[d*.116,d*.14],[d*.093,d*.151],[0,d*.151]],'teal',64)
      ring(b,[0,d*.054,0],d*.105,d*.005,'brassRim',face)
      b.cylinder(d*.062,d*.033,[0,d*.158,0],'maple')
      b.turn([[0,d*.145],[d*.123,d*.145],[d*.138,d*.15],[d*.139,d*.158],
        [d*.132,d*.164],[d*.082,d*.165],[d*.057,d*.16],[0,d*.16]],'porcelain',64)
      const {height:h,radius:r}=jackHead
      b.ball(d*r,[0,d*h,0],'maple',64)
      b.ball(d*.038,[-d*.151,d*.28,0],'scarlet',32)
      const skin=(y:number,z:number)=>-Math.sqrt(r*r-(y-h)**2-z*z)
      for(const s of sides){
        const z=s*d
        const eye=skin(.321,.055)
        oval(b,[d*eye,d*.321,z*.055],[d*.011,d*.021,d*.013],'soot',32)
        b.ball(.004*d,[d*(eye-.009),d*.329,z*.055],'porcelain',16)
        b.at([d*skin(.26,.088),d*.26,z*.088],yaw(s*.637),()=>
          oval(b,zero,[d*.006,d*.021,d*.023],'scarlet',32))
        b.at([-d*.112,d*.108,z*.049],yaw(s*.38),()=>
          oval(b,zero,[d*.026,d*.033,d*.047],'scarlet',32))
        b.screw([0,0,z*.196],d*.032,rotateX(s*pi*.5))
      }
      b.ball(d*.024,[-d*.137,d*.108,0],'sunflower',28)
      tube(b,Array.from({length:9},(_,i):V3=>{
        const u=(i-4)/4,z=.058*u,y=.229+.015*u*u
        return [d*skin(y,z),d*y,d*z]
      }),d*.005,'soot')
      b.cylinder(d*.125,d*.017,[0,d*.415,0],'ink',64)
      b.cylinder(d*.094,d*.034,[0,d*.437,0],m,64)
      ring(b,[0,d*.437,0],d*.094,d*.006,'sunflower',face)
      b.ball(d*.016,[0,d*.454,0],'sunflower',28)
      break
    }
  }
}

function ladder(b:Build,p:Part,body:BodySpec){
  const w=p.width,r=drumRadius(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{rail:'walnut',post:p.material,arm:'brass'})
    for(const s of sides){
      b.screw([0,p.height+ladderStock(p)*.48,s*w*.554],.0032)
      for(const a of sides)b.screw([a*w*.588,ladderStock(p),s*w*.494],.0031)
    }
    // Each pair of rollers uses a separate lane. Internal tangents meet
    // the rims without penetrating them. Lift one run over the other.
    for(let i=0;i<steps;i++){
      const a=rungSeat(p,i)
      for(const s of sides){
        b.box([Math.abs(a[0])*2+.012,.011,.007],[0,a[1],s*w*.554],'bronze',.0016)
        b.at([a[0],a[1],s*w*.593],face,()=>b.cylinder(.0051,.004,zero,'brass'))
      }
      if(!i)continue
      const c=rungSeat(p,i-1),dx=c[0]-a[0],dy=c[1]-a[1],l=Math.hypot(dx,dy)
      const radius=.00043,R=r+radius*.72,k=2*R/l
      for(const s of sides){
        const z=w*s*(i%2?.451:.484)
        for(const f of sides){
          const j=f*Math.sqrt(1-k*k)
          const x=R*(dx*k-dy*j)/l,y=R*(dy*k+dx*j)/l
          tube(b,[[a[0]+x,a[1]+y,z],[(a[0]+c[0])*.5,(a[1]+c[1])*.5,z+f*.00061],
            [c[0]-x,c[1]-y,z]],radius,'cord',16)
        }
        // The visible return arcs wrap the outer sides of the pulleys.
        const theta=Math.acos(k),alpha=Math.atan2(dy,dx)
        for(const [center,angle] of [[a,alpha],[c,alpha+pi]] as const){
          const path=Array.from({length:25},(_,j):V3=>{
            const t=angle+theta+(tau-2*theta)*j/24
            return [center[0]+R*Math.cos(t),center[1]+R*Math.sin(t),z]
          })
          tube(b,path,radius,'cord',32)
        }
      }
    }
    return
  }
  const i=index(body)
  const colour:Surface[]=['bunting','sunflower','teal','denim','scarlet','jade']
  stock(b,p,body,{rung:p.material,pin:'bronze'})
  for(const s of sides){
    for(const lane of [.451,.484])b.at([0,0,w*lane*s],face,()=>b.cylinder(r,w*.029,zero,'brass',48))
    b.screw([0,0,w*.63*s],r*.692,rotateX(s*pi*.5))
  }
  const plank=body.shapes[1]
  if(!i)b.at(plank.pos,plank.rot,()=>ring(b,[0,plank.size[1]*.446,0],r*.536,r*.114,'bronze'))
  const [d,h]=plank.size
  b.at(plank.pos,plank.rot,()=>{
    for(const side of sides){
      for(const j of [-1,0,1])b.box([d*.123,h,w*.094],[d*.491*side,0,w*.253*j],
        j?colour[i]:'sailcloth',d*.054)
      b.at([side*d*.539,0,0],yaw(side*pi*.5),()=>star(b,zero,Math.min(w*.177,h*.232),'spunGold'))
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

// Reconstruct signed twist once from the recorded poses. This keeps the
// lead on the correct side of the reel on both runs, including random seeks.
export function reelTwist(take:Take,key:string){
  const pitch=take.keys.length*7
  const series=new Float64Array(take.samples.length/pitch)
  const q=take.samples
  for(let i=1,j=take.keys.indexOf(key)*7+3;i<series.length;i++,j+=pitch){
    const k=j+pitch
    const z=q[j+3]*q[k+2]-q[j+2]*q[k+3]-q[j]*q[k+1]+q[j+1]*q[k]
    const w=q[j]*q[k]+q[j+1]*q[k+1]+q[j+2]*q[k+2]+q[j+3]*q[k+3]
    const angle=2*Math.atan2(z,w)
    series[i]=series[i-1]+(angle>pi?angle-tau:angle<-pi?angle+tau:angle)
  }
  return (t:number)=>{
    const i=Math.max(0,Math.min(series.length-1,t*take.fps)),j=Math.floor(i)
    return series[j]+(series[Math.ceil(i)]-series[j])*(i-j)
  }
}

function reelString(g:T.Group,part:Part){
  const line=strand(g,'cord',24,10)
  const hook=new T.Vector3(0,part.height-part.length*.042,0)
  const center=new T.Vector3(),axis=new T.Quaternion(),inverse=new T.Quaternion()
  const lead=new T.Vector3(),end=new T.Vector3()
  const guide=Array.from({length:reelLip.length+3},()=>new T.Vector3())
  let cached:Take|undefined,twist:((t:number)=>number)|undefined
  drive(g,part,(p,groups,take,t)=>{
    const key=p.id+':0',bob=groups.get(key)
    if(cached!==take){
      cached=take
      twist=take&&take.keys.includes(key)?reelTwist(take,key):undefined
    }
    if(bob){
      inverse.copy(g.quaternion).invert()
      center.copy(bob.position).sub(g.position).applyQuaternion(inverse)
      axis.copy(inverse).multiply(bob.quaternion)
    }else{
      center.set(0,reelHeight(p),0)
      axis.identity()
    }
    // Work in the spinning disc's plane. An oblique pull after a collision
    // runs over the inside lip before leaving the groove towards the hook.
    lead.copy(hook).sub(center).applyQuaternion(inverse.copy(axis).invert())
    const r=p.length*.5+.00058,a=p.tune!.axle*.001+.00042
    const dist=Math.hypot(lead.x,lead.y)
    const phi=Math.atan2(lead.y,lead.x)
    const limit=Math.acos(a/Math.max(r,dist))
    const turn=p.tune!.drop/p.tune!.axle+(twist?.(t)??0)
    const angle=phi+Math.max(-limit,Math.min(limit,turn))
    end.set(a*Math.cos(angle),a*Math.sin(angle),0)
    const dx=Math.cos(phi)*Math.max(r,dist)-end.x,dy=Math.sin(phi)*Math.max(r,dist)-end.y
    const length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length
    const base=ux*end.x+uy*end.y
    const sign=lead.z<0?-1:1
    let count=1
    guide[0].copy(end)
    // Keep the convex chain from spindle to hook. A straight radial lead
    // touches no rim vertices. As the disc tilts, the line runs over the
    // bevel and then the outer lip instead of kinking in the open groove.
    const add=(x:number,y:number,z:number)=>{
      while(count>=2){
        const p=guide[count-2],q=guide[count-1]
        const along=(q.x-p.x)*ux+(q.y-p.y)*uy
        const reach=(x-q.x)*ux+(y-q.y)*uy
        if(sign*(along*(z-q.z)-reach*(q.z-p.z))>1e-12)break
        count--
      }
      guide[count++].set(x,y,z)
    }
    const edge=(radius:number,z:number)=>{
      if(radius<=a)return
      const length=Math.sqrt(base*base+radius*radius-a*a)-base
      add(end.x+length*ux,end.y+length*uy,z*sign)
    }
    edge(a+.00072,p.width*.047-.00107)
    for(const [x,y] of reelLip){
      if(y>.3 && dist>=r)break
      const radius=x*p.length*.5+.00058
      if(radius<a+.00072)continue
      edge(radius,y*p.width+(y<.3?-.00057:.00057))
    }
    add(lead.x,lead.y,lead.z)
    for(let i=0;i<count;i++)guide[i].applyQuaternion(axis).add(center)
    // Preserve each point of contact as a tube cross-section.
    line(.0005,(v,u)=>{
      const step=Math.round((1-u)*24)
      const i=Math.min(count-2,Math.floor(step*(count-1)/24))
      const start=Math.ceil(i*24/(count-1)),stop=Math.ceil((i+1)*24/(count-1))
      v.copy(guide[i]).lerp(guide[i+1],(step-start)/(stop-start))
    })
  })
}

export function playToy(g:T.Group,p:Part,body:BodySpec){
  if(body.motion!=='fixed')return
  if(p.kind==='yoyo')reelString(g,p)
  if(p.kind==='jackbox'){
    const d=p.length
    const spring=strand(g,'steel',224,12)
    drive(g,p,(_,groups)=>{
      const plate=groups.get(p.id+':2')
      const lift=plate?plate.position.y-g.position.y:0
      const low=.108*d,high=lift+jackDeck(p)-jackPlate(p)+.004*d
      spring(d*.009,(a,u)=>a.set(d*.173*Math.sin(u*tau*7),low+(high-low)*u,d*.173*Math.cos(u*tau*7)))
    })
  }
}
