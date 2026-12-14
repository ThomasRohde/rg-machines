// Build only the public viewing page. Never mirror the review folder, which
// also holds diagnostics, a local preview and private release archives.
import assert from 'node:assert/strict'
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { examples, previewName, renderGallery } from './review-page.mjs'
import { readRecording } from './recording.mjs'

const root = 'dist-pages'
const dest = join(root, 'review')
const assets = new Set()
const links = {}
const films = {}

for (const { key, title, duration, stills } of examples) {
  const design = key + '.rg.json'
  const take = key + '.rgtake'
  const machine = JSON.parse(await readFile(join('review', design), 'utf8'))
  const recorded = readRecording(await readFile(join('review', take)))
  assert.equal(machine.name, title)
  assert.deepEqual(recorded.data.machine, machine, title + ' design and recorded take differ')
  if (key === 'curtain') {
    const signals = kind => recorded.data.hits.filter(hit => hit.type === 'signal' &&
      machine.parts.find(p => p.id === hit.a)?.kind === kind)
    assert.equal(signals('musicbox').length, 17)
    assert.equal(signals('sign').length, 1)
    assert.equal(signals('candle').length, 1)
    assert(signals('sign')[0].t < signals('candle')[0].t)
  } else {
    assert(recorded.data.hits.some(hit => hit.type === 'bell'), title + ' has no bell contact')
  }
  // Same portable fragment as Share. The viewer lives one directory below the app.
  const compressed = gzipSync(JSON.stringify(machine))
  // RFC 1952, section 2.3.1. Mark the OS as unspecified so Windows and
  // Linux builds produce identical public links for the same design.
  compressed[9] = 255
  const hash = compressed.toString('base64url')
  assert(hash.length <= 24 * 1024, title + ' exceeds the design link limit')
  links[key] = '#m=' + hash
  assets.add(design).add(take)
  if (duration) {
    films[key] = key + '.mp4'
    assets.add(films[key]).add(key + '-poster.webp')
  }
  for (const [, suffix] of stills) {
    const name = key + '-' + suffix
    assets.add(name + '.png')
    const preview = previewName(name)
    if (preview) assets.add(preview)
  }
}

const gallery = renderGallery(links, films, { hosted: true })
const index = await readFile(join(root, 'index.html'), 'utf8')
const notices = await readFile(join(root, 'THIRD-PARTY-NOTICES.md'), 'utf8')
assert(notices.includes('@dimforge/rapier3d-deterministic-compat'))
const bundles = await readdir(join(root, 'assets'))
assert(bundles.some(file => /^simulation\.worker-.+\.js$/.test(file)), 'Missing simulation worker')
assert(bundles.some(file => /^film-.+\.js$/.test(file)), 'Missing film encoder')
await mkdir(dest)
for (const file of assets) {
  const source = join('review', file)
  const stat = await lstat(source)
  assert(stat.isFile() && stat.size > 0, 'Invalid public asset ' + file)
  await copyFile(source, join(dest, file))
}
for (const [dir, html] of [[root, index], [dest, gallery]]) {
  assert.doesNotMatch(html, /localhost|127\.0\.0\.1|file:\/\//i)
  for (const [, path] of html.matchAll(/(?:href|src|poster)="([^"#]+)/g)) {
    assert(!path.startsWith('/') && !path.includes(':'), 'Expected a relative link to ' + path)
    const target = await lstat(join(dir, path, path.endsWith('/') ? 'index.html' : ''))
    assert(target.isFile() && target.size > 0, 'Missing ' + path)
  }
}
await writeFile(join(dest, 'index.html'), gallery)
console.log('Pages site ready with', Object.keys(films).length, 'films,', examples.length, 'editable designs and', assets.size, 'viewer files.')
