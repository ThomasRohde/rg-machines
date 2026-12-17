import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { kinds } from '../model'
import { makePart, mechanisms } from '../catalog/mechanisms'
import { filmKinds } from './filmSupport'

it('requires a film adapter and an inventory entry for every workshop kind',()=>{
  const rows=readFileSync('renderer/COVERAGE.md','utf8').split(/\r?\n/)
    .filter(line=>/^`\w+` \| /.test(line)).map(line=>line.split(' | '))
  expect(rows.map(row=>row[0])).toEqual(kinds.map(kind=>'`'+kind+'`'))
  expect(Object.keys(mechanisms).sort()).toEqual([...kinds].sort())
  expect([...filmKinds].sort()).toEqual([...kinds].sort())
  kinds.forEach((kind,i)=>{
    const row=rows[i]
    expect(row,kind).toHaveLength(11)
    expect(row[1]).toBe(makePart(kind,'part').name)
    expect(row.every(cell=>cell.trim().length>0)).toBe(true)
    expect(row[3],kind).toBe(kind==='weight'?'shared profiles':'shared mesh')
    expect(row.slice(6,8),kind).toEqual(['reviewed','reviewed'])
    expect(row[9],kind).toBe('accepted')
    expect(row.some(value=>/^(pending|unsupported|review)$/i.test(value.trim())),kind).toBe(false)
  })
})
