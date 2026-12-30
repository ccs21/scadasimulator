// 업체 백업 읽기. 파일을 고치거나 밖으로 보내지 않고 이 PC 안에서만 읽는다.
// LS .xgwx의 구조는 08yejune-creator/xg5000-skill(MIT)의 문서를 참고했다.
import { bunzip2 } from './bunzip'
import { emptyProject, LNode, Project } from './model'
export interface Var { name: string; type: string; addr: string; desc: string }
export interface Elem { cls: number; kind: number; r: number; c: number; text: string[]; end?: number; fb?: string; pins?: string[] }
export interface Rung { no: number; rows: Map<number, Elem[]> }
export interface Prog { name: string; rungs: Rung[]; stop?: string }
export interface Backup { file: string; maker: string; modules: { base: string; slot: string; name: string }[]; vars: Var[]; progs: Prog[]; notes: string[] }

class Reader {
  pos = 0; v: DataView
  constructor(public d: Uint8Array) { this.v = new DataView(d.buffer, d.byteOffset, d.byteLength) }
  u8() { return this.v.getUint8(this.pos++) }
  u16() { const x = this.v.getUint16(this.pos, true); this.pos += 2; return x }
  u32() { const x = this.v.getUint32(this.pos, true); this.pos += 4; return x }
  isStr() { const d = this.d, p = this.pos; return d[p] === 0xff && d[p + 1] === 0xfe && d[p + 2] === 0xff }
  str() {
    if (!this.isStr()) throw new Error('글자 위치가 아님')
    this.pos += 3; let n = this.u8(); if (n === 0xff) n = this.u16()
    if (this.pos + n * 2 > this.d.length) throw new Error('글자가 잘림')
    const s = new TextDecoder('utf-16le').decode(this.d.subarray(this.pos, this.pos + n * 2)); this.pos += n * 2; return s
  }
  at(): [number, number] { const x = this.u32(); return [x >>> 10, x & 1023] }
}
function element(r: Reader): Elem {
  const cls = r.u8(), kind = r.u32(), e: Elem = { cls, kind, r: 0, c: 0, text: [] }
  if (cls === 0 && kind === 0) { const n = r.u16(); for (let i = 0; i < n; i++) { const [a, b] = r.at(); if (!i) { e.r = a; e.c = b } r.u16(); r.u32() } }
  else if (cls === 1 || cls === 2) [e.r, e.c] = r.at()
  else if (kind === 0x67) {
    [e.r, e.c] = r.at(); r.u16(); r.u32(); r.u32(); r.u32(); r.u8(); e.pins = []
    for (let i = r.u16(); i > 0; i--) {
      r.at(); const named = r.u16(); r.u32()
      for (let k = r.u16(); k > 0; k--) { const arg = r.str(); r.u32(); const pin = r.str(); r.u32(); r.u8(); e.pins.push(arg ? `${pin}=${arg}` : pin) }
      if (named) { e.fb = r.str(); e.text.push(r.str()) }
    }
  } else if (cls === 0 || cls === 0xff) { [e.r, e.c] = r.at(); r.u16(); r.u32(); while (r.isStr()) e.text.push(r.str()); if (kind === 2) e.end = r.at()[1]; if (kind === 0x3f) { r.u32(); r.u32() } }
  else throw new Error(`알려지지 않은 요소 ${cls.toString(16)}/${kind.toString(16)}`)
  return e
}
export function readLadder(d: Uint8Array, name: string): Prog {
  const r = new Reader(d), rungs: Rung[] = []
  try {
    r.u32(); r.u32()
    while (r.pos < d.length) {
      const no = r.u32(); r.u32(); const n = r.u16(), rows = new Map<number, Elem[]>()
      for (let i = 0; i < n; i++) {
        const row = r.u32(); if (r.u8() !== 0xff || r.u32() !== 0x43) throw new Error('줄 표시가 다름')
        for (let k = 0; k < 6; k++) r.u32()
        const l: Elem[] = []; for (let k = r.u16(); k > 0; k--) l.push(element(r)); rows.set(row, l)
      }
      rungs.push({ no, rows })
    }
  } catch (e) { return { name, rungs, stop: `${rungs.length + 1}번째 회로에서 멈춤, ${e instanceof RangeError ? '내용이 예상보다 짧음' : (e as Error).message}` } }
  return { name, rungs }
}
/** 변수표는 버전마다 달라질 수 있어 글자만 차례로 읽어 이름과 주소를 묶는다. */
export function readSymbols(d: Uint8Array): Var[] {
  const s: string[] = [], r = new Reader(d)
  while (r.pos < d.length - 3) { if (!r.isStr()) { r.pos++; continue } const p = r.pos; try { s.push(r.str()) } catch { r.pos = p + 1 } }
  const out: Var[] = []; let cur: Var | undefined
  s.forEach((t, i) => {
    if (t === 'PB50') out.push(cur = { name: s[i + 1] ?? '', type: '', addr: '', desc: '' })
    else if (cur && t.startsWith('%') && !cur.addr) { cur.addr = t; if (/^%[IQM]X/.test(t)) cur.type ||= 'BOOL' }
    else if (cur && t !== cur.name && /^(TON|TOF|TP|CTU|CTD|CTUD|SR|RS|R_TRIG|F_TRIG)$/.test(t)) cur.type = t
  })
  return out.filter(v => v.name)
}

