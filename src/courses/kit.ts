// 과정을 적는 데 쓰는 자료 구조와 도우미
import { BLOCKS, constOf, countOf, inPorts, outPorts, parOf, PT_DEF, PT_LABEL } from '../blocks'
import { Case, secs, Sim } from '../engine'
import { flatten } from '../flat'
import { ChDir, chName, chOf, COM_OK, Contact, Eq, isIO, LEdge, LNode, needsChannel, Project, SIGT, SigT, sigName, signals, sigOf, sigtOf } from '../model'

export type Screen = 'wiring' | 'logic' | 'result'
export interface Todo { t: string; ok?: (p: Project) => boolean }
export interface Step { title: string; screen: Screen; todo: (string | Todo)[]; why: string; help?: string; page?: number; put?: LNode[]; near?: [x: number, y: number, w: number, h: number]; done: (p: Project, s: Sim) => boolean }
export interface Defect { title: string; cause: string; fix: string }
export interface Review { seq: string[]; intro: string; vendor: () => Project; cases: Case[]; defects: Defect[] }
export interface Lesson {
  id: string; no: number; title: string; goal: string; part: string; eq: Eq[]
  /** 작은 과정이면 과정 안의 순서와 종류. 큰 과정에는 없다. */
  sub?: number; kind?: 'piece' | 'join'
  follow?: { intro: string; start?: (own?: Own) => Project; steps: Step[]; answer: () => Project; cases: Case[] }
  solo?: { eq: Eq[]; start?: () => Project; seq: string[]; hints: string[]; cases: Case[]; answer: () => Project }
  review?: Review
}
/** 교육생이 끝낸 작은 과정의 결과를 돌려준다. 아직 끝내지 않았으면 undefined */
export type Own = (id: string) => Project | undefined
export const noOf = (l: Lesson) => l.sub ? `${l.no}-${l.sub}` : `${l.no}`

export type Row = [id: string, type: string, x: number, y: number, from: (string | number)[], extra?: Partial<LNode>]
const PORT: Record<string, string[]> = { SR: ['S1', 'R'], RS: ['S', 'R1'], R_TRIG: ['CLK'], F_TRIG: ['CLK'] }
/** 예제 로직을 짧게 적기 위한 도우미. 입력은 '블록' 또는 '블록:출력단자', 숫자, '_'(비움)으로 적는다. */
export function build(eq: Eq[], wires: string[][], contacts: Record<string, Contact>, rows: Row[], base?: Partial<Project>): Project {
  const p: Project = { equipment: eq, wiring: {}, com: { DI: 'N24', DO: 'P24' }, contacts: { ...contacts }, nodes: [], edges: [], ...structuredClone(base ?? {}) }
  const K = ['DI', 'DO', 'AI', 'AO'] as const
  wires.forEach((l, k) => l.forEach((s, i) => { if (s) p.wiring[`${K[k]}${i}`] = s }))
  addRows(p, rows); return p
}
export function addRows(p: Project, rows: Row[], page?: number) {
  const type = new Map<string, LNode>([...p.nodes.map(n => [n.id, n] as const)])
  const nodes = rows.map(([id, t, x, y, from, extra]) => { const v = BLOCKS[t].vary, n: LNode = { id, type: t, x: x * 210, y: y * 104, ...(page ? { page } : {}), ...(v && v[3] === '입력 수' ? { n: Math.max(2, from.length) } : {}), ...(PT_DEF[t] ? { pt: PT_DEF[t] } : {}), ...extra }; if (type.has(id)) throw new Error(`블록 id 중복: ${id}`); type.set(id, n); return [n, from] as const })
  for (const [n, from] of nodes) {
    const ports = PORT[n.type] ?? inPorts(n).map(q => q.k)
    from.forEach((f, i) => {
      const port = ports[i]; if (port === undefined) throw new Error(`${n.id}: 단자가 모자람`)
      if (typeof f === 'number') { n.c = { ...n.c, [port]: f }; return }
      if (f === '_') return
      const [a, out] = f.split(':'); const src = type.get(a); if (!src) throw new Error(`${n.id}: ${a} 없음`)
      p.edges.push({ id: `${a}${out ? '.' + out : ''}-${n.id}-${port}`, from: a, to: n.id, port, out: out ?? outPorts(src)[0]?.k } as LEdge)
    })
    p.nodes.push(n)
  }
}
/** 장비 표대로 통신 포인트를 모두 채운다 */
export const commAll = (eq: Eq[]) => Object.fromEntries(signals({ equipment: eq } as Project).filter(s => s.spec.comm).map(s => [s.id, { ...s.spec.comm! }]))
export const sigtAll = (eq: Eq[]) => Object.fromEntries(signals({ equipment: eq } as Project).filter(s => s.spec.sigt).map(s => [s.id, s.spec.sigt!])) as Record<string, SigT>
/** 채널을 포인트 순서대로 자동 배치한다 */
export function auto(eqs: Eq[], rows: Row[], pages: string[], skip: string[] = [], more: Partial<Project> = {}): Project {
  const w: Record<ChDir, string[]> = { DI: [], DO: [], AI: [], AO: [] }, b: Record<string, Contact> = {}
  for (const s of signals({ equipment: eqs } as Project)) { if (skip.some(k => s.id.endsWith(k))) continue; if (s.spec.dir in w) w[s.spec.dir as ChDir].push(s.id); if (s.spec.safe) b[s.id] = 'b' }
  const size = { DI: w.DI.length > 16 ? 32 : 16, DO: w.DO.length > 16 ? 32 : 16, AI: w.AI.length > 8 ? 16 : 8, AO: w.AO.length > 8 ? 16 : 8 }
  return build(eqs, [w.DI, w.DO, w.AI, w.AO], b, rows, { size, comm: commAll(eqs), sigt: sigtAll(eqs), pages, ...more })
}
export const eq = (id: string, type: string, label: string, x: Partial<Eq> = {}): Eq => ({ id, type, label, ...x })
export const sp = (id: string, label: string, def: number, min: number, max: number, unit: string) => eq(id, 'sp', label, { def, min, max, unit })
export const press = (t: number, b: string): [number, string, boolean][] => [[t, `${b}.on`, true], [t + .5, `${b}.on`, false]]

