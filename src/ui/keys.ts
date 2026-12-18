import type { Workshop } from '../workshop'
import type { V3 } from '../model'

export function shortcuts(s: Workshop, event: KeyboardEvent) {
  if (!s.ready) return
  const key = event.key.toLowerCase()
  const mod = event.metaKey || event.ctrlKey
  if (s.siteTools.draft && !s.watching && !s.panel) {
    if (key==='home') { event.preventDefault(); s.stage?.fit() }
    return
  }
  if (s.insert) {
    if (key==='escape') { event.preventDefault();s.finishInsert() }
    return
  }
  if (key==='escape' && s.panel) { s.panelTo(null); return }
  if (s.panel || (event.target instanceof HTMLElement && event.target.matches('input,select,textarea,[contenteditable]'))) return
  if (key==='/' && !mod && !event.altKey && !s.watching && !s.busy) {
    event.preventDefault()
    s.startInsert()
    return
  }
  if (s.busy) { if (key==='escape') s.cancelBusy(); return }
  if(s.studio.open)return
  if (key==='escape' && s.parts.expanded && !s.watching) { s.browse(false); return }
  if (event.target instanceof HTMLElement && event.target.closest('.parts-library,.compact-shelf')) {
    if (key==='backspace' || key==='delete' || key==='d' || (mod && key==='g')) {
      event.preventDefault()
      return
    }
    if (key===' ' || key.startsWith('arrow') || ['home','end','pageup','pagedown'].includes(key)) return
  }
  if (key===' ') {
    event.preventDefault()
    if (!event.repeat) s.toggle()
    return
  }
  if (s.watching) {
    if (key==='escape') { s.build(); return }
    if (key==='m') s.mute()
    if (key==='arrowleft' || key==='arrowright') {
      event.preventDefault()
      if (s.recording) return
      s.stop()
      s.seek(s.clock.time() + (key==='arrowleft'?-1:1)*(event.shiftKey ? 1:1/(s.studio.enabled?60:s.take?.fps??60)))
    }
    return
  }
  if (mod) {
    if (key==='z') { event.preventDefault(); s.change(e=>event.shiftKey?e.redo():e.undo()) }
    if (key==='y') { event.preventDefault(); s.change(e=>e.redo()) }
    if (key==='s') { event.preventDefault(); s.panelTo('save') }
    if (key==='d') { event.preventDefault(); s.change(e=>e.duplicate(),true) }
    if (key==='g' && s.editor.ids.length>1) { event.preventDefault(); s.change(e=>e.group(event.shiftKey)) }
    return
  }
  if (key==='escape') { s.stage?.tools.cancel(); s.select(); s.setTool('Select'); return }
  if (key==='d' && !event.altKey && s.selected) {
    event.preventDefault()
    if (!event.repeat) s.drop()
    return
  }
  if (key==='backspace' || key==='delete') { event.preventDefault(); s.change(e=>e.remove()) }
  if (key==='i') s.setInspector()
  if (key==='v') s.setTool('Select')
  if (key==='g') s.setTool('Move')
  if (key==='r') s.setTool('Rotate')
  if (key==='m') s.setTool('Measure')
  if (key==='f') { s.quick=false; s.stage?.focus() }
  if (key==='home') { event.preventDefault();s.stage?.fit() }
  if (key==='?') s.panelTo('help')
  const step = event.shiftKey ? .01 : .001
  const delta:Record<string,V3> = {
    arrowleft:[-step,0,0],arrowright:[step,0,0],arrowup:[0,0,-step],arrowdown:[0,0,step],
    pageup:[0,step,0],pagedown:[0,-step,0]
  }
  if (s.selected && delta[key]) { event.preventDefault();s.shift(delta[key]) }
}
