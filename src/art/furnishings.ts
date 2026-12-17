import {
  BufferGeometry, CylinderGeometry, Float32BufferAttribute, PlaneGeometry, Quaternion,
  Vector3, type Material,
} from 'three/webgpu'
import type { Q4, V3 } from '../model'
import { roomFloor, roomGallery } from '../physics/surfaces'
import { Build, front } from './craft'
import { random } from './maps'
import { type Surface } from './materials'

const rotZ = (a: number): Q4 => [0,0,Math.sin(a/2),Math.cos(a/2)]
const turn = (a: number): Q4 => [0,Math.sin(a/2),0,Math.cos(a/2)]

/** A small fiddle-leaf tree, branches and folded leaves cut from a seeded pattern. */
export function plant(b: Build, base: V3, size: number, bowl: Surface = 'warmWhite') {
  const rand = random(8371)
  b.at(base,undefined,() => {
    const profile: [number, number][] = [
      [0,0],[.13,0],[.144,.012],[.147,.036],[.174,.267],[.17,.277],[.164,.28],
      [.145,.28],[.142,.268],[.142,.229],
    ]
    b.turn(profile.map(([r,y])=>[size*r,size*y]),bowl,32)
    b.cylinder(.15*size,.01*size,[0,.246*size,0],'soot',32)
    const up = new Vector3(0,1,0)
    function twig(from: Vector3, to: Vector3, r: number) {
      const along = to.clone().sub(from)
      const rot = new Quaternion().setFromUnitVectors(up,along.clone().normalize())
      const g = new CylinderGeometry(.7*r,r,along.length()+r,6)
      const mid = to.clone().lerp(from,.5)
      b.add(g.applyQuaternion(rot).translate(mid.x,mid.y,mid.z),'walnut')
    }
    function leaf(start: Vector3, a: number, length: number, fall: number) {
      const verts: number[] = [], uv: number[] = [], ix: number[] = []
      const ca=Math.cos(a), sa=Math.sin(a)
      for (let i=0; i<=6; i++) {
        const t=i/6, arch=Math.sin(Math.PI*t)
        const w=Math.pow(arch,.85)*.26
        for (let j=-1; j<=1; j++) {
          const x = t * (1-fall*.55), z=w*j
          verts.push(
            start.x+length*(x*ca-z*sa),
            start.y+length*(arch*.22-fall*t+.068*Math.abs(j)*arch),
            start.z+length*(x*sa+z*ca),
          )
          uv.push(t,(j+1)*.5)
          if (i<6 && j<1) {
            const k = i*3+j+1
            ix.push(k,k+1,k+3,k+1,k+4,k+3)
          }
        }
      }
      const g=new BufferGeometry()
      g.setAttribute('position',new Float32BufferAttribute(verts,3))
      g.setAttribute('uv',new Float32BufferAttribute(uv,2))
      g.setIndex(ix)
      g.computeVertexNormals()
      b.add(g,(['olive','leaf','fern'] as const)[Math.floor(rand()*3)])
    }
    const root = new Vector3(0,.255*size,0)
    const crown = new Vector3(.031*size,.52*size,-.014*size)
    twig(root,crown,.014*size)
    for (let i=0; i<10; i++) {
      const a = i * 2.4, radius = (i<5 ? .22 : .13) * size
      const start = crown.clone().lerp(root,i<5 ? .46 : 0)
      const end = new Vector3(radius*Math.cos(a),(.51+i*.044)*size,radius*Math.sin(a))
      const bend = start.clone().lerp(end,.58).addScaledVector(up,size*.064)
      twig(start,bend,.0064*size)
      twig(bend,end,.0047*size)
      for (let j=0; j<9; j++) {
        const t=j/8
        const base = bend.clone().lerp(end,t)
        leaf(base,a+Math.cos(j*2.35)*1.5,size*(.102+rand()*.077),.02+rand()*.91)
      }
    }
  })
}

