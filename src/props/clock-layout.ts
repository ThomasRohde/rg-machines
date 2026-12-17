import type { BodySpec, Part, Shape, V3 } from '../model.ts'
import { box, disc, face, rig, sides, turn, yaw } from './rig.ts'
import { deadbeat } from './indexing.ts'
import { crosshead,eccentric } from './rotary.ts'
import { overhang } from './teeth.ts'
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
    drums.push(...sectors('pocket-'+i,path,d*.287,0,depth*.987,slot*i+gap,slot-2*gap,10))
  const holder:Shape[]=[
    ...floor,
    // Cantilever the drive bearing over the pin, leaving the drum free below.
    box('shoe',[d*.524,d*.106,d*.524],[-axle,d*.053,-d*1.231]),
    box('mast',[d*.134,h+d*.467,d*.125],[-axle,(h+d*.467)*.5,-d*1.231]),
    box('bridge',[d*.127,d*.098,d*1.36],[-axle,h+d*.462,-d*.61]),
    disc('bearing',d*.193,d*.163,[-axle,h+d*.402,0]),
    ...sectors('rim',path+d*.174,d*.035,h,d*.25,0,tau,44).map(centre),
    disc('pillar',d*.191,h-d*.126,[axle,(h-d*.126)*.5,0]),
    disc('journal',d*.144,d*.041,[axle,h-.121*d,0]),
    disc('foot',d*1.109,d*.112,[axle,d*.056,0]),
    disc('crown',d*1.836,d*.037,[axle,h-.188*d,0]),
    ...sectors('keeper',path+d*.168,d*.032,h+d*.1395,.027*d,.126,tau-.252,50).map(centre),
  ]
  for(const s of sides)holder.push(
    box('guide',[d*.021,d*1.08,d*.247],[feedX+s*.137*d,h+d*.666,0]),
    box('glass',[d*.249,d*1.08,d*.017],[feedX,h+d*.666,s*d*.135]))
  const pin=d*Math.sin(slot*.5)
  const driver=hinge(inputPort(p),[disc('driver',2*pin+.072*d,d*.073,[0,0,0]),
    disc('stem',.151*d,.323*d,[0,.15*d,0],undefined,0),
    ...k.engaged?[disc('pin',.046*d,.138*d,[-pin,d*.104,0],undefined,0)]:[]],undefined,0,[0,1,0])
  const rotor=hinge(outputPort(p),[
    ...drums,disc('arbor',.201*d,.221*d,[0,.214*d,0],undefined,0),disc('star',1.97*d*Math.cos(slot*.5),.059*d,[0,.314*d,0],undefined,49),
  ],undefined,1,[0,1,0])
  return [base(...holder),driver,rotor]
}

