// OMGO MEMORY: Creative-Thumbnails kommen nur vom Arena-Server (Route /thumbs/, mit CORS für GitHub Pages).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createArenaServer } from '../../server/warfare-server.mjs'

let dir
let withThumbs
let without
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omgo-thumbs-'))
  fs.mkdirSync(path.join(dir, 'm'))
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify([{ id: 'a', w: 300, h: 250 }]))
  fs.writeFileSync(path.join(dir, 'm', 'a.webp'), 'webp')
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'nein')
  withThumbs = await createArenaServer({ port: 0, log: () => {}, db: ':memory:', thumbsDir: dir })
  without = await createArenaServer({ port: 0, log: () => {}, db: ':memory:' })
})
after(async () => {
  await withThumbs.close()
  await without.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

const get = (server, p) => fetch(`http://127.0.0.1:${server.port}${p}`)

test('liefert index.json und Bilder mit CORS', async () => {
  const index = await get(withThumbs, '/thumbs/index.json')
  assert.equal(index.status, 200)
  assert.equal(index.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await index.json(), [{ id: 'a', w: 300, h: 250 }])
  const img = await get(withThumbs, '/thumbs/m/a.webp')
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/webp')
})

test('nur .webp/.json aus dem Ordner, nichts außerhalb', async () => {
  assert.equal((await get(withThumbs, '/thumbs/secret.txt')).status, 404)
  assert.equal((await get(withThumbs, '/thumbs/m/fehlt.webp')).status, 404)
  assert.equal((await get(withThumbs, '/thumbs/..%2F..%2Fpackage.json')).status, 404)
})

test('ohne Thumbnail-Ordner: 404 (Memory nimmt Platzhalter)', async () => {
  const res = await get(without, '/thumbs/index.json')
  assert.equal(res.status, 404)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
})
