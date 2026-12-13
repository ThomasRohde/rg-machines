import type { Kind, Machine, Part, V3 } from '../model'
import { makePart, placeOnRamp, rampPath, worldPoint } from './layout'

function part(kind: Kind, id: string, pos: V3, params: Partial<Part> = {}): Part {
  return {...makePart(kind,id), pos, ...params}
}

// Mount the same four editable components beyond the last tile of either row.
// Scale mass with volume, keeping each moving part's density constant.
function chime(row: Part, scale = 1): Part[] {
  const end = (row.count-1)*row.spacing
  return [
    part('lever','lever',[0.122,0,0]),
    part('pendulum','striker',[0.220,0,0],{
      height:0.211, mass:0.014, material:'maple', bounce:0.55, name:'Striker',
    }),
    part('support','plinth',[0.326,0,0],{
      length:0.16, width:0.16, height:0.032, material:'maple', name:'Bell plinth',
    }),
    part('bell','bell',[0.322,0.032,0],{length:0.15}),
  ].map(p => ({
    ...p, yaw:row.yaw, mass:p.mass*scale**3, height:p.height*scale, width:p.width*scale,
    length:p.length*scale, pos:worldPoint(row,[end + p.pos[0]*scale, p.pos[1]*scale, 0]),
  }))
}

export function breakfast(): Machine {
  const track = part('ramp','chute',[-0.36,0,-0.05],{
    height:0.24, width:0.062, bend:0.155, profile:'switchback', name:'Bentwood chute',
  })
  const row = part('domino','dominoes',[-0.148,0,0.105],{count:10, yaw:0.38})
  const diameter=0.042
  return {
    version:1,
    name:'Breakfast Bell',
    space:'table',
    duration:5, views:[],
    parts:[
      track,
      part('marble','marble',placeOnRamp(track,diameter),{
        name:'Glass marble', length:diameter, mass:0.060*(diameter/0.036)**3,
      }),
      row, ...chime(row),
    ],
  }
}

export function room(): Machine {
  const high = track('gallery','Gallery run', [-2.95,-0.68], [2.45,-0.68], 1.84, 0.045, 0.24, 0.085)
  const mid = track('return','Return run', [2.8,-0.682], [-2.43,0.37], 0.84, 0.105, 0.18, 0.135)
  const low = track('floor','Floor run', [-2.8,0.44], [1.6,0.98], 0, 0.088, 0.16, 0.085)
  const parts: Part[] = [
    timber('shelf','High shelf', [-0.3,1.775,-0.725], 5.5, 0.065, 0.37),
    high,
    part('marble','marble',placeOnRamp(high,0.025),{name:'Glass marble', length:0.025, mass:0.0205}),
    {...timber('east','East rebound', [2.87,0.84,-0.687], 0.064, 1.05, 0.285), material:'red', bounce:0.60},
    timber('worktop','Workbench', [0.235,0.76,-0.17], 5.34, 0.08, 1.3),
    mid,
    {...timber('west','West rebound', [-2.85,0,0.49], 0.064, 0.895, 0.32), material:'red', bounce:0.55},
    low,
  ]

  // A swinging gate on the return run takes energy out of the marble
  // before the second drop. Align its swing with the local track tangent.
  const path = rampPath(mid)
  const station = Math.round((path.length-1) * 0.91)
  const gate = worldPoint(mid,path[station]), next = worldPoint(mid,path[station+1])
  parts.push(part('pendulum','gate',[gate[0],mid.pos[1],gate[2]], {
    name:'Swing gate', yaw:Math.atan2(next[2]-gate[2], gate[0]-next[0]),
    height:gate[1]-mid.pos[1]+0.033+0.195, length:0.195, width:0.045, mass:0.012, material:'maple',
  }))

  // Successively heavier tiles let a 25 mm glass marble ring a large bell.
  let travel = low.length/2 + 0.033
  const row = (n: number, count: number, length: number, width: number, height: number, mass: number, spacing: number) => {
    const tiles = part('domino','row'+n,worldPoint(low,[travel,0,0]),{
      name:'Dominoes '+n, count, length, width, height, mass, spacing, yaw:low.yaw,
      material:n===2 ? 'red' : 'ivory',
    })
    parts.push(tiles)
    travel += count*spacing
    return tiles
  }
  row(1, 4, 0.009, 0.071, 0.061, 0.018, 0.032)
  row(2, 4, 0.012, 0.050, 0.077, 0.034, 0.040)
  row(3, 3, 0.015, 0.055, 0.098, 0.058, 0.050)
  const last = row(4, 3, 0.018, 0.061, 0.122, 0.091, 0.060)
  parts.push(...chime(last,1.7))
  for (const [i,x] of [-2.94,-0.32,2.33].entries()) {
    parts.push(
      timber('post'+i,'Shelf post '+(i+1), [x,0,-0.864], 0.072, 1.775, 0.072),
      timber('bracket'+i,'Shelf bracket '+(i+1), [x,1.69,-0.694], 0.072, 0.085, 0.268),
    )
  }
  for (const [i,x] of [-2.25,0.25,2.72].entries()) {
    parts.push(
      timber('back'+i,'Back leg '+(i+1), [x,0,-0.72], 0.1, 0.76, 0.1),
      timber('front'+i,'Front leg '+(i+1), [x,0,0.35], 0.1, 0.76, 0.1),
    )
  }
  return {
    version:1, name:'Across the Room', space:'room', duration:27, views:[], parts,
  }
}

function track(id:string, name:string, [x,z]:[number,number], [x2,z2]:[number,number],
  y:number, width:number, height:number, bend:number): Part {
  return part('ramp',id,[(x+x2)/2,y,(z+z2)/2], {
    name, width, height, bend, length:Math.hypot(x2-x,z2-z), yaw:Math.atan2(z-z2,x2-x),
  })
}

function timber(id:string, name:string, pos:V3, length:number, height:number, width:number) {
  return part('support',id,pos,{name,length,height,width, material:'walnut'})
}
