// 사용자 블록을 풀어 한 장의 로직으로 만들고, 실행 순서를 정한다.
import { BLOCKS, inPorts, outPorts, Port } from './blocks'
import { LEdge, LNode, Macro, Project, sigOf, VT } from './model'
export const isMacro = (t: string) => t.startsWith('U:')
export const portsIn = (p: Project, n: LNode): Port[] => isMacro(n.type) ? (p.macros?.[n.type.slice(2)]?.ins ?? []).map((x, i) => ({ k: `i${i}`, t: x.t, ...(x.t === 'N' ? { d: 0 } : {}) })) : inPorts(n)
export const portsOut = (p: Project, n: LNode): Port[] => isMacro(n.type) ? (p.macros?.[n.type.slice(2)]?.outs ?? []).map((x, i) => ({ k: `o${i}`, t: x.t })) : outPorts(n)
export const portLabel = (p: Project, n: LNode, k: string) => { const m = isMacro(n.type) && p.macros?.[n.type.slice(2)]; return m ? (k[0] === 'i' ? m.ins : m.outs)[+k.slice(1)]?.name ?? k : k }

export interface Flat { nodes: LNode[]; edges: LEdge[]; outMap: Map<string, { id: string; out: string }>; pins: Map<string, { name: string; node: string }> }
const cache = new WeakMap<Project, Flat>()
export function flatten(p: Project): Flat {
  const hit = cache.get(p); if (hit) return hit
  let nodes = p.nodes, edges = p.edges; const outMap: Flat['outMap'] = new Map(), pins: Flat['pins'] = new Map()
  for (let depth = 0; depth < 6 && nodes.some(n => isMacro(n.type)); depth++) {
    const nn: LNode[] = [], ne: LEdge[] = []; const inMap = new Map<string, { node: string; port: string }[]>(), om = new Map<string, { id: string; out: string }>()
    for (const n of nodes) {
      const m = isMacro(n.type) ? p.macros?.[n.type.slice(2)] : undefined
      if (!isMacro(n.type)) { nn.push(n); continue }
      if (!m) continue
      const id = (x: string) => `${n.id}/${x}`
      const consts = new Map<string, Record<string, number>>()
      m.ins.forEach((x, i) => { inMap.set(`${n.id}|i${i}`, x.to.map(t => ({ node: id(t.node), port: t.port }))); const v = n.c?.[`i${i}`]; if (v !== undefined) x.to.forEach(t => consts.set(t.node, { ...consts.get(t.node), [t.port]: v })) })
      m.outs.forEach((x, i) => om.set(`${n.id}|o${i}`, { id: id(x.node), out: x.port }))
      m.nodes.forEach(x => nn.push({ ...x, id: id(x.id), page: n.page, x: n.x + x.x / 1000, y: n.y + x.y / 1000, ...(consts.has(x.id) ? { c: { ...x.c, ...consts.get(x.id) } } : {}) }))
      m.edges.forEach(e => ne.push({ ...e, id: id(e.id), from: id(e.from), to: id(e.to) }))
    }
    const src = (e: { from: string; out?: string }) => { const o = om.get(`${e.from}|${e.out ?? 'o0'}`); return o ? { from: o.id, out: o.out } : { from: e.from, out: e.out } }
    for (const e of edges) for (const t of inMap.get(`${e.to}|${e.port}`) ?? [{ node: e.to, port: e.port }]) ne.push({ ...e, id: `${e.id}>${t.node}.${t.port}`, ...src(e), to: t.node, port: t.port })
    for (const [k, v] of outMap) { const o = om.get(`${v.id}|${v.out}`); if (o) outMap.set(k, o) }
    for (const [k, v] of om) if (!outMap.has(k)) outMap.set(k, v)
    nodes = nn; edges = ne
  }
  const ids = new Set(nodes.map(n => n.id)); const f = { nodes, edges: edges.filter(e => ids.has(e.from) && ids.has(e.to)), outMap, pins }; cache.set(p, f); return f
}

