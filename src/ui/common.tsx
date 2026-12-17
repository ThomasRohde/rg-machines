import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { accessLabel } from '../site-tools/access'
import { Plug, Unplug, Flame, Orbit, Wind, CupSoda, Fan, KeyRound, Disc3, PartyPopper, Flag, Shell } from 'lucide-react'
import { Bell, Cylinder, Music2, Circle, Columns3, Timer, Spline, Cuboid, Weight, Scale } from 'lucide-react'
import { Coins, Pencil, Eraser, Ruler, Pin, Paperclip, BookOpen, CircleDot, Pen, BriefcaseBusiness } from 'lucide-react'
import { Funnel, CornerUpRight, Disc, Split, Grip, ChartNoAxesColumnIncreasing } from 'lucide-react'
import { Cable, Cog, Waypoints, ShoppingBasket, ChevronsUpDown, Gauge, Activity } from 'lucide-react'
import { Egg, Soup, CookingPot, Refrigerator, Sandwich, Blend, Salad, Box, Coffee } from 'lucide-react'
import { Settings2, ArrowRightLeft, ArrowUpFromLine, CircleFadingArrowUp, Asterisk, ShipWheel, Clock3, KeySquare } from 'lucide-react'
import { Sailboat, FlagTriangleRight, AudioLines, Umbrella, Blinds, Compass, Send } from 'lucide-react'
import { Drum, Triangle, Piano, Music, Lollipop, Drumstick } from 'lucide-react'
import { GlassWater, SlidersHorizontal, Waves, Route, RectangleHorizontal, Droplets, Grid3X3 } from 'lucide-react'
import { TrainFront, TramFront, RockingChair, Bird, Gift, Feather, Rows4 } from 'lucide-react'
import { Magnet, ToggleRight, BatteryCharging, SquareMousePointer, Lightbulb, MoveRight, Volume2 } from 'lucide-react'
import { ArrowUpDown, FoldVertical, PanelBottomOpen, CableCar, RotateCw, Theater, Clapperboard, FlipVertical, Flashlight, Gem } from 'lucide-react'
import type { Kind } from '../model'
import type { Workshop } from '../workshop'

export type Props = {s:Workshop}

