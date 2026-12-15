import { part,machine,platform } from './tools'
import { carriageTop } from '../props/breakfast-layout'

export function breakfastIsServed(){
  const oven=part('toaster','toaster',[-.191,0,0],{height:.13,width:.129,tune:{rate:68}})
  const bread=part('toast','bread',[-.191,carriageTop(oven)+.0001,0])
  const spoon=part('ladle','ladle',[-.224,0,0],{height:.36,width:.121,mass:.021})
  const lid=part('lid','lid',[-.087,.099,0],{length:.121,mass:.059,angle:1.569})
  const egg=part('egg','egg',[.009,.099,0],{yaw:Math.PI*.46})
  const mug=part('mug','mug',[.091,0,0],{length:.13,height:.061})
  return machine('Breakfast Is Served',[oven,bread,spoon,lid,egg,mug,
    platform('breadboard',[-.0625,.081,0],.161,.018,.173,'maple'),
    platform('bench',[-.0635,0,0],.149,.081,.147),
  ],2.6)
}
