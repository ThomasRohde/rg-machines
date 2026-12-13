// Isolated entry. The production page and worker never import this module.
import { createRoot } from 'react-dom/client'
import { Application } from '../src/app'
import { Catalog } from '../src/catalog/catalog'
import { families, catalog } from '../src/catalog/inventory'
import { photos, photoFile, photoFiles } from '../src/catalog/photos'
import { breakfast } from '../src/physics/examples'
import { Workshop } from '../src/workshop'

const size=Number(new URL(location.href).searchParams.get('size'))
if (![250,1000,5000].includes(size)) throw Error('Unsupported stress fixture.')
const source=[...families]
for (let i=1;i<=size;i++) {
  const base=families[(i-1)%families.length]
  const tag='sample'+String(i).padStart(4,'0')
  const id='fixture-'+i
  source.push({...base,id,name:base.name+' '+i,tags:[...base.tags,tag,'specimen']})
  // Give each virtual family a distinct request, reusing actual model photos.
  const real=catalog.choose(base.id)
  photoFiles[photoFile({...real,family:id})]=photoFiles[photoFile(real)]+'?sample='+i
}
let searchMs=0
class Measured extends Catalog {
  override search(...args:Parameters<Catalog['search']>) {
    const start=performance.now()
    const result=super.search(...args)
    searchMs=performance.now()-start
    return result
  }
}
const start=performance.now()
const stock=new Measured(source)
const indexMs=performance.now()-start
const workshop=new Workshop(breakfast(),false,stock)
let drawMs=0,resizeMs=0
const stop=workshop.subscribe(()=>{
  if(!workshop.ready || !workshop.stage) return
  stop()
  const renderer=workshop.stage.renderer
  const draw=renderer.render.bind(renderer)
  const resize=renderer.setSize.bind(renderer)
  renderer.render=(...args)=>{
    const start=performance.now()
    const result=draw(...args)
    drawMs+=performance.now()-start
    return result
  }
  renderer.setSize=(...args)=>{
    const start=performance.now()
    const result=resize(...args)
    resizeMs+=performance.now()-start
    return result
  }
})
Object.assign(window,{stockStats:()=>({indexMs,searchMs,drawMs,resizeMs,...photos.stats})})
createRoot(document.getElementById('root')!).render(<Application s={workshop}/>)
