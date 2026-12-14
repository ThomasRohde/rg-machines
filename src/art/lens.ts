import { NodeUpdateType, RenderPipeline, type PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu'
import { screenSize, uniform, uv, vec2, vec3, vec4, pass } from 'three/tsl'

/**
 * A small, depth-aware aperture for Director shots. Keep a band around the
 * subject sharp, letting the foreground and distant scenery fall out of focus.
 * Unlike a canvas filter, the defocus follows metric depth throughout a shot.
 */
export function createLens(scene:Scene, camera:PerspectiveCamera, renderer:WebGPURenderer) {
  const view = pass(scene,camera)
  // A film export can draw multiple simulation times within one browser
  // animation frame. Render the scene for each lens exposure. Otherwise
  // a new focus distance can be applied to the previous camera image.
  view.updateBeforeType = NodeUpdateType.RENDER
  const frame = view.getTextureNode()
  const depth = view.getTextureNode('depth')
  const focus = uniform(1)
  const nearRatio = uniform(1)
  const aperture = uniform(1)
  const center = uv()
  const distance = view.getViewZNode().negate()
  const defocus = focus.div(distance).oneMinus().abs().smoothstep(.09,.55)
  const radius = defocus.mul(aperture).div(screenSize)
  const samples = 19
  let sum = frame.rgb
  let weight = uniform(1)
  for (let i=0; i<samples; i++) {
    const theta = 2.39996323 * i
    const r = Math.sqrt((i+.5)/samples)
    const offset = vec2(Math.cos(theta)*r,Math.sin(theta)*r)
    const sample = center.add(radius.mul(offset))
    // Reject samples on a nearer plane to keep a focused silhouette clean.
    const delta = depth.sample(sample).r.sub(depth.r).mul(nearRatio)
    const amount = delta.smoothstep(-.23,-.032)
    sum = sum.add(frame.sample(sample).rgb.mul(amount))
    weight = weight.add(amount) as typeof weight
  }
  const corner = center.sub(.5).length().smoothstep(.295,.74)
  const exposed = sum.div(weight).mul(corner.mul(.26).oneMinus())
  // Preserve warm sunlit areas while cooling only the deeper shadows.
  const shadows = exposed.dot(vec3(.2126,.7152,.0722)).smoothstep(.01,.55).oneMinus()
  const color = exposed.mul(vec3(1,.989,.98).sub(vec3(.168,.103,.015).mul(shadows)))
  const pipeline = new RenderPipeline(renderer,vec4(color,1))
  return {
    render(distance:number) {
      focus.value = distance
      nearRatio.value = distance/camera.near
      aperture.value = Math.min(7.5, Math.max(3,5/Math.sqrt(distance))) * renderer.getPixelRatio()
      pipeline.render()
    },
    dispose() {
      pipeline.dispose()
      view.dispose()
    },
  }
}
