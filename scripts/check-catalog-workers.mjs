// Hardware regression. Use the actual Workshop exporter and shipped
// workers. The image comparisons complement the CPU binding tests.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { makeFilm,readMovie } from '../src/documents/movie.ts'

const [directory,source,selection,...extra]=process.argv.slice(2)
const wicking=source==='--wicking',circuit=source==='--circuit',relay=source==='--relay'
const actuators=source==='--actuators',cableway=source==='--cableway'
const crossings=source==='--crossings',scenery=source==='--scenery'
const titles=source==='--titles',gallery=source==='--gallery'
const spotlight=source==='--spotlight'
const demo=spotlight||wicking||circuit||relay||actuators||cableway||crossings||scenery||titles||gallery
const trial=spotlight?{
  slug:'spotlight-test',frames:'0,1,3,4,6,7,10,11,12,13,14,16,19,20,23,24,25,26,34,41,47',
  window:'0-2,10-14,24-27',seek:[1,11,12,13,25,26],
}:gallery?{
  slug:'gallery-test',frames:'0,6,12,18,24,30,36,42',window:'5-7,17-19,29-31,41-43',seek:[6,18,30,42],
}:titles?{
  slug:'titles-test',frames:'0,3,6,9,10,11,12,13,14,15,16,19,21,24,28,30,34,37,42,45,52,54,56,58,66,79,91',
  window:'10-15,33-35,55-58',seek:[11,12,13,14,34,56],
}:scenery?{
  slug:'scenery-test',frames:'0,2,3,4,5,6,8,11,14,18,21,24,27,30,31,32,33,34,36,40,44,47,51,55,62,70,75,92,107',
  window:'2-6,30-34',seek:[3,4,5,31,32,33],
}:crossings?{
  slug:'crossings-test',frames:'0,8,15,19,20,21,22,23,24,32,39,40,41,42,43,44,45,46,47,48,57,58,59,61,83',
  window:'18-24,40-45',seek:[20,21,22,42,43,44],
}:cableway?{
  slug:'cableway-test',frames:'0,7,8,9,10,11,15,20,26,34,41,46,53,60,64,65,66,67,73,91',
  window:'7-11,64-67',seek:[8,9,10,65,66],
}:actuators?{
  slug:'drive-test',frames:'0,3,6,9,10,14,15,16,19,24,34,41,46,47,48,50,59,76',
  window:'5-7,13-16,46-49',seek:[6,14,15,47,48],
}:relay?{
  slug:'relay-test',frames:'0,4,5,7,24,52,72,73,75,84,100',window:'3-6,71-74',seek:[4,5,72,73],
}:circuit?{
  slug:'light-test',frames:'0,5,6,7,8,10,14,18,24,46,61,72,77,78,79,100',window:'6-9,76-79',seek:[7,8,77,78],
}:wicking?{
  slug:'wicking-test',frames:'0,8,17,25,32,49,80,92,102,131',window:'15-18,30-33',seek:[17,32],
}:{
  slug:'wish',frames:'0,12,23,24,30,44,74',window:'28-31,42-45',seek:[30,44],
}
if(!directory||(demo?selection!==undefined:Boolean(source)!==Boolean(selection))||extra.length)
  throw Error('node scripts/check-catalog-workers.mjs FRESH_DIRECTORY [--wicking | --circuit | --relay | --actuators | --cableway | --crossings | --scenery | --titles | --gallery | --spotlight | FILM FRAME_LIST]')
const root=resolve(directory)
const node=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit',windowsHide:true})
const width=640,height=360
const frames=(selection??trial.frames).split(',').map(Number)
assert(frames.every(n=>Number.isSafeInteger(n)&&n>=0)&&frames.length>0&&new Set(frames).size===frames.length)

mkdirSync(root)

function camera(t,end,label,target,span,dir){
  const fov=24,focus=span/(2*Math.tan(fov*Math.PI/360))
  const eye=target.map((x,i)=>x+dir[i]*focus/Math.hypot(...dir))
  return {t,end,label,fov,frames:[{eye,target,focus}]}
}