/** 변수는 쓰는 쪽에서 읽는 쪽으로 이어진 선으로 본다. */
export const varEdges = (nodes: LNode[]) => nodes.filter(n => n.type === 'VR').flatMap(r => nodes.filter(w => w.type === 'VW' && w.name && w.name === r.name).map(w => ({ from: w.id, to: r.id })))
/** 실행 순서: 신호가 흐르는 방향. 되돌아오는 선이 있으면 앞 페이지, 왼쪽, 위쪽 블록부터 실행한다. */
export function order(f: Pick<Flat, 'nodes' | 'edges'>): { ids: string[]; loop: string[] } {
  const left = new Map(f.nodes.map(n => [n.id, n])), ids: string[] = [], loop: string[] = [], es = [...f.edges, ...varEdges(f.nodes)]
  const next = new Map<string, string[]>(), deg = new Map<string, number>(f.nodes.map(n => [n.id, 0]))
  for (const e of es) { if (!next.has(e.from)) next.set(e.from, []); next.get(e.from)!.push(e.to); deg.set(e.to, (deg.get(e.to) ?? 0) + 1) }
  const pos = (a: LNode, b: LNode) => (a.page ?? 0) - (b.page ?? 0) || a.x - b.x || a.y - b.y || (a.id < b.id ? -1 : 1)
  const take = (id: string) => { ids.push(id); left.delete(id); for (const t of next.get(id) ?? []) deg.set(t, deg.get(t)! - 1) }
  while (left.size) {
    const all = [...left.values()].sort(pos), ready = all.filter(n => deg.get(n.id) === 0)
    if (ready.length) { ready.forEach(n => take(n.id)); continue }
    const inLoop = (a: string) => { const seen = new Set<string>(), q = [a]; while (q.length) for (const t of next.get(q.pop()!) ?? []) { if (t === a) return true; if (left.has(t) && !seen.has(t)) { seen.add(t); q.push(t) } } return false }
    const n = all.find(n => inLoop(n.id)) ?? all[0]; loop.push(n.id); take(n.id)
  }
  return { ids, loop }
}

/** 단자에서 나오는 값의 종류. 통신과 변수는 연결된 포인트나 쓰는 쪽을 따라간다. */
export function outType(p: Project, f: Flat, n: LNode, out?: string, seen = new Set<string>()): VT {
  if (n.type === 'CI') return sigOf(p, n.sig)?.spec.num ? 'N' : 'B'
  if (n.type === 'VR') { const w = f.nodes.find(w => w.type === 'VW' && w.name === n.name); if (!w || seen.has(w.id)) return 'X'; seen.add(w.id); const e = f.edges.find(e => e.to === w.id), s = e && f.nodes.find(x => x.id === e.from); return s ? outType(p, f, s, e.out, seen) : 'X' }
  const ps = outPorts(n); return (ps.find(x => x.k === out) ?? ps[0])?.t ?? 'X'
}

