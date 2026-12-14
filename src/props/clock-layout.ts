import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { ball, box, disc, face, rig, sides, turn, yaw } from './rig.ts'
import { gearing, inputPort, outputPort, tau } from './gearing.ts'

export function orbit(p:Part) {
  const d=p.length,slot=tau/p.tune!.slots
  const path=d*1.065,wall=.142*d
  const feedX=d*.5+path,depth=.217*d
  return {path,wall,depth,feedX,diameter:d*.214,
    exit:[d*.5+path*Math.cos(slot),p.height-depth*.78,path*Math.sin(slot)] as V3}
}

/** Wedges follow the real openings. An incoming column rests on the blind
 * portion of the floor. A pocket moves a single ball to the open sector. */
function sectors(tag:string,r:number,width:number,y:number,height:number,start:number,arc:number,n:number){
  const step=arc/n,w=2*r*Math.tan(step*.5)
  return Array.from({length:n},(_,i)=>{
    const a=start+step*(i+.5)
    return box(tag,[width,height,w],[r*Math.cos(a),y,r*Math.sin(a)],yaw(-a))
  })
}
function carousel(p:Part){
  const d=p.length,h=p.height,k=p.tune!
  const {base,hinge}=rig(p)
  const {path,wall,depth,feedX}=orbit(p)
  const slot=tau/k.slots,gap=Math.asin(wall/path)
  const axle=d*.5
  const centre=(s:Shape)=>({...s,pos:[s.pos[0]+axle,s.pos[1],s.pos[2]] as V3})
  const floor=sectors('shelf',path,d*.328,h-depth*.639,d*.06,slot+gap,tau-gap*2,48).map(centre)
  const drums:Shape[]=[disc('pan',d*1.851,depth,[0,0,0],undefined,42)]
  for(let i=0;i<k.slots;i++)
    drums.push(...sectors('pocket',path,d*.287,0,depth*.987,slot*i+gap,slot-2*gap,10))
  const holder:Shape[]=[
    ...floor,
    // Cantilever the drive bearing over the pin, leaving the drum free below.
    box('shoe',[d*.524,d*.106,d*.524],[-axle,d*.053,-d*1.231]),
    box('mast',[d*.134,h+d*.467,d*.125],[-axle,(h+d*.467)*.5,-d*1.231]),
    box('bridge',[d*.127,d*.098,d*1.36],[-axle,h+d*.462,-d*.61]),
    disc('bearing',d*.193,d*.163,[-axle,h+d*.402,0]),
    ...sectors('rim',path+d*.174,d*.035,h,d*.25,0,tau,44).map(centre),
    disc('pillar',d*.191,h-d*.126,[axle,(h-d*.126)*.5,0]),
    disc('foot',d*1.109,d*.112,[axle,d*.056,0]),
    disc('crown',d*1.666,d*.035,[axle,h-.153*d,0]),
  ]
  for(const s of sides)holder.push(
    box('guide',[d*.024,d*1.08,d*.21],[feedX+s*.136*d,h+d*.672,0]),
    box('glass',[d*.245,d*1.08,d*.017],[feedX,h+d*.672,s*d*.135]))
  const pin=d*Math.sin(slot*.5)
  const driver=hinge(inputPort(p),[disc('driver',2*pin+.059*d,d*.076,[0,0,0])],undefined,0,[0,1,0])
  const rotor=hinge(outputPort(p),[
    ...drums,disc('star',1.97*d*Math.cos(slot*.5),.059*d,[0,.314*d,0],undefined,49),
  ],undefined,1,[0,1,0])
  return [base(...holder),driver,rotor]
}

