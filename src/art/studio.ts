import {
  ACESFilmicToneMapping, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PlaneGeometry, Scene, SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu'
import type { Machine } from '../model'
import { rearCut, roomFloor, roomGallery, sideCut, tableAprons, tableBench, tableBoard, tableFloor, tableLegs } from '../physics/surfaces'
import { Build, disposeGroup } from './craft'
import { environment, retainPalette } from './materials'
import { random, sunlight } from './maps'
import { contactLayer } from './contact'
import { gallery, plant, sides } from './furnishings'
import { garden, plasterWall, windowShade } from './daylight'

function illuminate(scene: Scene, renderer: WebGPURenderer, scale: 'table' | 'room' | 'thumbnail') {
  const room = scale === 'room', thumb = scale === 'thumbnail'
  const release = retainPalette()
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = .98
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.transmitted = true
  scene.environment = environment()
  scene.environmentIntensity = thumb ? .62 : room ? .34 : .247
  const sun = new DirectionalLight(0xffe3c9, thumb ? 4.65 : room ? 5.25 : 5.74)
  const ambient = new HemisphereLight(0xdbeeff,0xffbb81,room ? .27 : .22)
  const soft = new DirectionalLight(0xfff3e8,thumb ? .76 : room ? .95 : .59)
  soft.position.set(.32,.44,1.5)
  const rig = new Group()
  rig.name = 'Window light'
  rig.add(sun,sun.target,ambient,soft)
  sun.target.position.set(0,room ? .91 : .091,0)
  if (thumb) sun.position.set(-1.32,1.16,.85)
  else sun.position.set(...sunlight)
  sun.position.multiplyScalar(room ? 5 : 1.3).add(sun.target.position)
  sun.castShadow = !thumb
  const span = room ? 4.8 : .92
  Object.assign(sun.shadow.camera, {
    left:-span,right:span,top:span,bottom:-span,near:.06,far:room?19:5,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.setScalar(room ? 3072 : 2048)
  sun.shadow.normalBias = room ? .0017 : .00042
  sun.shadow.bias = -.000035
  sun.shadow.radius = room ? 1.36 : 2.42
  scene.add(rig)
  return () => {
    rig.removeFromParent()
    sun.dispose()
    scene.environment = null
    release()
  }
}

export function dressThumbnail(scene: Scene, renderer: WebGPURenderer) {
  return illuminate(scene,renderer,'thumbnail')
}

/** Sunlight filtered through a plant, baked into the plaster behind the bench. */
function plaster() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const rng = random(442)
  const base = ctx.createLinearGradient(650,0,1100,1024)
  base.addColorStop(0,'#f3d9b8')
  base.addColorStop(.7,'#c7a687')
  base.addColorStop(1,'#aa856d')
  ctx.fillStyle = base
  ctx.fillRect(0,0,2048,1024)
  // Blurred uprights and window rails are a soft off-axis afternoon pattern.
  const window = document.createElement('canvas')
  window.width = canvas.width
  window.height = canvas.height
  const layer = window.getContext('2d')!
  layer.transform(1,.17,-.23,1,764,504)
  const glow = layer.createRadialGradient(330,275,2,330,275,495)
  glow.addColorStop(0,'#fff2dc')
  glow.addColorStop(.65,'#ffe9c9')
  glow.addColorStop(1,'#efca9700')
  layer.fillStyle = glow
  for (let i=0; i<4; i++) for (let j=0; j<4; j++) {
    layer.fillRect(i*202,j*234,180,216)
  }
  layer.globalCompositeOperation = 'destination-out'
  for (let pass=0; pass<10; pass++) {
    const x = 420*rng()-30, y = 520*rng()+40
    const radius = 37 + 98*rng()
    for (let i=0; i<42; i++) {
      const t = rng()*Math.PI*2, d = radius*rng()
      layer.beginPath()
      layer.ellipse(x+d*Math.cos(t),y+d*Math.sin(t),7+rng()*19,5+rng()*7,t,0,Math.PI*2)
      layer.fill()
    }
  }
  ctx.filter = 'blur(6px)'
  ctx.globalAlpha = .89
  ctx.drawImage(window,0,0)
  ctx.filter = 'none'
  ctx.globalAlpha = 1
  const shade = ctx.createLinearGradient(0,854,0,1024)
  shade.addColorStop(0,'#562a1900')
  shade.addColorStop(.88,'#562a192c')
  shade.addColorStop(1,'#4c241aaf')
  ctx.fillStyle = shade
  ctx.fillRect(0,854,2048,170)
  const image = ctx.getImageData(0,0,2048,1024)
  for (let i=0; i<image.data.length; i+=4) {
    const n = Math.round((rng()-.5)*8)
    for (let j=0; j<3; j++) image.data[i+j] += n
  }
  ctx.putImageData(image,0,0)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  const mat = new MeshBasicMaterial({map,toneMapped:false})
  // Keep the sunlit panes the same size while covering tall workbench shots.
  map.repeat.set(13/3.2,5/1.6)
  map.offset.set((1-map.repeat.x)/2,-.873/1.6)
  const wall = new Mesh(new PlaneGeometry(13,5),mat)
  wall.position.set(0,1.588,-.493)
  return { wall, dispose() {
    mat.dispose()
    wall.geometry.dispose()
    map.dispose()
  } }
}

function tabletop(b: Build) {
  b.at(tableBoard.pos,undefined,() => {
    const [l,h,d] = tableBoard.size
    b.box([l,h,d],[0,0,0],'maple',.0065,4)
    b.box([l-.006,.003,d-.006],[0,-h/2+.001,0],'oak',.0012,2)
    b.box([l-.013,.002,d-.013],[0,-h/2-.001,0],'walnut',.001,2)
    for (const x of [-1,1]) for (const z of [-1,1]) {
      b.screw([x*(l/2-.027),h/2-.00066,z*(d/2-.03)],.0053)
    }
  })
  b.at(tableBench.pos,undefined,() => {
    const [l,h,d] = tableBench.size
    for (let i=-3; i<=3; i++) b.box([l,h,d/7-.0001],[0,0,d/7*i],'oak',.0018)
  })
  for (const {size,pos} of [...tableLegs,...tableAprons]) b.box(size,pos,'walnut',.004)
  b.box(tableFloor.size,tableFloor.pos,'parquet',0)
}

function aisle(b: Build) {
  const [l,h,d] = roomFloor.size
  // Recess the strip below the skirting. The edge of the usable deck
  // stays visible and at the same position as its recorded colliders.
  const {back:galleryBack,side:gallerySide,step:galleryStep}=roomGallery
  const back=roomFloor.pos[2]-d*.5
  const side=gallerySide-l*.5
  const gap=back-galleryBack
  b.box([l,galleryStep-h,d],[0,-(h+galleryStep)/2,roomFloor.pos[2]],'ebony',0)
  b.box([2*gallerySide,h,gap],[0,-galleryStep-h*.5,back-gap*.5],'parquet',.001)
  for(const s of [-1,1])b.box([side,h,d],[s*(l+side)*.5,-galleryStep-h*.5,roomFloor.pos[2]],'parquet',.001)
}

function oakFloor(b: Build) {
  const rng = random(271)
  const [l,h,d] = roomFloor.size
  const count = Math.round(d/.17)
  b.at(roomFloor.pos,undefined,() => {
    b.box([l,h*.5,d],[0,-h*.25,0],'ebony',0)
    for (let i=0; i<count; i++) {
      let start = -l/2
      while (start<l/2) {
        let end = start+(start===-l/2 ? .44 : 1.52)+rng()*1.23
        if (end>l/2-.36) end=l/2
        b.box([end-start-.0008,h*.6,d/count-.0005],[(start+end)/2,h*.2,d*(i+.5)/count-d/2],'parquet',.0013,1)
        start=end
      }
    }
  })
}

export async function dress(scene: Scene, space: Machine['space'], renderer: WebGPURenderer) {
  scene.background = new Color(space === 'table' ? 0xead8c1 : 0xe7daca)
  const unlight = illuminate(scene,renderer,space)
  const unshade = contactLayer(scene,space === 'room')
  const fixed = new Build()
  const decor = new Build()
  const room = space === 'room'
  const backdrop = room ? null : plaster()
  const outside = room ? garden() : null
  const scenery = new Group()
  scenery.name = 'Workshop scenery'
  scenery.userData.scenery = true
  const shade = windowShade(room)
  const walls: Group[] = []
  let tree: Group | undefined, border: MeshStandardMaterial | undefined
  const wallMaps: MeshBasicMaterial[] = []
  const before = scene.onBeforeRender
  if (outside) {
    oakFloor(fixed)
    wallMaps.push(outside,plasterWall(0))
    gallery(decor,outside,wallMaps[1])
    for (const sign of [-1,1] as const) {
      const side = new Build()
      const surface = plasterWall(sign)
      wallMaps.push(surface)
      // Let the window light through the wall. Mount the tree on the
      // same wall so it casts a shadow only while that side is visible.
      const pot=sign===-1?new Build():undefined
      sides(side,sign,outside,surface,pot)
      const wall=side.finish('Workshop return',false)
      if(pot){
        tree=pot.finish('Window tree')
        wall.add(tree)
      }
      walls.push(wall)
    }
    const surround = new Build()
    aisle(surround)
    const aisleFloor=surround.finish('Aisle',false)
    // The varnish of the working deck ends at the step. Give the
    // unpolished boards in the shade of the walls their own finish.
    for(const mesh of aisleFloor.children)if(mesh instanceof Mesh&&
      mesh.material instanceof MeshStandardMaterial&&mesh.material.name==='parquet'){
      border=mesh.material.clone()
      border.color.multiplyScalar(.57)
      border.roughness=.78
      mesh.material=border
    }
    walls.push(aisleFloor)
  } else {
    tabletop(fixed)
    decor.box([13,5,.06],[0,1.588,-.528],'plaster',0)
    plant(decor,[-.766,-.033,-.316],.46,'linen')
  }
  const floor = fixed.finish('Work surface',false)
  const rear = decor.finish('Furnishings',false)
  walls.push(rear)
  // Hide only the wall between the lens and the action. The side
  // walls, aisle and window shade no longer vanish along with it.
  scene.onBeforeRender = function (...args) {
    before.apply(this,args)
    // WebGPU renders each shadow map with the light as the camera.
    // Keep the walls chosen by the viewing camera during those passes.
    if (scene.overrideMaterial) return
    const {x,z} = args[2].position
    if (room) {
      walls[0].visible = x > -sideCut
      walls[1].visible = x < sideCut
      rear.visible = z >= rearCut
    } else if (backdrop) {
      backdrop.wall.visible = rear.visible = z > -.46
    }
  }
  scenery.add(...walls,shade)
  if (backdrop) scenery.add(backdrop.wall)
  scene.add(floor,scenery)
  return () => {
    scene.onBeforeRender = before
    unshade()
    floor.removeFromParent()
    scenery.removeFromParent()
    disposeGroup(floor)
    walls.forEach(disposeGroup)
    if(tree)disposeGroup(tree)
    border?.dispose()
    backdrop?.dispose()
    for (const paint of wallMaps) {
      paint.map?.dispose()
      paint.dispose()
    }
    shade.material.map?.dispose()
    shade.material.dispose()
    shade.geometry.dispose()
    unlight()
  }
}
