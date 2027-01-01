// 작은 과정: 단품을 만들어 확인하고, 앞에서 만든 것에 이어 붙인다.
import { BLOCKS } from '../blocks'
import { Case, Sim } from '../engine'
import { Eq, isOut, LEdge, LNode, Project, signals } from '../model'
import { auto, commStep, Lesson, logicSteps, matchTo, onlyWiring, Own, Part, Row, Step, tryStep, wireStep } from './kit'

const GATE = new Set(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'ADD', 'MUL', 'MIN', 'MAX', 'AVG'])
export interface Spec {
  kind?: 'join'; title: string; goal: string; intro: string
  /** 쓰는 설비와 블록. 블록의 입력은 모음(pool)에 적힌 것 가운데 이 과정에 있는 것만 쓴다. over는 이 과정에서만 다른 입력. */
  eq: string; ids: string; over?: Record<string, (string | number)[]>
  /** 이어받을 작은 과정의 순서 번호 */
  from?: (number | Lesson)[]
  /** 미리 만들어 놓아 주는 블록(복사한 묶음, 완성된 페이지) */
  give?: string
  /** 이 과정에서만 다른 블록 설정 */
  set?: Record<string, Partial<LNode>>
  parts: Part[]
  /** 빈 결선에서 시작: 결선 단계의 이유 */
  wire?: string; comm?: [title: string, sigs: string, why: string][]
  check: { title: string; todo: string[]; why: string; seen: string | ((s: Sim, p: Project) => boolean); help?: string }[]
  cases: Case[]; cond?: Record<string, number>; pages?: boolean; skip?: string[]
}
/** "P1.y+ P1.y-"처럼 적은 일이 차례로 일어났는지. 같은 스캔에 일어난 일은 적힌 순서가 달라도 된다. */
export const inOrder = (s: Sim, list: string) => {
  const l = list.split(' '), ev = s.events; let i = 0
  for (let a = 0, b = 0; a < ev.length && i < l.length; a = b) { while (b < ev.length && ev[b].t === ev[a].t) b++; const now = ev.slice(a, b); while (i < l.length) { const k = now.findIndex(e => e.sig === l[i].slice(0, -1) && e.v === (l[i].slice(-1) === '+')); if (k < 0) break; now.splice(k, 1); i++ } }
  return i >= l.length
}