export function clockLayout(p:Part):BodySpec[] {
  const d=p.length,h=p.height,r=d*.5,k=p.tune!
  const {base,hinge,slide}=rig(p)
  const input=inputPort(p),output=outputPort(p)
  const wheel=(tag:string,radius=r,y=0)=>disc(tag,2*radius,d*.134,[0,y,0],face)
  const post=(x=0,z=-.26*d,y=h)=>[
    box('foot',[d*.57,d*.088,d*.315],[x,d*.044,z]),
    box('pillar',[d*.136,y,d*.12],[x,y*.5,z]),
    disc('hub',d*.207,d*.269,[x,y,z+d*.08],face),
  ]
  switch(p.kind) {
    case 'clockmotor':
      return [base(...post(),disc('case',d,d*.51,[0,h,-d*.22],face)),
        hinge(input,[wheel('turnkey',r*.881)])]
    case 'flywheel':
      return [base(...post()),hinge(input,[wheel('flywheel')])]
    case 'spur':{
      const {a,b}=gearing(p)
      return [base(...post(input[0]),...post(output[0])),
        hinge(input,[wheel('pinion',a*.975)]),
        hinge(output,[wheel('gear',b*.975)],undefined,1)]
    }
    case 'bevel':{
      const {a,b}=gearing(p)
      return [base(...post(0,input[2]-d*1.231,h),
          box('neck',[d*.116,d*.127,d*1.176],[0,h,input[2]-d*.65]),
          box('arm',[d*.09,d*.13,b+d*.239],[0,h+d*.591,input[2]*.5]),
          box('support',[d*.09,d*.591,d*.091],[0,h+d*.295,input[2]-.147*d]),
          disc('column',d*.111,a*2.15,[0,h+a*.031,0])),
        hinge(input,[wheel('drive',a*.812)]),
        hinge(output,[disc('corner',1.62*b,d*.082,[0,0,0])],undefined,1,[0,1,0])]
    }
    case 'geneva':return carousel(p)
    case 'crank':{
      const u=d*k.rod
      return [base(...post(),box('foot',[d*.83,d*.08,d*.37],[u,d*.04,d*.124]),
          box('pedestal',[d*.132,h-d*.21,d*.174],[u,(h-d*.21)*.5,d*.124]),
          box('rail',[d*1.55,d*.071,d*.346],[u,h-.195*d,d*.124])),
        hinge(input,[wheel('crank',r*1.114)]),
        slide([u-r,h,d*.124],[1,0,0],[0,d],[box('block',[d*.41,d*.3,d*.23],[0,0,0])],1)]
    }
    case 'rack':{
      const x=k.run*.0005
      return [base(...post(),box('bracket',[d*.189,d*.057,d*.276],[0,h-.8*d,-d*.153]),
          box('rail',[d*.72,d*.058,d*.235],[0,h-.8*d,0])),
        hinge(input,[wheel('pinion',r*.968)]),
        slide([0,h-.663*d,0],[1,0,0],[-x,x],[box('rack',[2*x+d*.83,d*.214,d*.164],[0,0,0])],1)]
    }
    case 'cam':{
      const offset=d*k.lift*.005
      const follower=h+r-offset+d*.074
      return [base(...post(),...sides.map(a=>box('collar',[d*.091,d*.127,d*.18],[a*d*.132,h+d*.928,0]))),
        hinge(input,[wheel('cam',r,-offset)]),
        slide([0,follower,0],[0,1,0],[-d*.05,d*.94],[
          ball('roller-tip',d*.143,[0,0,0]),
          box('shaft',[d*.123,d*.79,d*.102],[0,d*.395,0]),
          box('anvil',[d*.614,d*.103,d*.525],[0,d*.822,0])],1)]
    }
    case 'ratchet':{
      const raised=k.engaged?0:d*.113
      return [base(...post(),...post(-r,-.176*d,h+r*1.34+raised)),
        hinge(input,[wheel('saw',r*.944)]),
        hinge([-r,h+r*1.34+raised,0],[box('pawl',[r,d*.059,d*.097],[r*.5,-d*.088,0],turn(-.312))],[-.044,.242],1)]
    }
    case 'escapement':{
      const rod=k.swing*.001
      return [base(...post(),...post(0,-d*.288,h+d*.799)),
        hinge(input,[wheel('escape',r*.91)]),
        hinge([0,h+d*.799,d*.313],[
          box('rod',[d*.039,rod,d*.031],[0,-rod*.5,0],undefined,2),
          ball('bob',d*.401,[0,-rod,0],19),
          box('anchor',[d*.843,d*.057,d*.083],[0,-d*.202,0]),
        ],[-.29,.29],1)]
    }
  }
  throw Error('Missing clock layout')
}
