import {
  DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType,
  LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace,
} from 'three/webgpu'

export const sunlight = [-1.32,1.16,-.92] as const

/** Texture seeds never touch the user's physics or document. */
export function random(seed: number) {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    return (seed >>> 0) / 4294967296
  }
}

const rand = random(101)
const table = Float32Array.from({ length: 65536 }, () => rand() - 0.5)

function grain(x: number, y: number, nx: number, ny: number) {
  x *= nx
  y *= ny
  let ix = Math.floor(x), iy = Math.floor(y)
  x -= ix
  y -= iy
  x *= x * (3 - x - x)
  y *= y * (3 - y - y)
  const x1 = (ix + 1) & (nx - 1), y1 = ((iy + 1) & (ny - 1)) << 8
  ix &= nx - 1
  iy = (iy & (ny - 1)) << 8
  return (table[ix + iy] * (1 - x) + table[x1 + iy] * x) * (1 - y) +
    (table[ix + y1] * (1 - x) + table[x1 + y1] * x) * y
}

function image(data: Uint8Array, width: number, height: number, srgb: boolean) {
  const t = new DataTexture(data, width, height)
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 4
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  if (srgb) t.colorSpace = SRGBColorSpace
  t.needsUpdate = true
  return t
}

/** Two matching maps. Derive tiny depressions and raised fibres from the actual grain. */
export function timber() {
  const w = 2048, h = 512
  const pixels = new Uint8ClampedArray(w * h * 4)
  const height = new Float32Array(w * h)
  const rng = random(5)
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++, i++) {
      const x = k / w, y = j / h
      const v = y + .048 * grain(x, y, 4, 4) + .009 * grain(x, y, 16, 8)
        + .002 * grain(x, y, 64, 32)
      const quarter = grain(x, v, 4, 16)
      const bands = grain(x, v, 8, 64)
      const pores = grain(x, v, 128, 256)
      const ring = 0.5 + 0.5 * Math.sin(2 * Math.PI * (40 * v + quarter * .94 + .1 * bands))
      const fibres = grain(x, v + .002 * bands, 32, 256)
      const patina = 27 * quarter + 30 * bands + 24 * fibres + 19 * pores
        - 22 * ring ** 6 - 86 * Math.max(0, pores + .55 * fibres - .29) + 18 * (rng() - .5)
      height[i] = patina
      pixels[4*i] = 224 + patina
      pixels[4*i+1] = 220 + patina * 1.18
      pixels[4*i+2] = 213 + patina * 1.28
      pixels[4*i+3] = 255
    }
  }
  const normals = new Uint8ClampedArray(pixels.length)
  for (let i=0; i<height.length; i++) {
    normals[4*i] = 128 + (height[i] - height[(i+1) % height.length]) * 1.15
    normals[4*i+1] = 128 + (height[i] - height[(i+w) % height.length]) * 1.15
    normals[4*i+2] = 254
    normals[4*i+3] = 255
  }
  return {
    map: image(new Uint8Array(pixels.buffer), w, h, true),
    normalMap: image(new Uint8Array(normals.buffer), w, h, false),
  }
}

/** A small procedural texture shared by all slices. The outer crust toasts
 * harder, with fine pits punched through a marbled crumb. */
export function toastGrain(){
  const n=256,rng=random(718),data=new Uint8ClampedArray(n*n*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y/n,j=(y*n+x)*4
    const base=grain(u,v,8,8)+grain(u,v,16,16)*.57
    const pits=grain(u,v,64,64)+grain(u,v,128,128)*.61
    const edge=Math.max(Math.abs(u-.5)*2.2,Math.abs(v-.5)*2)
    const toast=27+49*base+26*pits+rng()*28+Math.max(0,pits-.249)*168+edge**7*61
    data[j]=268-toast*.59
    data[j+1]=267-toast*.88
    data[j+2]=261-toast*1.36
    data[j+3]=255
  }
  return image(new Uint8Array(data.buffer),n,n,true)
}

const pips = [
  [], [4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8],
]

