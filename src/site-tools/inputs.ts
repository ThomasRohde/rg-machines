// Define the WebMCP schema and the checks run at the callback boundary together.
// The host can omit validation. Only decoded values reach the workshop.
export interface Input<T> {
  schema: object
  read(value:unknown, path:string): T
}
type Fields = Record<string,Input<unknown>>
export type Decoded<T> = T extends Input<infer V> ? V : never
type Values<T extends Fields> = {[K in keyof T]:Decoded<T[K]>}

function check(ok:unknown, message:string):asserts ok {
  if (!ok) throw new Error(message)
}

export function string(maxLength:number, description:string, pattern?:RegExp):Input<string> {
  return {
    schema:{type:'string',minLength:1,maxLength,description,...(pattern && {pattern:pattern.source})},
    read(v,path) {
      check(typeof v==='string' && v.length<=maxLength && v.trim() && !/[\u0000-\u001f]/.test(v) &&
        (!pattern || pattern.test(v)), 'Check '+path+' (1–'+maxLength+' characters).')
      return v
    },
  }
}

export function choice<const T extends readonly string[]>(items:T):Input<T[number]> {
  return {
    schema:{type:'string',enum:items},
    read(v,path) {
      check(typeof v==='string' && items.includes(v),path+' must be one of '+items.join(', ')+'.')
      return v
    },
  }
}

export const boolean:Input<boolean>={
  schema:{type:'boolean'},
  read(v,path) {
    check(typeof v==='boolean','Expected a boolean at '+path+'.')
    return v
  },
}

export function number(minimum:number,maximum:number,integer=false):Input<number> {
  return {
    schema:{type:integer?'integer':'number',minimum,maximum},
    read(v,path) {
      check(typeof v==='number' && v>=minimum && v<=maximum && (!integer || Number.isInteger(v)),
        'Check '+path+' ('+minimum+' to '+maximum+(integer?', whole numbers':'')+').')
      return v
    },
  }
}

export function list<T>(item:Input<T>,maxItems=16,uniqueItems=false,minItems=1):Input<T[]> {
  return {
    schema:{type:'array',items:item.schema,minItems,maxItems,uniqueItems},
    read(v,path) {
      check(Array.isArray(v),'Expected an array at '+path+'. If the form sends text, use raw JSON with unquoted brackets.')
      check(v.length>=minItems && v.length<=maxItems && (!uniqueItems || new Set(v).size===v.length),
        'Supply '+minItems+'–'+maxItems+(uniqueItems?' distinct':'')+' items at '+path+'.')
      return Array.from(v,(value,i)=>item.read(value,path+'['+i+']'))
    },
  }
}

function record(value:unknown,path:string):asserts value is Record<string,unknown> {
  check(value && typeof value==='object' && !Array.isArray(value) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)), 'Expected an object at '+path+'.')
}

export function numericFields(description:string):Input<Record<string,number>> {
  return {
    schema:{type:'object',description,additionalProperties:{type:'number'},minProperties:1,maxProperties:16},
    read(v,path) {
      record(v,path)
      const entries=Object.entries(v)
      check(entries.length && entries.length<=16 && entries.every(([k,n])=>k.length<=48 && Number.isFinite(n)),
        'Supply 1–16 numeric settings at '+path+'.')
      return Object.fromEntries(entries) as Record<string,number>
    },
  }
}

export function object<R extends Fields,O extends Fields=Record<never,never>>(required:R,optional?:O):Input<Values<R>&Partial<Values<O>>> {
  const fields:Fields={...required,...optional}
  const keys=Object.keys(required)
  const properties=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.schema]))
  return {
    schema:{type:'object',properties,required:keys,additionalProperties:false},
    read(v,path) {
      record(v,path)
      for (const key of keys) check(Object.hasOwn(v,key),'Missing '+path+'.'+key+'.')
      const decoded=Object.entries(v).map(([key,value])=>{
        check(Object.hasOwn(fields,key),'Unexpected argument in '+path+'.')
        return [key,fields[key].read(value,path+'.'+key)]
      })
      return Object.fromEntries(decoded) as Values<R>&Partial<Values<O>>
    },
  }
}

