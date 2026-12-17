import { unsupportedParts } from '../documents/filmSupport'
import { allocateSolverTrack } from '../documents/recording'
import R from '@dimforge/rapier3d-deterministic-compat'
import { MAX_EVENTS, type BodySpec, type Hit, type Machine, type Part, type Q4, type Shape, type Take, type V3 } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { bodies } from './layout'
import { face,localPoint,rollerEdge,rollingLip } from '../props/rig'
import { skinFor } from '../props/skin'
import { pencilTip,tapeHull } from '../props/pencil-layout'
import { bellSurface } from './chime'
import { cheekHull } from './fittings'
import { channel } from './channel'
import { workshopSurfaces } from './surfaces'
import { added } from '../props/registry'
import { pipe,reedAngle,reedLength,reedPoint,sailSkin } from '../props/draught'
import { bunting,feather,grille,rotor,sockBalance } from '../props/air'
import {onBed,restingRoller} from '../props/stops'
import {canopy,dart,latexHull} from '../props/flight'
import { routedEye } from '../props/cables'
import { millInertia,wetEdge } from '../props/water-layout'
import { corkEdge,distributor,millRim,siphonGlass } from '../props/water-forms'
import { axleSeat,shellInertia } from '../props/wind-layout'
import { cutRack,cutWheel,toothed } from '../props/teeth'
import { flyCasting,linkPose } from '../props/rotary'
import { beak,cutBlank,intermittent,laceWheel,palletEdges,raceway,indexingStar } from '../props/indexing'
import { shaftMass } from '../props/clock-world'
import { rimInertia } from '../props/gearing'
import { cupSections,saucepan } from '../props/crockery'
import { crossing,deckTip,fabric,fittedGrips,fittedTip,studRadius } from '../props/curtain-layout'
import { MirrorBalls } from '../props/curtain-world'
import { bedding,mirrorInertia,mirrorSkin,mirrorStart } from '../props/mirrors'
import { Scenery,drivenSet } from './scenery'
import { TitleBoards,titleBoard,titleMoment } from './titles'
import { Crossings,moments } from './crossings'
import { Cableways } from './cableway'
import { seatCargo } from './contacts'
import { seatLoads } from './mixer'
import { castanet,clack,soundboard } from '../props/music-layout'
import { percussion } from './percussion'
import { arcCount,throat } from '../props/percussion'
import { seatRotors } from './indexer'
import { seatBread } from './bakery'
import { servingSpoon,slice } from '../props/kitchen'
import { eggPoints,ribLip,rimHull } from '../props/breakfast-layout'
import { blockShank,dialBail,hoopSurface,looseCable,returnHeight,swivelRadius,tapeLink,tapeStock } from '../props/wire-layout'
import { seatArmatures,seatMagnets,seatSwitches } from './magnetic'
import { coilEdge,magnetEdge,padStroke } from '../props/power-layout'
import { isPlayingBody,playingSkin } from '../props/resonators'
import { PropWorld,worldEye } from '../props/world'
import { vaneHull,blowerStock,paperHull } from '../props/wish-layout'

const ready = R.init()
const gravity = 9.81
const sampleRate = 60
export const physicsHz = 240
const v = ([x,y,z]: V3) => ({x,y,z})
const q = ([x,y,z,w]: Q4) => ({x,y,z,w})
const fromV = ({x,y,z}: R.Vector): V3 => [x,y,z]
type ColliderRef = {
  part?: Part
  key: string
  body: R.RigidBody
  shape?: Shape
  collider: R.Collider
  mass: number
  top?:number
  previousVelocity?: R.Vector
  motion?: {linear:R.Vector;spin:R.Vector;centre:R.Vector}
  restingOn?: Set<R.Collider>
  follows?: R.RigidBody
}

function shapeDesc(shape: Shape): R.ColliderDesc {
  const [x,y,z] = shape.size
  switch (shape.type) {
    case 'box': return R.ColliderDesc.cuboid(x/2, y/2, z/2)
    case 'sphere': return R.ColliderDesc.ball(x/2)
    case 'cylinder': return R.ColliderDesc.cylinder(y/2,x/2)
  }
}

function shellCollider(d:number,center:number){
  const mesh=bellSurface(d,center)
  return R.ColliderDesc.trimesh(mesh.vertices,mesh.indices,R.TriMeshFlags.FIX_INTERNAL_EDGES)
}

function kitchenShell(p:Part){
  const {vertices,indices}=p.kind==='lid'?saucepan(p):servingSpoon(p)
  return R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
}

