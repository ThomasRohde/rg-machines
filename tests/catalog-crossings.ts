import {eyelets,span} from '../src/props/anchors'
import {cable} from '../src/props/cables'
import {wheel} from '../src/props/wire-layout'
import {machine,onTrack,part,platform} from '../src/collection/tools'

/** A single marble crosses a descending bridge, releases the hatch
 * and rings two different bells. Its rebound runs under both decks. */
export function crossingRun(){
  const h=.324,d=.341,reach=.258
  const p=.084,start=p-d*.5,end=p+d*.5+.0078
  const height=h+.007-.16*.09
  const exit=start-.010
  const ramp=part('ramp','road',[exit-.235,height,0],{length:.47,width:.09,profile:'straight',bend:0,height:.045,material:'maple'})
  const wood=[platform('sill',[exit-.251,height-.026,0],.438,.026,.117),
    ...[.101,.399].flatMap((step,i)=>[
      platform('pier'+i,[exit-step,.02,0],.054,height-.046,.087,'maple'),
      platform('foot'+i,[exit-step,0,0],.092,.02,.128),
    ])]
  const bridge=part('drawbridge','span',[p,0,0],{height:h,length:d,tune:{raise:46,drag:215}})
  const hatch=part('trapdoor','hatch',[end+reach*.5,0,0],{height:h-.0011,length:reach,width:.154,material:'ivory',tune:{trip:35}})
  const bell=part('bell','bell',[end+.279,0,0],{length:.104})
  const echo=part('bell','echo',[.027,0,0],{length:.074})
  const ball=onTrack(ramp,'ball',.047,.098)
  ball.material='red'
  return machine('The Crossing',[...wood,ramp,bridge,hatch,bell,echo,ball],3.5)
}

/** The travelling wheel is clipped directly to the bridge tip. A
 * winding drum can lift the same deck without a counterweight. */
export function raisedSpan(kind:'drum'|'tackle'){
  const drum=kind==='drum'
  const p=part('drawbridge','rig',[0,0,0],{height:.16,width:.103,mass:.127,tune:{raise:0,spring:.048,drag:74}})
  const head=part(kind,'line',[0,0,0],{height:1.04,width:.102,yaw:drum?0:Math.PI})
  // The study locates the centre of the stud 5.8 mm past the end grain.
  const r=wheel(head),x=p.length*.5+.0058
  head.pos[0]=x+(drum?r:2*r)
  const cargo=part('weight','cargo',[x+3*r,.744,0],{length:.044,height:.049,mass:.068})
  const tip=eyelets(p)[0].eye,hook=eyelets(cargo).find(e=>e.label==='Top')!.eye
  if(drum)Object.assign(head.tune!,{wind:1.15,spring:.023})
  head.ends=drum?[tip,null]:[hook,tip]
  const parts=drum?[p,head]:[p,head,cargo]
  head.length=cable(head,...span(head,parts),0,parts).length+.02
  return {design:machine('Raising the bridge',parts,2,'room'),p,head,cargo,tip,hook}
}