// ── 래더를 조건식으로 바꾸기 ─────────────────────────────
export type Ex = { k: 'rail' } | { k: 'no'; name: string } | { k: 'nc'; name: string } | { k: 'up'; name: string } | { k: 'and'; l: Ex[] } | { k: 'or'; l: Ex[] }
export interface Line { target: string; kind: 'coil' | 'ton'; pt?: number; ex?: Ex; why?: string }
const CONTACT: Record<number, 'no' | 'nc' | 'up'> = { 6: 'no', 7: 'nc', 8: 'up' }
export const isContact = (e: Elem) => e.cls === 0xff && e.kind >= 6 && e.kind <= 0xb
export const isCoil = (e: Elem) => e.cls === 0xff && e.kind >= 0xe && e.kind <= 0x13
export function duration(s: string): number | undefined {
  if (!/^t(ime)?#/i.test(s)) return
  const m = [...s.toLowerCase().replace(/^t(ime)?#/, '').matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)]
  return m.length ? m.reduce((a, x) => a + +x[1] * ({ ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 } as Record<string, number>)[x[2]], 0) : undefined
}
export function solve(g: Rung): { comment: string; lines: Line[] } {
  const all = [...g.rows.values()].flat(), comment = all.filter(e => e.kind === 0x3f && e.cls === 0xff).map(e => e.text[0]).join(' ')
  // 세로선으로 이어진 칸을 한 묶음으로 본다. 왼쪽 모선은 항상 켜져 있다.
  const up = new Map<string, string>(), key = (r: number, c: number) => `${r},${c}`, find = (k: string): string => { const p = up.get(k); return !p || p === k ? k : find(p) }
  for (const e of all) if (e.cls === 0 && e.kind === 0) up.set(find(key(e.r, e.c)), find(key(e.r + 1, e.c)))
  const into = new Map<string, { from: string; e?: Elem }[]>(), odd = all.some(e => isContact(e) && !CONTACT[e.kind])
  const link = (r: number, a: number, b: number, e?: Elem) => { const k = find(key(r, b)); into.set(k, [...(into.get(k) ?? []), { from: a <= 0 ? 'rail' : find(key(r, a)), e }]) }
  for (const e of all) if (isContact(e)) link(e.r, e.c - 1, e.c + 2, e); else if (e.cls === 0xff && (e.kind === 2 || e.kind === 1)) for (let c = e.c; c <= (e.end ?? e.c); c += 3) link(e.r, c - 1, c + 2)
  const memo = new Map<string, Ex | null>()
  const val = (k: string): Ex | null => {
    if (k === 'rail') return { k: 'rail' }
    if (memo.has(k)) return memo.get(k)!
    memo.set(k, null)
    const l = (into.get(k) ?? []).map((x): Ex | null => { const v = val(x.from); if (!v || !x.e) return v; const c: Ex = { k: CONTACT[x.e.kind] ?? 'no', name: x.e.text[0] ?? '' }; return v.k === 'rail' ? c : v.k === 'and' ? { k: 'and', l: [...v.l, c] } : { k: 'and', l: [v, c] } }).filter(x => !!x)
    const v: Ex | null = !l.length ? null : l.some(x => x.k === 'rail') ? { k: 'rail' } : l.length === 1 ? l[0] : { k: 'or', l }; memo.set(k, v); return v
  }
  const lines: Line[] = [], bad = (ex: Ex | null) => odd ? '종류를 확인하지 못한 접점이 있음' : ex ? undefined : '선이 끊어져 있거나 읽지 못한 요소가 있음'
  for (const e of all) {
    if (isCoil(e)) { const ex = val(find(key(e.r, e.c - 1))); lines.push({ target: e.text[0] ?? '', kind: 'coil', ex: ex ?? undefined, why: e.kind !== 0xe ? '코일의 종류를 확인하지 못함' : bad(ex) }) }
    if (e.kind === 0x67) {
      const pt = all.find(x => x.kind === 0x46 && x.r === e.r + 1), t = pt && duration(pt.text[0] ?? ''), ex: Ex | null = e.c <= 1 ? { k: 'rail' } : val(find(key(e.r, e.c - 1)))
      lines.push({ target: e.text[0] ?? '', kind: 'ton', pt: t, ex: ex ?? undefined, why: e.fb !== 'TON' ? `${e.fb ?? '펑션'} 블록은 아직 바꾸지 못함` : t === undefined ? '설정 시간을 읽지 못함' : bad(ex) })
    }
  }
  return { comment, lines }
}
export const show = (e: Ex, top = true): string => {
  if (e.k === 'rail') return '항상 ON'
  if (e.k === 'no') return e.name
  if (e.k === 'nc') return `NOT ${e.name}`
  if (e.k === 'up') return `${e.name} 켜지는 순간`
  const s = e.l.map(x => show(x, false)).join(e.k === 'and' ? ' AND ' : ' OR '); return top ? s : `(${s})`
}
const names = (e: Ex): string[] => e.k === 'rail' ? [] : e.k === 'and' || e.k === 'or' ? e.l.flatMap(names) : [e.name]

/** 접점, 코일, TON으로 된 회로를 펑션블록으로 바꾼다. 바꾸지 못한 회로는 이유와 함께 돌려준다. */
export function convert(b: Backup): { p: Project; done: number; skipped: string[] } {
  const p = emptyProject(), skipped: string[] = [], vars = new Map(b.vars.map(v => [v.name, v])), all = b.progs.flatMap(g => g.rungs.flatMap(r => solve(r).lines.map(l => ({ ...l, at: `${g.name} ${r.no}번 회로` }))))
  const count = new Map<string, number>(); all.forEach(l => count.set(l.target, (count.get(l.target) ?? 0) + 1))
  const ok = all.filter(l => { const why = l.why ?? (!l.ex || !l.target ? '조건을 읽지 못함' : count.get(l.target)! > 1 ? '같은 이름을 여러 번 써서 하나로 정하지 못함' : ''); if (why) skipped.push(`${l.at} “${l.target}”: ${why}`); return !why })
  const timers = new Set(ok.filter(l => l.kind === 'ton').map(l => l.target)), coils = new Set(ok.filter(l => l.kind === 'coil').map(l => l.target)), used = new Set(ok.flatMap(l => names(l.ex!)))
  const PER = 8, pages: string[] = [], pt = new Map<string, string>(); let n = 0, y = 0, page = 0
  const point = (name: string, out: boolean) => {
    const k = (out ? 'o' : 'i') + name; let id = pt.get(k)
    if (!id) { id = (out ? 'Q' : 'I') + (pt.size + 1); pt.set(k, id); p.equipment.push({ id, type: out ? 'lamp' : 'switch', label: name }); const d = out ? 'DO' : 'DI', i = Object.keys(p.wiring).filter(c => c.startsWith(d)).length; p.wiring[`${d}${i}`] = `${id}.${out ? 'y' : 'x'}`; if (i >= 16) p.size = { ...p.size, [d]: Math.ceil((i + 1) / 16) * 16 } }
    return `${id}.${out ? 'y' : 'x'}`
  }
  const put = (type: string, x: number, at: number, extra: Partial<LNode> = {}) => { const id = `b${++n}`; p.nodes.push({ id, type, x: x * 210, y: at, ...(page ? { page } : {}), ...extra }); return id }
  const link = (from: string, to: string, port: string) => p.edges.push({ id: `${from}-${to}-${port}`, from, to, port })
  const depth = (e: Ex): number => e.k === 'and' || e.k === 'or' ? 1 + Math.max(...e.l.map(depth)) : e.k === 'no' ? 1 : 2
  const emit = (e: Ex, x: number): string => {
    if (e.k === 'rail') { const id = put('NOT', x, y, { note: '항상 ON' }); y += 90; return id }
    if (e.k === 'and' || e.k === 'or') {
      const y0 = y, t = e.k.toUpperCase(), ids = e.l.map(q => emit(q, x - 1))
      while (ids.length > 8) { const g = ids.splice(0, 8), id = put(t, x, y, { n: 8 }); y += 190; g.forEach((s, i) => link(s, id, `${i + 1}`)); ids.unshift(id) }
      const id = put(t, x, y0, { n: ids.length }); ids.forEach((s, i) => link(s, id, `${i + 1}`)); y = Math.max(y, y0 + 50 + ids.length * 20); return id
    }
    const base = e.name.replace(/\.Q$/i, ''), v = base !== e.name && timers.has(base) ? base : coils.has(e.name) ? e.name : '', at = y; y += 90
    const src = v ? put('VR', x - (e.k === 'no' ? 0 : 1), at, { name: v }) : put('DI', x - (e.k === 'no' ? 0 : 1), at, { sig: point(e.name, false) })
    if (e.k === 'no') return src
    const m = put(e.k === 'nc' ? 'NOT' : 'R_TRIG', x, at); link(src, m, e.k === 'nc' ? 'IN' : 'CLK'); return m
  }
  ok.forEach((l, i) => {
    if (i && i % PER === 0) { page++; y = 0 } pages[page] ??= `회로 묶음 ${page + 1}`
    const y0 = y; let x = depth(l.ex!) + 1, id = emit(l.ex!, x - 1)
    if (l.kind === 'ton') { const t = put('TON', x++, y0, { pt: l.pt!, note: l.target }); link(id, t, 'IN'); id = t }
    const read = used.has(l.target) || used.has(l.target + '.Q'), out = l.kind === 'coil' && (/^%Q/i.test(vars.get(l.target)?.addr || l.target) || !read)
    if (out) link(id, put('DO', x, y0, { sig: point(l.target, true) }), 'IN')
    if (read) link(id, put('VW', x, y0 + (out ? 90 : 0), { name: l.target }), 'IN')
    y = Math.max(y, y0 + (out && read ? 180 : 90)) + 40
  })
  if (Object.keys(p.wiring).length) p.com = { DI: 'N24', DO: 'P24' }
  if (pages.length > 1) p.pages = pages
  return { p, done: ok.length, skipped }
}
export const ioOf = (v: Var) => /^%I/i.test(v.addr) || /^X[0-9A-F]+$/i.test(v.addr) ? '입력' : /^%Q/i.test(v.addr) || /^Y[0-9A-F]+$/i.test(v.addr) ? '출력' : /^P[0-9A-F]+$/i.test(v.addr) ? '입출력(P)' : v.addr ? '내부' : '주소 없음'
/** 변수 목록에서 켜고 끄는 입력과 출력만 골라 스위치와 표시등으로 바꾼다. */
export function pointsToProject(vars: Var[]): Project {
  const p = emptyProject(); let i = 0, o = 0
  for (const v of vars) {
    const k = ioOf(v); if ((k !== '입력' && k !== '출력') || (v.type && !/^(BOOL|BIT)$/i.test(v.type))) continue
    const out = k === '출력', id = out ? `Q${o + 1}` : `I${i + 1}`; p.equipment.push({ id, type: out ? 'lamp' : 'switch', label: v.desc || v.name || v.addr }); p.wiring[out ? `DO${o++}` : `DI${i++}`] = `${id}.${out ? 'y' : 'x'}`
  }
  p.size = { DI: Math.max(16, Math.ceil(i / 16) * 16), DO: Math.max(16, Math.ceil(o / 16) * 16) }; p.com = { DI: 'N24', DO: 'P24' }; return p
}

// ── 변수 목록 CSV ─────────────────────────────
export function decodeText(d: Uint8Array): string {
  if (d[0] === 0xff && d[1] === 0xfe) return new TextDecoder('utf-16le').decode(d.subarray(2))
  try { return new TextDecoder('utf-8', { fatal: true }).decode(d).replace(/^\uFEFF/, '') } catch { return new TextDecoder('euc-kr').decode(d) }
}
export function parseCsv(s: string): string[][] {
  const line = s.split('\n', 1)[0], sep = line.includes('\t') ? '\t' : line.includes(',') || !line.includes(';') ? ',' : ';', out: string[][] = []; let row: string[] = [], c = '', q = false
  const end = () => { row.push(c.trim()); c = ''; if (row.some(Boolean)) out.push(row); row = [] }
  for (let i = 0; i < s.length; i++) {
    const x = s[i]
    if (q) { if (x !== '"') c += x; else if (s[i + 1] === '"') { c += '"'; i++ } else q = false }
    else if (x === '"' && !c.trim()) { q = true; c = '' } else if (x === sep) { row.push(c.trim()); c = '' } else if (x === '\n' || x === '\r') end(); else c += x
  }
  end(); return out
}
const COLS: [keyof Var, RegExp][] = [['addr', /메모리|디바이스|주소|할당|device|memory|address|alloc/i], ['type', /타입|형식|자료형|^type|data ?type/i], ['desc', /설명|코멘트|주석|comment|desc/i], ['name', /변수|심볼|이름|^variable( name)?$|^name|symbol/i]]
const ADDR = /^(%[A-Z]{1,2}\d[\d.]*|[PMKFLXYDZTCRNU]\d[0-9A-F.]*)$/i
export function readVars(rows: string[][]): Var[] {
  let head = -1, map: Partial<Record<keyof Var, number>> = {}
  for (let i = 0; i < Math.min(rows.length, 15) && head < 0; i++) {
    const m: typeof map = {}; rows[i].forEach((c, k) => { if (/종류|kind|초기|initial|리테인|사용 ?유무/i.test(c)) return; for (const [f, re] of COLS) if (m[f] === undefined && re.test(c)) { m[f] = k; break } })
    if (Object.keys(m).length >= 2) { head = i; map = m }
  }
  if (head < 0) { // 제목 줄이 없으면 주소처럼 보이는 칸을 기준으로 삼는다
    const n = Math.max(0, ...rows.map(r => r.length)), cols = Array.from({ length: n }, (_, k) => k), score = cols.map(k => rows.filter(r => ADDR.test(r[k] ?? '')).length), best = score.indexOf(Math.max(...score)); if (!n || score[best] < rows.length / 2) return []
    const typ = cols.find(k => k !== best && rows.filter(r => /^(bit|bool|word|int|dint|real|dword)$/i.test(r[k] ?? '')).length > rows.length / 2), txt = cols.filter(k => k !== best && k !== typ && rows.some(r => /[^\d\s.]/.test(r[k] ?? '')))
    map = { addr: best, type: typ, desc: txt[0], name: txt[1] }
  }
  const g = (r: string[], k: keyof Var) => map[k] === undefined ? '' : r[map[k]!] ?? ''
  return rows.slice(head + 1).map(r => ({ name: g(r, 'name'), type: g(r, 'type'), addr: g(r, 'addr'), desc: g(r, 'desc') })).filter(v => v.name || v.addr)
}

// ── 파일 열기 ─────────────────────────────
const gunzip = async (d: Uint8Array) => new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/&#x[0-9A-Fa-f]+;|&#\d+;|\s/g, '')), c => c.charCodeAt(0))
const attr = (s: string, k: string) => s.match(new RegExp(`\\b${k}="([^"]*)"`))?.[1]?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') ?? ''
export async function readXgwx(d: Uint8Array, file: string): Promise<Backup> {
  let g = -1; for (let i = 4; i < Math.min(d.length - 2, 65536); i++) if (d[i] === 0x1f && d[i + 1] === 0x8b && d[i + 2] === 8) { g = i; break }
  if (g < 0) throw new Error('XG5000 프로젝트의 내용을 찾지 못했습니다. 다른 버전이거나 암호가 걸린 파일일 수 있습니다.')
  const size = new DataView(d.buffer, d.byteOffset).getUint32(g - 4, true), end = size > 0 && g + size <= d.length ? g + size : d.length; let xml = ''
  for (let cut = 0; cut < 4 && !xml; cut++) { if (cut && d[end - cut] !== 0) break; try { xml = new TextDecoder().decode(await gunzip(d.subarray(g, end - cut))) } catch { /* 뒤에 채워진 0을 하나 빼고 다시 해 본다 */ } }
  if (!xml) throw new Error('XG5000 프로젝트의 압축을 풀지 못했습니다. 손상되었거나 암호가 걸린 파일일 수 있습니다.')
  const notes: string[] = [], body = (m: RegExpMatchArray) => { const raw = b64(m[2]); return /Compressed="1"/.test(m[1]) ? bunzip2(raw) : raw }
  const modules = [...xml.matchAll(/<Module\b([^>]*)>/g)].map(m => ({ base: attr(m[1], 'Base'), slot: attr(m[1], 'Slot'), name: attr(m[1], 'Name') })).filter(m => m.name && m.slot)
  const vars: Var[] = [], seen = new Set<string>()
  for (const m of xml.matchAll(/<Symbols\b([^>]*)>([^<]+)</g)) try { for (const v of readSymbols(body(m))) { const k = `${v.name}|${v.addr}`; if (!seen.has(k)) { seen.add(k); vars.push(v) } } } catch { notes.push('변수표 하나를 읽지 못했습니다.') }
  const progs: Prog[] = []
  for (const m of xml.matchAll(/<ProgramData\b([^>]*)>([^<]+)</g)) {
    const before = xml.slice(0, m.index), at = before.lastIndexOf('<Program '), close = before.indexOf('>', at), name = at < 0 ? '' : attr(before.slice(at, close), 'Name') || (before.slice(close + 1).match(/^([^<]+)/)?.[1].trim() ?? '')
    try { progs.push(readLadder(body(m), name || `프로그램 ${progs.length + 1}`)) } catch (e) { progs.push({ name: name || `프로그램 ${progs.length + 1}`, rungs: [], stop: (e as Error).message }) }
  }
  if (!progs.length) notes.push('래더로 된 프로그램을 찾지 못했습니다. ST와 SFC 프로그램은 아직 읽지 못합니다.')
  return { file, maker: 'LS XG5000', modules, vars, progs, notes }
}
export async function readBackup(d: Uint8Array, file: string): Promise<Backup> {
  const ext = file.toLowerCase().split('.').pop()!
  if (ext === 'xgwx') return readXgwx(d, file)
  if (['csv', 'txt', 'tsv'].includes(ext)) {
    const vars = readVars(parseCsv(decodeText(d))); if (!vars.length) throw new Error('변수 목록으로 읽을 수 없는 파일입니다. 첫 줄에 변수, 디바이스, 설명 같은 제목이 있는지 확인하세요.')
    return { file, maker: '변수 목록', modules: [], vars, progs: [], notes: [] }
  }
  throw new Error('이 형식은 아직 읽지 못합니다. 사이먼 CICON은 변수 편집기에서 CSV로 내보낸 뒤 그 파일을 여세요.')
}
