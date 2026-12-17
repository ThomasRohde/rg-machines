import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { across,face,sides,turn } from '../props/rig.ts'
import { post } from '../props/power-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import type { Build } from './craft.ts'
import { drive,filament,layer,own,ring,strand } from './detail.ts'
import { inlaid,type Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

const tau=2*Math.PI

/** The top rim is the electrical datum. The 4 mm banana pin seats
 * below it. A second lead plugs into the socket on the first plug. */
export function terminals(b:Build){
  for(const i of [0,1]){
    const [x,y,z]=post(i)
    b.at([x,y,z],undefined,()=>{
      const jacket=i?'rubber':'scarlet'
      b.turn([[0,-.016],[.0068,-.016],[.007,-.0158],[.007,-.0141],[.0068,-.0138],[.0056,-.0138]],'brass',48)
      b.turn([[.0056,-.0138],[.0062,-.0135],[.0062,-.0081],[.0058,-.0077],[.0036,-.0077]],jacket)
      b.turn([[.0036,-.0077],[.0042,-.0077],[.0042,-.0048],[.0036,-.0048]],'brassRim')
      b.turn([[.0036,-.0048],[.0057,-.0048],[.006,-.00445],[.006,-.00068],
        [.0056,-.00028],[.00345,-.00028]],jacket,36)
      b.turn([[.00345,-.00028],[.00322,0],[.00246,0],[.00212,-.00032],
        [.00212,-.0052],[0,-.0052]],'brassRim')
      for(let j=0;j<20;j++)b.at([0,0,0],[0,Math.sin(j*Math.PI/20),0,Math.cos(j*Math.PI/20)],
        ()=>b.box([.00047,.0031,.00052],[0,-.00252,.00599],jacket,.00012,1))
    })
    // The paint is seated in the top, clear of the washer and the rolled lip.
    b.box([.0055,.0001,.00084],[x,.012025,.04316],'parchment',0)
    if(i===0)for(const s of sides)b.box([.00084,.0001,.0013],[x,.012025,.04316+s*.00107],'parchment',0)
  }
}

export function board(b:Build,p:Part){
  const {length:d,width:w,material:m}=p
  const wood=m==='walnut'||m==='maple'?m:'walnut'
  b.box([d-.003,.0036,w-.003],[0,.0018,0],'ebony',.0013)
  const front=(f:Plate)=>f.insert([[-.318*d,-.00232],[.318*d,-.00232],[.318*d,.00232],[-.318*d,.00232]],'brass',
    rim=>rim.line(0,0,.625*d,.00403,'soot'))
  inlaid(b,[d,.0084,w],[0,.0078,0],wood,.00155,{
    top:f=>{
      for(const s of sides)for(const end of sides)f.screw(s*(d*.5-.00415),end*(w*.5-.00442),.00169,'bronze')
    },...p.kind==='battery'?{front}:{},
  },3)
}

export function connectors(b:Build,p:Part){
  board(b,p)
  terminals(b)
}

/** Print the stripes and polarity into a single layer. Each angular
 * strip runs all the way from rim to rim. The two sides of each ink
 * boundary share their exact coordinates and radial shading normals. */
const cellSteps=88,cellRadius=.00845
export function cellSleeve(d:number,s:number){
  const layers=new Map<Surface,{points:number[],normals:number[],uv:number[]}>()
  const bands:[number,Surface][]=[
    [-.326,'ink'],[-.303,'teal'],[.179,'ink'],
    [.214,'bronze'],[.349,'sunflower'],[.369,'bronze'],
  ]
  for(let j=-cellSteps/2;j<cellSteps/2;j++){
    const angle=(row:number)=>tau*row/cellSteps
    const top=Math.abs(j+.5)
    let from:[number,number]=[-.369*d,-.369*d]
    function span(to:number,coat:Surface,skew=0){
      const edge:[number,number]=[to+skew*j,to+skew*(j+1)]
      const mesh=layers.get(coat)??{points:[],normals:[],uv:[]}
      layers.set(coat,mesh)
      for(const k of (s>0?[0,1,2,2,1,3]:[0,2,1,2,3,1])){
        const v=k>>1,a=angle(j+v)
        const x=-Math.cos(a),y=s*(k%2?edge:from)[v],z=-Math.sin(a)
        mesh.points.push(cellRadius*x,y,cellRadius*z)
        mesh.normals.push(x,0,z)
        mesh.uv.push(y/d+.5,a/tau+.5)
      }
      from=edge
    }
    for(const [to,coat] of bands){
      if(top<5&&to===.179){
        if(top<1){
          const half=Math.min(.00275,.0235*d)
          span(-.276*d-half,coat)
          span(-.276*d+half,'ivory')
        }
        for(let i=0;i<4;i++){
          const x=((i-1.5)*.043-.061)*d
          span(x-.0105*d,coat,.000253)
          span(x+.0105*d,'ivory',.000253)
        }
      }
      if(top<5&&coat==='sunflower'){
        const half=top<1?.0033:.00062
        span(.2815*d-half,coat)
        span(.2815*d+half,'ink')
      }
      span(to*d,coat)
    }
  }
  return layers
}

function cell(b:Build,d:number,s:number){
  const r=cellRadius
  for(const [coat,{points,normals,uv}] of cellSleeve(d,s)){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    b.add(geometry,coat)
  }
  for(const end of sides){
    const endcap=(outline:[number,number][],coat:Surface)=>{
      if(end<0)outline.reverse()
      b.turn(outline.map(([x,y])=>[x,y*d*end]),coat,cellSteps)
    }
    endcap([[r,.369],[.00854,.37],[.00854,.374],[.00826,.376],[.00765,.376]],'brassRim')
    endcap([[.00765,.376],[.00745,.38],[.004,.38]],'steel')
    endcap([[.004,.38],[.00383,.382],[.00383,.388],[0,.388]],'bronze')
  }
}

export function battery(b:Build,p:Part){
  const d=p.length,on=p.tune!.enabled
  for(const s of sides){
    inlaid(b,[d*.084,.028,.055],[s*d*.43,.026,-.012],'green',.00105,{
      top:f=>{for(const t of sides)f.screw(0,t*.019,Math.min(.0225*d,.00297),'brass')},
    })
  }
  for(let i=0;i<3;i++)b.at([0,.027,-.03+i*.018],across,()=>cell(b,d,i===1?-1:1))
  b.at([0,0,.032],undefined,()=>{
    b.box([.027,.007,.018],[0,.0155,0],'rubber',.0011)
    for(const s of sides){
      b.box([.002,.0077,.017],[.01249*s,.022,0],'rubber',.0007)
      b.box([.023,.0089,.0019],[0,.0223,s*.0081],'rubber',.00065)
    }
    b.at([0,.0252,0],face,()=>b.cylinder(.00156,.0188,[0,0,0],'brassRim',32))
    b.at([0,.0252,0],turn(on?.24:-.24),()=>{
      inlaid(b,[.0216,.007,.0138],[0,0,0],on?'teal':'scarlet',.00152,{
        top:f=>{
          f.line(-.0052,0,.00105,.0047,'ivory')
          f.disk(.0052,0,.00235,'ivory',circle=>circle.disk(.0052,0,.00137,on?'teal':'scarlet'))
        },
      })
    })
  })
}

export function gauge(g:T.Group,p:Part){
  const unit=p.length*.101
  const bars=Array.from({length:6},(_,i)=>layer(g,b=>
    b.box([unit*.826,.00313,.00015],[(i-2.5)*unit,.0078,.047024],i?'teal':'scarlet',.000064,1)))
  drive(g,p,(part,_,take,t)=>{
    const level=take?powerAt(take,part.id,t):Number(part.tune!.energy>0)
    bars.forEach((el,i)=>el.visible=level*6>i)
  })
}

/** A pear made of two concentric crowns with a tangent blend into
 * the neck. The inner profile returns down the wall to the crimp. */
export function envelope(h:number):[number,number][]{
  const side=(wall:number)=>{
    const r=.0305-wall,a=2.345,lip=.0124-wall
    const xyz:[number,number][]=[]
    for(let i=0;i<=36;i++){
      const angle=a*i/36
      xyz.push([r*Math.sin(angle),h-.0305+r*Math.cos(angle)])
    }
    const [x,y]=xyz[xyz.length-1]
    for(let i=1;i<=16;i++){
      const t=i/16,u=1-t
      const pt=(a:number,b:number,c:number,d:number)=>u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d
      xyz.push([pt(x,x+.006*Math.cos(a),lip,lip),pt(y,y-.006*Math.sin(a),h-.055-wall,h-.0615)])
    }
    xyz.push([lip,h-.0638])
    return xyz
  }
  return [...side(0).reverse(),...side(.00078),[.0124,h-.0638]]
}

function wire(b:Build,points:V3[],radius:number,m:Surface,steps=40){
  const line=new T.CatmullRomCurve3(points.map(pos=>new T.Vector3(...pos)))
  b.add(new T.TubeGeometry(line,steps,radius,12,false),m)
}

export function bulb(b:Build,p:Part){
  const h=p.height
  b.at([0,0,-.01],undefined,()=>{
    b.turn([[0,.012],[.0217,.012],[.02264,.01237],[.023,.013],[.023,.01428],
      [.02276,.0149],[.02186,.01556],[.0208,.01625],[.0203,.01712],[.01936,.01784],
      [.0162,.01904],[.01557,.01968],[.01482,h-.07446],[.01439,h-.07376],[0,h-.07376]],'porcelain',80)
    ring(b,[0,.0165,0],.02054,.00048,'brass',face,72)
    b.turn([[0,h-.07376],[.01376,h-.07376],[.01442,h-.07342],[.01442,h-.07238],
      [.01369,h-.0719],[.01369,h-.06484],[.0141,h-.06438],[.0141,h-.06387],
      [.01374,h-.0635],[.01248,h-.0635],[.01245,h-.0641],[0,h-.0641]],'brass',72)
    // A continuous thread with the two ends turned into the socket.
    wire(b,Array.from({length:132},(_,i)=>{
      const u=i/131,a=3.33*tau*u,r=.01386-.00114*Math.max(0,1-Math.min(i,131-i)/5)
      return [r*Math.cos(a),h-.0719+.00702*u,r*Math.sin(a)]
    }),.00064,'brassRim',162)
    b.turn(envelope(h),'tubeGlass',80)
    b.turn([[0,h-.0643],[.0061,h-.0643],[.0056,h-.062],[.0042,h-.057],
      [.0038,h-.047],[.0036,h-.046],[.0031,h-.0452],[0,h-.0452]],'clear',36)
    for(const s of sides){
      wire(b,[[s*.0019,h-.0643,0],[s*.0019,h-.045,0],
        [s*.00245,h-.043,0],[s*.00778,h-.039,0],[s*.009,h-.037,0],[s*.009,h-.025,0]],.00046,'steel',42)
      b.ball(.000697,[s*.009,h-.025,0],'brassRim',20)
    }
  })
}

export function incandescence(g:T.Group,p:Part){
  const h=p.height,light=new T.PointLight(0xffcf82,0,.393,2)
  light.position.set(0,h-.0263,-.01)
  g.add(light)
  own(g,()=>light.dispose())
  const helix=new T.CatmullRomCurve3(Array.from({length:145},(_,i)=>{
    const t=i/144,a=9*tau*t
    return new T.Vector3(.018*t-.009,h-.0263+.0013*Math.cos(a),-.01+.0013*Math.sin(a))
  }))
  const update=filament(g,new T.TubeGeometry(helix,180,.000307,12,false),light,282)
  drive(g,p,(part,_,take,t)=>{
    const level=powerAt(take,part.id,t)
    light.intensity=level*.052
    light.color.setRGB(1,.092+.482*Math.sqrt(level),.018+.182*level)
    update()
  })
}

const guides=(p:Part)=>sides.map(s=>p.length*s*.316)
export function pressurePad(b:Build,p:Part,body:BodySpec){
  const d=p.length
  if(body.motion==='fixed'){
    b.box([d*.858,.00144,.054],[0,.01272,-.011],'rubber',.00061)
    for(const x of guides(p)){
      b.cylinder(.0077,.00109,[x,.01396,-.011],'brass')
      b.cylinder(.00391,.00214,[x,.01555,-.011],'steel',40)
      for(const s of sides)b.cylinder(.003,.00406,[x,.01547,-.011+s*.016],'rubber',36)
    }
    b.at([0,0,.035],undefined,()=>{
      b.turn([[0,.012],[.00442,.012],[.00442,.0127],[.00368,.01337],[0,.01337]],'brassRim')
      b.cylinder(.00318,.00017,[0,.01342,0],'rubber')
    })
  }else{
    // One bearing plane for both the grip and its raised timbers.
    const half=.395*d
    inlaid(b,[d*.899,.012,.058],[0,0,0],p.material==='red'?'scarlet':'porcelain',.0036,{
      top:f=>f.insert([[-half,-.0225],[half,-.0225],[half,.0225],[-half,.0225]],'green',mat=>{
        for(let i=-4;i<=4;i++)mat.line(i*d*.083,0,d*.03,.039,'teal')
      }),
    },4)
    for(const x of guides(p))b.cylinder(.00726,.00069,[x,-.006341,0],'brass')
  }
}

export function padSprings(g:T.Group,p:Part){
  const lamp=layer(g,b=>b.cylinder(.00318,.000127,[0,.01351,.035],'core',36),true)
  const shafts=layer(g,b=>{
    for(const x of guides(p))b.cylinder(.00308,.01,[x,.005,-.011],'brassRim',32)
  })
  const coils=guides(p).map(x=>({x,wind:strand(g,'steel',72,9)}))
  let previous=0
  drive(g,p,(part,groups,take,t)=>{
    const key=groups.get(part.id+':0')
    lamp.visible=powerAt(take,part.id,t)>.5
    const cap=(key?key.position.y-g.position.y:p.height-.006)-.006635
    if(cap===previous)return
    previous=cap
    shafts.position.y=.0165
    shafts.scale.y=Math.max(.00001,cap-.0165)/.01
    for(const {x,wind} of coils)wind(Math.min(.000333,Math.max(.00001,(cap-.01453)/6)),(v,u)=>{
      const a=u*tau*2.5
      v.set(x+.00566*Math.cos(a),.01443+(cap-.01443)*u,-.011+.00566*Math.sin(a))
    })
  })
}