function create(
  world: R.World, refs: Map<number,ColliderRef>, p: Part, spec: BodySpec, base?: R.RigidBody, cableways?:Cableways, decks?:Crossings,titles?:TitleBoards,
): R.RigidBody {
  const fixed = spec.motion==='fixed'
  const mass=p.mass*(spec.massShare??1)
  const rolls = !!mechanisms[p.kind].rolls
  // Angular damping approximates rolling resistance and dissipation at the
  // bearings. Only the aerodynamic parts opt into explicit air drag.
  const desc = (fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
    .setTranslation(...spec.pos).setRotation(q(spec.rot))
    .setCcdEnabled(rolls || spec.motion==='hinge' || p.kind==='weight' || added(p.kind) && !fixed)
    .setAngularDamping(spec.damping ?? (rolls ? 0.17 : spec.motion==='hinge' ? 0.45 : 0.04))
  // Resolve the hatch, lifts and ruler with the latch, cable tension and
  // joint friction. The stapler and pen have balanced return springs.
  // Splitting gravity from the balancing impulses over solver iterations
  // would cause an unloaded, balanced part to creep.
  if(!fixed && (p.kind==='lift'||p.kind==='ruler'||
    p.kind==='pad'||p.kind==='stapler'||p.kind==='pen'||p.kind==='spring'||p.kind==='trampoline'||p.kind==='springscale'||p.kind==='measure'))desc.setGravityScale(0)
  // A tiny ball can travel half its diameter in one step and sink into
  // a narrow shoulder before hard CCD engages. Predict that approach.
  if(p.kind==='marble' && p.length<.02)desc.setSoftCcdPrediction(.012)
  if(!fixed&&(p.kind==='spinner'||p.kind==='whisk'))
    desc.setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  if(!fixed&&(p.kind==='cam'||p.kind==='crank'))desc.setAdditionalSolverIterations(6)
  if(!fixed&&p.kind==='solenoid')desc.setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  if(p.kind==='magnet')desc.setSoftCcdPrediction(.018).setAdditionalSolverIterations(6)
  if(!fixed&&p.kind==='waterwheel')desc.setSoftCcdPrediction(.019).setAdditionalSolverIterations(6).setGravityScale(0)
  if(!fixed&&p.kind==='flywheel')desc.setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  if(p.kind==='toast'||p.kind==='toaster'&&!fixed)desc.setSoftCcdPrediction(.014).setAdditionalSolverIterations(5)
  if(p.kind==='glider'||p.kind==='parachute'||p.kind==='balloon'||p.kind==='pingpong')
    desc.setSoftCcdPrediction(.014).setAdditionalSolverIterations(6)
  if((p.kind==='castanets'||p.kind==='kalimba')&&!fixed)desc.setGravityScale(0).setAdditionalSolverIterations(4).setSoftCcdPrediction(.01)
  if(p.kind==='musicbox'&&!fixed){
    desc.setGravityScale(0)
    if(spec.guide)desc.setSoftCcdPrediction(.017).setAdditionalSolverIterations(6)
  }
  if(p.kind==='pad'&&!fixed){
    // A light key can be rated for nearly 200 times its own mass.
    // Spread that load over at least two iterations per mass ratio at
    // 240 Hz. Keep the same convergence time at other solver rates.
    const ratio=p.tune!.press*.001/p.mass
    desc.setSoftCcdPrediction(.015).setAdditionalSolverIterations(Math.ceil(6+2*ratio*world.timestep*physicsHz))
  }
  if(!fixed&&(crossing(p)||titleBoard(p))){
    // Hinge-reduced dynamics. Carry inertia about the spindle, so
    // supporting a light deck under a heavy load doesn't require
    // a pair of opposed impulses at the offset centre of mass.
    const axis=titleBoard(p)?titleMoment(p):0
    const inertia=axis?{x:axis,y:axis,z:axis}:moments(p,true)
    desc.setAdditionalMassProperties(mass,v([0,0,0]),inertia,q([0,0,0,1]))
      .enabledTranslations(false,false,false).setGravityScale(0).setAdditionalSolverIterations(6).setSoftCcdPrediction(.012)
  }
  if(!fixed&&p.kind==='disco'){
    const i=mirrorInertia(p)
    desc.setAdditionalMassProperties(mass,v([0,0,0]),v([i,i,i]),q([0,0,0,1]))
      .enabledTranslations(false,false,false)
      .setAngularDamping(0).setAngvel(v([0,mirrorStart(p),0])).setCanSleep(false)
      .setGravityScale(0).setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  }
  // The thrust bearing carries the platter and its payload. The
  // governor models the brake explicitly, including on reverse wind.
  if(!fixed&&p.kind==='stage')desc.setAngularDamping(0).setGravityScale(0)
    .enabledTranslations(false,false,false)
    .setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  if(spec.guide&&p.kind==='curtains')desc.enabledRotations(false,false,false)
    .setGravityScale(0).setSoftCcdPrediction(.012).setAdditionalSolverIterations(6)
  if(spec.guide&&(p.kind==='trolley'||p.kind==='lift'))desc.setSoftCcdPrediction(.028).setAdditionalSolverIterations(6)
  if(p.kind==='snare'&&!fixed)desc.setGravityScale(0).setAdditionalSolverIterations(3)
  if(p.kind==='tambourine')desc.setAdditionalSolverIterations(3).setSoftCcdPrediction(.011)
  if(p.kind==='maraca')desc.setAdditionalSolverIterations(5).setSoftCcdPrediction(.017)
  const playing=isPlayingBody(p,fixed)
  if(playing&&!fixed)desc.setSoftCcdPrediction(.018).setAdditionalSolverIterations(6)
  const body = world.createRigidBody(desc)
  const motion = fixed ? undefined : {linear:v([0,0,0]),spin:v([0,0,0]),centre:v(spec.pos)}
  if(p.kind==='ramp' && p.profile!=='straight') {
    const mesh = world.createCollider(channel(p).setFriction(p.friction).setRestitution(p.bounce), body)
    refs.set(mesh.handle, {body, key:spec.key, part:p, collider:mesh, mass:Infinity})
  }
  if((p.kind==='trampoline'||p.kind==='springscale')&&fixed){
    const {vertices,indices}=hoopSurface(p)
    const ring=R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES)
    if(p.kind==='springscale'){
      ring.setTranslation(0,dialBail(p).y,0).setRotation(q(face)).setContactSkin(.00004)
    }
    const mesh=world.createCollider(ring.setFriction(p.friction).setRestitution(p.bounce),body)
    refs.set(mesh.handle,{body,key:spec.key,part:p,collider:mesh,mass:Infinity})
  }
  if(spec.shapes.some(s=>s.tag==='skin')) {
    const {vertices,indices}=skinFor(p)
    const sheet=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
    const mesh=world.createCollider(sheet.setFriction(p.friction).setRestitution(p.bounce),body)
    refs.set(mesh.handle,{body,key:spec.key,part:p,collider:mesh,mass:Infinity})
  }
  const shares=(added(p.kind)||p.kind==='weight') && !fixed ? spec.shapes.reduce((n,s)=>n+(s.fraction??1),0) : 0
  const teeth=toothed(p)&&!fixed
  const plane=p.kind==='glider'?dart(p):null
  const loaf=p.kind==='toast'?slice(p):null
  const cup=p.kind==='mug'?cupSections(p).map(({vertices,share})=>({
    shape:R.ColliderDesc.convexHull(vertices)!,share,
  })):null
  function mount(shape:R.ColliderDesc,s:Shape,fraction:number){
    if(!fixed){
      shape.setMass(crossing(p)||titleBoard(p)||p.kind==='disco'?0:mass*fraction).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(rolls || p.kind==='disco' ? 0 : mass*gravity*1.35)
    }
    // Expand the steel blank by the bevel radius. Keep the analytic
    // cuboid vs sphere solver when a steel marble clings to a pole.
    if(p.kind==='magnet')shape.setContactSkin(magnetEdge)
    // Match the solver allowance. An object placed exactly on the
    // sensitive latch must not gain a tick of free fall first.
    if(p.kind==='trapdoor'&&s.tag==='leaf')shape.setContactSkin(.00004)
    // At 240 Hz these axles bear 82% of the cart on top of their
    // own weight. Allow for the measured contact spring settlement
    // before resolving larger transient deflections at a landing.
    if(p.kind==='sailcart'&&s.tag==='tyre')shape.setContactSkin(.00042)
    if(p.kind==='sailcart'&&s.tag==='sail'){
      // Count the cloth once, including the furled portion. Treat the
      // light textile as a distributed sheet even at zero deployed area.
      const m=mass*fraction/12,[x,y,z]=s.size
      shape.setMassProperties(mass*fraction,v(s.pos),v([m*(y*y+z*z),m*(x*x+z*z),m*(x*x+y*y)]),q([0,0,0,1]))
    }
    if(p.kind==='roller'){
      // The rounded contact edge doesn't reduce the inertia to that
      // of the smaller inner cylinder. Keep the solid drum's mass.
      const I=mass*p.length**2/8,K=I*.5+mass*p.width**2/12
      shape.setMassProperties(mass,v([0,0,0]),v([K,I,K]),q([0,0,0,1]))
    }
    if(p.kind==='fan'&&s.tag==='blades'){
      const I=mass*p.length**2/8
      shape.setMassProperties(mass,v([0,0,0]),v([I,I*.503,I*.503]),q([0,0,0,1]))
    }
    if(p.kind==='windsock'&&s.tag==='mouth'){
      const {x,axis,cross}=sockBalance(p)
      shape.setMassProperties(mass,v([x,0,0]),v([axis,cross,cross]),q([0,0,0,1]))
    }
    if(p.kind==='parachute'&&s.tag==='canopy'){
      // Inertia belongs to the annulus of fabric, independently of
      // triangulation and the width of the rolled edges.
      const I=mass*fraction*p.length**2*(1+p.tune!.vent*.01)/8
      shape.setMassProperties(mass*fraction,v(s.pos),v([I*.54,I,I*.54]),q([0,0,0,1]))
    }
    if(p.kind==='balloon'&&s.tag==='latex')shape.setContactSkin(p.length*.00065)
    if(s.tag==='celluloid')
      shape.setMassProperties(p.mass,v([0,0,0]),v(shellInertia(p)),q([0,0,0,1]))
    if(p.kind==='flywheel' && s.tag==='flywheel'){
      const [across,axial]=rimInertia(p)
      shape.setMassProperties(p.mass,v([0,0,0]),v([across,across,axial]),q([0,0,0,1]))
    }
    if(!fixed&&p.kind==='waterwheel'){
      // The cylinder's local Y is the axle. Use the same balanced inertia
      // as the water and brake, independent of the number of rivets.
      if(s.tag==='hub'){
        const I=millInertia(p),K=.5*I+mass*p.width**2/12
        shape.setMassProperties(mass,v([0,0,0]),v([K,I,K]),q([0,0,0,1]))
      }else shape.setMass(0)
    }
    if(!fixed&&(teeth||p.kind==='clockmotor')){
      // Keep the calibrated shaft inertia independent of the resolution
      // of the milled surfaces. Extra hardware carries no additional mass.
      if(s===spec.shapes[0]){
        const i=spec.key.endsWith(':0')?0:1
        const I=shaftMass(p,spec,i)
        const cross=I*.5+mass*p.length**2*.0015
        const [x,y,z]=s.size
        const moment:V3=spec.guide?[mass*(y*y+z*z)/12,mass*(x*x+z*z)/12,mass*(x*x+y*y)/12]:
          p.kind==='clockmotor'||spec.hinge?.axis[1]?[cross,I,cross]:[cross,cross,I]
        shape.setMassProperties(mass,v([0,0,0]),v(moment),q([0,0,0,1]))
      }else shape.setMass(0)
    }
    if(p.kind==='castanets'&&!fixed&&s.tag==='shell'){
      const {lever,mounted}=clack(p),m=mass*fraction
      const j=m*p.width**2*.059
      shape.setMassProperties(m,v(mounted(lever,0)),v([j,j*2,j]),q([0,0,0,1]))
    }
    if(p.kind==='tambourine'){
      // Distribute the load around both rails. Each collider's mass
      // is in its own local frame, not at the first sector's offset.
      shape.setMass(s.tag==='bentwood'?mass/(2*arcCount):0)
    }
    if(playing&&!fixed){
      // The thin sheet and bent stock carry their mass away from the
      // axle. Calibrate about the COM independently of tessellation.
      const I=mass*p.length**2,plate=p.kind==='cymbal',gong=p.kind==='gong'
      const centre:V3=[0,-p.length*(plate?.035:gong?.643:.61),0]
      const radial=I*(plate?.0625:gong?.066:.08)
      const inertia:V3=plate?[radial,I*.125,radial]:[2*radial,radial,radial]
      shape.setMassProperties(mass,v(centre),v(inertia),q([0,0,0,1]))
    }
    const collider=world.createCollider(shape,body)
    refs.set(collider.handle,{
      body,key:spec.key,part:p,shape:s,collider,mass:fixed?Infinity:mass,
      motion,previousVelocity:rolls?motion!.linear:undefined,
    })
  }
  for(const s of spec.shapes) {
    if(p.kind==='springscale'&&s.tag==='bail')continue
    if(p.kind==='disco'&&s.tag==='mirror'){
      const {vertices,indices}=mirrorSkin(p)
      const glass=R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(glass.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.000035),s,0)
      mount(R.ColliderDesc.ball(bedding(p)).setFriction(p.friction).setRestitution(p.bounce),s,0)
      continue
    }
    if(p.kind==='curtains'&&s.tag==='velvet'){
      const {vertices,indices}=fabric(p,spec.key.endsWith(':0')?-1:1,0)
      const cloth=R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED)
      mount(cloth.setFriction(p.friction).setRestitution(.015),s,0)
      continue
    }
    if(p.kind==='waterwheel'&&s.tag==='rim'){
      const {vertices,indices}=millRim(p,Math.sign(s.pos[2]))
      const hoop=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(hoop.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.000065),s,0)
      continue
    }
    if(p.kind==='siphon'){
      if(s.tag==='pipe'||s.tag==='crest')continue
      if(s.tag==='inlet'){
        const {vertices,indices}=siphonGlass(p)
        const pipe=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
        mount(pipe.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.000056),s,0)
        continue
      }
    }
    if(p.kind==='stopcock'){
      if(s.tag==='tap')continue
      if(s.tag==='shell'){
        const {vertices,indices}=distributor(p)
        const bowl=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
        mount(bowl.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.000066),s,0)
        continue
      }
    }
    if(p.kind==='castanets'&&s.tag==='shell'||p.kind==='kalimba'&&s.tag==='soundbox'){
      const {vertices,indices}=p.kind==='kalimba'?soundboard(p):castanet(p,!fixed)
      const cup=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(cup.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.000065),s,fixed?0:s.fraction!/shares)
      continue
    }
    if(playing){
      const {vertices,indices}=playingSkin(p)!
      const metal=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(metal.setFriction(p.friction).setRestitution(p.bounce).setContactSkin(.0001),{...s,tag:'resonator'},1)
      break
    }
    if(p.kind==='windsock'&&s.tag==='sleeve'||p.kind==='whistle'&&s.tag==='reed')continue
    if(p.kind==='parachute'&&s.tag==='canopy'||p.kind==='sailcart'&&s.tag==='sail'||p.kind==='whistle'&&s.tag==='pipe'||p.kind==='fan'&&(s.tag==='cage'||s.tag==='blades')||
       p.kind==='windsock'&&s.tag==='mouth'||p.kind==='vane'&&(s.tag==='arrow'||s.tag==='tail')){
      // The broad placement envelopes include air. A marble can pass
      // between the wires, hit a paddle, or enter either end of the sock.
      const {vertices,indices}=p.kind==='parachute'?canopy(p):p.kind==='sailcart'?sailSkin(p):p.kind==='whistle'?pipe(p):
        s.tag==='cage'?grille(p):s.tag==='blades'?rotor(p):
        s.tag==='mouth'?bunting(p):feather(p,s.tag==='arrow')
      const skin=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(skin.setFriction(p.friction).setRestitution(p.bounce),s,fixed?0:(s.fraction??1)/shares)
      continue
    }
    // The bell's shell includes the thin rolled edge. The two envelopes
    // are still useful independently for placement and camera framing.
    if(p.kind==='bell' && s.tag==='rim')continue
    if(p.kind==='geneva'&&(s.tag==='star'||s.tag==='shelf'||s.tag==='keeper'||s.tag==='rim'||s.tag?.startsWith('pocket-'))){
      // The short boxes describe selectable extents. Surfaces which
      // actually guide the ball have no steps between adjacent facets.
      if(spec.shapes.find(t=>t.tag===s.tag)!==s)continue
      const {vertices,indices}=s.tag==='star'?indexingStar(p):raceway(p,s.tag!)!
      const part=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      if(!fixed)part.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
      const portion=spec.shapes.filter(t=>t.tag===s.tag).reduce((a,t)=>a+(t.fraction??1),0)
      mount(part.setFriction(p.friction).setRestitution(p.bounce),s,fixed?0:portion/shares)
      continue
    }
    if(s.tag==='saw'||s.tag==='escape'||p.kind==='ratchet'&&s.tag==='catch'||
       p.kind==='escapement'&&(s.tag==='exit'||s.tag==='entry')){
      const {vertices,indices}=s.tag==='catch'?cutBlank(beak,-.042,.118,p.length,'steel'):
        s.tag==='entry'||s.tag==='exit'?cutBlank(palletEdges(p)[s.tag==='entry'?0:1],-.225,-.139,p.length,'steel'):
        laceWheel(p)
      const part=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      part.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
      mount(part.setFriction(p.friction).setRestitution(p.bounce),s,(s.fraction??1)/shares)
      continue
    }
    if(s.tag==='flywheel'){
      const {vertices,indices}=flyCasting(p)
      const wheel=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      mount(wheel.setFriction(p.friction).setRestitution(p.bounce),s,1)
      continue
    }
    if(teeth&&s===spec.shapes[0]){
      const {vertices,indices}=spec.guide?cutRack(p):cutWheel(p,spec.key.endsWith(':0'))
      const cut=R.ColliderDesc.trimesh(new Float32Array(vertices),new Uint32Array(indices),R.TriMeshFlags.FIX_INTERNAL_EDGES)
      cut.setFriction(p.friction).setRestitution(p.bounce).setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
      mount(cut,s,1)
      continue
    }
    const lid=p.kind==='lid',ladle=p.kind==='ladle'&&!fixed,foot=p.kind==='mug'&&s.tag==='foot'
    if(foot||(lid||ladle)&&s!==spec.shapes[0]&&s.tag!=='eye')continue
    const shell=lid||ladle&&s.tag==='well'
    if(cup&&s.tag==='cup'){
      for(const {shape,share} of cup){
        shape.setTranslation(...s.pos).setRotation(q(s.rot!)).setFriction(p.friction).setRestitution(p.bounce)
        mount(shape,s,share/shares)
      }
      continue
    }
    if(p.kind==='blower' && (s.tag==='paper'||s.tag==='tongue'))continue
    if(s.tag==='flex'||s.tag==='skin') continue
    if(p.kind==='ramp' && p.profile!=='straight' && (s.tag==='bed' || s.tag==='rail')) continue
    // Round the foot to settle the weight on a narrow bell button. A sharp
    // cylinder chatters on the button and can register false strikes.
    const lip=p.kind==='roller'?rollerEdge(p.length,p.width):
      p.kind==='duck'&&s.tag==='tow'?s.size[1]*.495:
      p.kind==='coil'&&(s.tag==='core'||s.tag==='spool')?coilEdge:
      p.kind==='cork'?corkEdge(p):p.kind==='weight' && s.tag==='weight' ? Math.min(s.size[1]*.27,s.size[0]*.032)
      : s.tag==='roller' && (p.kind==='spool'||p.kind==='coin'||p.kind==='rollingpin') ? rollingLip(s.size[0],s.size[1]) : 0
    const edge=p.kind==='magnet'?magnetEdge:p.kind==='measure'&&s.tag==='stop'?tapeStock(p).lip:
      p.kind==='tambourine'&&s.tag==='bentwood'?Math.min(s.size[1]*.15,p.length*.007):
      p.kind==='spinner'&&(s.tag==='slat'||s.tag==='fin')?ribLip(p):wetEdge(p,s.tag)
    const shape = (loaf ? R.ColliderDesc.convexHull(loaf.cut(s.tag==='crust'))!
      : shell ? kitchenShell(p)
      : p.kind==='magnet' ? R.ColliderDesc.cuboid(s.size[0]/2-edge,s.size[1]/2-edge,s.size[2]/2-edge)
      : edge ? R.ColliderDesc.roundCuboid(s.size[0]/2-edge,s.size[1]/2-edge,s.size[2]/2-edge,edge)
      : p.kind==='lever' && s.tag==='cheek' ? R.ColliderDesc.convexHull(cheekHull(p,s))!
      : p.kind==='bell' && s.tag==='dome' ? shellCollider(p.length,s.pos[1])
      : p.kind==='pencil' && s.tag==='tip' ? R.ColliderDesc.convexHull(pencilTip(p))!
      : s.tag==='vane-high' || s.tag==='vane-low' ? R.ColliderDesc.convexHull(vaneHull(p,s.tag==='vane-high'?1:-1))!
      : s.tag==='tape' ? R.ColliderDesc.convexHull(tapeHull(p))!
      : p.kind==='maraca'&&s.tag==='neck'? R.ColliderDesc.convexHull(throat(p))!
      : s.tag==='ovoid' ? R.ColliderDesc.convexHull(eggPoints(p))!
      : plane ? R.ColliderDesc.convexHull(s.tag==='fold'?plane.keel:plane.wings[s.tag==='wing-left'?0:1])!
      : p.kind==='balloon'&&s.tag==='latex'? R.ColliderDesc.convexHull(latexHull(p))!
      : s.tag==='roller-tip' ? R.ColliderDesc.roundCylinder(s.size[1]*.5-.004*p.length,s.size[0]*.5-.004*p.length,.004*p.length)
      : p.kind==='whisk'&&s.tag==='hoop'? R.ColliderDesc.capsule(s.size[1]*.5,s.size[0]*.5)
      : p.kind==='spinner'&&(s.tag==='upper'||s.tag==='lower')? R.ColliderDesc.convexHull(rimHull(p,s.tag==='upper'))!
      : s.tag==='ice' ? R.ColliderDesc.roundCuboid(s.size[0]*.39,s.size[1]*.39,s.size[2]*.39,s.size[0]*.11)
      : lip ? R.ColliderDesc.roundCylinder(s.size[1]*.5-lip,s.size[0]*.5-lip,lip) : shapeDesc(s))
      .setTranslation(...(shell||loaf||plane?[0,0,0] as V3:s.pos)).setFriction(p.friction).setRestitution(p.bounce)
    if((p.kind==='cam'||p.kind==='crank'||p.kind==='musicbox'||intermittent(p))&&!fixed)
      shape.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
    if(s.tag==='ice')shape.setFrictionCombineRule(R.CoefficientCombineRule.Min)
    if(s.rot) shape.setRotation(q(s.rot))
    // The thin pendulum rod is 5% of the moving mass, the bob carries the rest.
    const fraction=shell ? (lid?1:1-1/shares) : shares ? (s.fraction??1)/shares : s.tag==='rod' ? .05 : s.tag==='bob' ? .95 : 1
    mount(shape,s,fraction)
  }
  if(spec.hinge && base) {
    // Both anchors use body-local axes. Keep the original +Z hinge exact.
    const [x,y,z]=spec.hinge.anchor, c=Math.cos(p.yaw), s=Math.sin(p.yaw)
    const dx=x-p.pos[0], dz=z-p.pos[2]
    const axis1 = v([c*dx-s*dz,y-p.pos[1],s*dx+c*dz])
    const [u,a,w]=spec.hinge.axis
    const axis=added(p.kind) ? v([c*u-s*w,a,s*u+c*w]) : v([0,0,1])
    const joint = world.createImpulseJoint(
      R.JointData.revolute(axis1,v([0,0,0]),axis), base,body,true,
    ) as R.RevoluteImpulseJoint
    joint.setContactsEnabled(false)
    // The castanets use an inelastic rim stop in each percussion substep.
    // A speculative second stop here can brake them before the clap.
    if(spec.hinge.limits&&p.kind!=='castanets'&&p.kind!=='sign') joint.setLimits(...spec.hinge.limits)
    if(crossing(p))decks!.mount(p,joint)
    if(titleBoard(p))titles!.mount(p,body,joint)
  }
  if(spec.guide && base) {
    const {anchor,axis,limits}=spec.guide
    const joint=world.createImpulseJoint(R.JointData.prismatic(v(anchor),v([0,0,0]),v(axis)),base,body,true) as R.PrismaticImpulseJoint
    joint.setContactsEnabled(false)
    joint.setLimits(...limits)
    if(p.kind==='trolley')cableways!.brake(p,joint)
    if(p.kind==='pad'){
      // Solve the counterbalanced return spring with the contacts.
      // An explicit impulse launched light plates off stiff springs.
      const k=p.tune!.press*.001*gravity/padStroke
      joint.configureMotorModel(R.MotorModel.ForceBased)
      joint.configureMotorPosition(0,k,1.6*Math.sqrt(k*(p.mass+p.tune!.press*.001)))
    }
  }
  return body
}

