import type * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { curtainEye,curtainStock,gather,hem,pleatSteps,shoeWidth,station } from '../props/curtain-layout.ts'
import { face,rotateX,sides,yaw } from '../props/rig.ts'
import { terminals } from './circuit.ts'
import type { Build } from './craft.ts'
import { drive,movingLayer,panel,stock } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

const tau=2*Math.PI
const velvet=(p:Part):Surface=>p.material==='red'?'velvet':'champagne'
const braid=(p:Part):Surface=>p.material==='red'?'sunflower':'scarlet'

/** Inset the braid between adjoining pieces of the same cloth. Each
 * edge of the braid shares the exact samples of the velvet beside it. */
function woven(b:Build,p:Part,point:(u:number,v:number)=>V3,n:number,seams:number[]){
  let top=0
  for(const [i,bottom] of [...seams,1].entries()){
    panel(b,i%2?braid(p):velvet(p),(u,v)=>point(u,top+v*(bottom-top)),n,1)
    top=bottom
  }
}

function badge(b:Build,p:Part,s:number){
  const r=Math.min(p.length*.073,p.height*.104,.1)
  const y=p.height-.85*r-.003
  const shoulder=-.005+s*.0723
  const z=shoulder+s*.0065
  const rot=s>0?face:rotateX(-Math.PI*.5)
  b.at([0,y,shoulder],rot,()=>{
    b.turn([[0,0],[r*.954,0],[r,.0015],[r,.0048],[r*.96,.0065]],'brass',96)
  })
  b.at([0,y,z],s>0?undefined:yaw(Math.PI),()=>{
    const rim=new Plate(b,0,0,Array.from({length:96},(_,i)=>[r*.96*Math.cos(tau*i/96),r*.96*Math.sin(tau*i/96)]))
    rim.disk(0,0,r*.91,'green',field=>{
      field.disk(0,0,r*.832,'spunGold',ring=>{
        ring.disk(0,0,r*.805,'green',centre=>{
          centre.insert(Array.from({length:10},(_,i)=>{
            const a=tau*i/10,d=r*(i%2?.331:.737)
            return [-d*Math.sin(a),d*Math.cos(a)]
          }),'brassRim')
        },96)
      },96)
    },96)
    rim.flat('brassRim')
  })
  // Hang the escutcheon from the cap, clear of the folds behind it.
  b.box([r*.347,p.height+.009-y,.003],[0,(p.height+.009+y)*.5,shoulder+s*.00152],'brass',.00055)
}

function pelmet(b:Build,p:Part,s:number){
  const {length:d,height:h}=p
  const swags=Math.max(15,Math.round(d/.026))
  const point=(u:number,v:number):V3=>{
    const scallop=Math.sin(5*Math.PI*u)**2
    const z=.069+.0022*Math.cos(swags*tau*u)
    return [d*(u-.5),h+.0075-v*(h*(.081+.058*scallop)+.022),s*z-.005]
  }
  woven(b,p,point,swags*16,[.86,.896,.922,.963])
  for(const i of [1,3,7,9]){
    const [x,y,z]=point(i*.1,1)
    const r=Math.min(.012,.017*h,.012*d)
    b.at([x,y,z],undefined,()=>{
      b.turn([[0,-r*2.83],[r*.766,-r*2.83],[r*.386,-r*1.25],[r*.35,-r*.63],[0,-r*.59]],'spunGold',32)
      b.turn([[r*.39,-r*.81],[r*.546,-r*.645],[r*.54,-r*.47],[r*.385,-r*.36]],'bronze',32)
      b.ball(r*.718,[0,-r*.114,0],'brassRim',24)
    })
  }
  badge(b,p,s)
}

