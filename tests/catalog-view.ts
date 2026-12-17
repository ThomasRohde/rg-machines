import {InstancedMesh,Matrix4,Mesh,Vector3,type Object3D} from 'three/webgpu'
import type {Kind,V3} from '../src/model'

export const direction:Partial<Record<Kind,V3>>={
  lift:[.614,.396,1],drawbridge:[-.854,.904,1],trapdoor:[.591,.832,1],trolley:[-.775,.31,1],
  stage:[.23,.613,1],curtains:[.258,.216,1],clapper:[.344,.298,1],
  sign:[.313,.262,1],spotlight:[.778,.27,1],disco:[-.666,.237,1],
  magnet:[.519,.741,1],battery:[-.648,1.12,1],pad:[.617,.791,1],lead:[.662,1.187,1],
  lamp:[.38,.321,1],buzzer:[.546,.763,1],motor:[.596,.302,1],solenoid:[.588,.654,1],
  coil:[.648,.68,1],reed:[.49,.575,1],
  locomotive:[.62,.341,1],railway:[.522,.748,1],duck:[.453,.271,1],top:[.424,.484,1],penguin:[.965,.253,.66],
  ladder:[.824,.284,1],cradle:[.267,.478,1],jackbox:[-.796,.666,1],horse:[.41,.331,1],yoyo:[.489,.154,1],
  tank:[.654,.423,1],stopcock:[.49,.409,1],waterwheel:[.578,.292,1],gutter:[.676,.746,1],
  sponge:[.524,.737,1],siphon:[.26,.337,1],drain:[.641,.951,1],wateringcan:[.53,.357,1],
  screw:[.412,.36,1],cork:[.574,.515,1],
  gong:[-1,.279,.414],snare:[.46,.557,1],triangle:[-1,.187,.305],castanets:[.55,.717,1],
  tambourine:[.59,.66,1],cymbal:[.38,.616,1],kalimba:[1,1.26,.714],musicbox:[.586,.871,1],
  maraca:[-.382,.89,1],singingbowl:[.848,.694,1],
  fan:[1,.294,.448],sailcart:[1,.572,.842],windsock:[-.515,.256,1],whistle:[-.472,.372,1],
  balloon:[.41,.148,1],pingpong:[.44,.362,1],parachute:[.688,.368,1],
  shutter:[1,.314,.544],vane:[.472,.232,1],glider:[-.521,1.31,1],
  spur:[.44,.27,1],bevel:[.7,.67,1],rack:[.26,.33,1],cam:[.54,.29,1],ratchet:[.4,.33,1],
  geneva:[.48,1.63,1],flywheel:[.54,.27,1],crank:[.47,.36,1],escapement:[.61,.26,1],clockmotor:[.69,.32,1],
  egg:[.59,.48,1],rollingpin:[1,.62,.48],ladle:[.58,.29,1],lid:[.56,.55,1],toaster:[.79,.63,1],
  toast:[1,.27,.54],whisk:[.36,.25,1],spinner:[.45,.81,1],ice:[.56,.66,1],mug:[.43,.67,1],
  cord:[.33,.79,1],pulley:[.55,.37,1],tackle:[.56,.32,1],drum:[.93,.29,1],basket:[.47,.66,1],
  spring:[.42,.37,1],measure:[.43,.57,1],trampoline:[.55,.86,1],springscale:[.36,.25,1],doorstop:[.49,.33,1],
  funnel:[.3,.68,1],spiral:[.58,.65,1],bank:[-.95,1.22,1],loop:[.58,.39,1],halfpipe:[.5,.58,1],
  tube:[.4,.56,1],switchtrack:[.36,.63,1],flap:[.96,.4,.47],pegboard:[.43,.22,1],stairs:[.7,.58,1],
  coin:[.59,.48,1],pencil:[1,.62,.47],eraser:[.53,.61,1],ruler:[.39,.94,1],clothespin:[.46,.52,1],
  stapler:[.52,.46,1],book:[.38,.95,1],tape:[.66,.58,1],pen:[.31,.27,1],pencilcase:[-.76,.77,1],
  candle:[.36,.18,1],cup:[.54,.59,1],pinwheel:[.25,.25,1],band:[.33,1,.71],bellows:[.68,.56,1],
  bolt:[.51,.59,1],spool:[.86,.52,1],blower:[.65,.42,1],flag:[.52,.38,1],confetti:[.5,.44,1],
  domino:[-.83,.47,.86], ramp:[.56,.69,1], lever:[.27,.44,1], support:[.6,.59,1],
  roller:[.92,.56,1],chime:[1,.62,.44],pendulum:[-.7,.23,1], weight:[.17,.38,1],
}

/** Enclose the actual visible triangles in the four side planes of a
 * perspective camera. A world-space box wastes room on its empty corners
 * and can miss the live extent of a coil, fabric fold or moving handle. */
export function photographView(root:Object3D,id:string|undefined,direction:V3,aspect:number,fov:number,fill=.9){
  const z=new Vector3(...direction).normalize()
  const x=new Vector3(0,1,0).cross(z).normalize(),y=z.clone().cross(x)
  const axes=new Matrix4().makeBasis(x,y,z).transpose()
  const world=new Matrix4(),point=new Vector3()
  const ky=Math.tan(fov*Math.PI/360)*fill,kx=ky*aspect
  let left=-Infinity,right=-Infinity,bottom=-Infinity,top=-Infinity
  let front=-Infinity,back=Infinity
  for(const g of root.children)if(id===undefined||g.userData.part===id)g.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh))return
    const {index,drawRange,attributes}=mesh.geometry
    const end=Math.min(index?.count??attributes.position.count,drawRange.start+drawRange.count)
    const n=mesh instanceof InstancedMesh?mesh.count:1
    for(let i=0;i<n;i++){
      if(mesh instanceof InstancedMesh)mesh.getMatrixAt(i,world)
      else world.identity()
      if(!world.elements[0]&&!world.elements[1]&&!world.elements[2])continue
      world.premultiply(mesh.matrixWorld).premultiply(axes)
      for(let j=drawRange.start;j<end;j++){
        point.fromBufferAttribute(attributes.position,index?index.getX(j):j).applyMatrix4(world)
        left=Math.max(left,point.z-point.x/kx)
        right=Math.max(right,point.z+point.x/kx)
        bottom=Math.max(bottom,point.z-point.y/ky)
        top=Math.max(top,point.z+point.y/ky)
        back=Math.min(back,point.z)
        front=Math.max(front,point.z)
      }
    }
  })
  if(!Number.isFinite(front))throw Error('Missing visible geometry on '+id)
  // Each pair of opposite planes sets a minimum eye distance. Use
  // the more restrictive pair and centre the other between its limits.
  const depth=(front+back)*.5
  const focus=Math.max((left+right)*.5,(bottom+top)*.5,front+.02*(front-back)+.001)-depth
  const centre=new Vector3((right-left)*kx*.5,(top-bottom)*ky*.5,depth).applyMatrix4(axes.transpose())
  const target:V3=centre.toArray(),eye:V3=centre.addScaledVector(z,focus).toArray()
  return {eye,target,focus}
}