/** A tape swivel or a cord ferrule needs its own
 * clearance when an upturned load lands on the bench or against the tab.
 * These are additional contacts on the existing bodies, never new tracks. */
function cableEnds(world:R.World,refs:Map<number,ColliderRef>,p:Part,props:PropWorld){
  const routed=routedEye(p,props.machine.parts)
  if(!p.ends||!routed&&!tapeLink(p,props.byId))return
  for(const end of p.ends){
    if(!end)continue
    const host=props.byId.get(end.part)
    if(!host||end.body!=='0')continue
    const tow=host.kind==='magnet'&&routed?.owner.kind==='clapper'
    if(!tow&&host.kind!=='weight'&&host.kind!=='measure')continue
    if(routed&&!tow&&(host.kind!=='weight'||Math.abs(end.local[1]-host.height*.5)>1e-6))continue
    const body=props.moving(host)
    body.setAdditionalSolverIterations(6)
    body.setSoftCcdPrediction(.021)
    const [x,y,z]=end.local
    const cap=Math.min(p.width*1.82,p.length*.208)
    const seat=routed?R.ColliderDesc.capsule(cap*.304,p.width*.728).setTranslation(x,y+cap*.36,z):
      R.ColliderDesc.ball(swivelRadius(p)).setTranslation(x,y,z)
    const collider=world.createCollider(seat.setFriction(.35).setDensity(0),body)
    refs.set(collider.handle,{...refs.get(body.collider(0).handle)!,collider,shape:undefined})
  }
}

