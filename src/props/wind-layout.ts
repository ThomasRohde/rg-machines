import type { BodySpec, Part, V3 } from '../model.ts'
import { compassScale,forkSpan,sockArm } from './air.ts'
import { across, ball, box, disc, face, rig, sides } from './rig.ts'

export const mast=(p:Part):V3=>[0,p.height,0]
export const liftEye=(p:Part)=>p.height+p.length*.365
export const sailRadius=(p:Part)=>p.length*.12
export const tyreOffset=(p:Part)=>p.width*.388+sailRadius(p)*1.133
export const bladeCount=4
export const sailDims=(p:Part)=>({
  bottom:p.height*.37,top:p.height*.947,span:p.width*.967*p.tune!.area*.01,
})
export const balloonVolume=(p:Part)=>Math.PI*p.length**3/6
export const shellInertia=(p:Part):V3=>{
  const j=p.mass*p.length**2/6
  return [j,j,j]
}
export const gliderWing=(p:Part,a:number):V3[]=>[
  [p.length*.52,0,0],[-p.length*.436,0,a*p.width*.5],
  [-p.length*.292,0,0],
]
export function gliderPoints(p:Part,a:number) {
  return Float32Array.from(sides.flatMap(s=>gliderWing(p,a).flatMap(([x,,z])=>[x,s*.00045,z])))
}
export function windLayout(p:Part):BodySpec[] {
  const {length:d,height:h,width:w}=p,r=d*.5
  const {base,free,hinge}=rig(p)
  switch(p.kind){
    case 'fan':return [
      base(disc('foot',d*.672,d*.095,[-d*.164,d*.0475,0]),
        disc('stem',d*.087,h,[-d*.194,h*.5,0]),
        disc('motor',d*.345,d*.316,[-d*.244,h,0],across),
        disc('cage',d*1.082,d*.302,[d*.024,h,0],across)),
      hinge([0,h,0],[disc('blades',d,d*.145,[0,0,0],across)],undefined,0,[1,0,0]),
    ]
    case 'sailcart':{
      const tyre=sailRadius(p)
      const {top,bottom,span}=sailDims(p)
      const deck=free([0,0,0],[
        box('deck',[d,tyre*.681,w*.776],[0,tyre*1.621,0],undefined,14),
        disc('mast',d*.033,h-tyre*1.664,[0,(h+tyre*1.664)*.5,0],undefined,1),
        ...(span>.0001?[box('sail',[d*.072,top-bottom,span],[d*.039,(top+bottom)*.5,0],undefined,.326)]:[]),
      ])
      return [{...deck,frame:true,massShare:.82},...sides.map((s,i)=>({
        ...hinge([d*s*.337,tyre,0],[
          disc('axle',tyre*.218,2*tyreOffset(p),[0,0,0],face,.235),
          ...sides.map(z=>ball('tyre',tyre*2,[0,0,z*tyreOffset(p)])),
        ],undefined,i+1),massShare:.09,damping:1.75,
      }))]
    }
    case 'windsock':{
      const arm=sockArm(p),span=forkSpan*w
      return [
        base(disc('foot',d*.467,d*.06,[-arm,d*.03,0]),
          disc('stem',d*.052,h,[-arm,h*.5,0]),
          disc('bow',w*.064,span*2,[-arm,h,0],face),
          ...sides.map(a=>disc('fork',w*.064,arm,[-arm*.5,h,a*span],across)),
          disc('axle',w*.034,w*1.325,[0,h,0],face)),
        hinge([0,h,0],[
          disc('mouth',w*1.064,w*.064,[0,0,0],across),
          ...Array.from({length:6},(_,i)=>disc('sleeve',w*(1-.109*i),d/6,[d*(i+.5)/6,0,0],across,.28)),
        ],[-1.57,.087])]
    }
    case 'whistle':return [base(
      disc('foot',d*.52,d*.069,[0,d*.0345,0]),disc('stem',w*.306,h,[0,h*.5,0]),
      disc('pipe',w,d*.842,[d*.079,h,0],across),box('reed',[d*.237,w*.563,w*.81],[-d*.382,h,0]))]
    case 'balloon':return [{...free([0,r+d*.072,0],[
      ball('latex',d,[0,0,0],19),
      disc('knot',d*.057,d*.083,[0,-d*.53,0],undefined,.55),
    ]),massShare:1+p.tune!.density*balloonVolume(p)/p.mass,damping:1.1}]
    case 'pingpong':return [free([0,r,0],[ball('celluloid',d,[0,0,0])])]
    case 'parachute':{
      const hook=liftEye(p)
      return [{...free([0,0,0],[
        box('parcel',[w,w,w],[0,w*.5,0],undefined,55),
        disc('skirt',d,d*.072,[0,h+d*.036,0],undefined,1),
        disc('cap',d*.757,d*.102,[0,h+d*.115,0],undefined,.53),
        disc('crown',d*.448,d*.094,[0,h+d*.161,0],undefined,.25),
        ...sides.map(s=>box('ear',[d*.021,d*.218,d*.017],[0,hook-.066*d,s*d*.052],undefined,.055)),
        box('handle',[d*.021,d*.017,d*.118],[0,hook+d*.046,0],undefined,.089),
      ]),damping:1.82}]
    }
    case 'shutter':{
      const n=bladeCount,step=d/n,f=h*.062
      return [base(...sides.flatMap(s=>[
        box('jamb',[d*.167,h,d*.049],[0,h*.5,s*d*.527]),
        box('shoe',[d*.553,f,d*.147],[0,f*.5,s*d*.518]),
        box('lintel',[d*.163,f,d*1.089],[0,s>0?h-f*.5:f*.5,0]),
      ])),...Array.from({length:n},(_,i)=>hinge([0,h*.5,(i-(n-1)*.5)*step],
        [box('louvre',[step*.113,h-2.14*f,step*.978],[0,0,0])],[0,2.669],i,[0,1,0]))]
    }
    case 'vane':{
      const s=d*compassScale(p),y=h-s*.23
      return [base(disc('foot',d*.457,d*.066,[0,d*.033,0]),
        disc('stem',d*.052,h-.05*s,[0,(h-.05*s)*.5,0]),
        ...sides.flatMap(a=>[
          box('plate',[d*.14,s*.151,d*.022],[0,y,a*d*.254]),
          box('plate',[d*.022,s*.151,d*.14],[a*d*.254,y,0]),
          disc('rail',s*.018,d*.226,[a*d*.134,y,0],across),
          disc('rail',s*.018,d*.226,[0,y,a*d*.134],face),
        ])),
        hinge([0,h,0],[
          disc('pointer',d*.021,d*.775,[0,0,0],across),
          box('tail',[d*.293,s*.258,d*.028],[d*.3435,0,0]),
          box('arrow',[d*.187,s*.174,d*.028],[-d*.4065,0,0]),
          disc('hub',d*.102,s*.113,[0,0,0],undefined,.55),
        ],undefined,0,[0,1,0])]
    }
    case 'glider':return [{...free([0,d*.139,0],[
      box('fold',[d*.813,d*.136,.002],[d*.021,-d*.068,0],undefined,.495),
      ...sides.map(a=>box(a===1?'wing-right':'wing-left',[.956*d,.0009,w*.5],[d*.042,0,a*w*.25])),
    ]),damping:2.28}]
  }
  throw Error('Missing wind layout')
}
