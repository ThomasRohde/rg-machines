import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three/webgpu'
import { random } from './maps'
import { roomFloor, tableBench } from '../physics/surfaces'

function paper(w:number, h:number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}

function paint(ctx: CanvasRenderingContext2D) {
  const map = new CanvasTexture(ctx.canvas)
  map.colorSpace = SRGBColorSpace
  return new MeshBasicMaterial({map,toneMapped:false})
}

export function plasterWall(side: 0|1|-1) {
  const width = side ? 5.88 : 8.65
  const w = Math.round(width*200), h = 640
  const ctx = paper(w,h)
  const wash = ctx.createLinearGradient(0,0,w,h*.4)
  wash.addColorStop(0,side ? '#81634f' : '#987b63')
  wash.addColorStop(.28,side ? '#c29c77' : '#e1c59c')
  wash.addColorStop(.64,side ? '#bc9d76' : '#cda783')
  wash.addColorStop(1,'#957457')
  ctx.fillStyle=wash
  ctx.fillRect(0,0,w,h)
  ctx.save()
  ctx.translate(w/2,h)
  ctx.scale(200,-200)
  if (side!==-1) {
    ctx.save()
    ctx.filter='blur(18px)'
    ctx.fillStyle='#ffebcc72'
    ctx.transform(1,-.28,-.38,1,side ? -1.6 : -1.62,-.09)
    for (let i=0;i<5;i++) for (let j=0;j<4;j++) ctx.fillRect(i*.81,j*.77,.73,.68)
    ctx.restore()
  }
  ctx.fillStyle='#361a0c8b'
  function shade(x:number,y:number,a:number,b:number) {
    ctx.filter='blur(18px)'
    ctx.fillRect(x-a/2+.073,y-1.11,a,b)
    ctx.filter='blur(6px)'
    ctx.fillRect(x-a/2+.012,y-1.03,a,b)
  }
  if (side===0) {
    for (const x of [-4.18,-1.13,1.13,4.18]) shade(x,1,.135,3.8)
    shade(2.98,1.2,1.59,1.27)
    shade(-2.64,1.08,2.52,2.1)
    ctx.filter='blur(14px)'
    ctx.beginPath()
    ctx.arc(.086,1.407,.332,0,Math.PI*2)
    ctx.fill()
  } else if (side===1) shade(.03,1.21,2.17,1.27)
  else shade(.305,1.1,3.66,2.18)
  ctx.restore()
  const corners=ctx.createLinearGradient(0,0,0,h)
  corners.addColorStop(0,'#2d160cb2')
  corners.addColorStop(.42,'#2d160c00')
  corners.addColorStop(.88,'#2d160c00')
  corners.addColorStop(1,'#482b1480')
  ctx.fillStyle=corners
  ctx.fillRect(0,0,w,h)
  return paint(ctx)
}

/** Impression of morning light through the workshop panes. */
export function garden() {
  const ctx = paper(768,768)
  const sky = ctx.createLinearGradient(0,0,0,768)
  sky.addColorStop(0,'#a8cddf')
  sky.addColorStop(.64,'#fff7da')
  sky.addColorStop(1,'#c7c594')
  ctx.fillStyle = sky
  ctx.fillRect(0,0,768,768)
  const branches = paper(768,768), rng = random(53)
  for (let i=0; i<32; i++) {
    const x = rng()*820-20
    const y = 282+Math.sin(.007*x)*119 + rng()*419
    const size = rng()*103+48
    for (let j=0; j<140; j++) {
      const t=rng()*Math.PI*2, r=rng()*size
      branches.fillStyle = ['#879b5a','#606c33','#659e86','#fffde3','#d6cf6d'][Math.floor(rng()*5)]
      branches.beginPath()
      branches.arc(x+Math.cos(t)*r,y+Math.sin(t)*r,rng()*23+2,0,Math.PI*2)
      branches.fill()
    }
  }
  ctx.globalAlpha = .68
  ctx.filter = 'blur(15px)'
  ctx.drawImage(branches.canvas,0,0)
  ctx.filter = 'blur(3px)'
  ctx.fillStyle='#fffee1'
  for (let i=0; i<280; i++) {
    ctx.globalAlpha = rng()*.55
    ctx.beginPath()
    ctx.arc(rng()*768,rng()*543+225,rng()*19+4,0,Math.PI*2)
    ctx.fill()
  }
  return paint(ctx)
}

/**
 * Soft ambient shading from window frames and corners, limited to a single
 * surface. Moving pieces cast their own correctly positioned dynamic shadows.
 */
export function windowShade(room: boolean) {
  const w = 1536, h = 768
  const ctx = paper(w,h)
  const base = ctx.createLinearGradient(0,0,0,h)
  base.addColorStop(0,'#1a0d07dd')
  base.addColorStop(.073,'#371907a3')
  base.addColorStop(.32,'#31180c76')
  base.addColorStop(.57,'#22140937')
  base.addColorStop(1,'#3721159f')
  ctx.fillStyle = base
  ctx.fillRect(0,0,w,h)
  const light = paper(w,h)
  light.transform(1,-.28,.47,1,-412,186)
  for (let i=0; i<4; i++) for (let j=0; j<4; j++) {
    light.fillRect(i*207,j*164,194,151)
    light.fillRect(629+i*171,518+j*165,158,152)
  }
  ctx.globalCompositeOperation = 'destination-out'
  ctx.filter = 'blur(15px)'
  ctx.globalAlpha = .85
  ctx.drawImage(light.canvas,0,0)
  ctx.filter = 'none'
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  const edges = ctx.createLinearGradient(0,0,w,0)
  edges.addColorStop(0,'#140c05c8')
  edges.addColorStop(.13,'#150c0500')
  edges.addColorStop(.86,'#150c0500')
  edges.addColorStop(1,'#140c05b4')
  ctx.fillStyle = edges
  ctx.fillRect(0,0,w,h)
  ctx.save()
  ctx.fillStyle = '#14090296'
  if (room) {
    ctx.translate(w*.5,h*2.62/6.12)
    ctx.scale(w/8.6,h/6.12)
    ctx.filter = 'blur(15px)'
    ctx.fillRect(-3.945,-2.62,2.74,.81)
    ctx.fillRect(1.38,-2.62,2.68,.78)
    ctx.fillRect(3.54,-1.06,.86,2.68)
    ctx.beginPath()
    ctx.ellipse(-3.59,.66,.42,.3,-.17,0,Math.PI*2)
    ctx.fill()
  } else {
    ctx.translate(w*.5,h*.5)
    ctx.scale(w/2.68,h/1.12)
    ctx.filter='blur(9px)'
    ctx.fillRect(-.645,-.255,1.305,.538)
    ctx.beginPath()
    ctx.ellipse(-.75,-.3,.104,.081,-.17,0,Math.PI*2)
    ctx.fill()
  }
  ctx.restore()
  const mat = paint(ctx)
  mat.transparent = true
  mat.depthWrite = false
  mat.polygonOffset = true
  mat.polygonOffsetFactor = -1
  mat.polygonOffsetUnits = -2
  const {size,pos} = room ? roomFloor : tableBench
  const mesh = new Mesh(new PlaneGeometry(size[0],size[2]),mat)
  mesh.rotation.x = -Math.PI/2
  mesh.position.set(pos[0],pos[1]+size[1]/2+.00002,pos[2])
  mesh.renderOrder = -20
  mesh.raycast = ()=>{}
  return mesh
}