export function clockLayout(p:Part):BodySpec[] {
  const d=p.length,h=p.height,r=d*.5,k=p.tune!
  const {base,hinge,slide}=rig(p)
  const input=inputPort(p),output=outputPort(p)
  const wheel=(tag:string,radius=r,y=0)=>disc(tag,2*radius,d*.134,[0,y,0],face)
  // A captive spindle passes through the bearing. The shaft sockets
  // are outside the housing and the tooth band clears the timber.
  const standard=(x=0,z=0,upright=false)=>{
    const extra=upright?overhang:0
    const y=h+(upright?.622:-.025)*d,w=z-(.283+extra)*d
    return [
      box('foot',[d*.519,d*.088,d*.315],[x,d*.044,w]),
      box('pillar',[d*.136,y-.08*d,d*.12],[x,(y+.08*d)*.5,w]),
      disc('hub',d*.187,d*.229,[x,h,w],face),
      disc('spindle',d*.079,d*(.36+extra),[x,h,z-d*(.251+extra*.5)],face),
    ]
  }
  switch(p.kind) {
    case 'clockmotor':{
      const rise=Math.max(d*.035,h-r),foot=Math.min(d*.084,rise*.63)
      const key=sides.flatMap(a=>Array.from({length:24},(_,j)=>{
        const angle=j*tau/24,r=d*.085
        return box('bow',[.045*d,.048*d,.047*d],[r*Math.cos(angle),a*.207*d+r*Math.sin(angle),.169*d],turn(angle))
      }))
      return [base(box('foot',[.49*d,foot,.354*d],[0,foot*.5,-.221*d]),
          box('stanchion',[.142*d,rise+.023*d,.171*d],[0,(rise+.023*d)*.5,-.221*d]),
          disc('case',d,d*.51,[0,h,-d*.22],face)),
        hinge(input,[disc('turnkey',d*.728,d*.036,[0,0,d*.055],face),
          disc('key',d*.097,d*.168,[0,0,d*.149],face),
          box('grip',[.146*d,.29*d,.046*d],[0,0,.169*d]),...key])]
    }
    case 'flywheel':
      return [base(...standard()),hinge(input,[wheel('flywheel')])]
    case 'spur':{
      const {a,b}=gearing(p)
      return [base(...standard(input[0]),...standard(output[0])),
        hinge(input,[wheel('pinion',a*.975)]),
        hinge(output,[wheel('gear',b*.975)],undefined,1)]
    }
    case 'bevel':{
      const {a,b}=gearing(p)
      const z=input[2]-(.283+overhang)*d
      return [base(...standard(0,input[2],true),
          box('arm',[d*.133,d*.102,-z+d*.146],[0,h+d*.639,z*.5]),
          disc('bearing',d*.146,.169*d,[0,h+d*.559,0]),
          disc('column',Math.min(d*.068,b*.247),a+d*.51,[0,h-a*.5+d*.267,0])),
        hinge(input,[wheel('drive',a*.812)]),
        hinge(output,[disc('corner',1.62*b,d*.082,[0,0,0])],undefined,1,[0,1,0])]
    }
    case 'geneva':return carousel(p)
    case 'crank':{
      const {centre:u,left,right,deck}=crosshead(p)
      return [base(...standard(),box('foot',[d*.68,d*.08,d*.37],[u,d*.04,d*.124]),
          box('pedestal',[d*.132,h-d*.29,d*.16],[u,(h-.13*d)*.5,d*.124]),
          box('deck',[right-left,d*.08,d*.171],deck),
          ...sides.map(a=>box('lip',[right-left,d*.043,d*.021],[deck[0],h-.134*d,d*(.124+a*.071)]))),
        hinge(input,[disc('crank',1.112*d,.104*d,[0,0,0],face),
          disc('wrist',.069*d,.279*d,[-r,0,.1915*d],face,0)]),
        slide([u-r,h,d*.124],[1,0,0],[0,d],[box('block',[d*.41,d*.3,d*.112],[0,0,0]),
          disc('pin',.069*d,.157*d,[0,0,d*.1325],face,.036)],1)]
    }
    case 'rack':{
      const x=k.run*.0005
      return [base(...standard(),box('bracket',[d*.189,d*.054,d*.127],[0,h-.8*d,-d*.179]),
          box('rail',[d*.72,d*.058,d*.235],[0,h-.8*d,0])),
        hinge(input,[wheel('pinion',r*.968)]),
        slide([0,h-.663*d,0],[1,0,0],[-x,x],[box('rack',[2*x+d*.83,d*.214,d*.164],[0,0,0]),
          ...sides.map(a=>box('stop',[.055*d,.054*d,.158*d],[a*(x+.3875*d),-.133*d,0]))],1)]
    }
    case 'cam':{
      const {low,stop,y}=eccentric(p,0)
      // A single-sided journal leaves the roller visible. The vertical
      // return slides behind the rim, clear even at maximum eccentricity.
      const support=[
        box('tower',[d*.144,d*.937,d*.101],[0,h+.4685*d,-d*.34]),
        box('bracket',[d*.193,d*.076,d*.103],[0,h+.906*d,-d*.273]),
        ...sides.map(a=>box('slideway',[d*.04,d*.122,d*.129],[a*d*.069,h+.9*d,-d*.18])),
        ...sides.map(a=>box('liner',[d*.098,d*.122,d*.027],[0,h+.9*d,(-.18+a*.051)*d])),
      ]
      return [base(...standard(),...support),
        hinge(input,[wheel('cam',r,y)]),
        slide([0,h+low,0],[0,1,0],[-.005*d,stop-low],[
          disc('roller-tip',d*.148,d*.105,[0,0,0],face,.5),
          disc('wrist',d*.058,d*.192,[0,0,-d*.058],face,.1),
          box('shaft',[d*.09,d*.899,d*.066],[0,d*.3335,-d*.18]),
          box('flange',[.122*d,.03*d,.089*d],[0,-.101*d,-.18*d],undefined,.1),
          box('anvil',[d*.614,d*.103,d*.525],[0,d*.822,0],undefined,2)],1)]
    }
    case 'ratchet':{
      const v=h+(k.engaged?.67:.783)*d
      return [base(box('foot',[.95*d,.088*d,.315*d],[-.25*d,.044*d,-.283*d]),
          ...standard().slice(1),...standard(-r).slice(1).map(s=>{
            const [x,y,z]=s.pos
            if(s.tag==='pillar')return box(s.tag,[s.size[0],s.size[1]+v-h,s.size[2]],[x,y+(v-h)*.5,z])
            return {...s,pos:[x,y+v-h,z] as V3}
          })),
        hinge(input,[wheel('saw')]),
        hinge([-r,v,0],[disc('pivot',d*.171,d*.316,[0,0,d*.057],face,1),
          box('click',[d*.736,d*.078,d*.083],[d*.366,-d*.089,d*.143],turn(-.239),2),
          box('catch',[d*.078,d*.112,d*.16],[d*.736,-d*.222,d*.036],undefined,.55)],[-.001,.11],1)]
    }
    case 'escapement':{
      const rod=k.swing*.001,pivot=h+d*.799,weight=Math.min(.193*d,.344*rod)
      const [foot,,hub,shaft]=standard()
      const {r:radius,pins,pin}=deadbeat(k.teeth)
      return [base(foot,box('pillar',[.136*d,pivot-.105*d,.12*d],[0,(pivot+.055*d)/2,-d*.283]),hub,shaft,
        disc('hub',d*.187,d*.229,[0,pivot,-.283*d],face),
        disc('spindle',d*.085,d*.575,[0,pivot,-.14*d],face)),
        hinge(input,[disc('escape',.96*d,.076*d,[0,0,0],face,26),...pins.map(a=>
          disc('pulse',2*pin*d,.089*d,[radius*d*Math.cos(a),radius*d*Math.sin(a),.0805*d],face,.1))]),
        hinge([0,pivot,d*.313],[
          disc('anchor-hub',.147*d,.236*d,[0,0,-.071*d],face,.5),
          box('rod',[d*.039,rod,d*.031],[0,-rod*.5,0],undefined,2),
          disc('bob',2*weight,Math.min(.142*d,.81*weight),[0,-rod,0],face,19),
          ...deadbeat(k.teeth).pallets.flatMap(({start,inside,side},i)=>{
            const a=start+.157,length=(inside+.0075)*d
            return [
              box('fork',[length,d*.055,.043*d],[Math.cos(a)*length*.5,Math.sin(a)*length*.5,-.123*d],turn(a),.61),
              box(i?'exit':'entry',[d*.221,d*.085,d*.083],[Math.cos(a)*length,Math.sin(a)*length,-.184*d],turn(a-side*Math.PI*.5),.27)
            ]
          }),
        ],[-.29,.29],1)]
    }
  }
  throw Error('Missing clock layout')
}