/** Float against a beam, or a load riding on the cork. Resolve the
 * residual contact spring at the same tolerance as the bench contacts.
 * A beam stays on its axle. A loose weight follows its seat. */
function seatFloats(world:R.World,refs:Map<number,ColliderRef>){
  const all=[...refs.values()]
  const floats=all.filter(ref=>ref.part?.kind==='cork')
  if(!floats.length)return
  const loads=all.filter(({part,shape})=>part?.kind==='lever'&&shape?.tag==='plank'||
    part?.kind==='weight'||part?.kind==='magnet')
  if(!loads.length)return
  return ()=>{
    world.propagateModifiedBodyPositionsToColliders()
    for(const cork of floats)for(const other of loads){
      const [a,b]=other.part!.kind==='lever'?[other,cork]:[cork,other]
      const skin=b.part?.kind==='magnet'?magnetEdge:0
      const contact=a.collider.contactCollider(b.collider,skin)
      if(!contact||contact.distance>=skin+(b===cork?-.000065:-.000018))continue
      const {x,y,z}=contact.normal1,d=skin+(b===cork?-.000026:.000044)-contact.distance
      const p=b.body.translation()
      b.body.setTranslation({x:p.x+d*x,y:p.y+d*y,z:p.z+d*z},false)
      world.propagateModifiedBodyPositionsToColliders()
    }
  }
}

