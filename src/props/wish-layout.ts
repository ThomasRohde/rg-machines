import type { BodySpec, Part, V3 } from '../model.ts'
import { across, ball, box, disc, face, rig, sides, turn } from './rig.ts'

export const throat=(p:Part)=>Math.min(.065*p.height,.158*p.width,.168*p.length)
export const nozzle=(p:Part):V3=>[p.length*.74,p.height*.32,0]
export const wick=(p:Part):V3=>[0,p.height+.004,0]
export const chargeFloor=(p:Part)=>p.height-.00031
export function badgeStock({length:l,height:h}:Part){
  const radius=Math.min(.207*l,.293*h)
  const depth=radius*.246
  return {radius,depth,z:l*.41+depth*.64,y:h*.525}
}

export function cupStock({length:l,width:w,height:h}:Part) {
  const t=Math.min(l,w,h)*.039,d=h*.52
  const bottom=d*.61+t*.5,r=Math.hypot(bottom,l*.5)
  // Fit the stops to the sweep of the lower corner above the wooden foot.
  const limit=r<=h*.925 ? 1.24 : Math.min(1.24,Math.asin(h*.925/r)-Math.atan2(bottom,l*.5))
  return {t,d,bottom,limit}
}

export function boltStock({length:l,height:h,width:w}:Part){
  const r=Math.min(h,w)*.22
  // At either stop the pull still needs to clear the inside of the guide.
  const post=Math.min(w*.0975,l*.026,r*.58)
  const grip=Math.min(w*.2,l*.092,h*.31,post*2.7)
  return {r,post,grip}
}

export const cupCatch=(p:Part):V3=>[p.length*27/58,0,-p.width*.5]
export const pumpCatch=(p:Part):V3=>[0,0,p.width*.5]

export function flagStock({length:l,width:w,height:h}:Part){
  const stock=Math.min(w,l*.511,h*.392)
  const pole=stock*.11,finial=stock*.172,top=h*.185+finial
  return {stock,pole,finial,top}
}

/** Dimensions in the vane's local frame. Both folded wings have real
 * thickness, with the crease directly over the supporting rib. */
export function wing(p:Part,side:number){
  const r=p.length*.5,w=p.width
  const t=Math.min(.00059,w*.025,r*.011)
  const corner:V3=side>0?[r*.746,r*.295,w*.184]:[r*.883,-r*.298,-w*.113]
  const points:V3[]=[[r*.135,0,0],[r*.975,0,0],corner]
  if(side<0)points.reverse()
  const prism=[...points,...points.map(([x,y,z]):V3=>[x,y,z-t])]
  const lo=([0,1,2] as const).map(i=>Math.min(...prism.map(v=>v[i])))
  const hi=([0,1,2] as const).map(i=>Math.max(...prism.map(v=>v[i])))
  const size=hi.map((v,i)=>v-lo[i]) as V3
  const centre=hi.map((v,i)=>(v+lo[i])*.5) as V3
  return {prism,centre,size,t}
}

export function vaneHull(p:Part,side:number){
  const {prism,centre}=wing(p,side)
  return new Float32Array(prism.flatMap(v=>v.map((n,i)=>n-centre[i])))
}

export function vaneAngle(i:number){return (i+.5)*Math.PI/3}

/** The stripes keep their pitch as a real strip unwinds from its outer
 * layer. Conservation of cross-sectional area determines the new radius. */
export function blowerStock({length:l,height:h,width:w}:Part,age:number){
  const fraction=age<0?0:Math.min(1,age*7,Math.max(0,(.72-age)*4))
  const outer=Math.min(w*.38,l*.122,h*.339),core=outer*.32
  const start=l*.14,rest=outer*1.14,reach=.58*l
  // Leave one full turn around the small curl at maximum travel.
  const a=Math.PI-1,b=reach-rest+core*(2*Math.PI-1)
  const pitch=(Math.sqrt(b*b+4*a*Math.PI*(outer**2-core**2))-b)/(2*a)
  const last=core+pitch
  const flat=rest+fraction*(reach-last-rest)
  const total=reach-last+Math.PI*(last**2-core**2)/pitch
  const radius=Math.sqrt(core**2+(total-flat)*pitch/Math.PI)
  return {start,flat,pitch,core,radius,total,width:w*.91,thickness:pitch*.674}
}

type Roll=ReturnType<typeof blowerStock>

/** Arc length sets the position of each printed stripe. The inner end
 * of the strip remains in the curl. */
export function paperPoint(roll:Roll,s:number,offset:number) {
  const {start,flat,pitch,radius}=roll
  if(s<=flat)return [start+s,offset]
  const u=s-flat
  const rho=Math.sqrt(Math.max(0,radius**2-u*pitch/Math.PI))
  const a=2*u/(radius+rho)
  return [start+flat+(rho-offset)*Math.sin(a),radius-(rho-offset)*Math.cos(a)]
}

export const printBands=13,bandSteps=32

/** A tipped tile contacts the outside of the first winding. Its surface
 * is not a circle. Use the actual edge vertices up to the first full
 * turn, relative to the moving centre of the roll. */
export function paperHull(roll:Roll){
  const {flat,pitch,radius,total,start,width,thickness}=roll
  const ds=total/(printBands*bandSteps)
  const first=Math.ceil(flat/ds)
  const last=Math.min(printBands*bandSteps,Math.ceil((flat+Math.PI*(2*radius-pitch))/ds))
  const points:number[]=[]
  for(let i=first;i<=last;i++){
    const [x,y]=paperPoint(roll,i*ds,-thickness*.5)
    for(const z of sides)points.push(x-start-flat,y-radius,z*width*.5)
  }
  return new Float32Array(points)
}

