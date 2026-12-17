import * as T from 'three/webgpu'
import { layer } from './detail.ts'
import { paddle,vanes } from '../props/water-layout.ts'
import { bed } from './wheel-flow.ts'

// A small scalar field around the wheel joins overlapping parcels into
// continuous sheets. Only the exposed surface is drawn. All wheels can
// share this CPU scratch space since a frame is sampled synchronously.
const nx=104,ny=104,nz=38,row=nx,slab=nx*ny,size=slab*nz
const edges=[0,1,2,3,4,5,6,7,0,2,1,3,4,6,5,7,0,4,1,5,2,6,3,7]
// Allow simultaneous opposing feeds. Buffers are allocated lazily,
// stay fixed through a take, and upload only the live vertex ranges.
const capacity=32768,level=.695
// Cells with the same set of occupied corners cross the same edges.
const crossings=Array.from({length:256},(_,mask)=>{
  const list:number[]=[]
  for(let e=0;e<edges.length;e+=2){
    if(((mask>>edges[e])^(mask>>edges[e+1]))&1)list.push(e)
  }
  return list
})
const scratch=()=>({
  density:new Float32Array(size),
  vertex:new Uint16Array(size),
  field:new Float32Array(8),
  first:new Uint16Array(ny*nz),
  last:new Uint16Array(ny*nz),
})
let workspace:ReturnType<typeof scratch>|undefined

function upload(attribute:T.BufferAttribute,n:number){
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0,n)
  attribute.needsUpdate=true
}

