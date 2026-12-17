import type { Part } from '../model.ts'
import { box,disc,face,sides,turn } from './rig.ts'

export function baseplate(d:number){
  const front=Math.max(.047,.495*d),rear=Math.max(.047,.739*d)
  return {front,rear,length:front+rear,x:(front-rear)*.5}
}

/** In the yoke's frame the beam points along +Y. Drop the trunnions'
 * bridge behind the lens, outside the swept radius of both rims. */
export function focus(p:Part){
  const {height:h,length:d}=p
  const reach=Math.max(1.6,h*3.4)
  const tilt=p.tune!.tilt*Math.PI/180
  const axis=turn(-Math.PI*.5-tilt)
  const mast=-.615*d,drop=.674*d,heel=h-drop,side=.582*d
  const arm=turn(Math.atan2(mast,drop))
  const truss=Math.hypot(mast,drop)
  const post=heel-.032*d
  return {d,h,tilt,reach,axis,mast,drop,heel,side,arm,truss,post}
}

export function lantern(p:Part){
  const {d,h,tilt,axis,mast,drop,heel,side,arm,truss,post}=focus(p)
  function barrel(tag:string,width:number,start:number,end:number){
    const y=d*(start+end)*.5
    return disc(tag,d*width,d*(end-start),[Math.cos(tilt)*y,h-Math.sin(tilt)*y,0],axis)
  }
  return [
    disc('flange',.202*d,.039*d,[mast,.012+.0195*d,0]),
    disc('stand',d*.11,post-.012,[mast,(post+.012)*.5,0]),
    box('bridge',[.106*d,.064*d,2*side],[mast,heel,0]),
    ...sides.flatMap(s=>[
      box('arm',[.079*d,truss,.058*d],[mast*.5,h-drop*.5,s*side],arm),
      disc('elbow',.109*d,.077*d,[mast,heel,s*side],face),
      disc('trunnion',.204*d,.153*d,[0,h,s*.5655*d],face),
    ]),
    barrel('grille',.556,-.686,-.651),
    barrel('back',.787,-.651,-.556),
    barrel('head',1.038,-.556,.561),
    // The lip tapers to the lens. One full-width cylinder down
    // to the screw heads would foul the terminals at 55 degrees.
    barrel('shoulder',.967,.561,.592),
    barrel('bezel',.942,.592,.63),
    barrel('rim',.914,.63,.655),
    barrel('lip',.891,.655,.671),
    barrel('screws',.868,.671,.676),
  ]
}
