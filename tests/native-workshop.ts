import { expect, type Page } from '@playwright/test'
import { permitted, scopes } from '../src/site-tools/access'

export const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true})
export const click = (page:Page,name:string) => button(page,name).click()
export const inspect = (page:Page,partIds?:string[]) => page.webmcp.callTool('rg_inspect_machine',partIds ? {partIds} : {})
export const read = (page:Page,takeId:string,partIds:string[]) => page.webmcp.callTool('rg_read_take',{takeId,partIds})
export const draft = (page:Page) => page.evaluate(()=>localStorage.getItem('rg.workshop.draft.1'))

export async function start(page:Page,example:string) {
  page.on('pageerror',error=>{throw error})
  // Resolve the fragment against the configured workshop, including its Pages subdirectory.
  await page.goto('#example='+example)
  await expect(button(page,'Run')).toBeEnabled({timeout:45000})
}

export async function project(page:Page,item:string) {
  await click(page,'Project menu')
  await page.getByRole('dialog').getByRole('button',{name:item,exact:true}).click()
}

export async function allow(page:Page) {
  await project(page,'Site tools')
  await expect(button(page,'Allow site tools')).toBeVisible()
  expect(await page.webmcp.tools()).toEqual([])
  await click(page,'Allow site tools')
  await expect(button(page,'Stop site tools')).toBeVisible()
  await expect.poll(async()=> (await page.webmcp.tools()).map(t=>t.name).sort())
    .toEqual(permitted('replay').sort())
}

export async function watchReady(page:Page) {
  await expect(page.locator('.shots img').first()).toBeVisible({timeout:45000})
  await expect(page.locator('.busy')).toHaveCount(0)
}

export async function allowDrafts(page:Page) {
  await project(page,'Site tools')
  const author=page.getByRole('checkbox',{name:'Allow machine authoring'})
  await expect(author).not.toBeChecked()
  await author.check()
  await click(page,await button(page,'Update access').isVisible()?'Update access':'Allow site tools')
  await expect(button(page,'Stop site tools')).toBeVisible()
  await expect.poll(async()=> (await page.webmcp.tools()).map(t=>t.name).sort()).toEqual(permitted('simulate').sort())
  expect((await page.webmcp.tools()).map(t=>t.name)).toEqual(expect.arrayContaining([
    'rg_add_parts','rg_compare_takes','rg_connect_parts','rg_describe_part','rg_duplicate_parts',
    'rg_inspect_machine','rg_list_parts','rg_new_machine','rg_propose_machine','rg_read_take',
    'rg_remove_parts','rg_show_event','rg_simulate','rg_update_parts','rg_validate_machine',
  ]))
  expect((await page.webmcp.tools()).filter(t=>t.annotations?.readOnly).map(t=>t.name).sort()).toEqual([
    ...scopes.inspect,'rg_compare_takes','rg_compare_draft','rg_compare_experiments',
  ].sort())
}

export function useTools(page:Page) {
  return async(name:string,args:Record<string,unknown>={})=>{
    const result=await page.webmcp.callTool('rg_'+name,args)
    expect(result,name+': '+JSON.stringify(result).slice(0,320)).not.toHaveProperty('error')
    return result
  }
}