// ── 확인용 도우미 ─────────────────────────────────────────────
export const wired = (p: Project, s: string) => { const d = sigOf(p, s)?.spec.dir; return !!d && !!chOf(p, s)?.startsWith(d) }
export const isB = (p: Project, s: string) => p.contacts[s] === 'b'
export type M = string | ((n: LNode) => boolean)
export const match = (p: Project, m: M) => p.nodes.filter(n => typeof m === 'function' ? m(n) : m.includes('.') ? n.sig === m : n.type === m)
export const link = (p: Project, a: M, b: M, port?: string) => p.edges.some(e => match(p, a).some(n => n.id === e.from) && match(p, b).some(n => n.id === e.to) && (!port || e.port === port))
/** a에서 b까지 신호가 이어지는지(중간에 다른 블록이 있어도 됨) */
export const path = (p: Project, a: M, b: M, port?: string): boolean => {
  const seen = new Set<string>(), q = match(p, a).map(n => n.id), goal = new Set(match(p, b).map(n => n.id))
  while (q.length) { const c = q.shift()!; for (const e of p.edges) if (e.from === c) { if (goal.has(e.to) && (!port || e.port === port)) return true; if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to) } } }
  return false
}
export const did = (s: Sim, sig: string, v: boolean) => s.events.some(e => e.sig === sig && e.v === v)

