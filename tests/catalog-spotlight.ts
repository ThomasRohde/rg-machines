import type {Part} from '../src/model'
import {reach,terminal} from '../src/props/power-layout'
import {localPoint} from '../src/props/rig'
import {machine,onTrack,part,platform} from '../src/collection/tools'
import {wireUp} from './catalog-scenery'

/** One supply for each rail. Measure the same white card in and
 * beyond the throw. A narrow flag blocks one side of the near beam.
 * The spinning mirrors between the rails give a separate motion probe. */
export function footlights(){
  const globe=part('disco','globe',[-.08,0,0],{length:.29,height:.298,mass:.316,
    material:'steel',tune:{speed:-51,drag:.46}})
  const parts=[globe]
  for(const [id,z,range] of [['near',-.84,.59],['far',.84,2.1]] as const){
    const lens=part('spotlight',id,[0,0,z],{length:.094,height:.53,tune:{tilt:0,focus:27,output:100}})
    const cell=part('battery',id+'-cell',[-.245,0,z],{tune:{energy:.6}})
    parts.push(lens,cell,platform(id+'-card',[lens.length*.68+range+.027,0,z],.054,1.33,.96,'maple'))
    if(id==='near')parts.push(platform('flag',[lens.length*.68+range*.28,0,z+.017],.018,.567,.016))
    const pair=[lens,cell]
    wireUp(pair,cell,lens,id==='far')
    for(const lead of pair.slice(2))parts.push({...lead,id:id+'-'+lead.id})
  }
  return machine('Footlights',parts,2,'room')
}

/** A falling glass marble winds the axle and presses the switch for
 * two different practical lights. Keep the wiring away from its path. */
export function silverLining(){
  const show=part('disco','show',[.083,0,-.146],{
    material:'steel',mass:.043,tune:{speed:0,drag:.05}})
  const track=part('ramp','chute',[-.331,.305,-.091],{
    profile:'straight',bend:0,length:.568,height:.177,width:.061})
  const stand=platform('trestle',[-.331,0,-.091],track.length,.305,track.width)
  const plate=part('pad','plate',[.123,0,.099],{
    length:.156,yaw:Math.PI-1.092,tune:{press:22}})
  const stop=part('support','stop',localPoint(plate,[-.091,0,0]),{
    length:.023,width:.094,height:.073,yaw:-1.092})
  plate.pos=localPoint(plate,[0,0,.022])
  const bulb=part('lamp','bulb',[.307,0,.127],{height:.154,yaw:-.637})
  const cell=part('battery','mains',[.518,0,.163],{yaw:Math.PI-.23,tune:{energy:12,volts:12}})
  const spot=part('spotlight','lens',[.506,0,-.079],{height:.561,length:.117,
    yaw:Math.atan2(.067,-.423),tune:{tilt:33,focus:32,output:100}})
  const parts=[show,onTrack(track,'ball',.032,.074),track,stand,plate,bulb,cell,spot,stop]
  function wire(a:Part,i:number,b:Part,j:number,material:'red'|'rubber'){
    const lead=part('lead','jump'+parts.length,[0,0,0],{width:.003,material,ends:[terminal(a,i),terminal(b,j)]})
    lead.length=reach(lead,parts)!+.028
    parts.push(lead)
  }
  wire(plate,0,bulb,0,'red')
  wire(bulb,1,cell,0,'red')
  wire(cell,1,spot,0,'rubber')
  wire(spot,1,plate,1,'rubber')
  return machine('Silver Lining',parts,2.5)
}
