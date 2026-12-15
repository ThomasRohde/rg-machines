import * as T from 'three/webgpu'
import type { BodySpec, Eyelet, Part, V3 } from '../model.ts'
import { turn, rotateX, turnedRim } from '../props/rig.ts'
import { Build, front, right } from './craft.ts'
import { age, drive, layer, particles, ring, stock, strand, tube } from './detail.ts'
import type { Surface } from './materials.ts'

const colours:Surface[]=['scarlet','sunflower','teal','cerulean','persimmon','lilac']
const pi=Math.PI
const winds=(n:number,r:number,y:number,h:number):V3[]=>Array.from({length:12*n+1},(_,i)=>
  [r*Math.cos(i*pi/6),y+h*i/(12*n),r*Math.sin(i*pi/6)])

// Model the outer winding as a continuous helical relief. A sparse tube
// around a smooth cylinder cuts chords through the yarn, leaving only
// isolated flecks visible. The closed seam here shares the same normals.
function winding(l:number,w:number){
  const n=80,turns=Math.max(16,Math.min(60,Math.round(22*w/l))),rows=turns*8
  const span=w*.84,depth=Math.min(l*.009,span/turns*.23)
  const points:number[]=[],normals:number[]=[],uv:number[]=[],index:number[]=[]
  for(let i=0;i<=rows;i++)for(let j=0;j<=n;j++){
    const a=2*pi*j/n,c=Math.cos(a),s=Math.sin(a),phase=2*pi*turns*i/rows-a
    const radius=l*.385-depth*(1+Math.cos(phase))
    const slope=depth*Math.sin(phase)
    points.push(radius*s,(i/rows-.5)*span,radius*c)
    normals.push(...new T.Vector3(s+slope*c/radius,-slope*2*pi*turns/span,c-slope*s/radius).normalize().toArray())
    uv.push(j/n,i/rows)
    if(i&&j){
      const k=i*(n+1)+j
      index.push(k-n-2,k-n-1,k-1,k-1,k-n-1,k)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  return geo
}

export function drawWish(b:Build,p:Part,body:BodySpec) {
  const {length:l,height:h,width:w,material:m}=p
  const fixed=body.motion==='fixed'
  switch(p.kind) {
    case 'candle': {
      const r=l*.23
      b.turn([[0,0],[.44*l,0],[.495*l,.016*h],[l*.5,.05*h],[.445*l,.072*h],[l*.29,.086*h],
        [l*.28,.14*h],[r,.14*h],[r,h*.08],[0,h*.08]],'brass')
      b.cylinder(r,h*.89,[0,h*.55,0],m==='red'?'scarlet':'wax',48)
      b.turn([[r,h*.98],[r*.98,h],[r*.68,h*.992],[.002,h*.97],[0,h*.97]],m==='red'?'scarlet':'wax')
      tube(b,winds(4,r*.96,h*.14,h*.822),r*.13,m==='red'?'parchment':'scarlet',100)
      ring(b,[0,h*.14,0],l*.26,l*.027,'brassRim',front)
      tube(b,[[0,h*.97,0],[0,h+.002,0],[.001,h+.005,0]],Math.min(.0008,r*.14),'soot',8)
      break
    }
    case 'cup':
      stock(b,p,body,{foot:'walnut',cheek:'brass',axle:'steel',lip:m==='red'?'scarlet':m,end:m==='red'?'scarlet':m})
      if(fixed) {
        b.screw([0,h,w*.68],l*.054,front)
        for(const x of [-.24,.24]) b.screw([l*x,h*.07,w*.51],w*.04)
      } else {
        for(const sign of [-1,1]) {
          b.box([l+.001,h*.037,.004],[0,h*.20,w*.49*sign],'brassRim')
          b.box([.004,h*.037,w+.002],[sign*l*.49,h*.20,0],'brassRim')
          for(let i=0;i<5;i++)
            b.box([.001,h*(i%2?.055:.11),.0004],[l*(.18+i*.052)*sign,h*.092,w*.503],'parchment',0)
        }
      }
      break
    case 'band': break
    case 'bellows': {
      stock(b,p,body,{nozzle:'brass',neck:'bronze'})
      if(fixed) {
        b.at([l*.74,h*.32,0],right,()=>{
          b.cylinder(h*.082,l*.045,[0,-l*.0225,0],'brassRim')
          b.cylinder(h*.053,.0005,[0,0,0],'soot')
        })
      } else {
        for(const a of [-1,1]) for(const c of [-1,1]) b.screw([l*.405*a,h*.058,w*.39*c],w*.044)
        b.box([l*.87,h*.023,.001],[0,0,w*.5],'brass')
        ring(b,[0,0,w*.502],w*.075,w*.017,'brassRim')
      }
      break
    }
    case 'pinwheel': {
      if(fixed){
        stock(b,p,body,{foot:'walnut',stem:'maple',axle:'brass'})
        b.cylinder(w*.175,h*.13,[0,h*.126,-w*.75],'brass')
        break
      }
      const r=l*.50
      for(let i=0;i<6;i++) {
        const a=i*pi/3
        b.at([0,0,0],turn(a),()=>{
          // Two triangulated folds meet on the ridge of each paper vane.
          const coords=[r*.04,0,0,r*.91,-r*.275,0,r*.99,r*.11,w*.19,
            r*.04,0,0,r*.99,r*.11,w*.19,r*.72,r*.26,-w*.06]
          const face=new T.BufferGeometry()
          face.setAttribute('position',new T.Float32BufferAttribute(coords,3))
          face.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,.7,1],2))
          face.computeVertexNormals()
          b.add(face,m==='red'?colours[i%5]:['teal','sunflower','cerulean'][i%3] as Surface)
          b.box([r*.7,r*.045,w*.09],[r*.44,0,-w*.066],'birch',.0002,1)
        })
      }
      b.at([0,0,0],front,()=>b.cylinder(l*.085,w*.44,[0,0,0],'brass'))
      b.screw([0,0,w*.215],l*.062,front)
      b.at([0,r*.78,w*.445],front,()=>b.cylinder(l*.0275,w*.81,[0,0,0],'brass'))
      b.ball(l*.044,[0,r*.78,w*.823],'scarlet')
      break
    }
    case 'bolt':
      stock(b,p,body,{foot:'walnut',collar:'bronze',knob:'brass',handle:'ebony'})
      if(fixed) for(const side of [-1,1]){
        b.screw([l*.24*side,h*.9,0],w*.1)
        b.box([l*.03,h*.54,.001],[l*.24*side,h*.55,w*.44],'brass',.00045)
      }
      break
    case 'spool':
      b.at([0,0,0],front,()=>{
        const bore=l*.082,inset=Math.min(w*.013,l*.012)
        b.add(winding(l,w),m==='red'?'scarlet':'linen')
        // One bored spindle, turned lips and recessed paper labels.
        b.turn([[bore,w*.418],[bore,-w*.418],[l*.172,-w*.418],[l*.172,w*.418],[bore,w*.418]],'walnut',72)
        for(const sign of [-1,1]) {
          b.at([0,sign*w*.459,0],rotateX(sign<0?pi:0),()=>{
            b.turn(turnedRim(l,w*.082,bore,inset),'maple',96)
            const y=w*.041-inset
            b.turn([[l*.111,y-.14*inset],[l*.31,y-.14*inset],[l*.31,y+.25*inset],
              [l*.111,y+.25*inset],[l*.111,y-.14*inset]],'parchment',80)
            ring(b,[0,y+.25*inset,0],l*.27,inset*.41,'red',front,88)
            b.cylinder(l*.031,inset*.4,[0,y+.36*inset,l*.192],'red',28)
          })
        }
      })
      break
    case 'blower':
      stock(b,p,body,{foot:'maple',stem:'brass',mouth:m==='red'?'scarlet':'teal',paper:false})
      for(const sign of [-1,1]) b.at([sign*l*.155-l*.07,h,0],right,()=>{
        b.cylinder(w*.335,l*.046,[0,0,0],'sunflower')
      })
      break
    case 'flag':
      stock(b,p,body,{foot:'walnut',sleeve:'bronze',pole:'brass',pennant:m==='red'?'scarlet':'teal'})
      if(fixed) {
        for(const a of [.24,.49,.56]) b.cylinder(w*.278,h*.036,[-l*.33,h*a,0],'brass')
      } else {
        b.ball(w*.18,[0,h*.23,0],'brassRim')
        for(let x=0;x<6;x++) for(let y=0;y<3;y++) if((x+y)%2===0)
          b.box([l*.125,h*.072,w*.085],[l*(x+.72)*.125,h*((y-1)*.072+.066),0],'parchment',0)
      }
      break
    case 'confetti': {
      const c=m==='red'?'scarlet':'teal'
      b.cylinder(l*.485,h*.123,[0,h*.062,0],'walnut',48)
      b.cylinder(l*.409,h*.86,[0,h*.56,0],'parchment',64)
      const n=14
      for(let i=0;i<n;i++) b.at([0,h*.55,0],[0,Math.sin(i*pi/n),0,Math.cos(i*pi/n)],()=>{
        b.box([.087*l,h*.73,l*.018],[0,0,l*.408],c,.00045)
      })
      for(const y of [.123,.90,.96]) b.cylinder(l*.44,h*.06,[0,y*h,0],'brass')
      b.cylinder(l*.402,.001,[0,h*.994,0],'soot')
      b.at([0,h*.54,l*.435],front,()=>{
        b.cylinder(l*.23,.004,[0,0,0],'brass')
        b.cylinder(l*.193,.005,[0,0,0],c)
        for(let i=0;i<4;i++) b.at([0,.003,0],[0,Math.sin(i*pi/8),0,Math.cos(i*pi/8)],()=>{
          b.box([l*.29,.001,l*.029],[0,0,0],'parchment',0)
        })
      })
      for(let i=0;i<15;i++) b.box([l*.1,.001,l*.12],[Math.cos(i*2.4)*l*i/43,h+.0002,Math.sin(i*2.4)*l*i/43],colours[i%6],0)
      break
    }
  }
}