export function chain(no: number, part: string, eqs: Eq[], pool: Row[], pageNames: string[], specs: Spec[], skip: string[] = []): Lesson[] {
  const E = new Map(eqs.map(e => [e.id, e])), R = new Map(pool.map(r => [r[0], r])), out: Lesson[] = []
  for (const [k, sp] of specs.entries()) {
    const id = `S${no}-${k + 1}`, bad = (m: string): never => { throw new Error(`${id}: ${m}`) }, ids = sp.ids.split(/\s+/), has = new Set(ids), eq = sp.eq.split(' ').map(e => E.get(e) ?? bad(`설비 ${e} 없음`))
    const rows = pool.filter(r => has.has(r[0])).map((r): Row => {
      const [a, type, x, y, f, ex] = r, own = sp.over?.[a], from = own ?? f.map(v => typeof v === 'string' && v !== '_' && !has.has(v.split(':')[0]) ? '_' : v), g = GATE.has(type) && !own ? from.filter(v => v !== '_') : from
      if (GATE.has(type) && g.length < 2) bad(`${a}의 입력이 ${g.length}개`)
      return [a, type, x, y, g, { ...ex, ...sp.set?.[a] }]
    })
    for (const i of ids) if (!R.has(i)) bad(`블록 ${i} 없음`)
    // 여러 페이지에서 가져온 블록을 한 장에 위에서 아래로 놓는다
    const used = [...new Set(rows.map(r => r[5]?.page ?? 0))].sort((a, b) => a - b), off = new Map<number, [number, number, number]>(); let y0 = 0
    used.forEach((g, i) => { const l = rows.filter(r => (r[5]?.page ?? 0) === g), x = Math.min(...l.map(r => r[2])), y = Math.min(...l.map(r => r[3])); off.set(g, sp.pages ? [x, y, i] : [x, y - y0, 0]); y0 += Math.max(...l.map(r => r[3])) - y + 1.7 })
    const flat = rows.map((r): Row => { const [ox, oy, g] = off.get(r[5]?.page ?? 0)!, { page: _, ...ex } = r[5] ?? {}; void _; return [r[0], r[1], +(r[2] - ox).toFixed(2), +(r[3] - oy).toFixed(2), r[4], g ? { ...ex, page: g } : ex] })
    const answer = () => auto(eq, flat, sp.pages ? used.map(g => pageNames[g]) : ['1 페이지'], [...skip, ...(sp.skip ?? [])], sp.cond ? { cond: sp.cond } : {})
    const A = answer(), src = (sp.from ?? []).map(n => typeof n !== 'number' ? n : out[n - 1] ?? bad(`앞 과정 ${n} 없음`)), give = new Set((sp.give ?? '').split(/\s+/).filter(Boolean)); for (const g of give) if (!has.has(g)) bad(`줄 블록 ${g} 없음`)
    const start = (own?: Own) => sp.wire ? { ...onlyWiring(A), wiring: {}, com: { DI: 'none', DO: 'none' }, contacts: {}, sigt: {}, comm: sp.comm ? {} : A.comm } as Project : carry(A, src.map(l => [l, own?.(l.id)]), give)
    const given = start(), todo = new Set(A.nodes.map(n => n.id)); given.nodes.forEach(n => todo.delete(n.id)); sp.parts.forEach(p => p.ids.split(' ').forEach(i => todo.delete(i))); if (todo.size) bad(`안내에 없는 블록 ${[...todo]}`)
    const steps: Step[] = [
      ...(sp.wire && Object.keys(A.wiring).length ? [wireStep(answer, '포인트 결선', 'DI DO AI AO', sp.wire, Object.keys(A.wiring).some(c => c[0] === 'D') ? 'g:com' : 'g:analog')] : []), ...(sp.comm ?? []).map(([t, s, w]) => commStep(answer, t, s.split(' '), w, 'g:comm')),
      ...logicSteps(answer, sp.parts, given), ...sp.check.map(c => tryStep(c.title, c.todo, c.why, (p, s) => typeof c.seen === 'string' ? inOrder(s, c.seen) : c.seen(s, p), c.help))]
    out.push({ id, no, sub: k + 1, kind: sp.kind ?? 'piece', part, title: sp.title, goal: sp.goal, eq, follow: { intro: sp.intro, start, steps, answer, cases: sp.cases } })
  }
  return out
}
/** 앞 과정의 로직을 이 과정의 자리로 옮긴다. 교육생이 끝낸 것이 있으면 그것을, 없으면 준비된 것을 쓴다.
 *  이 과정에서 쓰지 않는 시험용 포인트와, 새로 이어야 하는 선은 떼어 둔다. */
