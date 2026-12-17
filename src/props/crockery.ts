import type { Part, V3 } from '../model.ts'
import type { Surface } from '../art/materials.ts'
import { Turning } from './turning.ts'

const pi=Math.PI
export const grip=(p:Part)=>Math.min(.052*p.length,.068*p.height)
const mount=.266

/** Rounded corners keep the inner radius positive on both espresso cups
 * and tall beakers. The first and last stations start inside flared roots. */
function rail(p:Part,steps:number){
  const l=p.length,h=p.height,r=grip(p)
  const bend=Math.min(.189*l,.215*h),x=.765*l-bend,y=mount*h-bend
  const path:[number,number,number][]=[[.5*l+.46*r,-mount*h,0]]
  for(let i=0;i<=steps;i++){
    const a=pi*.5*i/steps
    path.push([x+bend*Math.sin(a),-y-bend*Math.cos(a),a])
  }
  for(let i=0;i<=steps;i++){
    const a=pi*.5+pi*.5*i/steps
    path.push([x+bend*Math.sin(a),y-bend*Math.cos(a),a])
  }
  path.push([.5*l+.46*r,mount*h,pi])
  return path
}

export function handle(p:Part){
  const path=rail(p,5).map(([x,y]):V3=>[x,y+p.height*.5,0])
  path.splice(7,0,[.765*p.length,p.height*.5,0])
  return path
}

/** Convex sections of the fired wall. The hollow foot, curved return
 * and rolled lip have different slopes. Keep their outlines with the
 * glaze so the solver never fills the mug or flattens its bevel. */
export const cupSectors=(p:Part)=>4*Math.ceil(pi*Math.sqrt(.444*p.length/.00029)/4)
const sole=[[.302,-.469],[.317,-.474],[.331,-.494],[.338,-.5],[.388,-.5],[.397,-.495],[.409,-.477]]
const skirtWall=[[.441,-.46],[.469,-.443],[.489,-.42],[.498,-.386],[.5,-.375]]
const rim=[[.5,.469],[.498,.48],[.492,.49],[.483,.497],[.472,.5],[.462,.498],[.452,.491],[.446,.48],[.444,.469]]
const returnWall=[[.444,-.343],[.441,-.365],[.433,-.383],[.416,-.396],[.394,-.404],[.365,-.406]]

export const cupProfile=(p:Part)=>[[0,-.469],...sole,...skirtWall,...rim,...returnWall,[0,-.406]]
  .map(([r,y])=>[r*p.length,y*p.height])
export function cupSections(p:Part){
  const half=pi/cupSectors(p)
  // The inside chord bisects the ideal opening to within 74 microns
  // even on the widest mug. Two chords follow the outside glaze.
  const section=(points:number[][],share:number)=>{
    const vertices:number[]=[]
    for(const [r,y] of points){
      const t=r<.472?r/Math.cos(half*Math.SQRT1_2):r
      for(const i of [-1,0,1]){
        const a=i*half
        vertices.push((t*Math.cos(a)-.472)*p.length,(y-.0785)*p.height,t*Math.sin(a)*p.length)
      }
    }
    return {vertices:new Float32Array(vertices),share}
  }
  return [
    section([...rim,returnWall[0],[.5,-.343]],.853),
    section([returnWall[0],returnWall[1],[.5,-.343],[.5,-.365]],.022),
    section([returnWall[1],returnWall[2],[.5,-.365],skirtWall[4],skirtWall[3]],.018),
    section([returnWall[2],returnWall[3],skirtWall[3],skirtWall[2]],.022),
    section([returnWall[3],returnWall[4],skirtWall[2],skirtWall[1],skirtWall[0]],.025),
    section([returnWall[4],returnWall[5],[.302,-.406],...sole,skirtWall[0]],.06),
  ]
}

export function porcelain(p:Part){
  const l=p.length,h=p.height,r=grip(p),n=144
  const enamel=p.material==='ivory'?'porcelain':'tomato'
  const glaze=p.material==='ivory'?'jade':'parchment'
  const s=new Turning(n)
  let current=s.row(0,-.469*h)
  function next(radius:number,y:number|((i:number)=>number),coat:Surface=enamel,skip?:(i:number)=>boolean){
    const row=s.row(radius*l,typeof y==='number'?h*y:i=>h*y(i))
    s.strip(current,row,coat,skip)
    current=row
    return row
  }
  function foot(sign:number){
    const root=mount*sign
    const base=next(.5,root-r*1.52/h)
    const panel=[base]
    for(let i=1;i<=4;i++)panel.push(next(.5,root+r*1.52/h*(i/2-1),enamel,i=>i<4||i>=n-4))
    const edge=s.edge(panel,-4,8)
    const opening=edge.map((_,i)=>{
      const a=2*pi*(i-4)/edge.length
      const u=1.245*r,z=-u*Math.sin(a)
      return s.point([Math.sqrt(l*l*.25-z*z),root*h-u*Math.cos(a),z])
    })
    s.strip(edge,opening,enamel)
    return opening
  }
  for(const [r,y] of [...sole,...skirtWall])next(r,y)
  const bottom=foot(-1)
  next(.5,-.151)
  next(.5,-.138,glaze)
  // The zigzag is part of the cylindrical face, with a quiet panel at
  // the handle. Every segment meets its neighbour on the same arris.
  const wave=(i:number)=>.067-.0335*Math.abs(i%8-4)
  const base=next(.5,i=>wave(i)-.012)
  const stripe=next(.5,i=>wave(i)+.012,glaze,i=>i<8||i>=n-8)
  s.strip(base,stripe,enamel,i=>i>=8&&i<n-8)
  const top=foot(1)
  next(.5,.42)
  next(.5,.436,glaze)
  next(.5,.45)
  next(.5,.46,glaze)
  for(const [r,y] of [...rim,...returnWall])next(r,y)
  next(0,-.406)

  let row=bottom
  for(const [x,y,t] of rail(p,18)){
    const size=x<.55*l?1.03*r:r
    const loop=row.map((_,i)=>{
      const a=2*pi*(i-4)/row.length,k=size*Math.cos(a)
      return s.point([x+k*Math.sin(t),y-k*Math.cos(t),-size*Math.sin(a)])
    })
    s.strip(row,loop,enamel)
    row=loop
  }
  s.strip(row,top.map((_,i)=>top[(top.length*1.5+8-i)%top.length]),enamel)
  return s
}

