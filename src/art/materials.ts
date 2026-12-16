import {
  Color, DoubleSide, MeshPhysicalMaterial, MeshPhysicalNodeMaterial, MeshStandardMaterial, Texture, Vector2,
  type Material, type MeshStandardMaterialParameters,
} from 'three/webgpu'
import {
  cameraPosition, equirectUV, modelWorldMatrixInverse, normalWorld, positionLocal, positionWorld,
  refract, texture, vec3, vec4,
} from 'three/tsl'
import { toastGrain, latheMarks, sunlight, timber, workshopLight } from './maps.ts'

// The same surface is shared across every component, both cameras and the shelf.
let owners = 0
const paints = new Map<string, Material>()
let grain: ReturnType<typeof timber> | undefined
let bread: Texture | undefined
let marks: Texture | undefined
let reflection: Texture | undefined

export function retainPalette() {
  owners++
  let live = true
  return () => {
    if (!live) return
    live = false
    if (--owners > 0) return
    for (const m of paints.values()) m.dispose()
    paints.clear()
    grain?.map.dispose()
    grain?.normalMap.dispose()
    bread?.dispose()
    bread=undefined
    marks?.dispose()
    reflection?.dispose()
    grain = marks = reflection = undefined
  }
}

export function environment() {
  return reflection ??= workshopLight()
}

function get(key: string, factory: () => Material) {
  let m = paints.get(key)
  if (!m) {
    m = factory()
    m.name = key
    paints.set(key, m)
  }
  return m
}

const paint = {
  running:0x62cee6,current:0x0d8096,water:0x3da9c9,foam:0xbdf5fa,buoy:0xdb9451,
  saffron:0xffc634,cochineal:0xf4704a,wetGold:0xc7871d,wetRed:0xb73920,scour:0x447251,
  cascade:0xb1e9fa,shallows:0x437e96,
  spunGold:0xe0942e,satin:0xb6b8bf,
  maple: 0xffcfa3, walnut: 0xac714d, oak: 0xe4a772, ebony: 0x482c23,
  green: 0x255343, warmWhite: 0xfff0d7, ivory: 0xffe6bf, brass: 0xffbf55,
  brassRim: 0xffdc87, bronze: 0x9b551f, steel: 0xe6e5df, glass: 0x154898,
  rubber: 0x251e1a, red: 0xb72618, soot: 0x281e17,
  olive: 0x566229, leaf: 0x889634, fern: 0x344e27,
  jade: 0x48716b, putty: 0xe7d7bd, plaster: 0xd5b996, terracotta: 0xa96040,
  faded: 0x844938, linen: 0xdbc699, ink: 0x35424b, stone: 0x897160,
  parquet: 0xb47c56, panel: 0x557772, sand: 0xdcbb8d, forest: 0x2d4840,
  bureau: 0xad7754, birch: 0xffe6c6,
  bunting:0xcd281d,denim:0x155d80,sailcloth:0xfff3d9,
  scarlet:0xdf3626, teal:0x088479, sunflower:0xffae19, cerulean:0x2764ab,
  persimmon:0xff6327, parchment:0xffedc9, lilac:0x975080, wax:0xffe7b9, cord:0xc89968,
  eggshell:0xd08b53, crust:0xb2591e, toastDark:0x743410, crumb:0xffde9b, crumbDark:0xe9a455,
  iceBlue:0xa1dffd, iceAir:0xffffff, icePrint:0x64aec6, frost:0xcde6ef, porcelain:0xfbf0d8, tomato:0xc93927,
  velvet:0x9a1022, champagne:0xf9dcaa, midnight:0x101923, mirror:0xe9f5ff, mirrorGold:0xffda8c,
  cobalt:0x0730b1, aqua:0x27c2f1, milk:0x98efff,
  glow:0xffae35,
  clear:0xc2eedf, tubeGlass:0xc2eedf, ember:0xfb4515, flame:0xffa01b, core:0xfff1a4, smoke:0xb8a997,
} as const
export type Surface = keyof typeof paint