// ── 정답과 같은 모양인지 확인 ──────────────────────────────────
const COMM = new Set(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'ADD', 'MUL', 'MIN', 'MAX', 'AVG'])
const same = (a: LNode, u: LNode) => a.type === u.type && a.sig === u.sig && (a.pt ?? 0) === (u.pt ?? 0) && (a.name ?? '') === (u.name ?? '') && countOf(u) >= countOf(a) && BLOCKS[a.type].par.every(x => parOf(a, x.k) === parOf(u, x.k)) && inPorts(a).every(q => q.t !== 'N' || COMM.has(a.type) || constOf(a, q) === constOf(u, q) || !(q.k in (a.c ?? {})))
/** 정답의 블록마다 같은 역할을 하는 블록을 찾는다. ids에 없는 블록에서 오는 선은 아직 보지 않는다. */
export function matchTo(answer: Project, ids: Set<string>, p: Project, skip?: Set<string>): Map<string, Set<string>> {
  const an = answer.nodes.filter(n => ids.has(n.id)), ae = answer.edges.filter(e => ids.has(e.from) && ids.has(e.to) && !skip?.has(e.id)), M = new Map(an.map(a => [a.id, new Set(p.nodes.filter(u => same(a, u)).map(u => u.id))]))
  const into = new Map<string, LEdge[]>(); for (const e of p.edges) into.set(e.to, [...(into.get(e.to) ?? []), e])
  const first = (q: Project, id: string) => { const n = q.nodes.find(n => n.id === id); return n && !n.type.startsWith('U:') ? outPorts(n)[0]?.k : 'o0' }
  for (let go = true; go;) {
    go = false
    for (const a of an) for (const u of [...M.get(a.id)!]) {
      const ok = ae.filter(e => e.to === a.id).every(e => (into.get(u) ?? []).some(x => (COMM.has(a.type) || x.port === e.port) && (x.out ?? first(p, x.from)) === (e.out ?? first(answer, e.from)) && M.get(e.from)!.has(x.from)))
      if (!ok) { M.get(a.id)!.delete(u); go = true }
    }
  }
  return M
}
const GROUP: Record<string, string> = { DI: '입력 포인트', AI: '입력 포인트', CI: '입력 포인트', HMI: '입력 포인트', DO: '출력 포인트', AO: '출력 포인트', CO: '출력 포인트', HMO: '출력 포인트' }
export const callName = (p: Project, n: LNode) => n.sig ? `“${sigName(p, n.sig)}”` : n.type === 'VR' ? `VR “${n.name}”` : n.note ? `“${n.note}”(${n.type})` : n.type
/** 정답에서 블록 몇 개를 골라 로직 단계를 만든다. 할 일 문장과 완료 확인이 자동으로 정답과 맞춰진다.
 *  have는 이미 놓여 있는 로직이다. ids에서 “>이름”은 이미 있는 블록에 선만 잇는다는 뜻이다. */