/** Atlas of inset, enamel-filled faces. One material and one draw per moving tile. */
export function dominoMap() {
  const cell = 96, w = cell * 8, h = cell * 16
  const pixels = new Uint8ClampedArray(w * h * 4)
  const normals = new Uint8ClampedArray(pixels.length)
  const rng = random(47)
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++, i += 4) {
      const col = Math.floor(k / cell), row = Math.floor(j / (2 * cell))
      const x = ((k % cell) + .5) / cell - .5
      const y = ((j % cell) + .5) / cell - .5
      let v = 248 + rng() * 6
      let dx = 0, dy = 0
      if (col < 7 && row < 7) {
        const seam = (j % (2 * cell) - cell + .5) / cell
        if (Math.abs(seam) < .016 && Math.abs(x) < .439) {
          v = Math.abs(seam) < .012 ? 42 : 194
          dy = Math.sign(-seam) * .58
        }
        const ix = Math.round(x * 3.9), iy = Math.round(y * 3.9)
        if (Math.abs(ix) <= 1 && Math.abs(iy) <= 1 &&
            pips[seam > 0 ? col : row].includes(ix + 3*iy + 4)) {
          const u = x - ix / 3.9, v0 = y - iy / 3.9
          const d = u*u + v0*v0
          if (d < .0081) {
            v = d < .0068 ? 18 + rng() * 6 : 145
            dx = -u * 10
            dy = -v0 * 10
          }
        }
      }
      pixels[i] = pixels[i+1] = pixels[i+2] = v
      pixels[i+3] = normals[i+3] = 255
      normals[i] = 128 + dx * 127
      normals[i+1] = 128 + dy * 127
      normals[i+2] = 128 + 127 * Math.sqrt(Math.max(0, 1-dx*dx-dy*dy))
    }
  }
  return {
    map: image(new Uint8Array(pixels.buffer), w, h, true),
    normalMap: image(new Uint8Array(normals.buffer), w, h, false),
  }
}

export function latheMarks() {
  const w = 128, h = 512
  const pixels = new Uint8Array(w * h * 4)
  const rng = random(50)
  for (let j = 0, i = 0; j < h; j++) {
    const n = Math.round(160 + rng() * 70)
    for (let k = 0; k < w; k++, i+=4) {
      pixels[i] = pixels[i+1] = pixels[i+2] = n + Math.round(13 * rng())
      pixels[i+3] = 255
    }
  }
  return image(pixels, w, h, false)
}

/**
 * Linear, high dynamic range light cards. The panes in the workshop windows and
 * the dark shelves between them stay legible in polished brass and glass.
 * Three prefilters the shared map for each surface roughness.
 */
export function workshopLight() {
  const w = 1024, h = 512
  const data = new Uint16Array(w * h * 4)
  const half = DataUtils.toHalfFloat
  const wrap = (val: number) => val - Math.floor(val)
  for (let j = 0, i = 0; j < h; j++) {
    const el = (j / h - .5) * Math.PI
    for (let k = 0; k < w; k++, i += 4) {
      const a = k / w * Math.PI * 2
      const y = Math.tan(el)
      const lower = el < -.03
      const shelves = ((Math.floor(a * 4) * 4137 + 4) % 17) / 16
      const lateral = Math.max(0,1.08-1.42*Math.abs(el))
      const warm = lower ? .14 + .41 * -Math.sin(el)
        : .056 + .27 * lateral * shelves + .148 * Math.sin(el)
      let r = warm, g = warm * (lower ? .59 : .83), b = warm * (lower ? .32 : .74)
      // Warm shelves and cooler dark gaps give curved brass a horizon.
      if (lower && y < -0.035) {
        const slat = grain(k/w,j/h,64,16)
        const reflected = .82 + slat*.52 + .26*grain(k/w,j/h,32,128)
        r *= reflected; g *= reflected; b *= reflected
      }
      // Thin dark horizontal shelf lines alternate with reflected wood.
      if ((Math.abs(el) < .22 && wrap((el+.45)*24) < .18) || Math.abs(el)<.032) {
        r *= .23; g *= .21; b *= .19
      }
      for (let n = 0; n < 3; n++) {
        const az = a - [.86, 2.86, 5.38][n]
        if (Math.cos(az) < .80) continue
        const u = Math.tan(az) / [.81, .39, .55][n] + .5
        const v = (y / Math.cos(az) - .025) / [1.22, 1.08, 1.01][n]
        if (u > 0 && u < 1 && v > 0 && v < 1) {
          const panes = wrap(u * 3) < .915 && wrap(v * 4) < .924
          const leaves = grain(u,v,16,16)+.5*grain(u,v,64,32)
          const luminance = panes ? [9.6, 3.04, 2.03][n] * (.17 + v + .26*leaves) : .087
          r = luminance
          g = luminance * (n === 1 ? .86 : 1.06)
          b = luminance * (n === 1 ? .68 : 1.2)
          break
        }
      }
      const skylight = el > .9 && el < 1.47 &&
        Math.abs(Math.cos(a+.46)/y-.34) < .31 && Math.abs(Math.sin(a+.46)/y) < .39
      if (skylight) {
        const grid = Math.abs(Math.cos(a+.46)/y-.34) < .022 || Math.abs(Math.sin(a+.46)/y) < .019
        r = grid ? .04 : 2.4; g = grid ? .026 : 2.2; b = grid ? .02 : 1.93
      }
      data[i] = half(r); data[i+1] = half(g); data[i+2] = half(b); data[i+3] = half(1)
    }
  }
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
  t.mapping = EquirectangularReflectionMapping
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}