export const palette:Record<Kind,LucideIcon> = {
  lift:ArrowUpDown,drawbridge:FoldVertical,trapdoor:PanelBottomOpen,trolley:CableCar,stage:RotateCw,curtains:Theater,clapper:Clapperboard,sign:FlipVertical,spotlight:Flashlight,disco:Gem,
  magnet:Magnet,reed:ToggleRight,battery:BatteryCharging,lead:Cable,pad:SquareMousePointer,lamp:Lightbulb,coil:Orbit,motor:Cog,solenoid:MoveRight,buzzer:Volume2,
  locomotive:TrainFront,railway:TramFront,top:Orbit,horse:RockingChair,yoyo:Disc,penguin:Bird,jackbox:Gift,cradle:Columns3,duck:Feather,ladder:Rows4,
  tank:GlassWater,stopcock:SlidersHorizontal,gutter:Waves,waterwheel:ShipWheel,cork:Cylinder,siphon:Route,sponge:RectangleHorizontal,wateringcan:Droplets,drain:Grid3X3,screw:Spline,
  gong:Disc3,snare:Drum,triangle:Triangle,castanets:Shell,tambourine:CircleDot,cymbal:Disc,kalimba:Piano,musicbox:Music,maraca:Lollipop,singingbowl:Drumstick,
  fan:Fan,sailcart:Sailboat,windsock:FlagTriangleRight,whistle:AudioLines,balloon:Circle,pingpong:CircleDot,parachute:Umbrella,shutter:Blinds,vane:Compass,glider:Send,
  spur:Cog,bevel:Settings2,rack:ArrowRightLeft,cam:ArrowUpFromLine,ratchet:CircleFadingArrowUp,geneva:Asterisk,flywheel:ShipWheel,crank:Activity,escapement:Clock3,clockmotor:KeySquare,
  egg:Egg,rollingpin:Cylinder,ladle:Soup,lid:CookingPot,toaster:Refrigerator,toast:Sandwich,whisk:Blend,spinner:Salad,ice:Box,mug:Coffee,
  cord:Cable,pulley:Disc,drum:Cog,tackle:Waypoints,basket:ShoppingBasket,spring:ChevronsUpDown,measure:Ruler,trampoline:Circle,springscale:Gauge,doorstop:Activity,
  funnel:Funnel,spiral:Orbit,bank:CornerUpRight,loop:Disc,halfpipe:Spline,tube:Cylinder,switchtrack:Split,flap:Flag,pegboard:Grip,stairs:ChartNoAxesColumnIncreasing,
  coin:Coins,pencil:Pencil,eraser:Eraser,ruler:Ruler,clothespin:Pin,stapler:Paperclip,book:BookOpen,tape:CircleDot,pen:Pen,pencilcase:BriefcaseBusiness,
  candle:Flame,band:Orbit,bellows:Wind,cup:CupSoda,pinwheel:Fan,bolt:KeyRound,spool:Disc3,blower:Shell,flag:Flag,confetti:PartyPopper,
  marble:Circle, ramp:Spline, domino:Columns3, lever:Scale,
  weight:Weight, pendulum:Timer, bell:Bell, support:Cuboid, roller:Cylinder, chime:Music2,
}
export function IconButton({icon:Icon,label,active,size=21,className='',...rest}: {
  icon:LucideIcon;label:string; active?:boolean; size?:number
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={'icon '+className} title={label} aria-label={label} aria-pressed={active} {...rest}>
    <Icon size={size} aria-hidden="true"/>
  </button>
}
export function SiteToolsControl({s}: Props) {
  const tools=s.siteTools
  if(!tools.enabled&&!tools.supported)return null
  const draft=tools.draft
  const label=tools.enabled?accessLabel[tools.level]:'Site tools'
  const count=tools.registeredCount
  const activity=!tools.enabled?'Off in this tab':tools.registering?'Connecting…':
    draft?.running?(draft.progress?'Testing variations…':'Simulating…'):
    tools.lastTool?'Last · '+tools.lastTool:'Ready'
  const description=!tools.enabled?'WebMCP is off in this tab. Choose Site tools to allow access.':
    tools.registering?'Registering WebMCP tools in this tab…':
    label+' · '+count+' WebMCP tools in this tab · '+activity
  return <div className={'site-control'+(tools.enabled?' connected':'')}
    onKeyDown={e=>{if(e.key===' ')e.stopPropagation()}}>
    <button className="manage-tools" aria-label="Manage site tools" aria-haspopup="dialog"
      title={description} aria-description={description} aria-busy={tools.registering}
      disabled={s.recording||!!s.busy} onClick={()=>s.panelTo('siteTools')}>
      <Plug size={18} aria-hidden="true"/>
      <span>{label}{count>0&&' · '+count}<small>{activity}</small></span>
    </button>
    {tools.enabled&&<button className="stop-tools" aria-label="Stop site tools" title="Stop site tools"
      onClick={()=>tools.stop()}><Unplug size={17} aria-hidden="true"/><span>Stop</span>
    </button>}
  </div>
}
export function Logo() {
  return <img src={import.meta.env.BASE_URL+'rg-mark.png'} alt="" width="42" height="42" draggable={false}/>
}
export function MenuItem({icon:Icon,children,shortcut,onClick,disabled=false}: {
  icon:LucideIcon; children:ReactNode;shortcut?:string;onClick:()=>void;disabled?:boolean
}) {
  return <button type="button" disabled={disabled} onClick={onClick} className="menu-item"><Icon size={18}/>{children}{shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}</button>
}

interface NumberFieldProps {
  label: string
  value: number
  unit?: string
  min?: number
  max?: number
  step?: number
  update: (value: number) => void
}

export function NumberField({label,value,unit,min=-60000,max=60000,step=1,update}: NumberFieldProps) {
  const [input,setInput] = useState<string>()
  const shown = +value.toFixed(5)
  return <label className="number-field"><span>{label}</span>
    <span className="quantity">
      <input type="number" value={input??shown} min={min} max={max} step={step} aria-label={label+(unit?' ('+unit+')':'')}
        onChange={e=>setInput(e.target.value)}
        onFocus={e=>e.target.select()}
        onBlur={e=>{
          const next = e.target.valueAsNumber
          if (input!==undefined && Number.isFinite(next) && next!==shown) update(Math.max(min,Math.min(max,next)))
          setInput(undefined)
        }}
        onKeyDown={e=>{
          if (e.key==='Enter') e.currentTarget.blur()
          if (e.key==='ArrowUp' || e.key==='ArrowDown') {
            e.preventDefault()
            const start=input!==undefined && Number.isFinite(e.currentTarget.valueAsNumber)?e.currentTarget.valueAsNumber:value
            const delta=(e.key==='ArrowUp'?1:-1)*step*(e.shiftKey?10:1)
            setInput(String(+Math.max(min,Math.min(max,start+delta)).toFixed(10)))
          }
          if (e.key==='Escape') {
            e.stopPropagation()
            e.currentTarget.value=String(shown)
            e.currentTarget.blur()
          }
        }}/>
      {unit && <span>{unit}</span>}
    </span>
  </label>
}

export function timecode(t: number, precision=1) {
  const seconds = Math.max(0, Math.round(t*(10**precision))/(10**precision))
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+(seconds%60).toFixed(precision).padStart(precision ? 3+precision : 2,'0')
}
