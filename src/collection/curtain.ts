import type { Part } from '../model'
import { localPoint } from '../props/rig'
import { page } from '../props/pencil-layout'
import { shaft } from '../props/gearing'
import { canCentre,canEye } from '../props/water-layout'
import { cable } from '../props/cables'
import { terminal, reach } from '../props/power-layout'
import { part, machine, platform } from './tools'

export function curtain(){
  const car=part('trolley','car',[-1.24,0,0],{length:1.73,height:.438,width:.184,mass:.137,tune:{fall:780,brake:.45,load:34}})
  const hatch=part('trapdoor','hatch',[-2.105,1.495,0],{height:.24,tune:{trip:38}})
  const pad=part('pad','start',[-.375,.403,-.074],{yaw:Math.PI})
  const book=part('book','book',[-2.434,2.018,0],{length:.39,angle:-.279})
  const spot=localPoint(book,page(book).onPage(-.161,.0304))
  spot[1]-=.03
  const ball=part('marble','ball',spot,{length:.06,mass:.13})
  // Match the opening between the two 32 mm clips. The cone's slope
  // sets the entry into the trolley and the timing of the score.
  const funnel=part('funnel','funnel',[-2.105,1.790,0],{length:.293,width:.09,height:.169})
  const parts=[car,hatch,pad,book,ball,funnel,
    platform('steps',[-.375,0,-.074],.149,.403,.117),
    platform('pillar',[-2.53,0,0],.122,1.991,.135),
    platform('shelf',[-2.444,1.991,0],.418,.027,.194,'maple'),
    platform('tower',[-2.105,0,-.213],.187,1.471,.05),
    ...[-1,1].flatMap((s,i)=>[
      platform('truss'+i,[-2.105+s*.092,1.471,-.071],.046,.024,.274,'maple'),
      platform('column'+i,[-2.105+s*.133,1.471,-.016],.036,.319,.182),
      platform('clip'+i,[-2.105,1.767,s*.061],.23,.023,.032,'maple')])
  ]

  const score=part('musicbox','score',[-.299,.376,.164],{yaw:-Math.PI*.5,tune:{speed:15}})
  parts.push(score,platform('pit',[-.299,0,.164],.136,.376,.16))

  const wire=(id:string,a:Part,i:number,b:Part,j:number,reserve=1.023,yaw=0)=>{
    const line=part('lead',id,[0,0,0],{yaw,ends:[terminal(a,i),terminal(b,j)],material:i===1&&j===1?'rubber':'red'})
    line.length=Math.ceil(reach(line,parts)!*1000*reserve)*.001
    parts.push(line)
  }

  const cell=part('battery','cell',[-.153,.52,-.331],{tune:{energy:160}})
  const motor=part('motor','drive',[.096,.52,-.213],{height:.208,tune:{ratio:86,brake:40,ohms:23}})
  const spur=part('spur','gear',[.196,.52,-.053],{length:.098,height:.208,
    tune:{input:15,output:30},ends:[shaft(motor),null]})
  const rack=part('rack','pull',[.245,.52,.034],{length:.064,height:.208,tune:{run:338},ends:[shaft(spur),null]})
  // Match the valve to the actual pressure head under the cable's
  // shallow pull. The last part of the charge stays below the outlet.
  const can=part('wateringcan','can',[.873,.502,.034],{width:.172,length:.249,height:.221,
    mass:.048,tune:{lean:0,fill:67,rate:1071}})
  const grip=canEye(can)
  const end=.169+.415*rack.length
  const lift=part('pulley','haul',[.761,0,.034],{height:1.034,width:.112,ends:[
    {part:rack.id,body:'1',local:[end,0,0]},{part:can.id,body:'0',local:grip}]})
  // Pay out enough line for the moving tangent points on the sheave.
  // This keeps the pour and final breath in time with the music.
  const slack=.03755
  lift.length=slack+cable(lift,localPoint(rack,[end,rack.height-rack.length*.663,0]),
    localPoint(can,[canCentre(can)[0],can.height+grip[1],0])).length
  const tank=part('tank','tank',[.987,.335,.034],{width:.127,height:.192,length:.147,tune:{rate:0,fill:0}})
  const cork=part('cork','cork',[1.001,.349,.034],{length:.104,height:.024,mass:.091})
  const magnet=part('magnet','float',[1.001,.3735,.034],{length:.06,mass:.008,tune:{field:62}})
  const relay=part('reed','relay',[1.078,.45,-.105],{yaw:Math.PI,tune:{threshold:.61}})
  parts.push(cell,motor,spur,rack,lift,can,tank,cork,magnet,relay,
    platform('socket',[-.153,0,-.331],.137,.52,.1),
    platform('easel',[.185,0,-.086],.374,.52,.36),
    platform('base',[.967,0,.034],.29,.335,.266),
    ...[-1,1].map((s,i)=>platform('foot'+i,[.938,.335,.034+s*.105],.145,.167,.04,'maple')),
    platform('step',[1.112,0,-.135],.067,.45,.071))
  wire('tap',cell,0,pad,0,1.079,Math.PI)
  wire('go',pad,1,motor,0,1.052,Math.PI)
  wire('ground',cell,1,motor,1,1.057)

  const stage=platform('theatre',[2.216,0,-.221],2.128,.335,.826)
  const mains=part('battery','mains',[1.295,.335,-.375],{tune:{energy:90}})
  const cloth=part('curtains','velvet',[2.12,.335,-.181],{length:1.814,height:1.152,yaw:Math.PI,
    mass:.241,tune:{pull:10.3,brake:6.245}})
  const sign=part('sign','encore',[1.94,.688,-.485],{message:'ENCORE!',length:.936,height:.664,tune:{speed:7}})
  const lamp=part('spotlight','spot',[3.178,.335,-.418],{height:.831,length:.117,
    yaw:-2.67,tune:{tilt:48,focus:21}})
  parts.push(stage,mains,cloth,sign,lamp,platform('skirt',[2.673,.335,-.257],.631,.181,.015),
    platform('rostrum',[1.94,.335,-.485],.972,.353,.152))
  wire('watch',mains,0,relay,0)
  wire('raise',relay,1,cloth,0,1.021,Math.PI)
  wire('drop',mains,1,cloth,1,1.012,Math.PI)
  wire('on',cloth,0,sign,0,1.081)
  wire('off',cloth,1,sign,1,1.095,.69)
  wire('red',cloth,0,lamp,0,1.003,Math.PI)
  wire('black',cloth,1,lamp,1,1.001,Math.PI)

  const duck=part('duck','duck',[1.48,.5301,-.113],{mass:.189})
  // The leading bar now gives back any excess travel against the
  // brake. Leave enough ribbon for the duck to sit on both tyres.
  const ribbon=part('cord','ribbon',[0,0,0],{width:.003,length:.72,material:'red',ends:[
    {part:duck.id,body:'0',local:[.055,.046,0]},
    {part:cloth.id,body:'0',local:[.041*cloth.length-.004,.314-cloth.height*.5,-.004]}]})
  // The wooden chassis pushes the ice. Leave the brass ring
  // and its crimp free to pull above the top face, even on a wobble.
  const cube=part('ice','ice',[2.036,.5301,-.113],{length:.032,mass:.062})
  const pump=part('bellows','pump',[2.233,.335,-.113],{length:.182,width:.105,height:.164,tune:{spring:21}})
  const whistle=part('whistle','reed',[2.482,.335,-.113],{length:.082,height:.067,tune:{threshold:2.9}})
  const candle=part('candle','candle',[2.58,.335,-.113],{height:.074,length:.042})
  parts.push(duck,ribbon,cube,pump,whistle,candle,
    platform('board',[1.75,.335,-.113],.73,.195,.114,'maple'),
    ...[-1,1].map((s,i)=>platform('lip'+i,[1.75,.53,-.113+s*.045],.73,.04,.01)),
    ...[-1,1].map((s,i)=>platform('brake'+i,[2.093,.53,-.113+s*.0345],.022,.038,.011)))
  return machine('The Curtain Call',parts,13,'room')
}
