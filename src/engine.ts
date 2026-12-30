// PLC 스캔 엔진과 가상 설비. 화면과 분리되어 있어 같은 조작이면 항상 같은 결과가 나온다.
import { BLOCKS, BState, evalBlock, newState, portsOf } from './blocks'
import { chOf, contactOf, EQ, LNode, Project, Sig, sigName, signals } from './model'
export const SCAN = 100
export interface Ev { n: number; t: number; sig: string; text: string; cause: string; v: boolean; dir: 'DI' | 'DO' | 'SYS' }
export interface Reason { text: string; v: boolean; node?: string; kids: Reason[] }
interface Plant { fbT: number; pos: number }
export const secs = (ms: number) => `${+(ms / 1000).toFixed(1)}초`
export const clock = (ms: number) => { const s = ms / 1000; return s < 60 ? `${s.toFixed(1)}초` : `${Math.floor(s / 60)}분 ${(s % 60).toFixed(1)}초` }

/** 실행 순서: 신호가 흐르는 방향. 되돌아오는 선이 있으면 화면 위치(왼쪽, 위쪽)가 앞선 블록부터 실행한다. */
export function order(p: Project): { ids: string[]; loop: string[] } {
  const left = new Map(p.nodes.map(n => [n.id, n])); const ids: string[] = []; const loop: string[] = []
  const pos = (a: LNode, b: LNode) => a.x - b.x || a.y - b.y || (a.id < b.id ? -1 : 1)
  while (left.size) {
    const all = [...left.values()]
    const ready = all.filter(n => !p.edges.some(e => e.to === n.id && left.has(e.from))).sort(pos)
    if (ready.length) for (const n of ready) { ids.push(n.id); left.delete(n.id) }
    else {
      const reach = (a: string) => {
        const seen = new Set<string>(), q = [a]
        while (q.length) { const c = q.shift()!; for (const e of p.edges) if (e.from === c && left.has(e.to) && !seen.has(e.to)) { seen.add(e.to); q.push(e.to) } }
        return seen
      }
      const cyc = all.filter(n => reach(n.id).has(n.id)).sort(pos)
      const n = cyc[0] ?? all.sort(pos)[0]; loop.push(n.id); ids.push(n.id); left.delete(n.id)
    }
  }
  return { ids, loop }
}

