import {machine,part} from '../src/collection/tools'
import {reach,terminal} from '../src/props/power-layout'
import type {Part} from '../src/model'
import {span} from '../src/props/anchors'
import {cable} from '../src/props/cables'
import {grip} from '../src/props/curtain-layout'

/** The falling bar tows the magnet up to the reed. Only the closed
 * circuit can release the seven-flap bank on the other side. */
export function opening(){
  const slate=part('clapper','slate',[-.118,0,.035],{length:.356,height:.129,mass:.234,
    tune:{raise:79,spring:0}})
  const bar=part('magnet','bar',[-.542,0,.059],{length:.067,mass:.15,tune:{field:54}})
  const line=part('cord','thread',[0,0,0],{width:.0039,material:'red',
    ends:[{part:slate.id,body:'0',local:grip(slate)},{part:bar.id,body:'0',local:[0,bar.height*.5,0]}]})
  const relay=part('reed','relay',[-.378,0,-.023],{yaw:Math.PI,tune:{threshold:1.25}})
  const battery=part('battery','mains',[-.454,0,-.179],{tune:{energy:90}})
  const sign=part('sign','banner',[.351,0,-.119],{length:.494,height:.248,material:'maple',
    message:'ACTION!',tune:{speed:4.5}})
  const parts=[slate,bar,line,relay,battery,sign]
  line.length=cable(line,...span(line,parts),0,parts).length+.0003
  function wire(id:string,p:Part,m:number,q:Part,n:number,yaw:number,material:'red'|'rubber'='red'){
    const lead=part('lead',id,[0,0,0],{material,yaw,ends:[terminal(p,m),terminal(q,n)]})
    lead.length=reach(lead,parts)!+.019
    parts.push(lead)
  }
  wire('feed',battery,0,relay,1,.71)
  wire('switched',relay,0,sign,0,0)
  wire('return',battery,1,sign,1,Math.PI,'rubber')
  return machine('Opening Night',parts,3.8)
}

/** A legal placement behind the former bench and inside the side trim. */
export function atTheEdge(){
  return machine('At the Edge',[
    part('sign','banner',[0,0,-2.548],{length:1.38,height:.289}),
    part('clapper','slate',[-4.244,0,-.012],{length:.276,height:.162,yaw:Math.PI*.5,tune:{raise:2,spring:.03}}),
  ],2,'room')
}