function properties(surface: Surface): MeshStandardMaterialParameters {
  const color = paint[surface]
  switch (surface) {
    case 'maple': case 'walnut': case 'oak': case 'ebony': case 'parquet': case 'bureau': case 'birch':
      return {
        color, roughness: surface === 'maple' ? .34 : .46, ...(grain ??= timber()),
        normalScale: new Vector2(.79,.79),
      }
    case 'cobalt':case 'aqua':case 'milk':return {color,roughness:.19}
    case 'velvet':case 'champagne':return {color,roughness:.827,side:DoubleSide}
    case 'midnight':return {color,roughness:.55}
    case 'mirror':case 'mirrorGold':return {color,roughness:.046,metalness:.987,envMap:environment(),envMapIntensity:1.43}
    case 'running':return {color,roughness:.138,envMap:environment(),envMapIntensity:.91,
      transparent:true,opacity:.8,depthWrite:false,side:DoubleSide,emissive:0x105875}
    case 'water':return {color,roughness:.165,envMap:environment(),envMapIntensity:.46,
      transparent:true,opacity:.61,depthWrite:false,side:DoubleSide}
    case 'current':case 'foam':return {color,roughness:.141,envMap:environment(),envMapIntensity:.46}
    case 'wetRed':case 'wetGold':return {color,roughness:.91,map:(bread??=toastGrain())}
    case 'saffron':case 'cochineal':case 'scour':
    case 'buoy':return {color,roughness:.92,map:(bread??=toastGrain())}
    case 'spunGold':case 'satin':
      return {color,roughness:.375,metalness:.857,roughnessMap:marks??=latheMarks(),
        envMap:environment(),envMapIntensity:.641}
    case 'steel': case 'brass': case 'brassRim': case 'bronze':
      return {
        color, roughnessMap: marks ??= latheMarks(), roughness: surface === 'bronze' ? .4 : .108,
        envMap: environment(), envMapIntensity: .95, metalness: .97,
      }
    case 'olive': case 'leaf': case 'fern': return { color, roughness: .57, side:DoubleSide }
    case 'rubber': case 'soot': return { color, roughness: .76 }
    case 'red': return {color, roughness:.34, ...(grain ??= timber()), normalScale:new Vector2(.27,.27)}
    case 'green': case 'ivory': return { color, roughness: .29 }
    case 'sailcloth':case 'bunting':case 'denim':return {color,roughness:.756,side:DoubleSide}
    case 'teal':case 'scarlet':case 'cerulean':case 'persimmon':case 'sunflower':
      return {color,roughness:.36,side:DoubleSide}
    case 'porcelain':case 'tomato':return {color,roughness:.19,envMap:environment(),envMapIntensity:.35}
    case 'iceAir':return {color,roughness:.08,side:DoubleSide}
    case 'frost':return {color,roughness:.3}
    case 'crumb':case 'crumbDark':case 'toastDark':case 'crust':
      return {color,roughness:.91,map:(bread??=toastGrain()),normalMap:(grain ??= timber()).normalMap,normalScale:new Vector2(.27,.34)}
    case 'wax':return {color,roughness:.67}
    case 'glow':return {color,emissive:color,emissiveIntensity:2,roughness:.48,
      transparent:true,opacity:.169,depthWrite:false,side:DoubleSide}
    case 'clear':return {color,transparent:true,opacity:.093,depthWrite:false,roughness:.083,side:DoubleSide,
      envMap:environment(),envMapIntensity:.74}
    case 'smoke':return {color,transparent:true,opacity:.32,depthWrite:false,roughness:.9}
    case 'flame':return {color,emissive:color,emissiveIntensity:1.75,roughness:.65,
      transparent:true,opacity:.45,side:DoubleSide,depthWrite:false}
    case 'ember':case 'core':
      return {color,emissive:color,emissiveIntensity:surface==='core'?4:1.75,roughness:.65}
    default: return { color, roughness: .54 }
  }
}