export class Sim {
  t = 0; n = 0; started = false
  ops: Record<string, boolean> = {}
  force: Record<string, boolean> = {}
  di: Record<string, boolean> = {}
  dout: Record<string, boolean> = {}
  st: Record<string, BState> = {}
  plant: Record<string, Plant> = {}
  events: Ev[] = []
  trace: Record<string, [number, boolean][]> = {}
  changed = new Set<string>(); changedPrev = new Set<string>()
  opAt: Record<string, number> = {}
  seq: string[] = []; byId = new Map<string, LNode>(); inp = new Map<string, Map<string, string>>(); sigs: Sig[] = []
  constructor(public p: Project, public logicOn = true) { this.update(p) }
  update(p: Project) {
    this.p = p; this.seq = order(p).ids; this.sigs = signals(p)
    this.byId = new Map(p.nodes.map(n => [n.id, n])); this.inp = new Map()
    for (const e of p.edges) { if (!this.inp.has(e.to)) this.inp.set(e.to, new Map()); this.inp.get(e.to)!.set(e.port, e.from) }
    for (const n of p.nodes) this.st[n.id] ??= newState()
    for (const e of p.equipment) this.plant[e.id] ??= { fbT: 0, pos: 0 }
  }
  op(key: string, v: boolean) { if (!!this.ops[key] !== v) { this.ops[key] = v; this.opAt[key] = this.t } }
  val(id?: string) { return !!(id && this.st[id]?.q) }
  /** 배선과 전원까지 정상이어서 현장 기기에 전기가 실제로 가는지 */
  energized(sig: string) { const ch = chOf(this.p, sig); return !!ch && ch.startsWith('DO') && this.p.com.DO === 'P24' && !!this.dout[sig] }
  /** 현장 기기의 상태(접점 종류를 적용하기 전) */
  active(s: Sig): boolean {
    const o = (k: string) => !!this.ops[`${s.eq.id}.${k}`]; const pl = this.plant[s.eq.id]
    switch (s.spec.key) {
      case 'fb': return pl.fbT >= 3000 && !o('nofb')
      case 'ol': return o('olf')
      case 'lso': return pl.pos >= 1
      case 'lsc': return pl.pos <= 0
      default: return o('on')
    }
  }
  read(s: Sig): boolean {
    const ch = chOf(this.p, s.id)
    if (!ch || !ch.startsWith('DI') || this.p.com.DI !== 'N24' || this.ops[`cut:${s.id}`]) return false
    return this.active(s) !== (contactOf(this.p, s) === 'b')
  }
  running(eq: string) { return (this.plant[eq]?.fbT ?? 0) > 0 }
  step() {
    const first = !this.started
    if (!first) this.t += SCAN
    this.n++
    for (const e of this.p.equipment) {
      const pl = this.plant[e.id], on = this.energized(`${e.id}.y`), op = (k: string) => !!this.ops[`${e.id}.${k}`]
      if (e.type === 'motor' || e.type === 'pump') pl.fbT = on && !op('olf') ? Math.min(pl.fbT + SCAN, 3000) : 0
      if (e.type === 'valve' && !op('stuck')) pl.pos = Math.max(0, Math.min(1, pl.pos + (on ? 1 : -1) * SCAN / 20000))
    }
    this.changedPrev = this.changed; this.changed = new Set()
    if (first) this.push('', 'PLC 운전 시작', '운전 버튼', true, 'SYS')
    for (const s of this.sigs) if (s.spec.dir === 'DI') {
      const v = this.read(s), was = this.di[s.id]; this.di[s.id] = v
      if (was === undefined) this.mark(s.id, v)
      else if (was !== v) { this.mark(s.id, v); this.push(s.id, `${s.name} 입력 ${v ? 'ON' : 'OFF'}`, this.fieldCause(s), v, 'DI') }
    }
    if (this.logicOn) for (const id of this.seq) {
      const n = this.byId.get(id)!, st = this.st[id], was = st.q
      if (n.type === 'DI') st.q = !!this.di[n.sig ?? '']
      else evalBlock(n.type, portsOf(n).map(k => this.val(this.inp.get(id)?.get(k))), n.pt ?? 0, st, SCAN)
      if (st.q !== was) this.changed.add(id)
    }
    for (const s of this.sigs) if (s.spec.dir === 'DO') {
      let v = !!this.force[s.id], src = ''
      if (this.logicOn) { v = false; for (const id of this.seq) { const n = this.byId.get(id)!; if (n.type === 'DO' && n.sig === s.id) { v = this.val(id); src = id } } }
      const was = !!this.dout[s.id]; this.dout[s.id] = v
      if (!this.trace[s.id]) this.mark(s.id, v)
      if (was !== v) { this.mark(s.id, v); this.push(s.id, `${s.name} 출력 ${v ? 'ON' : 'OFF'}`, src ? this.why(src) : '출력 시험', v, 'DO') }
    }
    this.started = true
  }
  run(ms: number) { for (let e = this.t + ms; this.t < e;) this.step() }
  private mark(sig: string, v: boolean) { (this.trace[sig] ??= []).push([this.t, v]) }
  private push(sig: string, text: string, cause: string, v: boolean, dir: Ev['dir']) { this.events.push({ n: this.events.length + 1, t: this.t, sig, text, cause, v, dir }); if (this.events.length > 2000) this.events.shift() }
  private fieldCause(s: Sig) {
    if (this.opAt[`cut:${s.id}`] !== undefined && this.t - this.opAt[`cut:${s.id}`] <= SCAN) return this.ops[`cut:${s.id}`] ? '신호선 끊김' : '신호선 복구'
    const o = EQ[s.eq.type].ops.find(o => this.opAt[`${s.eq.id}.${o.key}`] !== undefined && this.t - this.opAt[`${s.eq.id}.${o.key}`] <= SCAN)
    if (o?.kind === 'toggle') return this.ops[`${s.eq.id}.${o.key}`] ? '현장에서 켬' : '현장에서 끔'
    if (o) return `${o.kind === 'fault' ? o.label : `현장에서 ${o.label}`}${this.ops[`${s.eq.id}.${o.key}`] ? '' : ' 해제'}`
    if (s.spec.key === 'fb') return this.active(s) ? '기동 3초 후 정상 회전' : '전동기 멈춤'
    if (s.spec.key === 'lso' || s.spec.key === 'lsc') return '밸브 이동 완료'
    return '현장 상태 변화'
  }
  label(n: LNode) { return n.note ? `${n.type}(${n.note})` : n.type }
  /** 출력이 바뀐 원인을 신호를 거슬러 올라가 찾는다 */
  why(id: string, seen = new Set<string>()): string {
    const n = this.byId.get(id)!; if (seen.has(id)) return ''
    seen.add(id)
    if (n.type === 'DI') return `${sigName(this.p, n.sig)} ${this.val(id) ? 'ON' : 'OFF'}`
    if ((n.type === 'TON' && this.val(id)) || (n.type === 'TOF' && !this.val(id)) || (n.type === 'TP' && !this.val(id))) return `${this.label(n)} ${secs(n.pt ?? 0)} 경과`
    const src = [...(this.inp.get(id)?.values() ?? [])]
    const hit = src.filter(s => this.changed.has(s)).concat(src.filter(s => !this.changed.has(s) && this.changedPrev.has(s)))
    const out = [...new Set(hit.map(s => this.why(s, seen)).filter(Boolean))]
    return out.join(', ') || (this.n <= 2 ? 'PLC 시작 시 조건 충족' : '로직 변경')
  }
  /** 지금 이 값인 이유를 나무 모양으로 설명한다 */
  reason(id: string | undefined, seen = new Set<string>()): Reason {
    if (!id) return { text: '입력이 연결되지 않음', v: false, kids: [] }
    const n = this.byId.get(id); if (!n) return { text: '없는 블록', v: false, kids: [] }
    const v = this.val(id), r: Reason = { text: '', v, node: id, kids: [] }
    if (n.type === 'DI') {
      const s = this.sigs.find(s => s.id === n.sig); r.text = `${s?.name ?? '(없는 포인트)'} 입력이 ${v ? 'ON' : 'OFF'}`
      if (s) {
        const ch = chOf(this.p, s.id)
        if (!ch) r.text += '. 결선 화면에서 채널에 배치되지 않음'
        else if (!ch.startsWith('DI')) r.text += '. 입력 포인트가 출력 모듈에 결선됨'
        else if (this.p.com.DI !== 'N24') r.text += '. 입력 모듈 공통선이 0V에 연결되지 않음'
        else if (this.ops[`cut:${s.id}`]) r.text += '. 신호선이 끊어짐'
        else r.text += `. ${contactOf(this.p, s)}접점이고 현장은 ${this.active(s) ? '동작 상태' : '평상시 상태'}`
      }
      return r
    }
    if (seen.has(id)) return { ...r, text: `${this.label(n)} (앞에서 설명함)` }
    seen = new Set(seen).add(id)
    const st = this.st[id], ports = portsOf(n), src = ports.map(k => this.inp.get(id)?.get(k)), vals = src.map(s => this.val(s))
    const kids = (f: (v: boolean) => boolean) => ports.flatMap((k, i) => f(vals[i]) ? [(() => { const c = this.reason(src[i], seen); return ports.length > 1 ? { ...c, text: `${k}번: ${c.text}`.replace(/^([SR]1?)번/, '$1') } : c })()] : [])
    const any = () => true, on = v ? 'ON' : 'OFF', L = this.label(n)
    switch (n.type) {
      case 'DO': r.text = `${sigName(this.p, n.sig)} 출력이 ${on}`; r.kids = kids(any); break
      case 'AND': r.text = v ? `${L}: 모든 입력이 ON` : `${L}: OFF인 입력이 막고 있음`; r.kids = kids(x => x === v); break
      case 'OR': r.text = v ? `${L}: ON인 입력이 있음` : `${L}: ON인 입력이 없음`; r.kids = kids(x => x === v); break
      case 'NAND': r.text = v ? `${L}: OFF인 입력이 있음` : `${L}: 모든 입력이 ON`; r.kids = kids(x => x !== v); break
      case 'NOR': r.text = v ? `${L}: ON인 입력이 없음` : `${L}: ON인 입력이 막고 있음`; r.kids = kids(x => x !== v); break
      case 'NOT': r.text = `${L}: 입력이 ${v ? 'OFF' : 'ON'}라서 ${on}`; r.kids = kids(any); break
      case 'SR': case 'RS': r.text = v ? `${L}: 켜진 상태를 기억 중` : vals[1] ? `${L}: 끄기 신호가 들어와 있음` : `${L}: 아직 켜기 신호가 없음`; r.kids = kids(any); break
      case 'TON': r.text = v ? `${L}: ${secs(n.pt ?? 0)} 경과` : vals[0] ? `${L}: 시간 재는 중 (${secs(st.et)} / ${secs(n.pt ?? 0)})` : `${L}: 입력이 OFF`; r.kids = kids(any); break
      case 'TOF': r.text = v && !vals[0] ? `${L}: 꺼짐 지연 중 (${secs(st.et)} / ${secs(n.pt ?? 0)})` : `${L}: 입력이 ${vals[0] ? 'ON' : 'OFF'}`; r.kids = kids(any); break
      case 'TP': r.text = v ? `${L}: 동작 중 (${secs(st.et)} / ${secs(n.pt ?? 0)})` : `${L}: 동작 시간이 아님`; r.kids = kids(any); break
      default: r.text = `${L}: ${on}`; r.kids = kids(any)
    }
    return r
  }
  explain(sig: string): Reason {
    const id = [...this.seq].reverse().find(i => { const n = this.byId.get(i)!; return n.type === 'DO' && n.sig === sig })
    if (!id) return { text: `${sigName(this.p, sig)} 출력 블록이 로직에 없음`, v: false, kids: [] }
    const r = this.reason(id), ch = chOf(this.p, sig)
    if (!ch) r.kids.unshift({ text: '결선 화면에서 채널에 배치되지 않아 기기가 움직이지 않음', v: false, kids: [] })
    else if (!ch.startsWith('DO')) r.kids.unshift({ text: '출력 포인트가 입력 모듈에 결선됨', v: false, kids: [] })
    else if (this.p.com.DO !== 'P24') r.kids.unshift({ text: '출력 모듈 공통선에 24V가 없어 기기가 움직이지 않음', v: false, kids: [] })
    return r
  }
  snapshot() { const { ops, force, di, dout, st, plant, events, trace, opAt, t, n, started } = this; return structuredClone({ ops, force, di, dout, st, plant, events, trace, opAt, t, n, started }) }
  restore(s: ReturnType<Sim['snapshot']>) { Object.assign(this, structuredClone(s)); this.changed = new Set(); this.changedPrev = new Set(); this.update(this.p) }
}

export interface Case { name: string; make: string; expect: string; acts: [number, string, boolean][]; checks: [number, string, boolean][]; end?: number }
export interface CaseResult { ok: boolean; detail: string }
export function runCase(p: Project, c: Case): CaseResult {
  const s = new Sim(p); s.step()
  const end = Math.max(...c.checks.map(x => x[0])) * 1000
  const acts = [...c.acts], checks = [...c.checks].sort((a, b) => a[0] - b[0])
  while (s.t <= end) {
    for (const a of acts) if (Math.round(a[0] * 1000) === s.t) s.op(a[1], a[2])
    for (const k of checks) if (Math.round(k[0] * 1000) === s.t && s.energized(k[1]) !== k[2])
      return { ok: false, detail: `${clock(s.t)}에 ${sigName(p, k[1])}이(가) ${k[2] ? 'ON' : 'OFF'}이어야 하는데 ${k[2] ? 'OFF' : 'ON'}입니다.` }
    s.step()
  }
  return { ok: true, detail: '기대한 대로 동작했습니다.' }
}