/** The deck loads the four small tyre contacts through two axles.
 * Remove the remaining settlement against a fixed running surface as
 * one translation, so the hubs stay on the axle and the wheels still
 * turn freely. Take the support normal at the actual point of contact,
 * including the rounded transition over the end of the board. */
function seatLandings(world:R.World,refs:Map<number,ColliderRef>,props?:PropWorld){
  const carts=props?.active.filter(p=>p.kind==='sailcart')
  const flyers=props?.active.filter(p=>['glider','parachute','pingpong','balloon'].includes(p.kind))
  if(!props||!carts||!flyers||!(carts.length+flyers.length))return
  const all=[...refs.values()]
  const sets=carts.map(p=>({
    p,bodies:[props.moving(p),props.moving(p,1),props.moving(p,2)],
    contacts:all.filter(r=>r.part===p&&r.shape?.tag==='tyre'),
  }))
  const stock=all.filter(ref=>!ref.part||ref.part.kind==='support'||ref.part.kind==='ramp')
  // A fast rotating tip can still enter the surface after continuous
  // collision detection. Include all three convex sections of the dart.
  const loads=flyers.map(p=>({
    bodies:[props.moving(p)],
    contacts:all.filter(r=>r.part===p&&(p.kind!=='parachute'||r.shape?.tag==='parcel')),
  }))
  const planes=flyers.filter(p=>p.kind==='glider').map(p=>{
    const {wings,keel}=dart(p)
    const points=[...wings,keel].flatMap(a=>Array.from({length:a.length/3},(_,i)=>
      [a[3*i],a[3*i+1],a[3*i+2]]))
    return onBed(props,p,points,null,.000029)
  })
  const bars=all.filter(r=>r.shape?.tag==='tonebar')
  const groups=[...sets.map(o=>({...o,surfaces:stock})),
    ...loads.map(o=>({...o,surfaces:stock.concat(bars)}))]
  return ()=>{
    // A hard landing on one wheel can leave a residual translation
    // across the bearing. Project to the free twist about the pin.
    for(const {p,bodies} of sets)for(const i of [1,2]){
      const axle=bodies[i],seat=worldEye(bodies[0],axleSeat(p,i===1?-1:1))
      const q=bodies[0].rotation(),r=axle.rotation(),at=axle.translation()
      const a=q.w*r.z-q.x*r.y+q.y*r.x-q.z*r.w,b=q.x*r.x+q.y*r.y+q.z*r.z+q.w*r.w
      const u=q.w*r.x-q.x*r.w-q.y*r.z+q.z*r.y,v=q.w*r.y+q.x*r.z-q.y*r.w-q.z*r.x
      if(Math.hypot(u,v)*p.width+Math.hypot(at.x-seat.x,at.y-seat.y,at.z-seat.z)<=.000024)continue
      const n=Math.hypot(a,b)||1
      axle.setTranslation(seat,false)
      axle.setRotation({x:(q.x*b+q.y*a)/n,y:(q.y*b-q.x*a)/n,z:(q.z*b+q.w*a)/n,w:(q.w*b-q.z*a)/n},false)
    }
    world.propagateModifiedBodyPositionsToColliders()
    for(const {contacts,bodies,surfaces} of groups){
      const offset={x:0,y:0,z:0}
      for(const point of contacts)for(const surface of surfaces){
        const hit=surface.collider.contactCollider(point.collider,0)
        if(!hit||hit.normal1.y<.35)continue
        const {x,y,z}=hit.normal1
        const depth=-.000029-hit.distance-x*offset.x-y*offset.y-z*offset.z
        if(depth<=0)continue
        offset.x+=depth*x
        offset.y+=depth*y
        offset.z+=depth*z
      }
      if(offset.y>0)for(const body of bodies){
        const {x,y,z}=body.translation()
        body.setTranslation({x:x+offset.x,y:y+offset.y,z:z+offset.z},false)
      }
    }
    for(const seat of planes)seat()
  }
}

/** Contact on the clamped free reed. Each chord spans one sixth of
 * the tongue. There is no extra recorded track for the driven bend. */
function reedBlade(world:R.World,refs:Map<number,ColliderRef>,p:Part,props:PropWorld){
  const steps=6,l=reedLength(p)/steps
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  const members=Array.from({length:steps},(_,i)=>{
    const at=localPoint(p,reedPoint(p,0,(i+.5)/steps))
    const body=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(...at).setRotation({x:0,y:s,z:0,w:c}))
    const collider=world.createCollider(R.ColliderDesc.cuboid(l*.5,p.width*.0065,p.width*.1815)
      .setFriction(p.friction).setRestitution(p.bounce).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),body)
    refs.set(collider.handle,{body,collider,key:p.id+':base',part:p,mass:Infinity})
    return body
  })
  return (time:number)=>{
    const start=props.fired.get(p.id)
    if(start===undefined)return
    const k=reedAngle(p,time-start)
    for(const [i,body] of members.entries()){
      const u=(i+.5)/steps,a=Math.sin(k*u/2),b=Math.cos(k*u/2)
      body.setNextKinematicTranslation(v(localPoint(p,reedPoint(p,k,u))))
      body.setNextKinematicRotation({x:s*a,y:s*b,z:c*a,w:c*b})
    }
  }
}

/** The case supports the ribbon vertically, but a marble on it must
 * feel the full sliding speed of the tape. Follow the end, cropping the
 * trailing edge at the outlet. This contact adds no recorded body. */
function tapeBlade(world:R.World,refs:Map<number,ColliderRef>,p:Part,body:R.RigidBody,base:R.RigidBody) {
  const {slot,thick,blade,depth,outlet}=tapeStock(p)
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const length=p.length+p.height*.006
  const support=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(...localPoint(p,[outlet+length,slot,0])).setRotation(base.rotation()))
  const desc=R.ColliderDesc.cuboid(length*.5,thick*.5,blade*.5)
    .setTranslation(-length*.5,0,0).setDensity(0)
    .setFriction(p.friction).setRestitution(p.bounce)
    .setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
  const collider=world.createCollider(desc,support)
  refs.set(collider.handle,{body:support,collider,key:p.id+':base',part:p,mass:Infinity})
  body.setSoftCcdPrediction(.012)
  return ()=>{
    const a=body.translation(),speed=body.linvel()
    const tip=(a.x-p.pos[0])*c-(a.z-p.pos[2])*s-depth*.5
    const next=Math.max(outlet,Math.min(outlet+length,tip+(speed.x*c-speed.z*s)*world.timestep))
    const half=Math.max(.00001,(tip-outlet)*.5)
    collider.setHalfExtents({x:half,y:thick*.5,z:blade*.5})
    collider.setTranslationWrtParent({x:-half,y:0,z:0})
    support.setTranslation(v(localPoint(p,[tip,slot,0])),false)
    support.setNextKinematicTranslation(v(localPoint(p,[next,slot,0])))
  }
}

/** The link spans two moving pins. Supply the speed at each end for
 * contact without adding a derived track to recordings. */
function crankLink(world:R.World,refs:Map<number,ColliderRef>,p:Part,props:PropWorld){
  const d=p.length,L=p.tune!.rod*d,c=Math.cos(p.yaw/2),s=Math.sin(p.yaw/2)
  const link=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased())
  const half=L/2
  for(const desc of [R.ColliderDesc.cuboid(half,.041*d,.029*d),...[-half,half].map(x=>
    R.ColliderDesc.cylinder(.029*d,.083*d).setRotation({x:Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2}).setTranslation(x,0,0))]){
    desc.setFriction(p.friction).setRestitution(p.bounce).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
    const collider=world.createCollider(desc,link)
    refs.set(collider.handle,{body:link,collider,key:p.id+':0',part:p,mass:Infinity})
  }
  const seat=(a:number,next:boolean)=>{
    const {x,y,end,angle}=linkPose(p,a),u=Math.sin(angle/2),w=Math.cos(angle/2)
    const pos=v(localPoint(p,[(x+end)/2,p.height+y/2,d*.306]))
    const rot={x:s*u,y:s*w,z:c*u,w:c*w}
    if(next){
      link.setNextKinematicTranslation(pos)
      link.setNextKinematicRotation(rot)
    }else{
      link.setTranslation(pos,false)
      link.setRotation(rot,false)
    }
  }
  seat(0,false)
  return ()=>{
    const {angle,rate}=props.axle(p)
    seat(angle,false)
    seat(angle+rate*world.timestep,true)
  }
}