export function wishLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind) {
    case 'candle':
      return [base(disc('foot',l,h*.105,[0,h*.0525,0]),disc('socket',l*.55,Math.min(l*.075,h*.046),[0,h*.105+Math.min(l*.075,h*.046)*.5,0]),
        disc('wax',l*.46,h*.895,[0,h*.5525,0]))]
    case 'band':
      // This bounds the loose loop for placing it. Only its endpoint forces
      // act on the world. The flexible strip is never a rigid obstacle.
      return [base(box('flex',[l,h,w],[0,h*.5,0]))]
    case 'bellows': {
      const t=h*.115
      return [base(box('foot',[l,t,w],[0,t*.5,0]),
        box('neck',[l*.12,h*.28,w*.42],[l*.44,h*.255,0]),
        disc('nozzle',throat(p)*2.27,l*.24,[l*.62,h*.32,0],across)),
        slide([0,h-t*.5,0],[0,1,0],[-h*.48,0],[box('press',[l,t,w],[0,0,0])])]
    }
    case 'cup': {
      const {t,d,limit}=cupStock(p)
      return [base(box('foot',[l*.69,h*.07,w*1.35],[0,h*.035,0]),
        ...sides.map(a=>box('cheek',[l*.082,h,w*.075],[0,h*.5,a*w*.595])),
        ...sides.map(a=>disc('axle',t*2,w*.17,[0,h,a*w*.585],face))),
        hinge([0,h,0],[
          box('floor',[l,t,w],[0,-d*.61,0],undefined,2),
          ...sides.flatMap(a=>[
            box('end',[t,d,w],[a*(l-t)*.5,-d*.11,0]),
            box('lip',[l-2*t,d,t],[0,-d*.11,a*(w-t)*.5]),
          ]),
        ],[-limit,limit])]
    }
    case 'pinwheel': {
      const r=l*.5
      return [base(disc('foot',w*1.24,h*.065,[0,h*.0325,-w*.75]),
        disc('stem',w*.21,h,[0,h*.5,-w*.75]),
        disc('axle',w*.16,w*.93,[0,h,-w*.345],face)),
        hinge([0,h,0],[
          disc('hub',l*.18,w*.44,[0,0,0],face,1.2),
          ...Array.from({length:6},(_,i)=>sides.map(side=>{
            const {size,centre:[x,y,z]}=wing(p,side),a=vaneAngle(i),c=Math.cos(a),s=Math.sin(a)
            return box(side>0?'vane-high':'vane-low',size,[c*x-s*y,c*y+s*x,z],turn(a),.5)
          })).flat(),
          disc('pin',l*.055,w*.808,[0,r*.78,w*.404],face,.015),
          ball('bead',l*.088,[0,r*.78,w*.823],.005),
        ])]
    }
    case 'bolt': {
      const {r,post,grip}=boltStock(p)
      return [base(box('foot',[l*.7,h*.20,w],[0,h*.1,0]),
        ...sides.map(a=>box('collar',[l*.085,h*.7,w*.89],[a*l*.24,h*.55,0]))),
        slide([0,h*.56,0],[1,0,0],[-l*.165,l*.165],[
          disc('bolt',r*2,l,[0,0,0],across,5),
          disc('knob',post*2,h*.46,[0,h*.23,0]),disc('handle',grip*2,h*.19,[0,h*.55,0])])]
    }
    case 'spool': {
      const t=w*.082
      return [free([0,l/2,0],[
        disc('thread',l*.77,w-t*2,[0,0,0],face,4),
        ...sides.map(a=>disc('roller',l,t,[0,0,a*(w-t)/2],face)),
      ])]
    }
    case 'blower': {
      const {start,flat,radius,width,thickness}=blowerStock(p,0)
      return [base(box('foot',[l*.35,h*.12,w],[0,h*.06,0]),
        disc('stem',w*.22,h,[0,h*.5,0]),
        disc('mouth',w*.58,l*.42,[-l*.07,h,0],across),
        disc('paper',radius*2,width,[start+flat,h+radius,0],face),
        box('tongue',[flat,thickness,width],[start+flat*.5,h,0]))]
    }
    case 'flag': {
      const {stock,pole,finial,top}=flagStock(p)
      return [base(box('foot',[l,h*.17,w],[0,h*.085,0]),
        disc('sleeve',stock*.51,h*.36,[-l*.33,h*.35,0])),
        slide([-l*.33,h*.6,0],[0,1,0],[0,h*.46],[
          disc('pole',pole*2,top+h*.59,[0,(top-h*.59)*.5,0],undefined,1.91),
          ball('finial',2*finial,[0,top,0],.09),
          box('pennant',[l*.82-pole,h*.24,w*.08],[l*.41+pole*.5,h*.065,0]),
        ])]
    }
    case 'confetti': {
      const {radius,depth,y,z}=badgeStock(p)
      return [base(disc('foot',l,h*.125,[0,h*.0625,0]),disc('drum',l*.82,h*.875,[0,h*.5625,0]),
        disc('badge',radius*2,depth,[0,y,z-depth*.5],face))]
    }
    default:throw Error('Missing layout for '+p.kind)
  }
}
