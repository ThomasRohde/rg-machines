/** Ordered grants for the current page and project only. Final delivery is always a UI action. */
export const access = ['inspect','replay','draft','simulate','prepare'] as const
export type Access = typeof access[number]

export const accessLabel:Record<Access,string>={
  inspect:'Inspection only',replay:'Guided replay',draft:'Draft authoring',simulate:'Simulations',prepare:'Export review',
}

export const privileges:Record<Access,string> = {
  inspect:'Inspect this machine and its recording',
  replay:'Also guide the view and replay',
  draft:'Also edit a temporary draft',
  simulate:'Also run simulations and experiments',
  prepare:'Also prepare an export for my confirmation',
}

export function allows(level:Access,required:Access) {
  return access.indexOf(level)>=access.indexOf(required)
}

// An unclassified tool is never registered. Tests compare this manifest with the actual inventory.
export const scopes:Record<Access,readonly string[]> = {
  inspect:['rg_get_context','rg_inspect_machine','rg_list_examples','rg_list_parts','rg_describe_part',
    'rg_get_machine_graph','rg_measure','rg_find_placement','rg_check_clearance','rg_read_take','rg_validate_machine',
    'rg_get_state_at_time','rg_get_trajectory','rg_query_events','rg_trace_chain','rg_diagnose_machine','rg_evaluate_goals','rg_inspect_film','rg_inspect_direction'],
  replay:['rg_show_event','rg_present','rg_control_playback','rg_review_direction'],
  draft:['rg_new_machine','rg_add_parts','rg_update_parts','rg_duplicate_parts','rg_remove_parts','rg_connect_parts',
    'rg_assemble','rg_define_goals','rg_checkpoint','rg_compare_draft','rg_compare_takes','rg_propose_machine','rg_create_direction','rg_edit_direction','rg_propose_direction'],
  simulate:['rg_simulate','rg_run_experiment','rg_compare_experiments','rg_apply_candidate'],
  prepare:['rg_prepare_export'],
}
export function permitted(level:Access) {
  return access.filter(needed=>allows(level,needed)).flatMap(needed=>scopes[needed])
}