/** Models face local +Z, then return around the three walls. */
function panel(b: Build, width: number, height: number, plaster: Material) {
  b.box([width,height,.09],[0,height/2,-.071],'putty',0)
  b.add(new PlaneGeometry(width,height-1).translate(0,(height+1)/2,.002),plaster)
  b.box([width,1,.047],[0,.5,.023],'panel',0)
  b.box([width,.066,.108],[0,1,.052],'oak',.006)
  b.box([width,.053,.077],[0,.947,.036],'forest',.004,1)
  b.box([width,.091,.087],[0,.0455,.039],'forest',.004,1)
  for (let x=-width/2+.065; x<width/2; x+=.24) {
    b.box([.023,.848,.021],[x,.5,.052],'jade',.003,1)
  }
  b.box([width,.115,.115],[0,height-.09,.054],'ebony',.004,1)
}

function drawers(b: Build, x: number, y: number, length: number) {
  b.at([x,y,.4],undefined,() => {
    b.box([length,.68,.55],[0,.43,0],'ebony',.012)
    b.box([length+.058,.065,.63],[0,.794,0],'bureau',.008)
    for (const sign of [-1,1]) {
      b.box([.087,.09,.508],[sign*(length/2-.117),.045,.01],'ebony',.006,1)
    }
    const n = Math.round(length/.5), w = (length-.1)/n
    for (let i=0; i<n; i++) {
      const center = (i - (n-1)*.5)*w
      for (let j=0; j<4; j++) {
        const u = .2 + j*.154
        b.box([w-.012,.144,.04],[center,u,.286],'bureau',.008,1)
        b.box([.101,.049,.004],[center,u,.31],'bronze',.0014,1)
        b.box([.065,.024,.004],[center,u,.313],'linen',0)
        b.box([.094,.019,.016],[center,u-.026,.327],'brass',.005,1)
      }
    }
  })
}

function clock(b: Build, x: number, y: number, radius: number) {
  b.at([x,y,.075],front,() => {
    b.cylinder(radius,.102,[0,0,0],'walnut',80)
    b.cylinder(radius*.978,.021,[0,.056,0],'brass',80)
    b.cylinder(radius*.91,.012,[0,.073,0],'ivory',80)
    for (let i=0; i<60; i++) {
      b.at([0,.081,0],turn(i*Math.PI/30),() => {
        const hour = i%5 === 0
        b.box([hour ? .016 : .006,.005,radius*(hour ? .144 : .052)],[0,0,radius*(hour ? .77 : .81)],'ebony',0)
      })
    }
    for (const [a,l,w] of [[-.83,.48,.025],[1.09,.65,.017]]) {
      b.at([0,.085,0],turn(a),() => {
        b.box([w,.009,l*radius],[0,0,-radius*l*.44],'ink',.002,1)
      })
    }
    b.cylinder(radius*.061,.015,[0,.095,0],'brass',24)
  })
}

function books(b: Build, x: number, y: number, n: number, seed: number) {
  const rand = random(seed)
  const covers: Surface[] = ['forest','faded','ink','linen','jade','ebony','terracotta']
  for (let i=0; i<n; i++) {
    const w=.026+.06*rand(), h=.176+.134*rand(), z=.25+.024*rand()
    b.box([w-.002,h,.194],[x+w/2,y+h/2,z],covers[Math.floor(rand()*covers.length)],.004,1)
    if (w>.048) {
      b.box([w*.71,.045,.01],[x+w/2,y+h-.067,z+.097],'linen',0)
      b.box([w*.92,.005,.01],[x+w/2,y+.023,z+.097],'brass',0)
    }
    x += w
  }
}

