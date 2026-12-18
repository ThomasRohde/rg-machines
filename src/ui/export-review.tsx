import { ArrowDownToLine, Video } from 'lucide-react'
import type { Props } from './common'

export function ExportReview({s}:Props) {
  const request=s.siteTools.pendingExport
  if(!request||!s.take)return null
  const {choices,format,direction}=request
  const local=format==='rgfilm'
  const seconds=+(direction?.timing.duration??s.take.duration/choices.speed).toFixed(3)
  return <>
    <p>Download <strong>{s.take.machine.name}</strong> {local?'as a film script for RG Render?':'as a video from this browser?'}</p>
    <dl className="export-summary">
      <dt>Output</dt><dd>{local?'.rgfilm · needs RG Render':'1080p · 60 fps · '+request.encoding}</dd>
      <dt>Camera</dt><dd>{direction?direction.name:choices.camera==='Free'?'Stationary close-up':choices.camera}</dd>
      <dt>Full take</dt><dd>{seconds} s {direction?'· Edited timing':'at '+choices.speed+'×'}</dd>
      <dt>Sound</dt><dd>{choices.muted?'Muted':direction?direction.timing.sound+' · Stereo':'Stereo'}</dd>
      <dt>Background</dt><dd>{choices.scenery?'Workshop':'Plain'}</dd>
    </dl>
    <p className="subtle">The file includes the full performance. Temporary guides and replay loops stay out of the film.</p>
    <div className="end-row">
      <button className="secondary" onClick={()=>s.panelTo(null)}>Cancel</button>
      <button className="primary" onClick={()=>s.film(local,request)}>
        {local?<ArrowDownToLine size={17}/>:<Video size={17}/>}{local?'Download RG film':'Download video'}
      </button>
    </div>
  </>
}
