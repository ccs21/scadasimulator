// bzip2 압축 풀기. LS 프로젝트 안의 래더와 변수표가 이 방식으로 압축되어 있다.
export function bunzip2(src: Uint8Array): Uint8Array {
  let pos = 0, buf = 0, left = 0
  const fail = (): never => { throw new Error('압축된 내용이 손상되었습니다.') }
  const bits = (n: number) => { let v = 0; while (n) { if (!left) { if (pos >= src.length) fail(); buf = src[pos++]; left = 8 } const k = Math.min(n, left); v = v * 2 ** k + ((buf >> (left - k)) & ((1 << k) - 1)); left -= k; n -= k } return v }
  if (bits(24) !== 0x425a68) fail()
  const size = (bits(8) - 48) * 100000; if (!(size >= 1e5 && size <= 9e5)) fail()
  const out: Uint8Array[] = []; let total = 0
  for (;;) {
    const a = bits(24), b = bits(24); bits(32)
    if (a === 0x177245 && b === 0x385090) break
    if (a !== 0x314159 || b !== 0x265359 || bits(1)) fail()
    const orig = bits(24), used = bits(16), sym: number[] = []
    for (let i = 0; i < 16; i++) if (used & (0x8000 >> i)) { const m = bits(16); for (let j = 0; j < 16; j++) if (m & (0x8000 >> j)) sym.push(i * 16 + j) }
    const groups = bits(3), nSel = bits(15), alpha = sym.length + 2; if (groups < 2 || groups > 6 || !nSel || !sym.length) fail()
    const mtf = Array.from({ length: groups }, (_, i) => i), sel: number[] = []
    for (let i = 0; i < nSel; i++) { let j = 0; while (bits(1)) if (++j >= groups) fail(); const v = mtf.splice(j, 1)[0]; mtf.unshift(v); sel.push(v) }
    const tables = Array.from({ length: groups }, () => {
      const len: number[] = []; let l = bits(5)
      for (let i = 0; i < alpha; i++) { while (bits(1)) l += bits(1) ? -1 : 1; if (l < 1 || l > 20) fail(); len.push(l) }
      const count: number[] = Array(22).fill(0), first: number[] = Array(22).fill(0), off: number[] = Array(22).fill(0), perm: number[] = []
      len.forEach(l => count[l]++); for (let l = 1; l <= 20; l++) len.forEach((x, i) => { if (x === l) perm.push(i) })
      for (let l = 1, code = 0, o = 0; l <= 20; l++) { first[l] = code; off[l] = o; code = (code + count[l]) * 2; o += count[l] }
      return { count, first, off, perm }
    })
    const list = [...sym], tt = new Uint32Array(size), freq = new Uint32Array(256); let n = 0, g = -1, inG = 0, run = 0, w = 1
    const next = (): number => {
      if (!inG) { g++; inG = 50; if (g >= nSel) fail() } inG--
      const t = tables[sel[g]]; for (let l = 1, code = 0; l <= 20; l++) { code = code * 2 + bits(1); const d = code - t.first[l]; if (d < t.count[l]) return t.perm[t.off[l] + d] } return fail()
    }
    for (;;) {
      const s = next()
      if (s <= 1) { run += w * (s + 1); w *= 2; if (run > size) fail(); continue }
      if (run) { const c = list[0]; if (n + run > size) fail(); freq[c] += run; while (run) { tt[n++] = c; run-- } } w = 1
      if (s === alpha - 1) break
      const c = list.splice(s - 1, 1)[0]; list.unshift(c); if (n >= size) fail(); freq[c]++; tt[n++] = c
    }
    if (orig >= n) fail()
    const start = new Uint32Array(256); for (let i = 1; i < 256; i++) start[i] = start[i - 1] + freq[i - 1]
    for (let i = 0; i < n; i++) tt[start[tt[i] & 255]++] |= i << 8
    let p = tt[orig] >>> 8, same = 0, prev = -1; const res: number[] = []
    for (let i = 0; i < n; i++) {
      const e = tt[p], c = e & 255; p = e >>> 8
      if (same === 4) { for (let k = 0; k < c; k++) res.push(prev); same = 0; prev = -1 } else { same = c === prev ? same + 1 : 1; prev = c; res.push(c) }
    }
    out.push(Uint8Array.from(res)); total += res.length; if (total > 2e8) fail()
  }
  const all = new Uint8Array(total); let o = 0; for (const x of out) { all.set(x, o); o += x.length } return all
}