export interface Part { title: string; ids: string; why: string; help?: string; extra?: string[] }
export function logicSteps(answer: () => Project, parts: Part[], have?: Project): Step[] {
  const A = answer(), seen = new Set(have?.nodes.map(n => n.id)), node = (id: string) => { const n = A.nodes.find(n => n.id === id); if (!n) throw new Error(`단계: ${id} 없음`); return n }
  const old = new Set(have?.edges.map(e => e.id)), wait = new Set(A.edges.filter(e => seen.has(e.from) && seen.has(e.to) && !old.has(e.id)).map(e => e.id)), A2 = new Map(A.edges.map(e => [e.id, e]))
  const ties = parts.map(p => p.ids.split(' ').filter(i => i[0] === '>').map(i => i.slice(1)))
  const out = parts.map((part, k) => {
    const later = new Set(ties.slice(k + 1).flat()), all = part.ids.split(' ').filter(Boolean), mine = all.filter(i => i[0] !== '>'), tie = all.filter(i => i[0] === '>').map(i => i.slice(1)), before = new Set(seen); mine.forEach(i => { if (seen.has(i)) throw new Error(`단계: ${i} 두 번`); node(i); seen.add(i) }); const now = new Set(seen), todo: Todo[] = []
    const pre = new Set(wait), links = [...wait].map(i => A2.get(i)!).filter(e => tie.includes(e.to)); links.forEach(e => wait.delete(e.id)); for (const e of A.edges) if (later.has(e.to) && before.has(e.to) && now.has(e.from) && !before.has(e.from)) wait.add(e.id); const skip = new Set(wait)
    const ok = (i: string) => (p: Project) => cached(A, now, p, skip).get(i)!.size > 0
    const wire = (e: LEdge) => { const s = node(e.from), d = node(e.to), so = outPorts(s), di = inPorts(d); return `${callName(A, s)}${so.length > 1 ? `의 ${e.out}` : ''}을(를) ${callName(A, d)}${di.length > 1 ? `의 ${e.port}` : ''}에 연결합니다.` }
    let told = ''; const tip = (es: LEdge[]) => { const t = hint(es), k = t.slice(0, 4); if (k === told) return ''; if (t) told = k; return t }, hint = (es: LEdge[]) => { const d = es[0] && node(es[0].to); return !d ? '' : es.some(e => (node(e.from).page ?? 0) !== (d.page ?? 0)) ? ` 다른 페이지에 있는 블록은, 선을 받는 블록을 누르고 오른쪽의 “목록에서 골라 잇기”에서 고릅니다.` : es.some(e => Math.abs(node(e.from).x - d.x) > 1100 || Math.abs(node(e.from).y - d.y) > 700) ? ` 멀리 있는 블록은, 선을 받는 블록을 누르고 오른쪽의 “목록에서 골라 잇기”를 쓰면 편합니다.` : '' }
    for (const id of mine) {
      const n = node(id), b = BLOCKS[n.type], es = A.edges.filter(e => e.to === id && now.has(e.from)), set: string[] = []
      if (n.sig) todo.push({ t: `${GROUP[n.type]}에서 ${callName(A, n)}을(를) 놓습니다.${es.length ? ` ${es.map(wire).join(' ')}${tip(es)}` : ''}`, ok: ok(id) })
      else {
        if (n.type === 'VW' || n.type === 'VR') set.push(`변수 이름을 “${n.name}”(으)로 적습니다.`)
        if (b.vary && countOf(n) !== b.vary[2]) set.push(`${b.vary[3]}을(를) ${countOf(n)}개로 맞춥니다.`)
        if (b.time && n.pt !== (PT_DEF[n.type] ?? 5000)) set.push(`${PT_LABEL[n.type] ?? '설정 시간(초)'}을(를) ${(n.pt ?? 0) / 1000}으로 바꿉니다.`)
        for (const q of b.par) if (n.c?.[q.k] !== undefined && n.c[q.k] !== q.d) set.push(`${q.label}을(를) ${q.opts ? `“${q.opts.find(o => o[0] === n.c![q.k])?.[1]}”(으)로` : `${n.c[q.k]}(으)로`} 바꿉니다.`)
        for (const q of inPorts(n)) if (n.c?.[q.k] !== undefined && q.t === 'N') set.push(`${q.k} 단자의 값에 ${n.c[q.k]}을(를) 적습니다.`)
        todo.push({ t: `${b.group}에서 ${n.type}을(를) 놓${n.note ? `고 이름을 “${n.note}”(으)로 적습니다.` : '습니다.'} ${[...set, ...es.map(wire)].join(' ')}${tip(es)}`, ok: ok(id) })
      }
    }
    for (const e of links) todo.push({ t: wire(e) + tip([e]), ok: p => { const M = cached(A, before, p, pre); return p.edges.some(x => M.get(e.from)!.has(x.from) && M.get(e.to)!.has(x.to) && (COMM.has(node(e.to).type) || x.port === e.port) && (outPorts(node(e.from)).length < 2 || x.out === e.out)) } })
    for (const e of A.edges) if (now.has(e.to) && before.has(e.to) && now.has(e.from) && !before.has(e.from) && !skip.has(e.id)) todo.push({ t: wire(e) + tip([e]), ok: p => { const M = cached(A, now, p, skip); return M.get(e.to)!.size > 0 && M.get(e.from)!.size > 0 } })
    if (!todo.length) throw new Error(`단계: “${part.title}”에 할 일이 없음`)
    const ends = A.edges.filter(e => (mine.includes(e.from) && before.has(e.to) || mine.includes(e.to) && before.has(e.from)) && !skip.has(e.id) || links.includes(e)).flatMap(e => [e.from, e.to]), pgn = node(mine[0] ?? tie[0]).page, pick = (l: string[]) => l.map(node).filter(n => n.page === pgn), span = (l: LNode[], k: 'x' | 'y') => Math.max(...l.map(n => n[k])) - Math.min(...l.map(n => n[k])), wide = pick([...mine, ...tie, ...ends]), on = span(wide, 'x') > 1320 || span(wide, 'y') > 1200 ? pick(mine.length ? mine : tie) : wide, x = Math.min(...on.map(n => n.x)), y = Math.min(...on.map(n => n.y))
    return { title: part.title, screen: 'logic' as const, why: part.why, help: part.help, page: pgn, put: mine.map(node), near: [x, y, Math.max(...on.map(n => n.x)) - x + 200, Math.max(...on.map(n => n.y)) - y + 110] as Step['near'], todo: [...todo, ...(part.extra ?? [])], done: (p: Project) => { const M = cached(A, now, p, skip); return [...now].every(i => M.get(i)!.size > 0) } }
  })
  if (wait.size) throw new Error(`단계: 잇지 않은 선 ${[...wait].join(', ')}`)
  return out
}
let memo: { a: Project; k: Set<string>; p: Project; m: Map<string, Set<string>> }[] = []
const cached = (a: Project, k: Set<string>, p: Project, skip?: Set<string>) => { let c = memo.find(c => c.a === a && c.k === k && c.p === p); if (!c) memo = [c = { a, k, p, m: matchTo(a, k, p.macros ? { ...p, ...(f => ({ nodes: f.nodes, edges: f.edges }))(flatten(p)) } : p, skip) }, ...memo.slice(0, 1)]; return c.m }