export function runoffSurface(group:T.Group,d:number,width:number){
  const {density,vertex,field,first,last}=workspace??=scratch()
  const sx=nx/1.26,sz=nz*d/(width*1.19)
  const radius=.034,rx=radius*sx,rz=Math.min(6,Math.max(2,radius*sz))
  const inverseX=1/(rx*rx),inverseZ=1/(rz*rz)
  const geo=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
  const normals=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
  const indices=new T.BufferAttribute(new Uint16Array(capacity*8),1).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',positions)
  geo.setAttribute('normal',normals)
  geo.setIndex(indices)
  const shell=layer(group,b=>b.add(geo,'cascade'),true)
  shell.children[0].frustumCulled=false
  shell.children[0].userData.remesh=true
  shell.visible=false
  geo.setDrawRange(0,0)
  let points=0,faces=0
  const base=Math.floor(bed*sx+ny*.5)
  let low=ny,high=0,near=nz,far=0
  function reset(){
    density.fill(0)
    first.fill(nx);last.fill(0)
    low=ny;high=0;near=nz;far=0
    points=faces=0
  }

  function water(x:number,y:number,z:number,weight:number,u:number,v:number,w:number){
    // Stretch a falling sheet along its velocity. Thin runnels remain
    // continuous where consecutive samples are farthest apart.
    const stretch=1+Math.min(1.92,Math.max(0,-v-.28)*1.93)
    const ry=rx*stretch
    const skew=(stretch-1)/stretch
    const driftX=u*skew/Math.max(.66,-v)
    const driftZ=w*skew*sz/(sx*Math.max(.66,-v))
    weight/=Math.sqrt(stretch)
    x=x*sx+nx*.5
    y=y*sx+ny*.5
    z=z*sz+nz*.5
    const b=Math.max(base,Math.ceil(y-ry)),t=Math.min(ny-2,Math.floor(y+ry))
    low=Math.min(low,b-1);high=Math.max(high,t)
    for(let j=b;j<=t;j++){
      const dy=1-((j-y)/ry)**2
      const cx=x-driftX*(j-y),cz=z-driftZ*(j-y)
      const l=Math.max(1,Math.ceil(cx-rx)),r=Math.min(nx-2,Math.floor(cx+rx))
      const f=Math.max(1,Math.ceil(cz-rz)),e=Math.min(nz-2,Math.floor(cz+rz))
      near=Math.min(near,f-1);far=Math.max(far,e)
      for(let k=f;k<=e;k++){
        const dz=dy-(k-cz)**2*inverseZ
        if(dz<=0)continue
        const line=k*ny+j
        first[line]=Math.min(first[line],l-1)
        last[line]=Math.max(last[line],r)
        for(let i=l,q=k*slab+j*row+l;i<=r;i++,q++){
          const a=dz-(i-cx)**2*inverseX
          if(a>0)density[q]+=a*a*weight
        }
      }
    }
  }

  // An edge crossing joins its four neighbouring cells. Wind the quad
  // towards the air so the back of a thin sheet isn't blended twice.
  function quad(q:number,a:number,b:number,inside:boolean){
    const i=vertex[q],j=vertex[q-(inside?a:b)],k=vertex[q-a-b],m=vertex[q-(inside?b:a)]
    const list=indices.array
    list[faces++]=i;list[faces++]=j;list[faces++]=k
    list[faces++]=i;list[faces++]=k;list[faces++]=m
  }

  // Particle centres stay on the wet side of the wheel, but the
  // reconstruction kernel is wider than a paddle. Cut the scalar field
  // against the moving stock before extracting a surface. All distances
  // here are in wheel diameters, with a separate axial grid spacing.
  const gap=new Float32Array(nx*ny),hoop=new Uint8Array(nx*ny)
  const half=width*.5/d,step=2*Math.PI/vanes
  const root=paddle.centre-paddle.length*.5,tip=root+paddle.length
  function boundary(angle:number){
    for(let j=low;j<=high;j++)for(let i=0;i<nx;i++){
      const index=j*nx+i,x=(i-nx*.5)/sx,y=(j-ny*.5)/sx
      const r=Math.hypot(x,y)
      let clear=Math.min(r-.111,y-bed)
      hoop[index]=0
      if(r>.09&&r<tip+.05){
        const a=Math.atan2(y,x)-angle,k=Math.round(a/step)
        const u=r*Math.cos(a-step*k),v=Math.abs(r*Math.sin(a-step*k))
        const shaft=Math.max(root-u,u-tip,v-paddle.thickness*.5)
        const shoe=Math.max(paddle.shoulder-u,u-tip,v-.02)
        // A surface-net vertex averages several crossings at a convex
        // corner. Allow for the chord across each end of a thin blade.
        const end=Math.min(Math.abs(root-u),Math.abs(u-tip),Math.abs(u-paddle.shoulder))
        clear=Math.min(clear,Math.min(shaft,shoe)-Math.max(0,.0069-.32*end))
        if(r>.296&&r<.385||k%2===0&&u<.318&&v<.04)hoop[index]=1
      }
      gap[index]=Math.max(0,level+(clear-.0012)*sx*.68)
    }
    for(let k=near;k<=far;k++){
      const z=Math.abs((k-nz*.5)/sz)
      const side=Math.max(0,level+(half-z)*sz*.68-.052)
      for(let j=low;j<=high;j++){
        const s=k*ny+j
        for(let i=first[s];i<=last[s];i++){
          const cell=j*nx+i,q=k*slab+cell
          density[q]=Math.min(density[q],gap[cell],hoop[cell]?side:Infinity)
        }
      }
    }
  }

  function draw(angle:number){
    boundary(angle)
    // Only visit runs that touch the jet on one of the four adjacent
    // grid lines. A thin stream occupies very little of the wheel.
    lines:for(let k=near;k<=far;k++)for(let j=low;j<=high;j++){
      const s=k*ny+j
      const left=Math.min(first[s],first[s+1],first[s+ny],first[s+ny+1])
      const right=Math.max(last[s],last[s+1],last[s+ny],last[s+ny+1])
      for(let i=left,q=k*slab+j*row+i;i<=right;i++,q++){
        const a=density[q],b=density[q+1],c=density[q+row],h=density[q+row+1]
        const f=density[q+slab],l=density[q+slab+1],m=density[q+slab+row],p=density[q+slab+row+1]
        const mask=(a>level?1:0)|(b>level?2:0)|(c>level?4:0)|(h>level?8:0)|
          (f>level?16:0)|(l>level?32:0)|(m>level?64:0)|(p>level?128:0)
        if(!mask||mask===255)continue
        if(points>=capacity || faces+18>indices.count)break lines
        field[0]=a;field[1]=b;field[2]=c;field[3]=h
        field[4]=f;field[5]=l;field[6]=m;field[7]=p
        // Surface nets put one vertex at the mean of the intersections
        // with each cube, giving a rounded edge even on a coarse grid.
        let x=0,y=0,z=0,n=0
        const cut=crossings[mask]
        for(let edge=0;edge<cut.length;edge++){
          const e=cut[edge],a=edges[e],b=edges[e+1]
          const u=(level-field[a])/(field[b]-field[a])
          x+=(a&1)+(e<8?u:0)
          y+=((a>>1)&1)+(e>=8 && e<16?u:0)
          z+=(a>>2)+(e>=16?u:0)
          n++
        }
        const dx=(a+c+f+m-b-h-l-p)*sx,dy=(a+b+f+l-c-h-m-p)*sx,dz=(a+b+c+h-f-l-m-p)*sz
        const scale=1/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1)
        positions.setXYZ(points,d*(i+x/n-nx*.5)/sx,d*(j+y/n-ny*.5)/sx,d*(k+z/n-nz*.5)/sz)
        normals.setXYZ(points,dx*scale,dy*scale,dz*scale)
        vertex[q]=points++
        const inside=!!(mask&1)
        if(inside!==!!(mask&2))quad(q,row,slab,inside)
        if(inside!==!!(mask&4))quad(q,slab,1,inside)
        if(inside!==!!(mask&16))quad(q,1,row,inside)
      }
    }
    shell.visible=!!faces
    geo.setDrawRange(0,faces)
    if(!faces)return
    upload(indices,faces)
    upload(positions,points*3)
    upload(normals,points*3)
  }

  return {shell,reset,water,draw}
}
