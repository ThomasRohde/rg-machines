import {describe,expect,it} from 'vitest'
import {relocationDigest as audit} from '../scripts/check-native-programs.mjs'

const ptx=(path='work',id='abcd0123')=>Buffer.from([
  '\t.file\t1 "C:\\\\'+path+'\\\\renderer\\\\native\\\\shaders\\\\trace.cu"',
  '\t.file\t2 "C:\\\\'+path+'\\\\.tools\\\\native\\\\optix\\\\include\\\\optix.h"',
  '\t.loc\t1 300 0',
  '\tadd.s32 %r2,%r0,%r1;',
  '\t.section\t.debug_str',
  '\t{',
  '$L__info_string0:',
  '.b8 '+Buffer.from('_ZN38_INTERNAL_'+id+'_8_trace_cu_3755708a17').join(','),
  '\t}',
].join('\r\n'))

describe('Relocated CUDA source package',()=>{
  it('only removes the directory prefix and hash inside a debug symbol',()=>{
    expect(audit(ptx('other kit','12345678'))).toBe(audit(ptx()))
    for(const [a,b] of [['trace.cu','other.cu'],['.s32','.s16'],['300','301'],
                        ['%r1','%r0'],['56,97,49','56,97,50']]){
      const raw=ptx().toString()
      expect(raw).toContain(a)
      expect(audit(Buffer.from(raw.replace(a,b)))).not.toBe(audit(ptx()))
    }
  })
  it('rejects mixed roots and missing debug metadata',()=>{
    expect(()=>audit(Buffer.from(ptx().toString().replace('work','other')))).toThrow('single project root')
    expect(()=>audit(Buffer.from(ptx().toString().replace('.debug_str','.debug_line')))).toThrow()
    expect(()=>audit(ptx('work','not-a-hash'))).toThrow('source hash')
  })
})
