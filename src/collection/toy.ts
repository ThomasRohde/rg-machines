import { machine, part } from './tools'
import { engineSeat, railJoin, duckEye } from '../props/toy-layout'

export function midnight(){
  const z=.059
  const road=part('railway','first',[-.374,0,z],{length:.476})
  const bend=railJoin(part('railway','turn',[0,0,0],{length:.226,tune:{curve:32}}),road)
  const back=railJoin(part('railway','return',[0,0,0],{length:.226,tune:{curve:-32}}),bend)
  const finish=railJoin(part('railway','finish',[0,0,0],{length:.144}),back)
  const engine=engineSeat(part('locomotive','engine',[0,0,0],{tune:{wind:7}}),road)
  engine.pos[0]=-.324
  const duck=part('duck','duck',[-.533,road.height+.0001,z])
  const cord=part('cord','lead',[0,0,0],{material:'red',width:.003,length:.082,
    ends:[{part:engine.id,body:'0',local:[-.079,.027,0]},{part:duck.id,body:'0',local:duckEye}]})
  const jack=part('jackbox','jack',[finish.pos[0]+finish.length*.5+.0645,0,finish.pos[2]])
  const penguin=part('penguin','bird',[-.187,0,z+.070],{tune:{lean:0}})
  const ladder=part('ladder','cascade',[.263,0,-.179],{yaw:Math.PI,height:.327,tune:{lean:0}})
  const ribbon=part('cord','pull',[0,0,0],{width:.002,length:.293,
    ends:[{part:jack.id,body:'1',local:[-jack.length*.94,0,-.046]},{part:ladder.id,body:'0',local:[0,.035,0]}]})
  return machine('Midnight in the Toy Shop',[road,bend,back,finish,engine,duck,cord,jack,penguin,ladder,ribbon],4.6)
}
