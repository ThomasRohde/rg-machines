import * as T from 'three/webgpu'
import type {Part,Take} from '../model.ts'
import {siphonGlass,siphonPath} from '../props/water-forms.ts'
import {ml,stride,waterHz} from '../props/water-layout.ts'
import {reading} from '../props/water-recording.ts'
import type {Build} from './craft.ts'
import {particles} from './detail.ts'
import {finishTurning} from './turning.ts'
import {liquidMesh} from './water-pool.ts'

export function siphon(b:Build,p:Part){
  const {r}=siphonPath(p),prime=p.tune!.prime
  finishTurning(b,siphonGlass(p))
  // The bottom of the spindle is threaded into the bronze saddle.
  const at=prime?1.915:2.626
  b.at([0,p.height,0],undefined,()=>{
    b.turn([[r*.564,1.121*r],[r*.631,1.28*r],[r*.631,r*1.478],
      [r*.443,r*1.567],[r*.391,r*1.599],[r*.391,r*at]],p.material)
    b.turn([[r*.391,r*at],[r*.731,r*at],[r*.863,r*(at+.122)],
      [r*.863,r*(at+.573)],[r*.792,r*(at+.662)],[r*.429,r*(at+.703)]],prime?'teal':'scarlet')
    b.turn([[r*.429,r*(at+.703)],[r*.34,r*(at+.745)],[0,r*(at+.763)]],'brassRim')
  })
}

/** Primed water is present from the first exposure. The recording stores
 * mean discharge, so integrate the samples to locate bubbles, including
 * after a seek or a speed change. A column which sucks air empties from
 * the inlet towards the spout on the trailing edge of the final sample. */
export function siphonFlow(g:T.Group,p:Part){
  const {length,inner,turns,sample}=siphonPath(p)
  const sections=[0,...turns,length],n=32,faces:number[]=[]
  for(let i=0;i<sections.length-1;i++)for(let j=0;j<n;j++){
    const a=i*n+j,b=i*n+(j+1)%n
    faces.push(a,b,a+n,a+n,b,b+n)
  }
  const last=n*(sections.length-1)
  for(let j=1;j<n-1;j++)faces.push(0,j+1,j,last,last+j,last+j+1)
  const {position,show}=liquidMesh(g,'shallows',sections.length*n,faces)
  const foam=particles(g,new T.SphereGeometry(1,12,8),14,['foam'])
  const matrix=new T.Matrix4()
  let previous:Take|undefined,prefix:number[]=[],end=0
  return (take:Take|undefined,t:number)=>{
    if(take!==previous){
      previous=take
      const rows=take?.water?.levels.find(l=>l.id===p.id)?.rows??[]
      prefix=[0]
      end=0
      for(let i=stride;i<rows.length;i+=stride){
        const rate=rows[i+1]
        prefix.push(prefix.at(-1)!+rate*ml/(waterHz*Math.PI*inner**2))
        if(rate>0)end=i+stride<rows.length?(i/stride+1)/waterHz:Infinity
      }
    }
    const empty=take?Math.max(0,1-(end-t)*waterHz*.5):0
    foam.visible=false
    if(!p.tune!.prime||empty>=1||take&&!end)return show(false)
    const air=empty*length
    for(const [i,s] of sections.entries()){
      const [x,y,a]=sample(Math.max(air,s))
      const size=inner*.978
      for(let j=0;j<n;j++){
        const c=j*2*Math.PI/n,v=Math.cos(c)*size
        position.setXYZ(i*n+j,x+v*Math.sin(a),y+v*Math.cos(a),Math.sin(c)*size)
      }
    }
    show(true)
    if(!take||!reading(take,p.id,t,1))return
    const u=t*waterHz,i=Math.floor(u)
    const travel=T.MathUtils.lerp(prefix[i]??0,prefix[i+1]??prefix.at(-1)!,u-i)
    foam.count=0
    for(let k=0;k<14;k++){
      const s=(travel+length*(k+.28*Math.sin(13*k))/14)%length
      const radius=inner*(.104+.091*Math.sin(k*51)**2)
      if(s<air+radius||s>length-radius)continue
      const [x,y,a]=sample(s),offset=inner*.46*Math.cos(k*11)
      const z=inner*.39*Math.sin(23*k)
      const rotation=matrix.makeRotationZ(-a)
      rotation.scale(new T.Vector3(radius*1.32,radius,radius))
      foam.setMatrixAt(foam.count++,rotation.setPosition(x+offset*Math.sin(a),y+offset*Math.cos(a),z))
    }
    foam.visible=foam.count>0
    if(foam.visible)foam.instanceMatrix.needsUpdate=true
  }
}