/** The roll and flat tongue are driven by the recorded toot. Keeping
 * the two kinematic contacts out of the pose list preserves old files. */
function unrollPaper(world:R.World,refs:Map<number,ColliderRef>,p:Part,spec:BodySpec) {
  const section=(tag:string)=>{
    const shape=spec.shapes.find(s=>s.tag===tag)!
    // A long tongue can reach a tile several millimetres away in one step.
    const body=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
      .setSoftCcdPrediction(p.length*4.06*world.timestep)
      .setTranslation(...localPoint(p,shape.pos)).setRotation(q(spec.rot)))
    const stock=(tag==='paper'?R.ColliderDesc.convexHull(paperHull(blowerStock(p,0)))!:shapeDesc(shape))
      .setFriction(p.friction).setRestitution(p.bounce)
    const collider=world.createCollider(stock,body)
    refs.set(collider.handle,{body,collider,key:spec.key,part:p,shape,mass:Infinity})
    return {body,collider}
  }
  const roll=section('paper'),paper=section('tongue')
  let previous=blowerStock(p,0).flat
  return (age:number)=>{
    const sheet=blowerStock(p,age)
    const {start,flat,radius,width,thickness}=sheet
    if(flat===previous)return
    roll.collider.setShape(new R.ConvexPolyhedron(paperHull(sheet)))
    roll.body.setNextKinematicTranslation(v(localPoint(p,[start+flat,p.height+radius,0])))
    paper.collider.setHalfExtents({x:flat*.5,y:thickness*.5,z:width*.5})
    paper.body.setNextKinematicTranslation(v(localPoint(p,[start+flat*.5,p.height,0])))
    previous=flat
  }
}

/** The moving sheave is slaved to eye B, including when its load
 * swings out of plane. It does not need a new recorded body track. */
function movingBlock(world:R.World,refs:Map<number,ColliderRef>,p:Part,props:PropWorld){
  const end=p.ends![1]
  const follows=end?props.bodies.get(end.part+':'+end.body):undefined
  const arm=returnHeight(p)+blockShank(p,end?props.byId.get(end.part):undefined)
  const at=()=>{
    if(!end)return v(localPoint(p,looseCable(p,1)))
    const {at,velocity}=props.attach(end)
    return {x:at.x+velocity.x*world.timestep,y:at.y+velocity.y*world.timestep,z:at.z+velocity.z*world.timestep}
  }
  const pos=at(),spec=props.starts.get(p.id+':base')!
  const body=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(pos.x,pos.y+arm,pos.z).setRotation(q(spec.rot)))
  for(const s of spec.shapes.filter(s=>s.tag==='rim'||s.tag==='groove')){
    const shape={...s,pos:[0,0,s.pos[2]] as V3}
    const collider=world.createCollider(shapeDesc(shape).setTranslation(...shape.pos)
      .setRotation(q(s.rot!)).setFriction(p.friction).setRestitution(p.bounce)
      .setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS),body)
    refs.set(collider.handle,{body,collider,key:spec.key,part:p,shape,mass:Infinity,follows})
  }
  return ()=>{
    const eye=at()
    eye.y+=arm
    body.setNextKinematicTranslation(eye)
  }
}

function resonator(ref:ColliderRef) {
  const voice=ref.part && mechanisms[ref.part.kind].voice
  if (voice==='bell' && ref.shape?.tag!=='foot') return voice
  if (voice==='chime' && ref.shape?.tag==='tonebar') return voice
}

function rolling(ref:ColliderRef) { return ref.part && mechanisms[ref.part.kind].rolls }

// A stack can load the bell with more than a single body's weight while
// remaining completely still. A strike also needs an incoming contact point.
// For a swinging arm its tip velocity includes angular motion around the COM.
function approach(body:ColliderRef,point:V3,normal:R.Vector) {
  const before=body.motion
  if(!before)return 0
  const {linear:v,spin:w,centre:c}=before
  const rx=point[0]-c.x, ry=point[1]-c.y, rz=point[2]-c.z
  const vx=v.x+w.y*rz-w.z*ry
  const vy=v.y+w.z*rx-w.x*rz
  const vz=v.z+w.x*ry-w.y*rx
  return normal.x*vx+normal.y*vy+normal.z*vz
}

function strikesInstrument(instrument:ColliderRef, other:ColliderRef, point:V3, normal:R.Vector) {
  if (other.restingOn?.has(instrument.collider)) return false
  const origin=instrument.collider.translation()
  const {x,y,z}=normal
  const outward=Math.sign(x*(point[0]-origin.x)+y*(point[1]-origin.y)+z*(point[2]-origin.z))
  return -approach(other,point,normal)*outward > .045
}

function measureStrike(world: R.World, a: ColliderRef, b: ColliderRef, forceEstimate: number, dt: number) {
  let point: V3 | undefined
  let sum = 0
  world.contactPair(a.collider,b.collider, m => {
    for(let i=0; i<m.numContacts(); i++) sum += m.contactImpulse(i)
    if(m.numSolverContacts()) {
      const first=m.solverContactPoint(0)
      if(first) point=fromV(first)
    }
  })
  // A CCD rebound can clear the solver manifold before this tick ends.
  // For a strike, recover the contact on the actual bell or bar collider.
  // A striker's centre can be several centimetres outside the instrument.
  if(!point) {
    const mirror=a.shape?.tag==='mirror'?a:b.shape?.tag==='mirror'?b:undefined
    if(mirror){
      const other=mirror===a?b:a
      const hit=mirror.collider.projectPoint(other.body.translation(),false)
      if(hit)point=fromV(hit.point)
    }
    const instrument=resonator(a)||a.shape?.tag==='resonator'?a:resonator(b)||b.shape?.tag==='resonator'?b:undefined
    if(instrument) {
      const other=instrument===a?b:a
      const contact=instrument.collider.contactCollider(other.collider,1)
      if(contact) point=fromV(contact.point1)
    }
  }
  // CCD steps can be shorter than dt. Prefer the actual normal impulse.
  // When the ball rebounds within the same tick, the final manifold may
  // be empty. Bound the estimate against momentum change minus gravity.
  const ball = a.previousVelocity ? a : b.previousVelocity ? b : undefined
  if(ball?.previousVelocity && (a.mass===Infinity || b.mass===Infinity)) {
    const before = ball.previousVelocity, after = ball.body.linvel()
    const dx = after.x-before.x, dy = after.y-before.y+gravity*dt, dz = after.z-before.z
    const delta = Math.hypot(dx,dy,dz)
    if(delta>0 && !point) {
      const {x,y,z} = ball.body.translation(), scale=ball.part!.length/(2*delta)
      point=[x-dx*scale,y-dy*scale,z-dz*scale]
    }
    forceEstimate = Math.min(forceEstimate,ball.mass*delta)
  }
  return {
    impulse: sum || forceEstimate,
    pos: point ?? fromV((a.mass < b.mass ? a : b).collider.translation()),
  }
}