const lidBottom=[[0,.048],[.052,.048],[.058,.056],[.16,.05],[.264,.036],[.306,.028]] as const
const skirt=[[.36,.017],[.414,.004],[.451,-.013],[.464,-.024],[.467,-.037],
  [.47,-.042],[.476,-.044],[.487,-.044],[.491,-.042],[.493,-.038],[.493,.001],
  [.497,.004],[.5,.008],[.5,.013],[.497,.017],[.49,.02],[.48,.022],[.466,.03],
  [.448,.044],[.438,.049],[.432,.051],[.428,.053],[.415,.057],[.36,.071]] as const

export const lidRings=(p:Part)=>[...skirt,[.086,.181],[.083,.19],[.071,.199],[.062,.202],[.016,.205]]
  .map(([r,y])=>[r*p.length,y*p.length])
export const mugRings=(p:Part)=>[...sole,...skirtWall,...rim].map(([r,y])=>[r*p.length,y*p.height])

/** Rest on the rolled lip at the authored tilt. */
export function lidHeight(p:Part){
  const a=p.angle
  return p.length*Math.max(...skirt.map(([r,y])=>Math.sin(a)*r-Math.cos(a)*y))
}

export function saucepan(p:Part){
  const l=p.length,n=160
  const metal=p.material==='steel'?'steel':'brass',trim=metal==='steel'?'brass':'steel'
  const s=new Turning(n)
  let current=s.row(0,l*.048)
  function next(r:number,y:number,coat:Surface=metal,skip?:(i:number)=>boolean){
    const row=s.row(r*l,y*l)
    s.strip(current,row,coat,skip)
    current=row
  }
  // Remove a panel on each side of the crown for a drawn steam vent.
  function port(r:number,y:number){
    const panel=[current]
    const start=current[0]*3
    const x=s.vertices[start]/l,z=s.vertices[start+1]/l
    for(let i=1;i<=4;i++){
      next(x+(r-x)*i/4,z+(y-z)*i/4,metal,k=>k<2||k>=n-2)
      panel.push(current)
    }
    const edge=s.edge(panel,-2,4)
    function bore(radius:number,lift:number){
      return edge.map((_,i)=>{
        const a=pi*(i-2)/8,d=-radius*Math.cos(a)
        return s.point([l*(.333+(r>x?d:-d)),l*((y+z)*.5+(y-z)*d/Math.abs(r-x)+lift),-radius*l*Math.sin(a)])
      })
    }
    const rolled=bore(.018,0),tube=bore(.013,r>x?.002:-.002)
    s.strip(edge,rolled,metal)
    s.strip(rolled,tube,trim)
    return tube
  }
  for(const [r,y] of lidBottom.slice(1))next(r,y,r<.055?'bronze':metal)
  const underside=port(.36,.017)
  for(const [r,y] of skirt.slice(1))next(r,y,r>=.428&&r<=.438&&y>0?trim:metal)
  const cap=port(.306,.083)
  s.strip(cap,underside.map((_,i)=>underside[(28-i)%16]),'bronze')
  next(.249,.093)
  next(.184,.101)
  next(.116,.106)
  next(.085,.107)
  next(.085,.115,'bronze')
  next(.08,.121,trim)
  next(.045,.121,'bronze')
  next(.043,.126,'rubber')
  next(.043,.139,'rubber')
  next(.05,.146,'rubber')
  next(.079,.156,'rubber')
  next(.085,.162,'rubber')
  next(.086,.181,'rubber')
  next(.083,.19,'rubber')
  next(.071,.199,'rubber')
  next(.062,.202,'rubber')
  next(.028,.202,'rubber')
  next(.025,.2,'rubber')
  next(.021,.2,'bronze')
  next(.019,.203,'brass')
  next(.016,.205,'brassRim')
  next(0,.205,'brass')
  return s
}
