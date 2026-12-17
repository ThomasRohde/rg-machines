import * as T from 'three/webgpu'
import type {Part,V3} from '../model.ts'
import {leverRadius,motorBack,motorFront} from '../props/power-layout.ts'
import {face,sides,yaw} from '../props/rig.ts'
import {tau} from '../props/gearing.ts'
import {Turning} from '../props/turning.ts'
import {milled} from './gears.ts'
import type {Build} from './craft.ts'
import {inlaid,Plate} from './joinery.ts'

type Pair=[number,number]
const outline=(r:number,n:number):Pair[]=>Array.from({length:n},(_,i)=>[r*Math.cos(tau*i/n),r*Math.sin(tau*i/n)])
const rear=yaw(Math.PI)

function standard(b:Build,p:Part){
  const h=p.height,m=p.material
  inlaid(b,[.051,.012,.033],[0,.018,-.024],m,.00156,{
    top:f=>{
      for(const x of sides)for(const z of sides)f.screw(x*.02149,z*.01259,.00185,'bronze')
    },
  },4)
  const l=h-.064
  const panel=(f:Plate)=>{
    for(const s of sides)f.line(s*.01303,0,.00115,l-.0078,'brassRim')
    for(const s of sides)f.screw(0,s*(l*.5-.0076),.00211,'bronze')
  }
  inlaid(b,[.037,l+.001,.022],[0,.024+l*.5,-.025],'green',.00272,{front:panel,back:panel},4)
  // Two bearing cheeks sweep up to the underside of the turned case.
  const saddle=new T.Shape()
  saddle.moveTo(-.01861,h-.041)
  saddle.lineTo(.01861,h-.041)
  saddle.lineTo(.01861,h-.0328)
  for(let i=0;i<=36;i++){
    const a=(18-i)*.0363
    saddle.lineTo(.0301*Math.sin(a),h-.0301*Math.cos(a)-.00021)
  }
  saddle.lineTo(-.01861,h-.0328)
  saddle.closePath()
  b.add(new T.ExtrudeGeometry(saddle,{depth:.0197,bevelSize:.00022,bevelThickness:.00031,
    bevelSegments:4}).translate(0,0,-.0331),'green')
  b.box([.03881,.00344,.0239],[0,h-.04091,-.025],'brass',.00077,3)
  for(const s of sides){
    const points:V3[]=[[.026,.0153,.029],[.026,.0153,.023],[.026,.0168,.005],
      [.026,.0217,-.004],[.0253,.0266,-.009],[.02136,.0334,-.014],[.02136,.0374,-.014],
      [.02136,h-.045,-.014],[.02136,h-.036,-.014],[.024,h-.027,-.014],[.024,h-.019,-.014]]
    const feed=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x*s,y,z)))
    const steps=Math.ceil(108*h/.194)
    feed.arcLengthDivisions=4*steps
    b.add(new T.TubeGeometry(feed,steps,.00148,14,false),s<0?'scarlet':'rubber')
    const keepers=Math.floor((h-.064)/.123)
    for(let i=1;i<=keepers;i++){
      const y=.035+(h-.087)*i/(keepers+1)
      b.box([.00411,.00376,.00412],[s*.01771,y,-.01587],'bronze',.00052,2)
      b.at([s*.02136,y,-.014],undefined,()=>b.turn([[.00156,-.00188],[.00213,-.00188],
        [.00243,-.00162],[.00243,.0016],[.00213,.00188],[.00156,.00188],[.00156,-.00188]],'brassRim',32))
    }
    b.at([s*.024,h,-.014],undefined,()=>{
      b.turn([[.00148,-.024],[.00215,-.024],[.00246,-.02369],[.00246,-.02114],
        [.00302,-.02091],[.00302,-.012]],'bronze',40)
    })
  }
}

