import { Box3, Vector3 } from 'three/webgpu'
import type { Machine, Part, V3, View } from '../model'
import { bounds } from '../documents/placement'

const v = (s: V3) => new Vector3(...s)
const vec = (point: Vector3): V3 => [point.x,point.y,point.z]
export function framing(box: Box3, aspect: number, direction: V3, fov=29, margin=1.16): View {
  const centre = box.getCenter(new Vector3())
  const back = v(direction).normalize()
  const right = new Vector3(0,1,0).cross(back).normalize()
  const up = back.clone().cross(right)
  const hh = Math.tan(fov*Math.PI/360)
  const hw = hh*aspect
  let distance = 0.02
  for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
    const delta = new Vector3(x,y,z).sub(centre)
    distance = Math.max(distance, delta.dot(back) + margin * Math.max(Math.abs(delta.dot(right))/hw, Math.abs(delta.dot(up))/hh))
  }
  return { target:vec(centre), eye:vec(back.multiplyScalar(distance).add(centre)), fov }
}

export function establish(doc: Machine, aspect: number, watching = false): View {
  const box = bounds(doc.parts)
  const room = doc.space==='room'
  const portrait=aspect<.9
  if (room) {
    if(doc.parts.some(p=>p.kind==='curtains') && box.max.x-box.min.x>2){
      const view=framing(box,aspect,portrait?[-1.52,1.08,.842]:[-.112,.174,1],32,watching?1.162:1.074)
      return watching?aboveControls(view,aspect):view
    }
    box.expandByPoint(new Vector3(-2.8,0,-0.5)).expandByPoint(new Vector3(2.8,2,0.5))
    const direction: V3 = portrait ? [1.32,1.34,.73] : [.14,.32,1]
    if (!watching) return framing(box,aspect,direction,36,1.13)
    return aboveControls(framing(box,aspect,direction,36,portrait?1.18:1.42),aspect)
  }
  if(doc.parts.some(p=>p.kind==='battery') && box.max.x-box.min.x<1.46){
    const view=framing(box,aspect,portrait?[-1.53,.842,.61]:[-.396,.427,1],29,watching?1.137:1.04)
    return watching?aboveControls(view,aspect):view
  }
  if(doc.parts.some(p=>p.kind==='locomotive') && box.max.x-box.min.x<1.38){
    const view=framing(box,aspect,portrait?[-1.475,.773,.471]:[-.453,.447,1],29,watching?1.147:1.04)
    return watching?aboveControls(view,aspect):view
  }
  if(box.max.y>.4 && doc.parts.some(p=>p.kind==='tank')){
    const view=framing(box,aspect,portrait?[-1.28,.463,.91]:[.294,.317,1],29,watching?1.292:1.027)
    return watching?aboveControls(view,aspect):view
  }
  if(doc.parts.some(p=>p.kind==='musicbox') && box.max.x-box.min.x<1.17){
    const view=framing(box,aspect,portrait?[-1.21,.88,.71]:[-.34,.775,1],29,watching?1.09:1.04)
    return watching?aboveControls(view,aspect):view
  }
  if(doc.parts.some(p=>p.kind==='sailcart') && box.max.x-box.min.x<1.17){
    box.expandByScalar(.036)
    const v=framing(box,aspect,portrait?[1.21,.612,.66]:[.56,.381,1],29,watching?1.19:1.04)
    return watching?aboveControls(v,aspect):v
  }
  if(doc.parts.some(p=>p.kind==='geneva') && box.max.x-box.min.x<1.17){
    const view=framing(box,aspect,portrait?[1.23,.83,.57]:[.564,.497,1],29,watching?1.19:1.04)
    return watching?aboveControls(view,aspect):view
  }
  if(doc.parts.some(p=>p.kind==='toaster') && box.max.x-box.min.x<.87){
    const view=framing(box,aspect,portrait?[.79,.94,1]:[.42,.432,1],29,watching?1.32:1.12)
    return watching?aboveControls(view,aspect):view
  }
  // Compose the tabletop as a panorama, tightening the vertical lens on wide screens.
  box.expandByPoint(new Vector3(-0.588,-0.01,-0.11)).expandByPoint(new Vector3(0.588,0.22,0.11))
  if(box.max.y>.55 && !portrait){
    const v=framing(box,aspect,[.67,.315,1],29,watching?1.19:1.075)
    return watching?aboveControls(v,aspect):v
  }
  const fov = Math.max(16, Math.min(42, 360/Math.PI * Math.atan(0.435/aspect)))
  if (!watching && aspect>1.15 && box.min.x>=-0.64 && box.max.x<=0.64 &&
      box.min.z>=-0.25 && box.max.z<=0.25 && box.max.y<=0.29) {
    if(doc.parts.some(p=>p.profile==='switchback')) return {eye:[-.155,.537,1.51],target:[-.015,.105,0],fov}
    return {eye:[-.73,.625,1.447],target:[-.07,.072,0],fov}
  }
  const view = framing(box,aspect,portrait ? [1.23,1.2,.81] : [-.36,.25,1], fov, watching ? 1.31 : 1.1)
  return watching ? aboveControls(view,aspect) : view
}

/** Shift an uninterrupted wide shot up in the frame, leaving room for the filmstrip. */
function aboveControls(view: View, aspect: number) {
  const eye=v(view.eye), target=v(view.target)
  const back=eye.clone().sub(target)
  const height=2*back.length()*Math.tan(view.fov*Math.PI/360)
  const up=back.clone().cross(new Vector3(0,1,0).cross(back)).normalize()
  const offset=-height*(aspect<.9 ? .035 : .085)
  return {eye:vec(eye.addScaledVector(up,offset)),target:vec(target.addScaledVector(up,offset)),fov:view.fov}
}

export function partView(parts: Part[], aspect: number, direction: V3 = [0.38,0.53,1]): View {
  const small=parts.length===1 && parts[0].kind==='marble'
  return framing(bounds(parts),aspect,small?[.38,1.21,1]:direction,29,small?1.39:1.58)
}
export function blend(a: View, b: View, u: number): View {
  return { eye:vec(v(a.eye).lerp(v(b.eye),u)), target:vec(v(a.target).lerp(v(b.target),u)),
    fov:a.fov+(b.fov-a.fov)*u }
}