async function example(){
  const initial=join(root,'Director.rgfilm')
  node('scripts/catalog-export.mjs',trial.slug,initial)
  const {take,choices}=await readMovie(readFileSync(initial))
  const signals=take.hits.filter(h=>h.type==='signal').map(h=>h.a)
  if(spotlight){
    assert.deepEqual(signals,['near','near-cell','far','far-cell','globe'])
    assert.deepEqual(take.keys,['globe:0'])
    const card=(a,b,far=false)=>{
      const x=.094*.68+(far?2.1:.59),z=far?.84:-.84
      const focus=.364
      const fov=2*Math.atan(.59*Math.tan(27*Math.PI/360)*1.33/focus)*180/Math.PI
      return {t:a/24,end:b/24,label:far?'Beyond range':'Beam',fov,
        frames:[{eye:[x-focus,.53,z],target:[x,.53,z],focus}]}
    }
    return details(take,choices,[
      card(0,4),card(4,7,true),
      camera(7/24,16/24,'Fresnel',[.054,.53,-.84],.128,[1,.035,-.33]),
      card(16,20,true),card(20,24),
      camera(1,take.duration,'Mirrors',[-.08,.298,0],.404,[.37,.314,1]),
    ])
  }
  if(gallery){
    // Visit both sides of each board in the same film. Looking in
    // through the rear or side must not remove it from the reverse shot.
    const sign=[0,.182,-2.548],slate=[-4.244,.098,-.012]
    return details(take,choices,[
      camera(0,.5,'Face',sign,1.04,[.018,.146,1]),
      camera(.5,1,'Back',sign,1.04,[.018,.146,-1]),
      camera(1,1.5,'Reverse',slate,.252,[-1,.155,.01]),
      camera(1.5,take.duration,'Slate',slate,.252,[1,.155,.01]),
    ])
  }
  if(titles){
    assert.deepEqual(signals,['thread','relay','mains','slate','banner'])
    assert.equal(take.keys.length,9)
    return details(take,choices,[
      camera(0,.66,'Pull',[-.237,.239,.045],.579,[.065,.104,1]),
      camera(.66,take.duration,'Action',[.351,.1565,-.119],.32,[.033,.081,1]),
    ])
  }
  if(scenery){
    assert.deepEqual(signals.slice(0,5),['mains','puck','velvet','show','pip'])
    assert.equal(signals.filter(s=>s==='score').length,17)
    assert.equal(take.keys.length,7)
    return details(take,choices,[
      camera(0,1,'Gather',[0,.171,.186],.283,[.001,.053,1]),
      camera(1,2.25,'Revolution',[0,.081,-.072],.372,[.003,1,.023]),
      camera(2.25,2.96,'Comb',[-.318,.067,-.036],.148,[-.569,.793,1]),
      camera(2.96,take.duration,'Bow',[0,.126,-.072],.254,[.367,.21,1]),
    ])
  }
  if(crossings){
    assert.deepEqual(signals,['span','hatch'])
    assert.deepEqual(take.hits.filter(h=>h.type==='bell').map(h=>h.a),['bell','echo'])
    const hatch=take.machine.parts.find(p=>p.kind==='trapdoor')
    return details(take,choices,[
      camera(0,.691,'Moving span',[.077,.423,0],.46,[.138,.32,1]),
      camera(.691,1.12,'Stop',[-.0605,.321,.05],.052,[.35,.052,1]),
      camera(1.12,1.6,'Crossing',[.155,.345,0],.268,[-.39,.51,1]),
      camera(1.6,1.905,'Latch',[hatch.pos[0]+.354*hatch.length,.3123,hatch.width*.5+.021],.031,[1,.158,.487]),
      camera(1.905,2.2,'Bell',[.52,.126,0],.283,[1,.17,.325]),
      camera(2.2,take.duration,'Echo',[.172,.055,0],.237,[-.215,.127,1]),
    ])
  }
  if(cableway){
    assert.deepEqual(signals,['car','head','lift'])
    assert(take.keys.length===5&&take.hits.length===11)
    const [,,,head]=take.machine.parts
    return details(take,choices,[
      camera(0,.55,'Axle',[-.743,1.010,-.126],.072,[.016,.031,-1]),
      camera(.55,1.66,'Runner',[head.pos[0],head.height,0],.245,[-.135,.121,1]),
      camera(1.66,2.88,'Counterweight',[.511,.152,0],.233,[1,.108,.174]),
      camera(2.88,take.duration,'Arrival',[-.058,.257,0],.263,[.119,.725,1]),
    ])
  }
  if(actuators){
    assert.deepEqual(signals,['start','arm','plate','voice','pack','wheel'])
    assert(take.circuit.length===13&&take.keys.length===4)
    const [,arm,,,,,sound,motor]=take.machine.parts
    const light=(t,end)=>camera(t,end,'Pilot',[sound.pos[0],.014,.034],.025,[.052,.32,1])
    const crank=(t,end)=>camera(t,end,'Dial',[motor.pos[0],motor.height,.054],.178,[.008,.021,1])
    return details(take,choices,[
      camera(0,.48,'Step',[arm.pos[0]+.073,arm.pos[1]+.036,-.012],.069,[.012,.11,1]),
      light(.48,.78),
      crank(.78,1.81),
      light(1.81,2.2),
      crank(2.2,take.duration),
    ])
  }
  if(relay){
    assert.deepEqual(signals,['pack','switch','latch','bulb','starter'])
    assert(take.circuit.length===9&&take.keys.length===1)
    const [,bar,reed,coil]=take.machine.parts
    const contacts=(t,end)=>{
      const shot=camera(t,end,'Contacts',[reed.pos[0],reed.pos[1]+.031,-.009],.011,[.015,.042,-1])
      shot.frames[0].focus-=.00107
      return shot
    }
    const pole=(t,end)=>camera(t,end,'North pole',
      [coil.pos[0]+coil.length*.433,coil.pos[1]+.037,.0015],.034,[.21,.04,1])
    return details(take,choices,[
      camera(0,.1,'Starter',[bar.pos[0],.18,.042],.49,[.26,.33,1]),
      contacts(.1,.4),pole(.4,2.85),contacts(2.85,3.2),pole(3.2,take.duration),
    ])
  }
  if(circuit){
    assert.deepEqual(signals,['pack','bulb','plate'])
    assert(take.circuit.length===6&&take.keys.length===2)
    const [battery,lamp,pad]=take.machine.parts
    const lens=(t,end)=>camera(t,end,'Wire',[lamp.pos[0],lamp.height-.026,-.01],.035,[.24,.095,1])
    const plate=(t,end)=>camera(t,end,'Plate',[pad.pos[0],.028,-.011],.094,[.46,.31,-1])
    return details(take,choices,[
      plate(0,.16),
      lens(.16,.5),
      plate(.5,.91),
      camera(.91,2.7,'Gauge',[battery.pos[0],.012,.045],.064,[.12,.112,1]),
      lens(2.7,take.duration),
    ])
  }
  if(wicking){
    assert.deepEqual(signals,['glass','wick','slats'])
    assert(take.water&&take.keys.length===0)
    const [tank,pipe,pad,sink]=take.machine.parts
    const wick=[pad.pos[0],pad.pos[1]+pad.height,pad.pos[2]]
    const grate=[sink.pos[0],sink.height,sink.pos[2]]
    const inlet=[tank.pos[0],pipe.pos[1]+pipe.height*pipe.tune.depth*.01,pipe.pos[2]]
    const drain=(t,end)=>camera(t,end,'Drain',grate,.115,[.54,.9,1])
    return details(take,choices,[
      camera(0,1.42,'Pad',wick,.088,[.4,1.9,1]),
      drain(1.42,3.55),
      camera(3.55,4.52,'Air break',inlet,.072,[-.3,.12,1]),
      drain(4.52,take.duration),
    ])
  }
  assert.deepEqual(signals,['cup','pump','candle','wheel','party'])
  const wax=take.machine.parts.find(p=>p.kind==='candle')
  const drum=take.machine.parts.find(p=>p.kind==='confetti')
  const wick=[wax.pos[0],wax.height+.011,wax.pos[2]]
  const lid=[drum.pos[0],drum.height,drum.pos[2]]
  const side=[.14,.134,1],top=[.005,1,.028]
  const shots=[
    camera(0,.35,'Flame',wick,.054,side),
    camera(.35,.8,'Loaded',lid,drum.length*1.025,top),
    camera(.8,1.58,'Release',[.042,.147,.012],.35,[.288,.336,1]),
    camera(1.58,2.4,'Smoke',wick,.054,side),
    camera(2.4,take.duration,'Empty',lid,drum.length*1.025,top),
  ]
  return details(take,choices,shots)
}