function shelving(b: Build, x: number, h: number, span: number) {
  b.box([span,1.27,.047],[x,h+.615,.035],'ebony',.004)
  for (let shelf=0; shelf<4; shelf++) {
    const y = h+.412*shelf
    b.box([span,.046,.362],[x,y,.227],'bureau',.004)
    if (shelf === 3) break
    const base = y + .023
    books(b,x-.47*span,base,Math.round((shelf===1?10:6)*span),742+shelf)
    for (let stack=0; stack<3; stack++) {
      const w = span*(shelf===1 ? .232 : .427)
      const cx = x+.441*span-w*.5+Math.sin(shelf*stack)*w*.06
      b.box([w,.083,.237],[cx,base+.048+stack*.098,.227],
        (['terracotta','sand','forest'] as const)[(shelf+stack)%3],.005,1)
      b.box([w+.007,.018,.25],[cx,base+.089+stack*.098,.227],'walnut',.005,1)
      b.box([.065,.036,.009],[cx,base+.041+stack*.098,.347],'linen',0)
    }
  }
  for (const sign of [-1,1]) {
    b.box([.045,1.29,.35],[x+sign*span*.49,h+.61,.214],'walnut',.003,1)
  }
}

function draftingTools(b: Build, x: number, y: number) {
  b.at([x,y,.16],undefined,() => {
    b.box([.237,.158,.185],[0,.079,0],'oak',.009,2)
    for (let i=0; i<8; i++) {
      b.at([i*.028-.096,.142,0],rotZ(.35-.095*i),() => {
        b.cylinder(.009,.17+.013*(i%3),[0,.084,.026*Math.cos(i)],i%2?'faded':'brass',8)
      })
    }
  })
}

function windowFrame(b: Build, x: number, y: number, w: number, h: number, outside: Material) {
  b.at([x,y,.04],undefined,() => {
    b.add(new PlaneGeometry(w,h),outside)
    for (const sign of [-1,1]) {
      b.box([w+.144,.088,.15],[0,sign*h*.5,.037],'oak',.007,2)
      b.box([.078,h,.15],[w*.5*sign,0,.037],'oak',.007,2)
    }
    for (let i=1;i<4;i++) b.box([.036,h,.057],[w*(i/4-.5),0,.052],'warmWhite',.004,1)
    for (let j=1;j<4;j++) b.box([w,.036,.074],[0,h*(j/4-.5),.05],'warmWhite',.004,1)
    b.box([w+.24,.068,.313],[0,-h/2-.052,.094],'maple',.007,2)
  })
}

// The parquet shown by the editor is all usable, right out to its
// last board. Keep the cabinets and tree in the aisle beyond it.
const {back:galleryBack,side:gallerySide,step:galleryStep}=roomGallery
const end=roomFloor.pos[2]+roomFloor.size[2]*.5
export function gallery(b: Build, outside: Material, plaster: Material) {
  b.at([0,-galleryStep,galleryBack],undefined,() => {
    panel(b,2*gallerySide,4.2,plaster)
    windowFrame(b,-2.64,2.1,2.34,1.97,outside)
    drawers(b,-2.62,0,2.51)
    plant(b,[-3.4,.829,.394],.61,'terracotta')
    draftingTools(b,-1.89,.831)
    clock(b,.016,2.48,.326)
    drawers(b,2.65,0,2.422)
    shelving(b,2.98,1.22,1.59)
    plant(b,[1.78,.829,.423],.785)
    for (const x of [-4.18,-1.13,1.13,4.18]) {
      b.box([.128,4.2,.132],[x,2.1,.053],'walnut',.009)
    }
  })
}

export function sides(b: Build, direction: 1|-1, outside: Material, plaster: Material, tree=b) {
  const pos:V3=[direction*gallerySide,-galleryStep,(galleryBack+end)/2]
  const rot=turn(-direction*Math.PI/2)
  if (direction === -1) tree.at(pos,rot,()=>plant(tree,[-.34,0,.63],1.28))
  b.at(pos,rot,() => {
    panel(b,end-galleryBack,4.2,plaster)
    if (direction === -1) {
      windowFrame(b,.305,2.2,3.54,2.09,outside)
    } else {
      shelving(b,.03,1.2,2.17)
      drawers(b,0,0,2.41)
    }
  })
}
