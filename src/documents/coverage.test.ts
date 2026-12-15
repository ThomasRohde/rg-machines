import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { kinds } from '../model'
import { makePart, mechanisms } from '../catalog/mechanisms'
import { filmKinds } from './filmSupport'

it('accounts for every workshop kind, including explicit gaps in both renderers',()=>{
  const rows=readFileSync('renderer/COVERAGE.md','utf8').split(/\r?\n/)
    .filter(line=>/^`\w+` \| /.test(line)).map(line=>line.split(' | '))
  expect(rows.map(row=>row[0])).toEqual(kinds.map(kind=>'`'+kind+'`'))
  expect(Object.keys(mechanisms).sort()).toEqual([...kinds].sort())
  expect(new Set(filmKinds).size).toBe(filmKinds.length)
  expect(filmKinds.every(k=>kinds.includes(k))).toBe(true)
  kinds.forEach((kind,i)=>{
    const row=rows[i]
    expect(row,kind).toHaveLength(11)
    expect(row[1]).toBe(makePart(kind,'part').name)
    expect(row.every(cell=>cell.trim().length>0)).toBe(true)
    const supported=filmKinds.includes(kind)
    for (const column of [3,6,7,8]) expect(row[column]!=='pending',kind).toBe(supported)
    if (row[9]==='accepted') expect(supported,kind).toBe(true)
  })
})
