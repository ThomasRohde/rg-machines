import {machine,part,platform} from '../src/collection/tools'
import {localPoint} from '../src/props/rig'
import {siphonPath} from '../src/props/water-forms'
import {port,suction} from '../src/props/water-layout'

/** One continuous shot sequence with a moving finish, no tracked bodies
 * and three independently timed flow events. Shared by both test paths. */
export function watercourse(){
  const pipe=part('siphon','glass',[-.034,.154,0],{length:.218,height:.182,tune:{prime:1,depth:17,bore:19}})
  const inlet=localPoint(pipe,suction(pipe)),mouth=localPoint(pipe,port(pipe))
  const left=inlet[0],right=mouth[0],z=.003
  const tank=part('tank','head',[left,.116,z],{length:.15,width:.108,height:.135,yaw:Math.PI,tune:{rate:0,fill:96}})
  const pad=part('sponge','wick',[right+.006,.074,z],{material:'red',length:.112,width:.077,height:.046,tune:{porosity:65}})
  const sink=part('drain','slats',[pad.pos[0]+port(pad)[0]+.018,0,z],{material:'steel',length:.104,width:.103,height:.024,tune:{rate:115}})
  const design=machine('The Thirsty Sponge',[tank,pipe,pad,sink,
    platform('trestle',[left,.096,z],.155,.02,.119),
    ...[-1,1].map((s,i)=>platform('leg'+i,[left+.049*s,0,z],.026,.096,.107,'maple')),
    platform('plinth',[pipe.pos[0],0,0],.05,.024,.094),
    platform('column',[pipe.pos[0],.024,0],.029,pipe.pos[1]+pipe.height-1.266*siphonPath(pipe).r-.024,.042,'maple'),
    platform('rest',[right-.004,.054,z],.084,.02,.084),
    platform('block',[right-.014,0,z],.052,.054,.071,'maple'),
  ],5.5)
  return {design,pipe,pad,sink,inlet}
}

/** A cable-ready tipping vessel, supply tank, wound screw and receiving pan. */
export function uphill(){
  const screw=part('screw','lift',[0,.024,0],{tune:{turns:30,speed:360}})
  const tank=part('tank','head',[suction(screw)[0]+.043,0,0],{height:.117,width:.103,yaw:Math.PI,tune:{rate:0,fill:34}})
  const sink=part('drain','sink',[port(screw)[0]+.004,0,0],{material:'steel',length:.12,width:screw.width*1.336,tune:{rate:83}})
  const can=part('wateringcan','can',[-.113-.202*.314,0,0],{height:.223,length:.202,tune:{fill:22,lean:67,rate:210}})
  return {design:machine('The Uphill Stream',[can,tank,screw,sink],4.5),can,tank,screw,sink}
}