/** 결선 단계: 채널 순서대로 배치할 포인트를 안내한다. */
export function wireStep(answer: () => Project, title: string, dirs: string, why: string, help?: string, only?: (sig: string) => boolean): Step {
  const A = answer(), list = Object.entries(A.wiring).filter(([c, s]) => dirs.includes(c.slice(0, 2)) && (!only || only(s))), todo: Todo[] = []
  for (const [ch, s] of list) { const spec = sigOf(A, s)!.spec, b = A.contacts[s] === 'b', t = spec.sigt; todo.push({ t: `${chName(ch)}에 “${sigName(A, s)}”을(를) 고릅니다.${b ? ' 접점은 b로 바꿉니다.' : ''}${t ? ` 신호는 ${SIGT[t]}로 고릅니다.` : ''}`, ok: p => wired(p, s) && (!!p.contacts[s] && p.contacts[s] === 'b') === b && (!t || sigtOf(p, s) === t) }) }
  const on = (d: string) => dirs.includes(d) && !only && Object.keys(A.wiring).some(c => c.startsWith(d)) // 포인트가 없는 모듈은 화면에 나오지 않는다
  if (on('DI')) todo.push({ t: '입력 모듈의 COM을 “0V”로 고릅니다.', ok: p => p.com.DI === 'N24' }); if (on('DO')) todo.push({ t: '출력 모듈의 COM을 “+24V”로 고릅니다.', ok: p => p.com.DO === 'P24' })
  return { title, screen: 'wiring', todo, why, help, done: p => todo.every(x => x.ok!(p)) }
}
export function commStep(answer: () => Project, title: string, ids: string[], why: string, help?: string): Step {
  const A = answer(), todo: Todo[] = ids.map(s => { const r = A.comm![s]; return { t: `“${sigName(A, s)}” 줄에 주소 ${r.addr}, 형식 ${r.fmt}, 배율 ${r.scale}, ${r.rw === 'R' ? '읽기' : '쓰기'}를 입력합니다.`, ok: (p: Project) => { const x = p.comm?.[s]; return !!x && x.addr === r.addr && x.fmt === r.fmt && x.scale === r.scale && x.rw === r.rw } } })
  return { title, screen: 'wiring', todo, why, help, done: p => todo.every(x => x.ok!(p)) }
}
export const tryStep = (title: string, todo: string[], why: string, done: Step['done'], help?: string): Step => ({ title, screen: 'result', todo, why, done, help })
/** 로직을 비우고 결선만 남긴 과제 */
export const onlyWiring = (p: Project, keepPages: number[] = []): Project => { const nodes = p.nodes.filter(n => keepPages.includes(n.page ?? 0)), k = new Set(nodes.map(n => n.id)); return { ...p, nodes, edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)) } }
export const keepNodes = (p: Project, ids: string[]): Project => { const k = new Set(ids); return { ...p, nodes: p.nodes.filter(n => k.has(n.id)), edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)) } }
/** 정답을 바꾸어 업체의 결함 로직을 만든다 */
export function edit(p: Project, f: (n: Record<string, LNode>, p: Project) => void): Project { const q = structuredClone(p); f(Object.fromEntries(q.nodes.map(n => [n.id, n])), q); return q }
export const unlink = (p: Project, from: string, to: string) => { const n = p.edges.length; p.edges = p.edges.filter(e => !(e.from === from && e.to === to)); if (p.edges.length === n) throw new Error(`선 없음 ${from}-${to}`) }
export const relink = (p: Project, to: string, port: string, from: string, out?: string) => { p.edges = p.edges.filter(e => !(e.to === to && e.port === port)); p.edges.push({ id: `${from}-${to}-${port}`, from, to, port, out }) }
export { COM_OK, needsChannel, secs, isIO }
