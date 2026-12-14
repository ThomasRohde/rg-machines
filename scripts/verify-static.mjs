// Point RG_PREVIEW at the unpacked web build on any local static server.
// This exercises both lazy bundles, then follows a design link as a new user.
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { inspect, url } from './browser.mjs'
import { readMovie } from '../src/documents/movie.ts'
import { readRecording, sameRecording } from './recording.mjs'

const reference = process.env.RG_REVIEW_DIR ?? 'review'
const channel = process.env.RG_BROWSER ?? 'chrome'
const graphics = process.env.RG_RENDERER ?? 'auto'
await inspect(channel, graphics, async ({ page, watch, diagnostics, click, project }) => {
  expect(new URL(page.url()).pathname).toBe(url.pathname)
  console.log('Served from', page.url())
  await watch(true)
  expect((await diagnostics()).outcome).toContain('Bell struck at 2.317 s')
  await click('Share')
  const script=page.waitForEvent('download')
  await click('Export for local rendering')
  const local=await readMovie(await readFile(await (await script).path()))
  expect([local.previewHz,local.take.fps,local.mix?.length]).toEqual([60,240,960044])
  expect(local.shots.map(s=>s.label)).toEqual(['Release','Dominoes'])
  expect(local.shots[1].t).toBeLessThan(1.725)
  expect(local.shots[1].end).toBe(local.take.duration)
  console.log('Local script',local.take.fps,'Hz',local.shots.length,'shots',local.mix.length,'audio bytes')
  await page.locator('.busy').waitFor({state:'hidden'})
  await click('Share')
  const film = page.waitForEvent('download', { timeout: 240000 })
  await click('Export film')
  const file = await (await film).path()
  const streams = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file
  ], { encoding: 'utf8' })).streams
  const video = streams.find(s => s.codec_type === 'video')
  const audio = streams.find(s => s.codec_type === 'audio')
  expect([video.width, video.height, Number(video.nb_read_frames), audio.channels]).toEqual([1920, 1080, 300, 2])
  console.log('Tabletop film', video.width, video.height, video.nb_read_frames, video.avg_frame_rate, audio.codec_name, audio.channels)

  await page.locator('.busy').waitFor({ state: 'hidden' })
  await click('Edit')
  await project('Across the Room')
  await click('Share')
  const field = page.getByLabel('Design link')
  await expect(field).toHaveValue(/#m=.+/)
  const link = new URL(await field.inputValue())
  expect(link.origin).toBe(url.origin)
  expect(link.pathname).toBe(url.pathname)
  expect(link.hash).toMatch(/^#m=[a-zA-Z0-9_-]+$/)

  const guest = await page.context().browser().newPage()
  const button = name => guest.getByRole('button', { name, exact: true })
  try {
    await guest.goto(link.href)
    await expect(button('Project menu')).toHaveText(/Across the Room/)
    await expect(button('Run')).toBeEnabled({ timeout: 30000 })
    await button('Watch').click()
    await guest.locator('.shots img').first().waitFor({ timeout: 45000 })
    await guest.locator('.busy').waitFor({ state: 'hidden' })
    await button('Run diagnostics').click()
    const outcome = await guest.locator('.outcome').textContent()
    console.log('Fresh design link', outcome)
    expect(outcome).toContain('Bell struck at 24.996 s')
    await button('Close').click()
    await button('Share').click()
    const download = guest.waitForEvent('download')
    await button('Take file').click()
    const rerun = readRecording(await readFile(await (await download).path()))
    const original = readRecording(await readFile(join(reference, 'room.rgtake')))
    sameRecording('Room in static build', original, rerun)
    console.log('Matched original recording', rerun.data.hits.length, 'events and', rerun.poses.length, 'pose bytes')
  } finally { await guest.close() }
})