export function ribbonEnds(g:T.Group,groups:Map<string,T.Group>,p:Part) {
  const local=(e:Eyelet|null|undefined,i:number)=>{
    const target=e && groups.get(e.part+':'+e.body)
    return target ? new T.Vector3(...e!.local).applyQuaternion(target.quaternion).add(target.position)
      .sub(g.position).applyQuaternion(g.quaternion.clone().invert()) : new T.Vector3((i-.5)*p.length,p.height*.5,0)
  }
  return [local(p.ends?.[0],0),local(p.ends?.[1],1)]
}

export function playWish(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion!=='fixed') return
  const {length:l,height:h,width:w,material:m}=p
  if(p.kind==='band'){
    const band=strand(g,m==='red'?'scarlet':'rubber',52,8)
    const knots=[0,1].map(()=>layer(g,b=>b.ball(.0032,[0,0,0],'brassRim')))
    drive(g,p,(part,groups)=>{
      const [a,b]=ribbonEnds(g,groups,part)
      const axis=b.clone().sub(a)
      const d=axis.length(),slack=Math.sqrt(Math.max(0,l*l-d*d))
      axis.normalize()
      if(!d) axis.set(1,0,0)
      const side=axis.clone().cross(new T.Vector3(0,Math.abs(axis.y)>.94?0:1,Math.abs(axis.y)>.94?1:0)).normalize()
      const wide=w*.5*Math.min(1,Math.sqrt(l/(d||1)))
      const sag=Math.min(slack*.415,Math.max(0,Math.min(a.y,b.y)+g.position.y-h*.5))
      band(h*.38*Math.min(1,Math.sqrt(l/(d||1))), (v,u)=>{
        const t=Math.max(0,Math.min(1,(1-Math.cos(2*pi*u)*1.12)*.5))
        const arc=Math.sin(t*pi)
        v.lerpVectors(a,b,t).addScaledVector(side,(Math.sign(.5-u)*arc*.64+Math.sin(2*pi*u)*.36)*wide+arc*(slack*.42-sag))
          .addScaledVector(axis,-Math.cos(2*pi*u)*wide*.21)
        v.y-=arc*sag
      })
      knots.forEach((k,i)=>{k.visible=Boolean(part.ends?.[i]);k.position.copy(i?b:a)})
    })
  }
  if(p.kind==='bellows'){
    const pleats=layer(g,b=>{
      for(let i=0;i<5;i++){
        const s=h*.154
        for(let j=0;j<5;j++) {
          const r=.83+.054*(2-Math.abs(j-2))
          b.box([l*r,s*.27,w*r],[0,s*(i+(j+.5)/5),0],j===2?'red':'faded',s*.105,2)
        }
        b.box([l*.831,s*.14,w*.831],[0,s*(i+.98),0],'ebony')
      }
    })
    pleats.position.y=h*.115
    drive(g,p,(part,groups)=>{
      const top=groups.get(part.id+':0')
      pleats.scale.y=top?Math.max(.22,(top.position.y-g.position.y-h*.1725)/(h*.77)):1
    })
  }
  if(p.kind==='candle'){
    const r=Math.min(.005,l*.158)
    const flame=layer(g,b=>{
      b.turn([[0,0],[r*.71,r*.28],[r,r*1.14],[r*.82,r*2.08],[r*.26,r*3.48],[0,r*4.38]],'flame',16)
      b.at([0,r*.26,r*.37],undefined,()=>b.turn([[0,0],[r*.58,r*.31],[r*.78,r*.78],[r*.28,r*2.32],[0,r*3]],'core',16))
    },true)
    flame.position.set(.0007,h+.002,0)
    const glow=layer(g,b=>b.ball(.00142,[.001,h+.005,0],'ember'),true)
    const smoke=layer(g,()=>{},true)
    const curl=strand(smoke,'smoke',28)
    for(const mesh of smoke.children){mesh.raycast=()=>{};mesh.castShadow=false;mesh.userData.effect=true}
    drive(g,p,(part,_,take,t)=>{
      const a=age(take,part,t)
      flame.visible=a<.077
      const shrink=1-Math.max(0,Math.min(1,a/.077))
      flame.rotation.z=Math.sin(t*21)*.09-Math.max(0,Math.min(1,(a+.029)*18))*1.16
      flame.scale.set(shrink,shrink*(1+.07*Math.sin(t*24)),shrink)
      glow.visible=a>=0 && a<.82
      smoke.visible=a>=0 && a<1.6
      if(smoke.visible) curl(.002*(1-a/1.6), (v,u)=>{
        const f=Math.min(1,a*3)*u
        v.set(.001+.02*f+Math.sin(f*9-a*5)*f*.012,h+.006+f*.08+Math.max(0,a-.5)*.084,.005*f*Math.cos(f*10-a*4))
      })
    })
  }
  if(p.kind==='blower'){
    const roll=layer(g,b=>b.at([0,0,0],front,()=>{
      b.cylinder(w*.4,w,[0,0,0],'sunflower')
      for(const sign of [-1,1]) {
        ring(b,[0,sign*w*.494,0],w*.25,w*.056,m==='red'?'scarlet':'teal',front)
        b.cylinder(w*.12,w*1.01,[0,0,0],'red')
      }
    }))
    const paper=layer(g,b=>{
      b.box([l*.64,w*.13,w],[l*.32,0,0],'sunflower')
      for(let i=0;i<6;i++)b.box([l*.045,w*.137,w*1.01],[l*(i+.6)*.1,0,0],m==='red'?'scarlet':'teal')
    },true)
    paper.position.set(l*.13,h,0)
    drive(g,p,(part,_,take,t)=>{
      const a=age(take,part,t)
      const k=a<0?0:Math.min(1,a*7,Math.max(0,(.72-a)*4))
      roll.position.set(l*(.18+.59*k),h,0)
      roll.scale.set(1-k*.7,1-k*.7,1)
      roll.rotation.z=-k*7
      paper.visible=k>0
      paper.scale.x=k
    })
  }
  if(p.kind==='confetti'){
    const count=64
    const paper=particles(g,new T.BoxGeometry(l*.116,.00048,l*.073),count,colours)
    const frame=new T.Object3D()
    drive(g,p,(part,_,take,t)=>{
      const a=age(take,part,t)
      paper.visible=a>=0 && a<2.6
      if(!paper.visible)return
      for(let i=0;i<count;i++){
        const f=a-(i%11)*.006,spin=i*2.39996,u=(i*17%29)/29
        const reach=l*(.27+u*3.2)*(1-Math.exp(-4.2*f))
        const y=h+(.094+.14*((i*11)%23)/23)*(1-Math.exp(-9*f))-.16*f
        frame.position.set(reach*Math.cos(spin)+Math.sin(f*11+i)*f*.019,Math.max(.001,y),reach*Math.sin(spin))
        frame.rotation.set(f*(9+11*u),spin+f*7,spin+f*8)
        frame.scale.setScalar(f>=0 && y>0?Math.min(1,y*18):0)
        frame.updateMatrix()
        paper.setMatrixAt(i,frame.matrix)
      }
      paper.instanceMatrix.needsUpdate=true
    })
  }
}