async function details(take,choices,shots){
  const path=join(root,'Details.rgfilm')
  const movie=await makeFilm(take,{...choices,muted:true,scenery:gallery,shots})
  writeFileSync(path,new Uint8Array(await movie.arrayBuffer()),{flag:'wx'})
  return path
}

const film=source&&!demo?source:await example()
const dirs=['rust','blender'].map(name=>join(root,name))
for(const [i,out] of dirs.entries()){
  node('renderer/cli.ts','preview',film,'--backend',i?'blender':'rust','--device','optix',
    '--out',out,'--width',String(width),'--samples',i?'12':'24','--shutter','0','--fps','24',
    '--frames',frames.join(','))
}
node('scripts/check-projections.mjs',film,...dirs)

function pixels(dir,n){
  const path=join(dir,'frames',String(n).padStart(6,'0')+'.png')
  const bytes=execFileSync(process.env.RG_FFMPEG||'ffmpeg',['-v','error','-i',path,
    '-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true})
  assert.equal(bytes.length,width*height*3)
  return bytes
}

// In a temporal window the centre image may have been traced as a
// neighbour of the preceding frame. Verify pixels, not just rigid receipts.
// At 30 the confetti is moving quickly. A stale stream moves it one tick.
if(!source||demo){
  const window=join(root,'continuous')
  node('renderer/cli.ts','preview',film,'--backend','rust','--device','optix',
    '--out',window,'--width',String(width),'--samples','24','--shutter','0','--fps','24',
    '--frames',trial.window)
  for(const n of trial.seek)assert(pixels(window,n).equals(pixels(dirs[0],n)),
    'Animated frame '+n+' differs between a seek and playback')
}

// A sky miss once erased all the outer flame while leaving its inner
// core. A frame-wide similarity check alone would miss this failure.
function count(bytes,x0,y0,x1,y1,match){
  let n=0
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const i=3*(y*width+x)
    if(match(bytes[i],bytes[i+1],bytes[i+2]))n++
  }
  return n
}
const seen=[]
const report=[]
for(const n of frames){
  const [a,b]=dirs.map(dir=>pixels(dir,n))
  const error=a.reduce((sum,c,i)=>sum+Math.abs(c-b[i]),0)/a.length
  report.push({frame:n,meanAbsoluteError:error})
  assert(error<18,'Unexpected worker divergence on frame '+n+' ('+error+')')
  if(spotlight)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n>=24){
      if(n===24)continue
      const first=pixels(dirs[i],24)
      let delta=0
      for(let y=108;y<252;y++)for(let x=248;x<392;x++){
        const j=(y*width+x)*3
        for(let c=0;c<3;c++)delta+=Math.abs(bytes[j+c]-first[j+c])
      }
      data[n]=delta/(144*144*3)
    }else if(n>=7&&n<16){
      data[n]=count(bytes,275,135,365,225,(r,g,b)=>r>211&&g>180&&b>132)
      if(n===10||n===12||n===13){
        // Sample inside each annulus. A low Cycles indirect clamp can
        // flatten the central source as seen through both glass faces.
        data['zones'+n]=[180,118,90].map(y=>{
          let sum=0
          for(let row=y-4;row<y+4;row++)for(let x=313;x<327;x++){
            const j=3*(row*width+x)
            sum+=bytes[j]+bytes[j+1]+bytes[j+2]
          }
          return sum/(8*14*3)
        })
      }
    }else{
      // Subtract the unpowered frame in the same cut to factor out
      // the grain and daylight. Read opposite sides of the flag.
      const off=pixels(dirs[i],n<4||n>=20?0:16)
      const sum=[0,0,0],cnt=[0,0,0]
      for(let y=105;y<255;y++)for(let x=178;x<400;x++){
        const u=(x-319.5)*2.66/height,v=(y-179.5)*2.66/height
        const r=Math.hypot(u,v)
        const band=r<.17?0:r>.91&&r<1?1:u>.34&&u<.51&&Math.abs(v)<.14?2:-1
        if(band<0)continue
        const j=3*(y*width+x)
        for(let c=0;c<3;c++)sum[band]+=bytes[j+c]-off[j+c]
        cnt[band]+=3
      }
      data[n]=sum.map((x,j)=>x/cnt[j])
    }
  }
  if(gallery)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n===18){
      // A stale Cycles light cache changed exposure one frame after a cut.
      const last=pixels(dirs[i],12)
      const delta=bytes.reduce((sum,c,j)=>sum+Math.abs(c-last[j]),0)/bytes.length
      assert(delta<.25,'Lighting drift in a static rear shot ('+delta+')')
    }
    if(n===12)data.foot=count(bytes,274,320,362,356,(r,g,b)=>Math.max(r,g,b)<32)
    data['paint'+n]=count(bytes,0,0,640,87,(r,g,b)=>g>r+13&&b>r+10)
    data['type'+n]=count(bytes,0,120,640,246,(r,g,b)=>r>130&&r>g+18&&g>b+26)
    data['slate'+n]=count(bytes,150,99,490,300,(r,g,b)=>Math.max(r,g,b)<98)
  }
  if(titles)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    const ivory=(r,g,b)=>r>113&&g>104&&b>89&&g-b<42
    if(n<16){
      data[n]=count(bytes,227,19,382,157,ivory)
      data['cord'+n]=count(bytes,89,85,306,321,(r,g,b)=>r>109&&r>2*g&&r>2*b)
    }else{
      data[n]=count(bytes,68,124,571,239,ivory)
      data['ready'+n]=count(bytes,68,124,571,239,(r,g,b)=>r>108&&g>68&&g>b+32)
    }
  }
  if(scenery)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n<24)data[n]=count(bytes,144,74,496,222,(r,g,b)=>r>24&&r>2*g&&r>2*b)
    if(n>=24&&n<54){
      data[n]=count(bytes,237,103,309,254,(r,g,b)=>r>1.7*g&&r>1.7*b&&r>89)
      data['star'+n]=count(bytes,350,151,380,176,(r,g,b)=>r>53&&r>1.3*g&&g>2*b+6)
    }
  }
  if(crossings)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n>=19&&n<=24)data[n]=count(bytes,322,158,466,194,(r,g)=>r>g+9&&r>101)
    if(n>=39&&n<=45)data[n]=count(bytes,153,108,257,276,(r,g,b)=>r>g+53&&r>b+53&&r>150)
  }
  if(cableway)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n<=11)data[n]=count(bytes,228,88,412,272,(r,g,b)=>g>r+9&&b>r+6)
    if(n>=41&&n<=67)data[n]=count(bytes,243,120,397,232,(r,g,b)=>r>g+18&&g>b+17)
  }
  if(actuators)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n<=10)data[n]=count(bytes,303,125,364,228,(r,g,b)=>Math.max(r,g,b)<105)
    else if(n<=16||n>=46&&n<=50)
      data[n]=count(bytes,258,150,382,252,(r,g,b)=>r>229&&g>169&&b>89)
    else data[n]=count(bytes,380,123,459,243,(r,g,b)=>r>120&&r>g+57&&r>b+57)
  }
  if(relay&&n)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    // A held contact bridges the bright band through the middle of
    // the glass. The pole itself loses its red band at discharge.
    data[n]=n<8||n>=72&&n<=75
      ?count(bytes,296,166,344,194,(r,g,b)=>Math.min(r,g,b)<133)
      :count(bytes,248,99,392,261,(r,g,b)=>r>130&&r>g+55&&r>b+55)
  }
  // A stale or solid colour buffer can still pass a cross-worker test
  // if the transfer fails in the shared scene compiler. Hold one view
  // while the first impact spreads and darkens the red sponge.
  if(circuit)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n===0||n===14||n===18)data[n]=count(bytes,200,245,320,265,(r,g,b)=>r>130&&r>g+70&&r>b+70)
    if(n>=5&&n<=10||n>=72)data[n]=count(bytes,210,149,430,209,(r,g,b)=>r>237&&g>203&&b>158)
    if(n>=24&&n<=61)data[n]=count(bytes,82,151,563,241,(r,g,b)=>g>r+16&&b>r+12)
  }
  if(wicking&&n<=32)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    data[n]=count(bytes,55,36,588,329,(r,g,b)=>r>130&&r-g>60&&g<122&&b<122)
  }
  if(!source)for(const [i,bytes] of [a,b].entries()){
    const data=seen[i]??={}
    if(n===0||n===44)
      data[n===0?'lit':'out']=count(bytes,260,8,380,180,(r,g,b)=>r>162&&r-g>32&&g-b>28)
    if(n===0||n===44)
      data[n===0?'light':'dark']=count(bytes,283,247,309,256,r=>r>234)
    if(n===23||n===30)
      data[n===23?'before':'flying']=count(bytes,60,5,580,132,(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b)>61)
    if(n===12||n===74)
      data[n===12?'loaded':'empty']=count(bytes,222,82,418,278,(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b)>61)
  }
}
writeFileSync(join(root,'comparison.json'),JSON.stringify({report,seen},null,2))
console.log({report,seen})
for(const data of seen){
  if(spotlight){
    for(const n of [1,3]){
      const [centre,edge,shadow]=data[n]
      assert(centre>19&&centre<46,'Unexpected illuminance on the near card')
      assert(edge>centre*.055&&edge<centre*.215,'Incorrect penumbra')
      assert(Math.abs(shadow)<2,'The flag did not block the beam')
    }
    for(const n of [4,6,19,20,23])
      assert(data[n].every(x=>Math.abs(x)<1.9),'Light beyond the throw or after power loss')
    assert(Math.min(data[7],data[10],data[11])>7450,'Missing reflector through stepped glass')
    const [core,middle,rim]=data.zones10
    assert(core>middle+5&&middle>rim+9,'Lost contrast in the reflector')
    // At 18.71% power much of the glass still exceeds a binary warm
    // pixel threshold. Verify that every zone dimmed, then went dark.
    for(const [i,level] of data.zones12.entries()){
      assert(level>data.zones13[i]+55&&level<data.zones10[i]-20,'Lost the dim frame before cutoff')
    }
    assert(Math.max(data[13],data[14])<100,'Reflector is still hot after cutoff')
    assert(Math.min(data[25],data[26],data[34],data[41],data[47])>2,'Stationary mirrors')
    continue
  }
  if(gallery){
    assert(data.foot<60,'A hidden bench left a black footprint')
    assert(data.paint0>9000&&data.paint42>9000,'A separate shot took away the far wall')
    assert(data.type0>1450,'Sign hidden by the bench')
    assert(data.slate42>17500,'Slate hidden behind the skirting')
    continue
  }
  if(titles){
    assert(Math.min(data[0],data[3])>data[15]+120,'Clapper did not close')
    assert(Math.min(data.cord0,data.cord6,data.cord12)>28,'Missing red pull cord')
    assert(data[91]>data[34]+490&&data[34]>data[16]+490,'The new word did not appear in sequence')
    assert(data.ready16>data.ready34+490&&data.ready34>data.ready91+490,'The old word did not turn away')
    continue
  }
  if(scenery){
    assert(data[0]>data[8]+7000&&data[8]>data[21]+7000,'Curtains have not opened')
    // A red scarf leaves the crop, then two consecutive tips of the inlay
    // pass through the same patch. Check the passenger and the deck separately.
    assert(data[24]>Math.max(data[32],data[40],data[51])+215,'Passenger did not turn')
    assert(Math.min(data.star24,data.star40)>Math.max(data.star32,data.star51)+235,'Stage is stationary')
    continue
  }
  if(crossings){
    // The last strip of timber covers the gap above the black pad.
    assert(data[20]>data[19]+700&&Math.min(data[22],data[23],data[24])>data[20]+320,'Bridge has not landed')
    // The scarlet head emerges on the first frame of release.
    assert(Math.min(data[42],data[43],data[44],data[45])>Math.max(data[39],data[40],data[41])+1400,'Latch has not withdrawn')
    continue
  }
  if(cableway){
    assert(Math.min(data[0],data[7],data[8])>data[11]+1100,'Missing roller at the brake')
    assert(Math.min(data[65],data[66],data[67])>data[41]+1800,'Counterweight has not descended')
    continue
  }
  if(actuators){
    assert(data[0]>data[10]+500,'Plunger did not leave the seat')
    assert(Math.min(data[15],data[16],data[46],data[47])>
      Math.max(data[14],data[48],data[50])+900,'Incorrect pilot at a switch edge')
    assert(data[24]>Math.max(data[34],data[41],data[59],data[76])+300,'Missing crank rotation')
    continue
  }
  if(relay){
    assert(Math.min(data[5],data[7],data[72])>
      Math.max(data[4],data[73],data[75])+420,'Incorrect contact gap at the recorded edge')
    assert(Math.min(data[24],data[52])>Math.max(data[84],data[100])+1800,'Wrong or stale pole colour')
    continue
  }
  if(circuit){
    assert(Math.min(data[14],data[18])>data[0]+700,'The pressure plate did not descend')
    assert(Math.min(data[8],data[10],data[72],data[77])>
      Math.max(data[5],data[6],data[7],data[78],data[79],data[100])+500,
    'Filament was not switched at both recorded edges')
    assert(data[24]>data[46]+200&&data[46]>data[61]+200,'Missing or stale charge gauge')
    continue
  }
  if(wicking){
    assert(data[8]>data[0]+7000&&data[17]>data[8]+38000&&data[25]>data[17]+3500,
      'Missing spread across the pad')
    assert(Math.abs(data[32]-data[25])<4000,'Changing colour after saturation')
    continue
  }
  assert(data.lit>data.out+1000,'Amber outer flame missing against the sky')
  assert(data.flying>data.before+70,'Missing airborne confetti')
  assert(data.light>data.dark+100,'Wax is not lit by the flame')
  assert(data.loaded>data.empty+4000,'Coloured charge missing or retained after release')
}
