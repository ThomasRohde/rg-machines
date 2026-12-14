import type { Part } from '../model'
import { device, motorGain, pin, reach } from './power-layout'

export interface Branch {
  p:Part,a:number,b:number,r:number,enabled:boolean,emf:number,
  current:number,volts:number,energy:number,amount:number
}

function resistance(p:Part,dt:number){
  const k=p.tune!
  switch(p.kind){
    case 'lead':return .022+.059*p.length
    case 'battery':return .78
    case 'reed':case 'pad':return .062
    case 'motor':{
      // Implicit back EMF for a light rotor. Without the inertial term
      // the fastest ratio can oscillate between two opposite currents.
      const inertia=p.mass*p.length**2*.105
      return k.ohms+dt*motorGain(p)**2/inertia
    }
    default:return k.ohms
  }
}

/** Resistive DC network. Hold one node at zero in each isolated island.
 * A disconnected branch or a depleted pack is an actual open circuit.
 * Factor the conductance matrix only when the switches change. */
export class Network {
  readonly lines:Branch[]=[]
  private factor:Float64Array[]=[]
  private ground:number[]=[]
  private width:number
  private voltage:Float64Array
  private previous:boolean[]=[]
  private sameIsland:boolean[]=[]
  private lower:number[][]=[]
  private upper:number[][]=[]
  constructor(parts:Part[],dt:number){
    const byId=new Map<string,number>()
    const add=(p:Part,a:number,b:number,on:boolean)=>{
      this.lines.push({p,a,b,r:resistance(p,dt),enabled:on,emf:p.kind==='battery'?p.tune!.volts:0,
        energy:p.kind==='battery'?p.tune!.energy:0,current:0,volts:0,amount:0})
    }
    for(const p of parts.filter(device)){
      const a=2*byId.size
      byId.set(p.id,a)
      const k=p.tune!
      const on=p.kind==='battery'?!!k.enabled&&k.energy>0:p.kind!=='reed'&&p.kind!=='pad'
      add(p,a,a+1,on)
    }
    this.width=byId.size*2
    this.voltage=new Float64Array(this.width)
    for(const p of parts.filter(p=>p.kind==='lead')){
      const span=reach(p,parts)
      if(span===undefined || span>p.length+.0001)continue
      const [a,b]=p.ends!
      add(p,byId.get(a!.part)!+pin(a!),byId.get(b!.part)!+pin(b!),true)
    }
  }

  private prepare(){
    const n=this.width
    const l=this.factor=Array.from({length:n},()=>new Float64Array(n))
    const parent=Array.from({length:n},(_,i)=>i)
    const root=(i:number)=>{while(parent[i]!==i)i=parent[i];return i}
    this.previous=this.lines.map(e=>e.enabled)
    for(const {a,b,r,enabled} of this.lines){
      if(!enabled)continue
      const g=1/r
      l[a][a]+=g;l[b][b]+=g;l[a][b]-=g;l[b][a]-=g
      parent[root(a)]=root(b)
    }
    // An open switch can still carry a measurable voltage if the rest
    // of the network joins its two terminals. Unrelated grounds cannot.
    this.sameIsland=this.lines.map(e=>root(e.a)===root(e.b))
    this.ground=[]
    for(let i=0;i<n;i++)if(i===root(i)){
      this.ground.push(i)
      l[i].fill(0)
      for(const row of l)row[i]=0
      l[i][i]=1
    }
    // Cholesky with symmetric elimination. An open node is its own ground.
    for(let k=0;k<n;k++){
      const pivot=l[k][k]=Math.sqrt(l[k][k])
      for(let i=k+1;i<n;i++){
        if(!l[i][k])continue
        const scale=l[i][k]/=pivot
        for(let j=k+1;j<=i;j++)l[i][j]-=scale*l[j][k]
      }
    }
    // A broad workbench often has only a handful of interconnecting
    // wires. Traverse the factor's non-zero entries on repeated solves.
    this.lower=Array.from({length:n},()=>[])
    this.upper=Array.from({length:n},()=>[])
    for(let i=0;i<n;i++)for(let j=0;j<i;j++)if(l[i][j]){
      this.lower[i].push(j)
      this.upper[j].push(i)
    }
  }

  private solve(){
    if(this.lines.some((e,i)=>e.enabled!==this.previous[i]))this.prepare()
    const l=this.factor,v=this.voltage
    v.fill(0)
    for(const e of this.lines)if(e.enabled && e.emf){
      v[e.a]+=e.emf/e.r
      v[e.b]-=e.emf/e.r
    }
    for(const i of this.ground)v[i]=0
    for(let i=0;i<this.width;i++){
      const row=l[i]
      for(const j of this.lower[i])v[i]-=row[j]*v[j]
      v[i]/=row[i]
    }
    for(let i=this.width-1;i>=0;i--){
      for(const j of this.upper[i])v[i]-=l[j][i]*v[j]
      v[i]/=l[i][i]
    }
    for(const e of this.lines){
      const a=e.enabled?(v[e.a]-v[e.b]-e.emf)/e.r:0
      e.amount=Math.abs(a)>1e-8?a:0
    }
  }

  step(dt:number){
    if(!this.lines.length)return
    for(const e of this.lines)e.current=e.volts=0
    let time=dt
    while(time>1e-11){
      this.solve()
      // Split a tick at the first exhausted pack. The rest of the tick
      // runs with that branch disconnected, including in multi-pack builds.
      let h=time
      for(const e of this.lines)if(e.p.kind==='battery' && e.amount<0)
        h=Math.min(h,e.energy/(-e.amount*e.emf))
      for(let i=0;i<this.lines.length;i++){
        const e=this.lines[i]
        e.current+=e.amount*h/dt
        if(this.sameIsland[i])e.volts+=(this.voltage[e.a]-this.voltage[e.b])*h/dt
        if(e.p.kind==='battery' && e.amount<0){
          e.energy=Math.max(0,e.energy+h*e.amount*e.emf)
          if(e.energy<=1e-10){e.energy=0;e.enabled=false}
        }
      }
      time-=h
    }
  }
}
