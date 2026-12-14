import type { Workshop } from '../workshop'
import type { Machine, V3 } from '../model'
import { actions, types } from '../catalog/catalog'
import { Draft } from './draft'
import { choice, list, number, object, partId, partIds, revision, string, takeId, tool } from './inputs'
import { add, addition, attachment, connect, describe, durationSeconds, family, modify, name, select, update, variant, vector } from './parts'
import { compare, staleTake } from './report'

export function authoringTools(s:Workshop) {
  const {catalog,siteTools}=s
  const busy={error:'BUSY',message:'Finish the current operation and return to Build or the draft.'}
  function write(token:string,fn:(draft:Draft)=>object) {
    const draft=siteTools.draft
    if (!draft) return {error:'NO_DRAFT',message:'Start with rg_new_machine.'}
    if (draft.stale || draft.revision!==token)
      return {error:'STALE_REVISION',message:'Inspect the draft again before editing.'}
    if (draft.proposed) return {error:'IN_REVIEW',message:'Wait for the user to finish reviewing the proposal.'}
    if (draft.running || s.watching || s.recording || s.panel || s.insert) return busy
    return fn(draft)
  }
  return [
    tool('rg_list_parts','Search the workshop catalog by keyword, category or action. Returns up to 25 families with their matching preset. Use nextOffset to continue.',true,
      object({},{query:string(80,'Search term, part name or preset.'),category:choice(types),action:choice(actions),offset:number(0,10000,true)}),
      ({query,category,action,offset=0})=>{
        const matches=catalog.search({query,type:category,action})
        return {total:matches.length,nextOffset:offset+25<matches.length ? offset+25 : null,
          families:matches.slice(offset,offset+25).map(({family:f,choice:c})=>({
            family:f.id,name:f.name,kind:f.kind,category:f.category,summary:f.summary,variant:c.variant,
          }))}
      }),
    tool('rg_describe_part','Describe one catalog family and optional variant, or an existing partId. Lists editable values, settings, units, snap targets, anchor indices and available connections.',true,
      object({},{family,variant,partId}),args=>describe(catalog,s.current,args)),
    tool('rg_new_machine','In Build, start a temporary draft from blank or a copy of the current design. Choose space only for blank. Returns the revision needed for edits and the surface dimensions in mm. Only the user can accept.',false,
      object({source:choice(['blank','current'])},{name,space:choice(['table','room']),durationSeconds}),
      args=>{
        if (siteTools.draft) return {error:'DRAFT_EXISTS',message:'Inspect the existing draft or ask the user to discard it.'}
        if (s.watching || s.panel || s.recording || s.insert || s.stage?.tools.dragging ||
            document.activeElement?.matches('input,textarea,select,[contenteditable]')) return busy
        if (args.source==='current' && args.space) throw new Error('Choose a workspace only on a blank machine.')
        const space=args.space??'table'
        const base:Machine=args.source==='current' ? s.doc :
          {version:1,name:'Untitled machine',space,parts:[],views:[],duration:space==='room'?24:6}
        const doc={...base,name:args.name??base.name,duration:args.durationSeconds??base.duration}
        const draft=new Draft(s,doc,args.source,args.source==='current' ? siteTools.recording() : undefined)
        s.stage?.tools.cancel()
        siteTools.draft=draft
        s.sync()
        return draft.info()
      }),
    tool('rg_add_parts','Add parts to the draft in order with unique IDs. Set positionMm [X,Y,Z] (bottom center, Y up), snapTo an earlier part ID, or omit both for free space. Optional offsetMm is in world axes. Use rg_describe_part for values and settings. Check validation after each batch.',false,
      object({revision,parts:list(addition)}),args=>write(args.revision,d=>d.edit(e=>add(e,catalog,args.parts)))),
    tool('rg_update_parts','Edit draft parts by ID, rename the draft or set its run length. positionMm is absolute, snapTo aligns to a part, offsetMm adds a world translation. Use inspector units from rg_describe_part. Returns a new revision.',false,
      object({revision},{parts:list(update),name,durationSeconds}),args=>write(args.revision,d=>d.edit(e=>modify(e,args)))),
    tool('rg_connect_parts','Connect a draft partId to targetId. For end A or B use a target anchor index (default 0) or body and localMm. For drive use the powered gear as partId and source shaft as targetId. Set disconnect true without a target to release an end.',false,
      object({revision,connections:list(attachment)}),args=>write(args.revision,d=>d.edit(e=>connect(e,args.connections)))),
    tool('rg_remove_parts','Remove the listed draft parts and release any attachments to them. Check openEnds in validation afterward.',false,
      object({revision,partIds}),args=>write(args.revision,d=>d.edit(e=>{
        select(e,args.partIds)
        e.remove()
        return []
      }))),
    tool('rg_duplicate_parts','Copy draft parts together. Optionally translate by offsetMm [X,Y,Z]. Internal links are remapped and external links detached. Returns the copies in request order with new IDs.',false,
      object({revision,partIds},{offsetMm:vector}),args=>write(args.revision,d=>d.edit(e=>{
        select(e,args.partIds)
        e.duplicate(args.offsetMm?.map(n=>n/1000) as V3|undefined)
        return e.ids
      }))),
    tool('rg_validate_machine','Check the draft for placement problems, moving pieces, open connections and unsupported mounts. Simulate to test actual handoffs.',true,
      object({}),()=>siteTools.draft?.info()??{error:'NO_DRAFT',message:'Start with rg_new_machine.'}),
    tool('rg_simulate','Run the current draft with the workshop physics engine. Returns takeId, recorded outcomes and first page of events. Pass partIds for specific signals or strikes. Rerun after changing the design.',false,
      object({revision},{partIds}),(args,signal)=>write(args.revision,d=>d.simulate(args.partIds,signal))),
    tool('rg_compare_takes','Compare recorded signals and strikes in two retained draft trials. For a copied design the first trial can be compared with the original take. Positive deltaSeconds means later. Null before or after means an absent part.',true,
      object({beforeTakeId:takeId,afterTakeId:takeId},{partIds}),args=>{
        const before=siteTools.draft?.findTake(args.beforeTakeId)
        const after=siteTools.draft?.findTake(args.afterTakeId)
        if (!before || !after) return staleTake
        if (before===after) throw new Error('Choose two different takes.')
        return compare(before,after,args.partIds)
      }),
    tool('rg_propose_machine','Freeze a simulated draft for the user to preview and accept, discard or return for changes. Never applies edits to the project. Verify desired outcomes first.',false,
      object({revision}),args=>write(args.revision,d=>{
        if (!d.current) return {error:'SIMULATE_FIRST',message:'Run rg_simulate on this revision before proposing it.'}
        d.proposed=true
        s.changed()
        return {...d.status(),awaitingUserReview:true}
      })),
  ]
}