/** 고른 블록들을 사용자 블록 하나로 묶는다. */
export function makeMacro(p: Project, sel: string[], name: string, id: string): Project {
  const S = new Set(sel), nodes = p.nodes.filter(n => S.has(n.id)), f = flatten(p)
  const lab = (n: LNode) => n.sig ? sigOf(p, n.sig)?.name ?? n.type : n.note || n.name || BLOCKS[n.type]?.type || n.type.replace('U:', '')
  const x0 = Math.min(...nodes.map(n => n.x)), y0 = Math.min(...nodes.map(n => n.y))
  const ins: Macro['ins'] = [], outs: Macro['outs'] = [], inKey = new Map<string, number>(), outKey = new Map<string, number>()
  const byId = new Map(p.nodes.map(n => [n.id, n])), edges: LEdge[] = []
  const uniq = (l: { name: string }[], s: string) => { let k = s, i = 2; while (l.some(x => x.name === k)) k = `${s} ${i++}`; return k }
  const typeOf = (n: LNode, out?: string): VT => { if (isMacro(n.type)) return portsOut(p, n).find(x => x.k === (out ?? 'o0'))?.t ?? 'X'; return outType(p, f, n, out) }
  for (const e of p.edges) {
    const a = S.has(e.from), b = S.has(e.to)
    if (a && b) continue
    if (b) { const k = `${e.from}|${e.out ?? ''}`; if (!inKey.has(k)) { inKey.set(k, ins.length); const s = byId.get(e.from)!; ins.push({ name: uniq(ins, lab(s)), t: typeOf(s, e.out), to: [] }); edges.push({ id: `${e.from}-${id}-i${ins.length - 1}`, from: e.from, out: e.out, to: id, port: `i${ins.length - 1}` }) } ins[inKey.get(k)!].to.push({ node: e.to, port: e.port }) }
    else if (a) { const s = byId.get(e.from)!, port = e.out ?? portsOut(p, s)[0].k, k = `${e.from}|${port}`; if (!outKey.has(k)) { outKey.set(k, outs.length); outs.push({ name: uniq(outs, portsOut(p, s).length > 1 ? portLabel(p, s, port) : lab(s)), t: typeOf(s, e.out), node: e.from, port }) } edges.push({ ...e, id: `${id}-${e.to}-${e.port}`, from: id, out: `o${outKey.get(k)}` }) }
    else edges.push(e)
  }
  // 묶음 안에서 아직 선이 없는 켜짐/꺼짐 단자는 바깥으로 꺼내 다시 쓸 때 연결할 수 있게 한다.
  for (const n of nodes) for (const q of portsIn(p, n)) if (q.t === 'B' && !p.edges.some(e => e.to === n.id && e.port === q.k)) ins.push({ name: uniq(ins, `${lab(n)} ${portLabel(p, n, q.k)}`), t: 'B', to: [{ node: n.id, port: q.k }] })
  if (!outs.length) for (const n of nodes) if (!p.edges.some(e => e.from === n.id)) for (const q of portsOut(p, n)) outs.push({ name: uniq(outs, portLabel(p, n, q.k)), t: q.t, node: n.id, port: q.k })
  const m: Macro = { nodes: nodes.map(n => ({ ...n, x: n.x - x0, y: n.y - y0, page: undefined })), edges: p.edges.filter(e => S.has(e.from) && S.has(e.to)), ins, outs }
  return { ...p, macros: { ...p.macros, [name]: m }, nodes: [...p.nodes.filter(n => !S.has(n.id)), { id, type: `U:${name}`, x: x0, y: y0, page: nodes[0].page }], edges }
}
/** 사용자 블록을 원래 블록들로 되돌린다. */
export function unMacro(p: Project, id: string): Project {
  const n = p.nodes.find(n => n.id === id)!, m = p.macros![n.type.slice(2)], q = (x: string) => `${id}_${x}`
  const edges = p.edges.flatMap(e => {
    const from = e.from === id ? m.outs[+(e.out ?? 'o0').slice(1)] : undefined, base = from ? { ...e, from: q(from.node), out: from.port } : e
    return e.to === id ? (m.ins[+e.port.slice(1)]?.to ?? []).map(t => ({ ...base, id: `${base.from}-${q(t.node)}-${t.port}`, to: q(t.node), port: t.port })) : [{ ...base, id: `${base.from}-${e.to}-${e.port}` }]
  })
  return { ...p, nodes: [...p.nodes.filter(x => x.id !== id), ...m.nodes.map(x => ({ ...x, id: q(x.id), x: n.x + x.x, y: n.y + x.y, page: n.page }))], edges: [...edges, ...m.edges.map(e => ({ ...e, id: q(e.id), from: q(e.from), to: q(e.to) }))] }
}
