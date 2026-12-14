import {describe,expect,it} from 'vitest'
import {awaitIdle,utilization} from '../scripts/renderer-idle'

describe('Adapter preflight for timed studies',()=>{
  it('rejects missing data and ambiguous readings',()=>{
    for(const input of ['','N/A','0\n99','13 %','101','0.9','-1','1e2']) {
      expect(()=>utilization(input)).toThrow('percentage')
    }
    expect(utilization(' 100\r\n')).toBe(100)
    expect(utilization('0')).toBe(0)
  })

  it('requires three consecutive quiet readings after a pause or a spike',async()=>{
    const values=[4,5,null,2,2,35,3,20,10]
    const waits:number[]=[]
    const report=await awaitIdle('unused',new AbortController().signal,{
      held(){if(values[0]!==null)return false;values.shift();return true},
      read(){return values.shift()!},
      async wait(ms){waits.push(ms)},
      notice(){},
    })
    expect(values).toHaveLength(0)
    expect(report).toMatchObject({samples:8,peak:35,adapter:0,limit:20,priorPercent:[3,20,10]})
    expect(waits).toEqual([600,600,5000,600,600,5000,600,600])
  })

  it('can abort before a worker is created',async()=>{
    const cancel=new AbortController()
    await expect(awaitIdle('unused',cancel.signal,{
      held:()=>true, read:()=>{throw Error('must not sample')},
      async wait(){cancel.abort(Error('cancelled'))},notice(){},
    })).rejects.toThrow('cancelled')
  })
})