function arch(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h}=p
  stock(b,p,body,{terminal:false,plate:'ebony',shoe:'walnut',pier:'ebony',beam:false,web:'green',sill:'brass'})
  terminals(b)
  // A central rail with an overhanging moulding for the two pelmets.
  b.box([d,.022,.132],[0,h-.0035,-.005],'green',.00125)
  inlaid(b,[d,.008,.146],[0,h+.0115,-.005],'walnut',.0011,{top:q=>{
    for(const a of sides){
      q.line(0,.063*a,d-.017,.0018,'spunGold')
      q.line(0,.059*a,d-.017,.00086,'spunGold')
    }
    const n=Math.max(2,Math.ceil(d/.34))
    for(let i=0;i<=n;i++)q.screw((d-.029)*(i/n-.5),-.037,.0044,'brass')
  }})
  b.box([d*.976,.0025,.043],[0,h-.01575,-.004],'bronze',.00042)
  for(const s of sides){
    const x=station(p)*s
    for(const y of [.028,h-.032]){
      b.box([d*.049,.023,.039],[x,y,-.047],'brass',.0015)
      b.box([.004,.008,.026],[x+s*.002,y,-.015],'brass')
    }
    for(const a of sides){
      b.box([d*.006,h-.083,.0016],[x+d*.015*a,h*.5-.002,-.03035],'spunGold',.00047)
      b.screw([x+a*(shoeWidth(p)*.29),.012,.025],.0035)
    }
    // A brass stay traps the outside selvage all the way down.
    b.box([.004,h-.043,.004],[x+s*.002,(h-.025)*.5,0],'brass',.00065)
    const r=Math.min(.019,.028*d,h*.059)
    b.at([x,h+.0155,-.042],undefined,()=>{
      b.turn([[0,0],[r*.84,0],[r*.8,r*.16],[r*.398,r*.29],[r*.4,r*.596]],'bronze',40)
      b.ball(r,[0,r*1.481,0],'brass',36)
    })
    pelmet(b,p,s)
  }
}

export function frame(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')return arch(b,p,body)
  stock(b,p,body,{runner:'bronze',stile:'brass',velvet:false})
  const side=body.key.endsWith(':0')?-1:1
  const [x,y]=curtainEye(p,side)
  for(const s of sides){
    b.at([x,y,.004*s],s>0?face:rotateX(-Math.PI*.5),()=>{
      b.turn([[0,-.00024],[.00328,-.00024],[.00331,.00081],[.00245,.00141],
        [.00175,.00157],[.00169,.00246],[0,.00246]],'bronze',32)
      b.ball(.00252,[0,.004,0],'brassRim',28)
    })
  }
  for(const y of [.029,p.height-.04])
    b.box([.0073,.005,.0086],[x,y-p.height*.5,0],'bronze',.00065)
}

export function drape(g:T.Group,p:Part,body:BodySpec){
  const side=body.key.endsWith(':0')?-1:1
  const spec=curtainStock(p),{rest,pleats,depth,seam}=spec
  const top=p.height*.5-.034
  const sheet=movingLayer(g,b=>{
    woven(b,p,(u,v)=>{
      const phase=tau*u*pleats
      return [side*u*rest,top-v*(p.height-.034-hem(phase)),depth*Math.sin(phase)]
    },pleats*pleatSteps,[.914,.925,.943,.96])
  })
  // A sliding comb under the rail. The foot of each tab stays in a
  // zero crossing of the fabric, independent of the depth of the pleat.
  const tabs=movingLayer(g,b=>{
    const d=rest/pleats
    for(let i=0;i<pleats;i++){
      const x=side*d*(i+.5)
      b.box([d*.183,.016,.004],[x,top+.009,-.014],'steel',.00042,1)
      b.box([d*.183,.002,.016],[x,top+.001,-.006],'bronze',.00035,1)
    }
  })
  sheet.position.x=tabs.position.x=-side*seam
  drive(g,p,(part,_,take)=>{
    let distance=0
    if(take){
      const x=(g.position.x-part.pos[0])*Math.cos(part.yaw)-(g.position.z-part.pos[2])*Math.sin(part.yaw)
      distance=side*x-.041*part.length
    }
    const fold=gather(spec,distance)
    sheet.scale.x=tabs.scale.x=fold.span/rest
    sheet.scale.z=fold.depth/depth
  })
}
