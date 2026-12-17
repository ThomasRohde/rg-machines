import type {Plate} from './joinery.ts'
import type {Surface} from './materials.ts'

type Pair=[number,number]

// Original shop lettering, on a 70 by 100 grid with the baseline at zero.
// Pairs are straight cuts. A Q is a quadratic bend and a slash starts a
// new outline, including the counters in A, B and 8.
const shapes:Record<string,string>={
  A:'0 0 25 100 45 100 70 0 53 0 48 22 22 22 17 0 / 25 37 45 37 35 81',
  B:'4 0 4 100 35 100 Q65 100 65 74 Q65 58 51 53 Q68 48 68 29 Q68 0 36 0 / 21 60 34 60 Q48 60 48 73 Q48 85 34 85 21 85 / 21 15 36 15 Q51 15 51 30 Q51 45 35 45 21 45',
  C:'67 31 Q66 0 35 0 Q2 0 2 37 2 63 Q2 100 35 100 Q65 100 67 70 50 68 Q49 85 35 85 Q19 85 19 63 19 37 Q19 15 35 15 Q49 15 50 32',
  D:'4 0 4 100 32 100 Q67 100 67 62 67 38 Q67 0 32 0 / 21 15 31 15 Q50 15 50 38 50 62 Q50 85 31 85 21 85',
  E:'6 0 6 100 65 100 65 85 23 85 23 59 59 59 59 44 23 44 23 15 65 15 65 0',
  F:'7 0 7 100 66 100 66 85 24 85 24 57 60 57 60 42 24 42 24 0',
  G:'68 12 Q56 0 35 0 Q2 0 2 37 2 63 Q2 100 35 100 Q65 100 67 72 50 69 Q49 85 35 85 Q19 85 19 63 19 37 Q19 15 35 15 Q46 15 51 20 51 40 34 40 34 55 68 55',
  H:'3 0 3 100 20 100 20 59 50 59 50 100 67 100 67 0 50 0 50 44 20 44 20 0',
  I:'9 0 9 15 26 15 26 85 9 85 9 100 61 100 61 85 44 85 44 15 61 15 61 0',
  J:'2 31 19 31 Q19 15 32 15 Q45 15 45 32 45 85 15 85 15 100 62 100 62 32 Q62 0 32 0 Q2 0 2 31',
  K:'4 0 4 100 21 100 21 56 50 100 70 100 39 55 70 0 50 0 28 40 21 30 21 0',
  L:'8 0 8 100 25 100 25 15 66 15 66 0',
  M:'0 0 0 100 18 100 35 48 52 100 70 100 70 0 54 0 54 63 40 21 30 21 16 63 16 0',
  N:'3 0 3 100 20 100 51 36 51 100 67 100 67 0 50 0 19 64 19 0',
  O:'35 0 Q2 0 2 37 2 63 Q2 100 35 100 Q68 100 68 63 68 37 Q68 0 35 0 / 35 15 Q51 15 51 37 51 63 Q51 85 35 85 Q19 85 19 63 19 37 Q19 15 35 15',
  P:'5 0 5 100 36 100 Q67 100 67 69 Q67 37 36 37 22 37 22 0 / 22 52 35 52 Q50 52 50 69 Q50 85 35 85 22 85',
  Q:'35 0 Q2 0 2 37 2 63 Q2 100 35 100 Q68 100 68 63 68 37 Q68 22 61 13 70 4 60 -6 50 4 Q44 0 35 0 / 35 15 39 16 29 26 39 36 49 25 Q51 31 51 37 51 63 Q51 85 35 85 Q19 85 19 63 19 37 Q19 15 35 15',
  R:'4 0 4 100 36 100 Q66 100 66 70 Q66 49 49 42 70 0 51 0 32 39 21 39 21 0 / 21 54 35 54 Q49 54 49 70 Q49 85 35 85 21 85',
  S:'2 29 18 31 Q21 15 36 15 Q51 15 51 28 Q51 38 32 45 Q3 54 3 74 Q3 100 35 100 Q64 100 67 74 51 71 Q49 85 35 85 Q20 85 20 74 Q20 64 39 58 Q68 48 68 28 Q68 0 35 0 Q5 0 2 29',
  T:'2 85 2 100 68 100 68 85 44 85 44 0 26 0 26 85',
  U:'3 100 20 100 20 34 Q20 15 35 15 Q50 15 50 34 50 100 67 100 67 34 Q67 0 35 0 Q3 0 3 34',
  V:'0 100 18 100 35 23 52 100 70 100 45 0 25 0',
  W:'0 100 16 100 22 34 30 79 40 79 48 34 54 100 70 100 58 0 43 0 35 43 27 0 12 0',
  X:'1 100 20 100 35 67 50 100 69 100 45 51 70 0 51 0 35 35 19 0 0 0 25 51',
  Y:'0 100 18 100 35 61 52 100 70 100 44 43 44 0 26 0 26 43',
  Z:'4 0 4 14 46 85 6 85 6 100 66 100 66 86 24 15 66 15 66 0',
  0:'35 0 Q4 0 4 34 4 66 Q4 100 35 100 Q66 100 66 66 66 34 Q66 0 35 0 / 20 38 48 78 Q45 86 35 86 Q20 86 20 66 / 50 62 22 22 Q25 14 35 14 Q50 14 50 34',
  1:'10 72 10 88 30 100 44 100 44 15 62 15 62 0 9 0 9 15 27 15 27 82',
  2:'4 0 4 13 Q9 31 29 47 Q49 62 49 72 Q49 85 36 85 Q21 85 20 68 4 70 Q6 100 36 100 Q66 100 66 73 Q66 56 43 37 Q26 23 24 15 66 15 66 0',
  3:'4 27 21 29 Q22 15 35 15 Q50 15 50 30 Q50 45 32 45 24 45 24 59 32 59 Q48 59 48 73 Q48 85 35 85 Q22 85 21 72 5 74 Q6 100 35 100 Q65 100 65 75 Q65 60 51 53 Q67 48 67 29 Q67 0 35 0 Q5 0 4 27',
  4:'0 24 0 39 39 100 56 100 56 39 69 39 69 24 56 24 56 0 40 0 40 24 / 17 39 40 39 40 76',
  5:'5 27 21 29 Q22 15 35 15 Q50 15 50 34 Q50 51 35 51 Q26 51 20 43 6 44 9 100 63 100 63 85 24 85 22 62 Q29 66 38 66 Q67 66 67 34 Q67 0 35 0 Q6 0 5 27',
  6:'65 75 49 73 Q47 85 36 85 Q20 85 20 55 Q27 64 40 64 Q67 64 67 33 Q67 0 36 0 Q4 0 4 44 4 57 Q4 100 36 100 Q62 100 65 75 / 36 15 Q50 15 50 33 Q50 50 36 50 Q21 50 21 33 Q21 15 36 15',
  7:'4 85 4 100 66 100 66 87 Q34 36 33 0 15 0 Q16 37 47 85',
  8:'35 0 Q3 0 3 28 Q3 45 18 52 Q6 59 6 74 Q6 100 35 100 Q64 100 64 74 Q64 59 52 52 Q67 45 67 28 Q67 0 35 0 / 35 15 Q50 15 50 30 Q50 45 35 45 Q20 45 20 30 Q20 15 35 15 / 35 60 Q48 60 48 73 Q48 85 35 85 Q22 85 22 73 Q22 60 35 60',
  9:'5 25 21 27 Q23 15 34 15 Q50 15 50 45 Q43 36 30 36 Q3 36 3 67 Q3 100 34 100 Q66 100 66 56 66 43 Q66 0 34 0 Q8 0 5 25 / 34 85 Q20 85 20 67 Q20 51 34 51 Q49 51 49 67 Q49 85 34 85',
  '!':'24 100 46 100 42 32 28 32 / 25 0 25 19 45 19 45 0',
  '?':'5 73 Q6 100 35 100 Q65 100 65 74 Q65 62 52 51 Q42 41 42 32 26 32 Q26 49 39 60 Q48 68 48 74 Q48 85 35 85 Q22 85 21 71 / 24 0 24 19 44 19 44 0',
  '.':'25 0 25 20 45 20 45 0',
  // Keep the hyphen on one leaf. Across the spindle it reads as "=".
  '-':'7 34 63 34 63 49 7 49',
  '*':'28 92 42 92 41 67 64 76 69 62 46 55 61 35 49 26 35 46 21 26 9 35 24 55 1 62 6 76 29 67',
}


