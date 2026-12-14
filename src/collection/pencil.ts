import type { Part } from '../model'
import { page } from '../props/pencil-layout'
import { localPoint } from '../props/rig'
import { part, machine, platform } from './tools'

export function balanced(book:Part,length:number,u:number,z=0) {
  const pos=localPoint(book,page(book).onPage(book.length*(u-.5),length*.5+.0004,z))
  pos[1]-=length*.5
  return pos
}

export function pencilEscape() {
  const atlas=part('book','atlas',[-.374,.239,-.031],{length:.294,angle:-.182,height:.017,width:.138})
  const slope=part('book','slope',[-.005,.061,0],{length:.231,angle:-.58,height:.015,width:.188,material:'walnut'})
  return machine('The Great Pencil Escape',[
    platform('tall',[-.245,0,-.031],.059,.239,.133),
    atlas,
    part('coin','fare',balanced(atlas,.042,.116,.031),{length:.042,width:.006,mass:.034}),
    platform('pillar',[-.151,0,0],.052,.177,.044,'maple'),
    part('clothespin','catch',[-.12,.177,0],{length:.16,height:.075,width:.034,tune:{spring:.031}}),
    platform('low',[.063,0,0],.068,.061,.158),
    slope,
    part('pencil','lead',balanced(slope,.018,.116),{length:.018,width:.15}),
    part('pencilcase','case',[.237,0,0],{length:.222,width:.206}),
    part('eraser','brake',[.208,.00455,0],{length:.026,height:.033,width:.063,mass:.073}),
  ],3.5)
}
