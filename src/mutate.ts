// 결함 문제 만들기. 정답 로직을 조금 바꾸고, 시험에서 실제로 드러나는 것만 문제로 낸다.
import { BLOCKS, inPorts, outPorts } from './blocks'
import { Case, runCase, secs } from './engine'
import { callName, Defect, edit } from './courses/kit'
import { a16 } from './courses/plant'
import type { Lesson } from './courses/kit'
import table from './quiz-table.json'
import { LNode, Project, sigName } from './model'
export interface Quiz { no: number; p: Project; defects: Defect[] }
const rng = (s: number) => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const SWAP: Record<string, [string, string]> = { AND: ['OR', '모두 맞아야 하는 조건을 하나만 맞아도 되게'], OR: ['AND', '하나만 맞아도 되는 조건을 모두 맞아야 되게'], RS: ['SR', '끄기 우선을 켜기 우선으로'], GE: ['LE', '비교 방향을 거꾸로'], LE: ['GE', '비교 방향을 거꾸로'], GT: ['LT', '비교 방향을 거꾸로'], LT: ['GT', '비교 방향을 거꾸로'] }
interface Mut { apply: (p: Project) => Project; d: Defect }
export function mutants(a: Project): Mut[] {
  const out: Mut[] = [], nm = (n: LNode) => callName(a, n), pg = (n: LNode) => a.pages?.length ? ` (${a.pages[n.page ?? 0]} 페이지)` : ''
  for (const n of a.nodes) {
    const w = SWAP[n.type]
    if (w) out.push({ apply: p => edit(p, m => { const t = m[n.id]; t.type = w[0]; if (n.type === 'RS') t.note = n.note }), d: { title: `${nm(n)} 블록이 ${w[0]}로 바뀌어 있음${pg(n)}`, cause: `${w[1]} 만들었습니다.`, fix: `${w[0]}를 ${n.type}로 고치고, 조건을 하나씩 바꿔 가며 다시 시험하도록 요청합니다.` } })
    if (n.type === 'RS') out.at(-1)!.apply = p => edit(p, (m, q) => { m[n.id].type = 'SR'; q.edges.forEach(e => { if (e.to === n.id) e.port = e.port === 'S' ? 'S1' : 'R' }) })
    if (BLOCKS[n.type].time && (n.pt ?? 0) >= 3000) for (const k of [.1, 6]) out.push({ apply: p => edit(p, m => { m[n.id].pt = n.pt! * k }), d: { title: `${nm(n)}의 시간이 ${secs(n.pt!)}가 아니라 ${secs(n.pt! * k)}${pg(n)}`, cause: '설정 시간이 시퀀스와 다릅니다.', fix: `설정 시간을 ${secs(n.pt!)}로 고치고, 시간을 재며 다시 시험하도록 요청합니다.` } })
    for (const q of inPorts(n)) if (n.c?.[q.k] && q.t === 'N' && BLOCKS[n.type].group === '비교와 선택') { const v = n.c[q.k], x = +(v * (v < 0 ? 5 : 1.25)).toFixed(1); out.push({ apply: p => edit(p, m => { m[n.id].c![q.k] = x }), d: { title: `${nm(n)}의 기준값이 ${v}이(가) 아니라 ${x}${pg(n)}`, cause: '기준값이 시퀀스와 다릅니다.', fix: `기준값을 ${v}(으)로 고치도록 요청합니다.` } }) }
    if (n.type === 'SCALE' && n.c?.OMAX && n.c.OMAX < 16000) out.push({ apply: p => edit(p, m => { m[n.id].c!.OMAX = n.c!.OMAX * 2 }), d: { title: `${nm(n)}의 범위가 센서와 다름${pg(n)}`, cause: `출력 최대가 ${n.c.OMAX}이(가) 아니라 ${n.c.OMAX * 2}입니다.`, fix: '센서 명판의 측정 범위로 고치고, 두 지점 이상에서 값을 비교하도록 요청합니다.' } })
  }
  const by = new Map(a.nodes.map(n => [n.id, n]))
  for (const e of a.edges) { const s = by.get(e.from)!, t = by.get(e.to)!; if (['OR', 'RS', 'SR', 'STBY', 'ROT', 'STAGE', 'PROOF', 'SEL'].includes(t.type)) out.push({ apply: p => edit(p, (_, q) => { q.edges = q.edges.filter(x => x.id !== e.id) }), d: { title: `${nm(s)}${outPorts(s).length > 1 ? `의 ${e.out}` : ''}이(가) ${nm(t)}의 ${e.port}에 연결되지 않음${pg(t)}`, cause: '조건 하나가 빠졌습니다.', fix: `${nm(s)}을(를) ${nm(t)}에 연결하고, 그 조건만 따로 만들어 시험하도록 요청합니다.` } }) }
  for (const [s, c] of Object.entries(a.contacts)) if (c === 'b' && Object.values(a.wiring).includes(s)) out.push({ apply: p => edit(p, (_, q) => { q.contacts[s] = 'a' }), d: { title: `${sigName(a, s)}의 접점이 a로 되어 있음`, cause: 'b접점이어야 할 신호를 a접점으로 결선해 평상시와 동작 때가 뒤바뀌었습니다.', fix: '접점을 b로 바꾸고 단선 시험까지 다시 진행하도록 요청합니다.' } })
  return out
}
/** 결함 문제의 바탕이 되는 정답 로직과 시험 항목 */
export const quizBase = (l: Lesson): [Project, Case[]] => l.solo ? [l.solo.answer(), l.solo.cases] : l.id === 'L16' ? [a16(), l.review!.cases] : [l.follow!.answer(), l.follow!.cases]
/** 바탕이나 바꿀 후보가 달라지면 값이 바뀐다. 다르면 npm run quiz로 표를 다시 만든다. */
export const stamp = (a: Project, cases: Case[], pool: Mut[]) => { let h = 0; for (const c of JSON.stringify([a.nodes, a.edges, a.wiring, a.contacts, cases, pool.map(m => m.d.title)])) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h }
const pause = () => new Promise(r => setTimeout(r))
export const fails = (q: Project, cases: Case[]) => cases.reduce((b, c, i) => b | (runCase(q, c).ok ? 0 : 1 << i), 0)
const bits = (x: number) => { let n = 0; for (; x; x &= x - 1) n++; return n }
/** 같은 번호면 언제나 같은 문제가 나온다. 후보마다 불합격하는 항목은 미리 계산한 표에서 읽고, 완성된 문제만 한 번 시험한다. */
export async function makeQuiz(id: string, a: Project, cases: Case[], no: number, count = 2, alive = () => true): Promise<Quiz | null> {
  const r = rng(no * 7919 + a.nodes.length), all = mutants(a), t = (table as Record<string, { stamp: number; fail: number[] }>)[id]
  if (!t || t.stamp !== stamp(a, cases, all)) throw new Error('결함 문제 표가 과정과 맞지 않습니다.')
  const max = Math.ceil(cases.length * .7)
  for (let turn = 0; turn < 12; turn++) {
    const pool = all.map((m, i) => ({ m, f: t.fail[i] })).filter(x => x.f && bits(x.f) <= max), got: Mut[] = []; let p = a, seen = 0
    while (pool.length && got.length < count) {
      const { m, f } = pool.splice(Math.floor(r() * pool.length), 1)[0]; if (!(f & ~seen) || !(seen & ~f) && seen || bits(seen | f) > max) continue
      try { p = m.apply(p) } catch { continue } got.push(m); seen |= f
    }
    let bad = 0; for (let i = 0; i < cases.length; i++) { await pause(); if (!alive()) return null; if (!runCase(p, cases[i]).ok) bad |= 1 << i }
    if (got.length && bits(bad) >= got.length && bits(bad) < cases.length && !(seen & ~bad)) return { no, p, defects: got.map(m => m.d) }
  }
  return null
}
