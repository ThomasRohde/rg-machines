import type { Draft } from '../site-tools/draft'
import { goalLabel } from '../site-tools/goals'
import { useState } from 'react'

export function ExperimentResults({draft}:{draft:Draft}) {
  const run=draft.experiments.find(r=>r.experimentId===draft.selectedCandidate?.experimentId)??draft.experiments[0]
  return run?<Results key={run.experimentId} draft={draft} run={run}/>:null
}

function Results({draft,run}:{draft:Draft;run:Draft['experiments'][number]}) {
  const [candidate,setCandidate]=useState(draft.selectedCandidate?.candidateId??run.bestId??'baseline')
  const row=run.rows.find(r=>r.candidateId===candidate)??run.rows[0]
  const nominal=run.rows[0].trials[0].evaluation
  const applied=draft.selectedCandidate?.candidateId
  return <details className="experiment-result">
    <summary>{run.simulations} simulations · {applied?'Using '+applied:run.revision===draft.revision?
      'Inspect candidates':'Earlier draft'}</summary>
    <div className="trial-body">
      <label>Candidate <select value={candidate} onChange={e=>setCandidate(e.target.value)}>
        {run.rows.map(r=><option key={r.candidateId} value={r.candidateId}>
          {r.candidateId==='baseline'?'Original':r.candidateId} · {r.successfulTrials}/{r.trials.length} passed
          {r.candidateId===run.bestId?' · best':''}
        </option>)}
      </select></label>
      {row.settings.map((s,i)=><div key={s.partId+s.key}>{s.partId} · {s.key} · {+run.axes[i].base.toFixed(5)} → {+s.value.toFixed(5)} {run.axes[i].unit}</div>)}
      {row.trials.map((t,i)=>{
        const offset=run.adjustments[i-1]
        return <div key={i}>
          <b>{offset?offset.partId+' · '+offset.key+' '+(offset.offset>0?'+':'')+offset.offset:'As designed'}</b>
          {t.error&&<p>{t.error}</p>}
          {t.evaluation?.results.map((r,j)=><div className="draft-entry" key={j}>
            <span>{r.objective?'Objective':r.met?'Met':'Missed'}</span>
            <div><b>{goalLabel(run.goals[j])}</b><small>{r.summary}</small>
              {i===0&&candidate!=='baseline'&&nominal&&<small>Original · {nominal.results[j].summary}</small>}
            </div>
          </div>)}
        </div>
      })}
      <small>Inspecting a result leaves the draft unchanged. A proposal still requires your approval.</small>
    </div>
  </details>
}
