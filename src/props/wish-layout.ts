import type { BodySpec, Part, V3 } from '../model.ts'
import { across, box, circle, disc, face, rig, sides, turn } from './rig.ts'

export const nozzle=(p:Part):V3=>[p.length*.74,p.height*.32,0]
export const wick=(p:Part):V3=>[0,p.height+.004,0]

export function wishLayout(p:Part):BodySpec[] {
  const {length:l,height:h,width:w}=p
  const {base,free,hinge,slide}=rig(p)
  switch(p.kind) {
    case 'candle':
      return [base(disc('foot',l,h*.105,[0,h*.0525,0]),disc('wax',l*.46,h*.895,[0,h*.5525,0]))]
    case 'band':
      // This bounds the loose loop for placing it. Only its endpoint forces
      // act on the world. The flexible strip is never a rigid obstacle.
      return [base(box('flex',[l,h,w],[0,h*.5,0]))]
    case 'bellows': {
      const t=h*.115
      return [base(box('foot',[l,t,w],[0,t*.5,0]),
        box('neck',[l*.12,h*.31,w*.42],[l*.44,h*.235,0]),
        disc('nozzle',h*.13,l*.24,[l*.62,h*.32,0],across)),
        slide([0,h-t*.5,0],[0,1,0],[-h*.48,0],[box('press',[l,t,w],[0,0,0])])]
    }
    case 'cup': {
      const t=Math.min(l,w,h)*.039,d=h*.52
      return [base(box('foot',[l*.69,h*.07,w*1.35],[0,h*.035,0]),
        ...sides.map(a=>box('cheek',[l*.082,h,w*.075],[0,h*.5,a*w*.595])),
        disc('axle',t*2,w*1.34,[0,h,0],face)),
        hinge([0,h,0],[
          box('floor',[l,t,w],[0,-d*.61,0],undefined,2),
          ...sides.flatMap(a=>[
            box('end',[t,d,w],[a*(l-t)*.5,-d*.11,0]),
            box('lip',[l-2*t,d,t],[0,-d*.11,a*(w-t)*.5]),
          ]),
        ],[-1.24,1.24])]
    }
    case 'pinwheel': {
      const r=l*.5
      return [base(disc('foot',w*1.24,h*.065,[0,h*.0325,-w*.75]),
        disc('stem',w*.21,h,[0,h*.5,-w*.75]),
        disc('axle',w*.16,w*.93,[0,h,-w*.345],face)),
        hinge([0,h,0],[
          disc('hub',l*.18,w*.44,[0,0,0],face,1.2),
          ...circle(6,a=>box('vane',[r*.79,r*.30,w*.11],[Math.cos(a)*r*.58,Math.sin(a)*r*.58,0],turn(a))),
          disc('pin',l*.055,w*.81,[0,r*.78,w*.445],face,.02),
        ])]
    }
    case 'bolt':
      return [base(box('foot',[l*.7,h*.20,w],[0,h*.1,0]),
        ...sides.map(a=>box('collar',[l*.085,h*.78,w*.89],[a*l*.24,h*.51,0]))),
        slide([0,h*.56,0],[1,0,0],[-l*.165,l*.165],[
          disc('bolt',Math.min(h,w)*.44,l,[0,0,0],across,5),
          disc('knob',w*.195,h*.57,[0,h*.24,0]),disc('handle',w*.4,h*.19,[0,h*.55,0])])]
    case 'spool': {
      const t=w*.082
      return [free([0,l/2,0],[
        disc('thread',l*.77,w-t*2,[0,0,0],face,4),
        ...sides.map(a=>disc('roller',l,t,[0,0,a*(w-t)/2],face)),
      ])]
    }
    case 'blower':
      return [base(box('foot',[l*.35,h*.12,w],[0,h*.06,0]),
        disc('stem',w*.22,h,[0,h*.5,0]),
        disc('mouth',w*.58,l*.42,[-l*.07,h,0],across),
        disc('paper',w*.8,w,[l*.18,h,0],face))]
    case 'flag':
      return [base(box('foot',[l,h*.17,w],[0,h*.085,0]),
        disc('sleeve',w*.48,h*.56,[-l*.33,h*.28,0])),
        slide([-l*.33,h*.6,0],[0,1,0],[0,h*.46],[
          disc('pole',w*.22,h*.80,[0,-h*.19,0],undefined,2),
          box('pennant',[l*.82,h*.24,w*.08],[l*.41,h*.065,0]),
        ])]
    case 'confetti':
      return [base(disc('foot',l,h*.125,[0,h*.0625,0]),disc('drum',l*.82,h*.875,[0,h*.5625,0]))]
    default:throw Error('Missing layout for '+p.kind)
  }
}