export function surface(name: Surface): Material {
  return get(name, () => {
    if(name==='tubeGlass'){
      // An empty tube has four transparent interfaces. Bring out the
      // silhouette at grazing angles without frosting the centre or
      // losing the air gap when the moving column empties.
      const glass=new MeshPhysicalNodeMaterial({...properties('clear'),ior:1.49})
      const ray=positionWorld.sub(cameraPosition).normalize()
      const cosine=normalWorld.dot(ray)
      const bounce=ray.sub(normalWorld.mul(cosine.mul(2)))
      const highlight=texture(environment(),equirectUV(bounce)).rgb
      const rim=cosine.abs().oneMinus().pow(1.7)
      glass.opacityNode=rim.mul(.65).add(.083)
      glass.colorNode=vec3(.474,.746,.805).mul(rim.mul(-.91).add(1))
      glass.emissiveNode=highlight.mul(.48)
      return glass
    }
    if(name==='iceBlue')return new MeshPhysicalMaterial({
      color:0xd3effc,roughness:.036,ior:1.31,transmission:.89,thickness:.023,
      envMap:environment(),envMapIntensity:1.42,
    })
    if(name==='shallows')return new MeshPhysicalMaterial({
      color:paint.shallows,transmission:.67,thickness:.008,
      roughness:.194,ior:1.333,specularIntensity:.64,envMap:environment(),envMapIntensity:1.35,emissive:0x033c4b,
    })
    if(name==='cascade'){
      const liquid=new MeshPhysicalNodeMaterial({
        color:paint.cascade,roughness:.036,ior:1.333,transmission:.991,thickness:.029,
        envMap:environment(),envMapIntensity:3.1,attenuationDistance:.117,attenuationColor:new Color(0x89e2fa),
      })
      // Catch the workshop windows through the far side of the jet.
      const ray=positionWorld.sub(cameraPosition).normalize()
      const inside=refract(ray,normalWorld,1/1.333)
      const exit=inside.mul(inside.dot(normalWorld).mul(2)).sub(normalWorld)
      const sky=texture(environment(),equirectUV(refract(inside,exit,1.333))).rgb
      const cosine=normalWorld.dot(ray)
      const bounce=ray.sub(normalWorld.mul(cosine.mul(2)))
      const reflection=texture(environment(),equirectUV(bounce)).rgb
      const rim=cosine.abs().oneMinus().pow(2)
      liquid.colorNode=vec3(.541,.809,.927).mul(vec3(1).sub(rim.mul(vec3(.914,.78,.62))))
      liquid.emissiveNode=vec3(.001,.018,.032)
        .add(sky.mul(vec3(.164,.206,.238)))
        .add(reflection.mul(rim.mul(.394).add(.084)))
        .add(vec3(.129,.247,.322).mul(rim))
      return liquid
    }
    if (name === 'glass') return new MeshPhysicalMaterial({
      color: 0x3fbaef, roughness: .024, ior: 1.49,
      transmission: .98, thickness: .093, attenuationDistance: .31,
      attenuationColor: new Color(0x5589ed), specularIntensity: 1,
      envMap: environment(), envMapIntensity: 1.55, clearcoat: .44, clearcoatRoughness: .04,
      emissive: 0x041c41, emissiveIntensity: .5,
    })
    return new MeshStandardMaterial(properties(name))
  })
}

/** The glass refracts the actual twisted ribbon in glass.ts. Keep the
 * highlights in world space while the fused bands turn with the ball. */
export function marbleGlass() {
  return get('Marble glass', () => {
    const glass = new MeshPhysicalNodeMaterial({
      color:0x197afa, roughness:.018, ior:1.49, transmission:.993,
      attenuationColor:new Color(0x69beff), specularIntensity:1,
      envMap:environment(), envMapIntensity:1.58, clearcoat:.23, clearcoatRoughness:.041,
    })
    const radius = positionLocal.length()
    // Effective screen-space travel includes travel beyond the exit face.
    glass.thicknessNode = radius.mul(1.05)
    glass.attenuationDistanceNode = radius.mul(8)
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition,1)).xyz
    const incident = positionLocal.sub(eye).normalize()
    const normal = positionLocal.normalize()
    // A sphere has a second refractive interface. Trace the exiting
    // direction to the workshop windows beyond the view of the camera.
    const viewRay = positionWorld.sub(cameraPosition).normalize()
    const inside = refract(viewRay,normalWorld,1/1.49)
    const inward = inside.mul(inside.dot(normalWorld).mul(2)).sub(normalWorld)
    const outside = refract(inside,inward,1.49)
    const sky = texture(environment(),equirectUV(outside)).rgb

    // Sunlight concentrated on the far side of the glass, in world space.
    const facing = normalWorld.dot(vec3(...sunlight).normalize().negate())
    const glow = facing.smoothstep(.72,1)
    const glint = facing.smoothstep(.982,.9997)
    const rim = normal.dot(incident).negate().smoothstep(.03,.38).oneMinus()
    glass.emissiveNode = vec3(.001,.002,.013)
      .add(sky.mul(vec3(.009,.051,.23)))
      .add(vec3(.001,.053,.26).mul(glow))
      .add(vec3(.01,.28,.8).mul(glint))
      .add(vec3(.002,.008,.055).mul(rim))
    // Approximate the focused spot on the sun shadow map. Occluded
    // surfaces stay shaded and the footprint follows the real marble.
    const axis = facing.abs()
    const core = axis.smoothstep(.957,1)
    const aureole = axis.smoothstep(.72,.993)
    glass.castShadowNode = vec4(vec3(.004,.012,.036)
      .add(vec3(.001,.054,.21).mul(aureole))
      .add(vec3(.042,.42,.94).mul(core)),1)
    return glass
  })
}