function contacts(
  world: R.World, queue: R.EventQueue, refs: Map<number,ColliderRef>, hits: Hit[],
  last: Map<string,number>, t: number, dt: number, balanced:Map<R.RigidBody,BodySpec>, props?: PropWorld, mirrors?:MirrorBalls,
) {
  queue.drainContactForceEvents(e => {
    const first=refs.get(e.collider1())!, second=refs.get(e.collider2())!
    // Reserve the empty ID in the second slot for the floor.
    const a = first.part ? first : second, b = first.part ? second : first
    const impulse=e.totalForceMagnitude()*dt
    if(mirrors&&impulse>0){
      if(a.part?.kind==='disco')mirrors.loaded.add(a.body)
      if(b.part?.kind==='disco')mirrors.loaded.add(b.body)
    }
    if(balanced.size&&impulse>0){
      if(a.part&&a.part.kind!=='support')balanced.delete(b.body)
      if(b.part&&b.part.kind!=='support')balanced.delete(a.body)
    }
    const mass=Math.min(a.mass,b.mass)
    const wheel = rolling(a) ? a : rolling(b) ? b : null
    const instrument = resonator(a) ? a : resonator(b) ? b : null
    const deck=a.part&&crossing(a.part)?a:b.part&&crossing(b.part)?b:undefined
    const data = (type:Hit['type'], pos:V3, strength:number) => {
      const hit:Hit={type,t,a:a.part?.id||'',b:b.part?.id||'',pos,impulse:strength}
      hits.push(hit)
      if(type==='roll')return
      // Only the playing mesh carries this tag. A stand can have the
      // same part ID, so the public hit alone cannot identify a strike.
      if(a.shape?.tag==='skin-drum'||a.shape?.tag==='resonator')props?.orchestra.impact(a.part!,b.part,hit,hits)
      if(b.shape?.tag==='skin-drum'||b.shape?.tag==='resonator')props?.orchestra.impact(b.part!,a.part,hit,hits)
    }
    if(wheel && impulse > 0 && (a.mass===Infinity || b.mass===Infinity || deck)) {
      if(wheel.part!.kind==='spool'||wheel.part!.kind==='coin'||wheel.part!.kind==='rollingpin') {
        // Rolling resistance is proportional to the normal load. Bound it
        // by angular momentum so friction cannot reverse a resting spool.
        const r=wheel.part!.length/2,omega=wheel.body.angvel()
        const rate=Math.hypot(omega.x,omega.y,omega.z)
        const drag=Math.min((wheel.part!.kind==='coin'?.006:.029)*impulse*r/Math.max(1e-8,rate),wheel.mass*r*r*.18)
        if(rate>1e-6) wheel.body.applyTorqueImpulse({x:-omega.x*drag,y:-omega.y*drag,z:-omega.z*drag},false)
      }
      const key = 'roll/'+wheel.key
      if(t-(last.get(key) ?? -1)>0.07) {
        const velocity=wheel.body.linvel()
        const spin=wheel.body.angvel()
        const rimSpeed=wheel.part!.length/2*Math.hypot(spin.x,spin.z)
        const speed=Math.min(rimSpeed,Math.hypot(velocity.x,velocity.z))
        if(speed>0.04) {
          last.set(key,t)
          data('roll',fromV(wheel.body.translation()),speed*wheel.mass)
        }
      }
    }
    // A resting weight supplies mg dt, but a resolved impact has a substantially larger impulse.
    // A cart axle carries half the chassis when it is simply standing
    // on the bench. Its own mass alone gave two false strikes on release.
    const load=a.part?.kind==='sailcart'&&a.shape?.tag==='tyre'&&!b.part?a.part.mass/2:mass
    const threshold=load*Math.max(0.055,gravity*dt*1.7)
    if(impulse < threshold) return
    const type = instrument && resonator(instrument) || 'impact'
    // Merge a train of solver impulses from sustained contact into one strike.
    const key = type+'/'+(a.key < b.key ? a.key+'/'+b.key : b.key+'/'+a.key)
    const previous = last.get(key) ?? -1
    if(instrument) {
      const other = instrument===a?b:a
      if(other.restingOn?.has(instrument.collider)) return
      if(t-previous>=.065) {
        const strike=measureStrike(world,a,b,impulse,dt)
        if(strike.impulse<threshold || !strikesInstrument(instrument,other,strike.pos,e.maxForceDirection())) return
        data(type,strike.pos,strike.impulse)
      }
      last.set(key,t)
      return
    }
    last.set(key,t)
    if(t-previous>=0.065) {
      const strike=measureStrike(world,a,b,impulse,dt)
      if(deck&&deck.motion){
        // A heavy load on a light hatch can carry many times the
        // strike threshold at rest. Require relative approach.
        const n=e.maxForceDirection()
        if(Math.abs(approach(a,strike.pos,n)-approach(b,strike.pos,n))<.045)return
      }
      if(strike.impulse>=threshold)data(type,strike.pos,strike.impulse)
    }
  })
}

/** Subdivide only near a hanging eye. A marble small enough to fit
 * can touch both sides of the short bore within one normal tick. */
function approachEye(parts:Part[],refs:Map<number,ColliderRef>,dt:number){
  const eyes=parts.filter(p=>p.kind==='springscale')
  if(!eyes.length)return
  const balls=[...refs.values()].filter(r=>r.part?.kind==='marble')
  const near=eyes.flatMap(p=>{
    const {inner,outer,y}=dialBail(p)
    const [x,h,z]=p.pos
    return balls.filter(b=>b.part!.length<=inner*2).map(({body})=>()=>{
      const u=body.translation(),v=body.linvel()
      const reach=outer+inner+dt*(Math.hypot(v.x,v.y,v.z)+gravity*dt)
      return Math.hypot(u.x-x,u.y-h-y,u.z-z)<=reach
    })
  })
  if(near.length)return ()=>near.some(inside=>inside())?Math.ceil(960*dt):1
}