function housing(b:Build,p:Part){
  const m=p.material,h=p.height
  standard(b,p)
  b.at([0,h,-.017],face,()=>{
    b.turn([[.0301,-.01771],[.0301,.01771]],m,96)
    for(const s of sides){
      const lathe=(path:Pair[],coat:Parameters<Build['turn']>[1])=>{
        if(s<0)path.reverse()
        b.turn(path.map(([r,u])=>[r,s*u]),coat,96)
      }
      lathe([[.0301,.01771],[.0305,.01816],[.0305,.01944]],'brassRim')
      lathe([[.0305,.01944],[.03023,.01979],[.03023,.02263],
        [.03003,.02389],[.02943,.02478],[.02877,.02528],[.02787,.0255]],'green')
    }
  })
  for(const s of sides){
    b.at([0,h,-.017+s*.0255],s<0?rear:undefined,()=>{
      const cover=new Plate(b,0,0,outline(.02787,96))
      cover.circle(0,0,.01222,64)
      const ports=new Turning(0)
      for(let i=0;i<8;i++){
        const a=tau*i/8
        cover.screw(.02354*Math.sin(a),.02354*Math.cos(a),.00205,'bronze')
        const vent:Pair[]=[]
        for(const j of sides)for(let k=-8;k<=8;k++){
          const r=.0173+.00132*j,q=a+tau/16+j*k*.028
          vent.push([r*Math.sin(q),r*Math.cos(q)])
        }
        cover.cut(vent)
        const edge=(z:number)=>vent.map(([x,y])=>ports.point([x,y,z]))
        const inner=edge(-.00175)
        ports.strip(inner,edge(0),'bronze')
        b.at([0,0,-.00175],undefined,()=>new Plate(b,0,0,vent).flat('soot'))
      }
      milled(b,ports)
      cover.flat(m)
      b.at([0,0,0],face,()=>{
        const end=s>0?.01038:.00227
        b.turn([[.01222,0],[.01222,.0007],[.01102,.00124],[.00991,.00137],
          [.00991,end-.00047],[.00949,end],[.00715,end]],'bronze',64)
        b.turn([[.00715,end],[.00636,end],[.00619,end-.00025],[.00619,0],[0,0]],'brassRim',64)
      })
    })
  }
}

function dial(b:Build,p:Part,front:boolean,hub:number){
  const d=p.length
  b.at([0,0,front?.054:.042],front?undefined:rear,()=>{
    const edge=new Plate(b,0,0,outline(.482*d,144))
    edge.disk(0,0,d*.464,'brassRim',inset=>inset.disk(0,0,d*.455,'green',f=>{
      f.circle(0,0,hub,80)
      for(let i=1;i<=24;i++){
        const a=tau*i/24
        if(!front||i!==24)f.pip(.409*d*Math.sin(a),-.409*d*Math.cos(a),d*(i%6?.0074:.014),'brassRim')
      }
      for(let i=0;i<6;i++){
        const a=tau*(i+.5)/6,x=d*.272*Math.sin(a),y=d*.272*Math.cos(a)
        f.disk(x,y,d*.0761,'brassRim',lip=>lip.disk(x,y,d*.0691,'bronze',
          well=>well.disk(x,y,d*.0598,p.material,cap=>cap.screw(x,y,.0179*d,'bronze'))))
      }
      if(front){
        const r=hub+.003
        f.insert([[-.05*d,-r],[.05*d,-r],[.033*d,-.42*d],[.023*d,-.44*d],
          [-.023*d,-.44*d],[-.033*d,-.42*d]],'scarlet',
          hand=>hand.line(0,-(r+.36*d)*.5,.0085*d,.347*d-r,'ivory'))
      }
    },144),144)
    edge.flat(p.material)
  })
}

/** Both bearings serve as outputs. The red index is flush with the disk
 * and stops under the crank pin. The ferrule turns on its rounded end. */
export function motor(b:Build,p:Part,fixed:boolean){
  if(fixed)return housing(b,p)
  const d=p.length,m=p.material,hub=Math.min(.119*d,.0236),z=motorFront
  b.at([0,0,0],face,()=>{
    b.turn([[0,-motorBack],[.00521,-motorBack],[.00583,-motorBack+.00026],
      [.006,-motorBack+.00071],[.006,.0397],[.00779,.04017],
      [.0085,.04111],[.0085,.042]],'steel',80)
    b.turn([[.482*d,.042],[.49*d,.04211],[.497*d,.04255],[.5*d,.04352],
      [.5*d,.05248],[.497*d,.05345],[.49*d,.05389],[.482*d,.054]],m,144)
    b.turn([[hub,.054],[hub,.05484],[hub*.944,.05551],[hub*.806,.0565],
      [hub*.788,z-.00121],[hub*.739,z-.00057],[hub*.621,z-.00057]],m,80)
    b.turn([[hub*.621,z-.00057],[hub*.621,z-.00119],[hub*.546,z-.00119]],'bronze',80)
    b.turn([[hub*.546,z-.00119],[hub*.546,z-.00049],[hub*.499,z],[hub*.334,z],
      [hub*.294,z-.00058],[hub*.294,z-.00275],[0,z-.00275]],'steel',80)
  })
  dial(b,p,true,hub)
  dial(b,p,false,.0085)
  b.at([0,-leverRadius(p),0],face,()=>{
    const r=Math.min(.0047,d*.056)
    b.turn([[r,.05382],[r,.05491],[.006,.05721],[.006,.05924],[.0052,.05997],
      [.0052,.07142],[.00577,.07206],[.00577,.07336]],m,64)
    b.turn([[.00577,.07336],[.00577,.07582],[.00531,.07621],[.00354,.07621]],'scarlet',64)
    b.turn([[.00354,.07621],[.00354,.07727],[.00286,.07814],[.00286,.07992],
      [.00345,.08134],[.00349,.08284],[.00314,.08377],[.00243,.08432],[0,.0845]],'steel',64)
  })
}
