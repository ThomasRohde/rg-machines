import {machine,part} from '../src/collection/tools'
import {eyelets,span} from '../src/props/anchors'
import {cable} from '../src/props/cables'
import {fallOf} from '../src/props/curtain-layout'
import {wheel} from '../src/props/wire-layout'

/** One continuous downhill run turns two wheels and lifts the second
 * carriage. Both ends are workshop anchors. The load remains loose. */
export function nightMail(){
  const car=part('trolley','car',[-.374,0,0],{length:.632,height:.214,width:.192,
    mass:.116,tune:{fall:580,load:39,brake:4.37}})
  const ball=part('marble','parcel',[car.pos[0]-car.length*.5,car.height+fallOf(car)+.593,0],
    {length:.06,mass:.15,material:'maple'})
  const wheelX=.256
  const head=part('pulley','head',[wheelX,0,0],{height:1.824,width:.196})
  const lift=part('lift','lift',[wheelX+wheel(head),0,0],{height:.423,width:.178,length:.158,
    material:'maple',yaw:-Math.PI*.5,mass:.118,tune:{weight:76,brake:.31}})
  head.ends=[eyelets(car)[0].eye,eyelets(lift)[0].eye]
  const post=part('weight','post',[lift.pos[0]-.036,.0363,.026],
    {height:.054,length:.052,width:.051,mass:.028})
  const parts=[car,ball,lift,head,post]
  head.length=cable(head,...span(head,parts)).length+.009
  return machine('Night Mail',parts,3.8,'room')
}