function outline(path:string){
  const ring:Pair[]=[],cuts=path.split(' ')
  for(let i=0;i<cuts.length;){
    const curved=cuts[i].startsWith('Q')
    const x=Number(cuts[i++].replace('Q','')),y=Number(cuts[i++])
    if(!curved){ring.push([x,y]);continue}
    const [a,b]=ring.at(-1)!,u=Number(cuts[i++]),v=Number(cuts[i++])
    for(let j=1;j<=10;j++){
      const t=j/10,s=1-t
      ring.push([a*s*s+2*s*t*x+u*t*t,b*s*s+2*s*t*y+v*t*t])
    }
  }
  if(ring.at(-1)![0]===ring[0][0]&&ring.at(-1)![1]===ring[0][1])ring.pop()
  return ring
}

// Cut through the ink, including the holes. Starting each open chain at
// the seam lets it close against a different contour (e.g. the bore in O).
// A concave outline can also split into several disjoint pieces (W).
const seam=50.017
function split(loops:Pair[][],side:number){
  const into=(p:Pair)=>side*(p[1]-seam)>0
  const whole:Pair[][]=[],chains:Pair[][]=[]
  for(const ring of loops){
    const start=ring.findIndex(p=>!into(p))
    if(start===-1){whole.push(ring);continue}
    let chain:Pair[]=[]
    for(let i=0;i<ring.length;i++){
      const a=ring[(i+start)%ring.length],b=ring[(i+start+1)%ring.length]
      if(into(a)!==into(b)){
        chain.push([a[0]+(b[0]-a[0])*(seam-a[1])/(b[1]-a[1]),seam])
        if(!into(b)){chains.push(chain);chain=[]}
      }
      if(into(b))chain.push(b)
    }
  }
  const ends=chains.flatMap(r=>[r[0],r.at(-1)!])
  const order=ends.map((_,i)=>i).sort((a,b)=>ends[a][0]-ends[b][0])
  const done=new Set<number>()
  for(let i=0;i<chains.length;i++){
    if(done.has(i))continue
    let a=2*i
    const loop:Pair[]=[]
    do{
      const k=a>>1
      done.add(k)
      loop.push(...(a&1?chains[k].reverse():chains[k]))
      a=order[order.indexOf(a^1)^1]
    }while(a!==2*i)
    whole.push(loop)
  }
  return whole
}

function surrounds(ring:Pair[],[x,y]:Pair){
  let inside=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j]
    if((b>y)!==(d>y)&&a+(y-b)*(c-a)/(d-b)>x)inside=!inside
  }
  return inside
}

/** Ink and stock share one cut edge, even on the reverse of a turning
 * flap. Negative width and height rotate the type on the back face. */
export function letter(face:Plate,char:string,x:number,y:number,width:number,height:number,
    ink:Surface,stock:Surface,half:0|1|-1=0){
  if(!shapes[char])return
  const glyph=shapes[char].split(' / ').map(outline)
  const rings=(half?split(glyph,half):glyph).map(loop=>loop.map(([u,v]):Pair=>
    [x+(u-35)*width/70,y+(v-(half?seam:50))*height/100]))
  for(const rim of rings){
    if(rings.some(r=>r!==rim&&surrounds(r,rim[0])))continue
    face.insert(rim,ink,patch=>{
      for(const r of rings)if(r!==rim&&surrounds(rim,r[0]))patch.insert(r,stock)
    })
  }
}