/** Additional forces use the same fixed step as contacts, never a camera clock. */
export async function simulate(machine: Machine, hz = physicsHz, keepSolverTrack = true): Promise<Take> {
  await ready
  const started=performance.now()
  const fps=sampleRate, dt=1/hz
  if(!Number.isSafeInteger(hz/fps) || hz < fps || hz>960) throw new RangeError('Choose a multiple of 60 Hz up to 960 Hz.')
  const frames=Math.round(machine.duration*fps)
  const world = new R.World(v([0,-gravity,0]))
  const queue=new R.EventQueue(true)
  try {
    world.timestep=dt
    // Keep SI coordinates. Scale solver tolerances to 40 mm components,
    // allowing 0.04 mm penetration, with 0.8 mm predictive contact skin.
    world.integrationParameters.lengthUnit=0.04
    world.integrationParameters.normalizedAllowedLinearError=0.001
    world.numSolverIterations=6
    world.maxCcdSubsteps=2
    const refs = new Map<number,ColliderRef>()
    const floor=world.createRigidBody(R.RigidBodyDesc.fixed())
    for (const {size:[x,y,z],pos} of workshopSurfaces(machine.space)) {
      const slab=world.createCollider(
        R.ColliderDesc.cuboid(x/2,y/2,z/2).setTranslation(...pos).setFriction(0.55),floor,
      )
      refs.set(slab.handle,{key:'', body:floor, collider:slab, mass:Infinity,top:pos[1]+y*.5})
    }
    const keys: string[]=[], moving: R.RigidBody[]=[]
    const mechanism=machine.parts.some(p=>added(p.kind)) ? new PropWorld(machine,dt) : undefined
    const scenery=mechanism?.active.some(drivenSet)?new Scenery(mechanism,world):undefined
    const decks=mechanism?.active.some(crossing)?new Crossings(mechanism):undefined
    const titles=mechanism?.active.some(titleBoard)?new TitleBoards(mechanism):undefined
    const cableways=mechanism?.active.some(p=>p.kind==='lift'||p.kind==='trolley')?new Cableways(mechanism):undefined
    const followers:Array<(t:number)=>void>=[]
    const balanced=new Map<R.RigidBody,BodySpec>()
    for(const p of machine.parts) {
      let base: R.RigidBody | undefined
      for(const spec of bodies(p)) {
        const body = create(world,refs,p,spec,base,cableways,decks,titles)
        if(p.kind==='basket'){
          body.setAdditionalSolverIterations(6)
          body.setSoftCcdPrediction(.024)
        }
        mechanism?.add(spec,body)
        if(spec.hinge&&p.kind==='clapper')for(const eye of fittedGrips(p,machine.parts)){
          const bolt=R.ColliderDesc.ball(studRadius).setTranslation(...eye).setDensity(0)
          const collider=world.createCollider(bolt.setFriction(.35),body)
          refs.set(collider.handle,{...refs.get(body.collider(0).handle)!,collider,shape:undefined})
        }
        if(spec.hinge&&(crossing(p)||p.kind==='stage')&&fittedTip(p,machine.parts)){
          const [x,y,z]=deckTip(p)
          const line=p.kind==='stage'?machine.parts.find(q=>routedEye(q,machine.parts)?.owner===p):undefined
          const rise=line?Math.min(line.width*.32,line.length*.036):0
          const tip=line?R.ColliderDesc.capsule(rise,Math.max(studRadius,line.width*.737))
            .setTranslation(x,y+rise,z):R.ColliderDesc.ball(studRadius).setTranslation(x,y,z)
          tip.setDensity(0)
          const collider=world.createCollider(tip.setFriction(.35),body)
          refs.set(collider.handle,{...refs.get(body.collider(0).handle)!,collider,shape:undefined})
        }
        if(p.kind==='roller'&&restingRoller(machine,p))balanced.set(body,spec)
        if(p.kind==='measure'&&spec.motion==='slide')followers.push(tapeBlade(world,refs,p,body,base!))
        if(p.kind==='blower'){
          const unroll=unrollPaper(world,refs,p,spec)
          followers.push(t=>{
            const start=mechanism!.fired.get(p.id)
            if(start!==undefined)unroll(t-start)
          })
        }
        if(spec.motion==='fixed') base=body
        else {
          if(spec.frame) base=body
          keys.push(spec.key)
          moving.push(body)
        }
      }
    }
    for(const p of machine.parts){
      if(p.kind==='whistle')followers.push(reedBlade(world,refs,p,mechanism!))
      if(p.kind==='crank')followers.push(crankLink(world,refs,p,mechanism!))
      if(p.kind==='tackle')followers.push(movingBlock(world,refs,p,mechanism!))
      if(p.kind==='cord')cableEnds(world,refs,p,mechanism!)
    }
    // Internal contacts on a geared pair, pinned crank or roller on its
    // cam and the music box comb have exact constraints. Other parts can
    // still press the button, strike the rotor or land on a tooth.
    const hooks:R.PhysicsHooks|undefined=machine.parts.some(p=>p.kind==='measure'||p.kind==='crank'||p.kind==='cam'||p.kind==='musicbox'||p.kind==='tackle'||toothed(p)||intermittent(p))?{
      filterContactPair:(a,b)=>{
        const x=refs.get(a),y=refs.get(b)
        // A kinematic sheave follows its own load. An impulse between
        // them would feed the load's motion back into itself. Keep
        // contacts with the other end, the fixed head and loose cargo.
        if(x&&y&&(x.part===y.part||x.follows===y.body||y.follows===x.body))return null
        return R.SolverFlags.COMPUTE_IMPULSE
      },
      filterIntersectionPair:()=>true,
    }:undefined
    const ringSteps=approachEye(machine.parts,refs,dt)
    const drums=percussion(mechanism),magnets=seatMagnets(world,refs)
    const armatures=seatArmatures(world,refs),switches=seatSwitches(world,refs)
    const land=seatLandings(world,refs,mechanism),float=seatFloats(world,refs)
    const settle=seatBread(world,refs),seat=seatLoads(world,refs),rotors=seatRotors(world,mechanism)
    const cargo=(cableways||decks||scenery||titles)&&seatCargo(world,refs)
    const mirrors=mechanism?.active.some(p=>p.kind==='disco')?new MirrorBalls(mechanism,world):undefined
    const clearBoards=titles?.clearances(world,refs)
    const resonators=[...refs.values()].filter(resonator)
    const motion=new Map<R.RigidBody,NonNullable<ColliderRef['motion']>>()
    const resting:ColliderRef[]=[]
    for (const ref of refs.values()) {
      if (!ref.motion) continue
      if (decks || resonators.length || ref.previousVelocity) motion.set(ref.body,ref.motion)
      for (const instrument of resonators) {
        if (!ref.collider.contactCollider(instrument.collider,.0001)) continue
        if (!ref.restingOn) { ref.restingOn=new Set(); resting.push(ref) }
        ref.restingOn.add(instrument.collider)
      }
    }
    const rememberVelocity=()=>{
      for(const [body,before] of motion) {
        body.linvel(before.linear)
        if (decks || resonators.length) {
          body.angvel(before.spin)
          body.worldCom(before.centre)
        }
      }
    }
    const stride = keys.length*7
    const samples = new Float32Array((frames+1)*stride)
    const solverSamples = keepSolverTrack && stride > 0 && hz === physicsHz && !unsupportedParts(machine).length
      ? allocateSolverTrack(machine.duration,frames,fps,hz,stride) : undefined
    const recording = solverSamples ?? samples
    const hits: Hit[]=[], last=new Map<string,number>()
    let index=0
    const pos = {x:0,y:0,z:0}, rot = {x:0,y:0,z:0,w:1}
    function record() {
      for(const body of moving) {
        body.translation(pos)
        body.rotation(rot)
        recording[index++]=pos.x
        recording[index++]=pos.y
        recording[index++]=pos.z
        recording[index++]=rot.x
        recording[index++]=rot.y
        recording[index++]=rot.z
        recording[index++]=rot.w
      }
    }
    if (solverSamples) record()
    for(let i=0; i<=frames; i++) {
      if(i) {
        for(let k=0;k<hz/fps;k++) {
          const time=((i-1)*hz/fps+k+1)*dt
          const prior=hits.length
          mechanism?.step(time,hits)
          const power=mechanism?.power,magnetic=power?.attraction
          const steps=Math.max(ringSteps?.()??1,rotors?.steps()??1,drums?.steps()??1,magnetic?.steps??1,power?.steps??1,cableways?.steps()??1,decks?.steps()??1,scenery?.steps()??1,titles?.steps()??1,mirrors?.steps()??1)
          if(steps>1)world.timestep=dt/steps
          for(let sub=0;sub<steps;sub++){
            if(sub)rememberVelocity()
            for(const advance of followers)advance(time-(steps-sub-1)*dt/steps)
            decks?.pull()
            titles?.pull()
            cableways?.pull(dt/steps)
            if(cableways||decks||scenery||titles)mechanism!.pullLines(time,hits,dt/steps)
            power?.pull(dt/steps)
            magnetic?.pull(dt/steps,sub)
            drums?.pull(dt/steps)
            scenery?.pull(dt/steps)
            mirrors?.pull(dt/steps)
            // The plane reaction balances the weight exactly at rest.
            // Any applied impulse or contact with another moving part
            // releases that equilibrium, including a sub-threshold push.
            for(const [body,{pos}] of balanced){
              const {x,y,z}=body.linvel(),spin=body.angvel(),at=body.translation()
              if(x||y||z||spin.x||spin.y||spin.z||at.x!==Math.fround(pos[0])||
                at.y!==Math.fround(pos[1])||at.z!==Math.fround(pos[2]))balanced.delete(body)
            }
            world.step(queue,hooks)
            contacts(world,queue,refs,hits,last,time,dt/steps,balanced,mechanism,mirrors)
            for(const [body,spec] of balanced){
              body.setTranslation(v(spec.pos),false)
              body.setRotation(q(spec.rot),false)
              body.setLinvel(v([0,0,0]),false)
              body.setAngvel(v([0,0,0]),false)
            }
            mirrors?.seat(dt/steps)
            scenery?.seat()
            decks?.seat()
            titles?.seat()
            if(cableways)cableways.seat(cargo)
            else if(decks||scenery||titles){
              mechanism!.seatLines(cargo)
              cargo?.()
            }
            clearBoards?.()
            scenery?.dress(world)
            power?.seat(armatures)
            drums?.seat(world,time,hits)
            if(magnetic)magnets?.(magnetic.attracted)
          }
          if(steps>1)world.timestep=dt
          mirrors?.signals(time,hits)
          scenery?.signals(time,hits)
          decks?.signals(time,hits)
          titles?.signals(time,hits)
          cableways?.signals(time,hits)
          power?.signals(time,hits)
          mechanism?.contacts(time,hits,prior)
          switches?.()
          settle?.()
          seat?.()
          land?.()
          float?.()
          drums?.settle()
          rotors?.seat()
          mechanism?.orchestra.rattle(time,hits)
          if (solverSamples) record()
          // Keep the worker within the same event budget as portable takes.
          if (hits.length>MAX_EVENTS) throw new RangeError('Over 80,000 events. Shorten the run or reduce the number of moving pieces.')
          rememberVelocity()
          // A load touching the instrument at release must first lose contact.
          for (const ref of resting) for(const surface of ref.restingOn!) {
            if(!ref.collider.contactCollider(surface,.0005)) ref.restingOn!.delete(surface)
          }
        }
      }
      if (solverSamples) samples.set(solverSamples.subarray(index-stride,index),i*stride)
      else record()
    }
    const water=mechanism?.water.finish()
    const circuit=mechanism?.power.finish()
    return {machine,keys,samples,solverSamples,fps,...(circuit?{circuit}:{}),...(water?{water}:{}),duration:frames/fps,hits,hz,computeMs:performance.now()-started}
  } finally {
    queue.free()
    world.free()
  }
}