function carry(A: Project, src: [Lesson, Project | undefined][], give: Set<string>): Project {
  const sigs = new Set(signals(A).map(s => s.id)), an = new Map(A.nodes.map(n => [n.id, n])), at = new Map<string, string>(), nodes: LNode[] = [], edges: LEdge[] = [], macros: NonNullable<Project['macros']> = {}
  for (const [l, own] of src) {
    const S = l.follow!.answer(), sn = new Map(S.nodes.map(n => [n.id, n])), p = own ?? S, pre = own ? `${l.id}_` : '', M = own ? matchTo(S, new Set(S.nodes.map(n => n.id)), own) : undefined, role = new Map<string, string>(), id = new Map<string, string>()
    const may = new Map<string, string[]>(); if (M && own) {
      for (const [a, us] of M) for (const u of us) may.set(u, [...(may.get(u) ?? []), a])
      // 같은 모양의 블록이 여럿이면, 결과를 받는 쪽부터 거슬러 올라가며 짝을 정한다
      const took = new Set<string>(), pair = (a: string, u: string) => { if (took.has(a) || role.has(u)) return; took.add(a); role.set(u, a); for (const e of S.edges) if (e.to === a) { const x = own.edges.find(x => x.to === u && M.get(e.from)!.has(x.from) && !role.has(x.from) && (GATE.has(sn.get(a)!.type) || x.port === e.port)); if (x) pair(e.from, x.from) } }
      const un = new Map(own.nodes.map(n => [n.id, n])), rank = (t: string) => isOut(t) || t === 'VW' ? 0 : t === 'VR' ? 2 : 1, near = (a: string, u: string) => (sn.get(a)!.page ?? 0) === (un.get(u)!.page ?? 0) ? 0 : 1
      for (const k of [0, 1, 2]) for (const [a, us] of M) if (rank(sn.get(a)!.type) === k) for (const u of [...us].sort((x, y) => near(a, x) - near(a, y))) if (!took.has(a)) pair(a, u)
    }
    const both = S.nodes.find(n => an.has(n.id)), b = both && an.get(both.id)!, dx = b ? b.x - both!.x : 0, dy = b ? b.y - both!.y : 0
    for (const n of p.nodes) {
      const a = M ? role.get(n.id) : n.id, t = a ? an.get(a) : undefined
      if (a && !t) continue // 이 과정에서 빠진 역할
      if (n.sig && !sigs.has(n.sig)) continue
      const dup = a && at.has(a) ? at.get(a)! : n.sig && isOut(n.type) ? nodes.find(x => x.sig === n.sig)?.id : undefined
      if (dup) { id.set(n.id, dup); continue }
      const s = a ? sn.get(a)! : undefined, page = t ? t.page : (S.pages?.length ?? 1) > 1 ? n.page : b?.page, m: LNode = own ? { ...n, ...(!n.note && t?.note ? { note: t.note } : {}), ...(t ? { pt: t.pt, c: t.c ?? n.c } : {}), ...(t?.n && !GATE.has(t.type) ? { n: t.n } : t?.n ? { n: Math.max(t.n, n.n ?? 2) } : {}), id: pre + n.id, x: n.x + (t ? t.x - s!.x : dx), y: n.y + (t ? t.y - s!.y : dy), page } : { ...t! }
      if (!m.page) delete m.page
      id.set(n.id, m.id); if (a) at.set(a, m.id); nodes.push(m)
    }
    const back = new Map([...at].map(([a, u]) => [u, a]))
    for (const e of p.edges) {
      const f = id.get(e.from), t = id.get(e.to), a = f && back.get(f), c = t && back.get(t); if (!f || !t) continue
      if (a && c) { // 정답에 같은 선이 있을 때만 남긴다
        const g = GATE.has(an.get(c)!.type), as = own ? [a, ...(may.get(e.from) ?? [])] : [a], w = A.edges.find(x => as.includes(x.from) && x.to === c && (g || x.port === e.port) && (BLOCKS[an.get(x.from)!.type].out(an.get(x.from)!.n ?? 3).length < 2 || x.out === e.out)); if (!w) continue
        if (!own) { if (!edges.some(x => x.id === w.id)) edges.push({ ...w }); continue }
      } else if (!a && !c && !own) continue
      if (!edges.some(x => x.to === t && x.port === e.port)) edges.push({ ...e, id: `${f}.${e.out ?? ''}-${t}-${e.port}`, from: f, to: t })
    }
    if (own?.macros) Object.assign(macros, own.macros)
  }
  nodes.push(...A.nodes.filter(n => give.has(n.id)).map(n => ({ ...n }))); edges.push(...A.edges.filter(e => give.has(e.from) && give.has(e.to)).map(e => ({ ...e })))
  return { ...A, nodes, edges, ...(Object.keys(macros).length ? { macros } : {}) }
}

