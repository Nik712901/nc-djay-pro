import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const publicDir = path.join(root, 'public')
const buildDir = path.join(root, 'build')
mkdirSync(publicDir, { recursive: true })
mkdirSync(buildDir, { recursive: true })

const crcTable = Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
function makePng(size) {
  const center = size / 2 - 0.5
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const dx = x - center, dy = y - center
      const r = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      let color = [0, 0, 0]
      const discR = size * 0.41
      if (r <= discR) {
        color = Math.floor(r / (size * 0.018)) % 2 ? [23, 27, 34] : [15, 18, 23]
        if (r > size * 0.394) color = [166, 130, 38]
        const markerDiff = Math.abs(((angle + 0.72 + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
        if (markerDiff < 0.045 && r > size * 0.29 && r <= size * 0.385) color = [255, 226, 138]
        const cyanDiff = Math.abs(((angle - 2.5 + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
        if (cyanDiff < 0.04 && r > size * 0.31 && r <= size * 0.38) color = [45, 212, 255]
      }
      if (r <= size * 0.145) {
        color = mix([255, 233, 168], [150, 114, 23], y / size)
        if (r <= size * 0.022) color = [0, 0, 0]
        else if (r <= size * 0.03) color = [245, 215, 116]
      }
      const off = row + 1 + x * 4
      raw[off] = color[0]; raw[off + 1] = color[1]; raw[off + 2] = color[2]; raw[off + 3] = 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const png512 = makePng(512)
const png256 = makePng(256)
writeFileSync(path.join(publicDir, 'icon.png'), png512)
writeFileSync(path.join(buildDir, 'icon.png'), png512)
copyFileSync(path.join(publicDir, 'icon.svg'), path.join(buildDir, 'icon.svg'))

const ico = Buffer.alloc(6 + 16 + png256.length)
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4)
ico[6] = 0; ico[7] = 0; ico[8] = 0; ico[9] = 0
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12)
ico.writeUInt32LE(png256.length, 14); ico.writeUInt32LE(22, 18)
png256.copy(ico, 22)
writeFileSync(path.join(buildDir, 'icon.ico'), ico)

const icnsTotal = 8 + 8 + png512.length
const icns = Buffer.alloc(icnsTotal)
icns.write('icns', 0, 'ascii'); icns.writeUInt32BE(icnsTotal, 4)
icns.write('ic09', 8, 'ascii'); icns.writeUInt32BE(png512.length + 8, 12)
png512.copy(icns, 16)
writeFileSync(path.join(buildDir, 'icon.icns'), icns)

console.log('Icone generate: public/icon.png (512), build/icon.png, build/icon.ico, build/icon.icns')