// Declare useful chaining fields. All tools can also return a recoverable error.
const id={type:'string'}
const optionalId={type:['string','null']}
const rows={type:'array',items:{type:'object'}}
const result=(properties:object)=>({type:'object',properties:{error:id,message:id,...properties}})
const outputs:Record<string,object>={
  rg_get_context:result({projectId:id,revision:id,access:id,mode:id,takeId:optionalId,tools:{type:'array',items:id}}),
  rg_inspect_machine:result({revision:id,takeId:optionalId,parts:rows,nextCursor:optionalId}),
  rg_list_parts:result({families:rows,total:{type:'integer'},nextOffset:{type:['integer','null']}}),
  rg_list_examples:result({examples:rows}),
  rg_describe_part:result({family:id,kind:id,anchors:rows,variants:rows,values:rows,settings:rows}),
  rg_get_machine_graph:result({revision:id,takeId:optionalId,edges:rows}),
  rg_get_state_at_time:result({takeId:id,bodies:rows,readings:rows}),
  rg_get_trajectory:result({takeId:id,bodyId:id,points:rows}),
  rg_query_events:result({takeId:id,total:{type:'integer'},events:rows}),
  rg_trace_chain:result({takeId:id,steps:rows}),
  rg_find_placement:result({revision:id,candidates:rows,requestedPlacementFound:{type:'boolean'}}),
  rg_define_goals:result({goalId:id,revision:id,goals:rows}),
  rg_evaluate_goals:result({goalId:optionalId,takeId:id,met:{type:'boolean'},score:{type:'number'},results:rows}),
  rg_run_experiment:result({experimentId:id,revision:id,goalId:id,tested:rows,simulations:{type:'integer'}}),
  rg_apply_candidate:result({revision:id,settings:rows}),
  rg_inspect_film:result({takeId:id,shots:rows,moments:rows,framing:rows,samples:rows,camera:id}),
  rg_inspect_direction:result({takeId:id,revision:optionalId,versions:rows}),
  rg_create_direction:result({takeId:id,directionId:id,revision:id}),
  rg_edit_direction:result({takeId:id,directionId:id,revision:id}),
  rg_review_direction:result({takeId:id,directionId:id,mode:id}),
  rg_propose_direction:result({takeId:id,directionId:id,revision:id,awaitingUserConfirmation:{type:'boolean'}}),
  rg_prepare_export:result({takeId:id,format:id,awaitingUserConfirmation:{type:'boolean'}}),
  rg_read_take:result({takeId:id,events:rows,outcomes:rows,nextCursor:optionalId}),
  rg_simulate:result({revision:id,takeId:id,events:rows,outcomes:rows}),
}

export function tool<T>(name:string,description:string,readOnlyHint:boolean,input:Input<T>,
  run:(args:T,signal?:AbortSignal)=>object) {
  const outputSchema=outputs[name]
  return {
    name,description,inputSchema:input.schema,...(outputSchema&&{outputSchema}),annotations:{readOnlyHint,untrustedContentHint:true},
    execute(data:unknown, options?:{signal?:AbortSignal}) {
      let args:T
      try { args=input.read(data,name) }
      catch (e) { return {error:'INVALID_INPUT',message:(e as Error).message} }
      try { return run(args,options?.signal) }
      catch (e) { return {error:'INVALID_OPERATION',message:(e as Error).message} }
    },
  }
}

export const partId=string(72,'Part ID, unique within this machine.',/^[a-zA-Z0-9_-]+$/)
export const partLimit=16
export const partIds=list(partId,partLimit,true)
export const takeId=string(80,'Recording ID from rg_inspect_machine or rg_simulate.')
export const cursor=string(80,'The nextCursor from the preceding page.')
export const revision=string(80,'Latest draft revision from rg_inspect_machine or the last edit. Refresh after every edit.')
