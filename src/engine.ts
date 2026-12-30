// PLC 스캔 엔진. 화면과 분리되어 있어 같은 조작이면 항상 같은 결과가 나온다.
import { BLOCKS, BState, constOf, evalBlock, inPorts, newState, outPorts, parOf } from './blocks'
import { Flat, flatten, order } from './flat'
import { chOf, COM_OK, CONDS, contactOf, EQ, isIO, isOut, LNode, needsChannel, placed, Project, RAW, Sig, sigName, signals, sigtOf } from './model'
import { cond, decode, encode, newUnit, newWorld, physical, powerOk, stepPlant, Unit, World } from './plant'
export { order }
export const SCAN = 100
export interface Ev { n: number; t: number; sig: string; text: string; cause: string; v: boolean; dir: 'DI' | 'DO' | 'CI' | 'CO' | 'SYS' }
export interface Reason { text: string; v: boolean; tag?: string; node?: string; kids: Reason[] }
export const secs = (ms: number) => ms >= 60000 && ms % 60000 === 0 ? `${ms / 60000}분` : `${+(ms / 1000).toFixed(1)}초`
export const clock = (ms: number) => { const s = ms / 1000; return s < 60 ? `${s.toFixed(1)}초` : s < 3600 ? `${Math.floor(s / 60)}분 ${(s % 60).toFixed(1)}초` : `${Math.floor(s / 3600)}시간 ${Math.floor(s / 60) % 60}분 ${Math.floor(s % 60)}초` }
export const WEEK = '월화수목금토일'
export const wall = (ms: number) => { const m = Math.floor(ms / 60000); return `${WEEK[Math.floor(m / 1440) % 7]}요일 ${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
export const num = (v: number, d = 1) => Number.isFinite(v) ? String(+v.toFixed(d)) : '계산 불가'
interface Run { n: LNode; st: BState; io: boolean; src: ({ st: BState; i: number; id: string } | null)[]; d: number[]; pars: (k: string) => number }

export class Sim {
  t = 0; n = 0; started = false; base = 9 * 3600000 // 월요일 09:00에 시작
  ops: Record<string, boolean | number> = {}
  force: Record<string, boolean | number> = {}
  di: Record<string, number> = {}
  dout: Record<string, number> = {}
  st: Record<string, BState> = {}
  plant: Record<string, Unit> = {}
  world: World
  events: Ev[] = []
  trace: Record<string, [number, number][]> = {}
  changed = new Set<string>(); changedPrev = new Set<string>()
  opAt: Record<string, number> = {}
  seq: string[] = []; loop: string[] = []; byId = new Map<string, LNode>(); inp = new Map<string, Map<string, { id: string; out?: string }>>(); sigs: Sig[] = []; flat!: Flat
  private runs: Run[] = []; private ch = new Map<string, string>(); private outs = new Map<string, Run>(); private sigMap = new Map<string, Sig>()
  constructor(public p: Project, public logicOn = true) { this.world = newWorld(p); this.update(p) }
  update(p: Project) {
    this.p = p; const f = this.flat = flatten(p), o = order(f); this.seq = o.ids; this.loop = o.loop; this.sigs = signals(p); this.sigMap = new Map(this.sigs.map(s => [s.id, s]))
    this.ch = new Map(Object.entries(p.wiring).map(([c, s]) => [s, c]))
    this.byId = new Map(f.nodes.map(n => [n.id, n])); this.inp = new Map()
    for (const e of f.edges) { if (!this.inp.has(e.to)) this.inp.set(e.to, new Map()); this.inp.get(e.to)!.set(e.port, { id: e.from, out: e.out }) }
    for (const n of f.nodes) { const l = outPorts(n).length; if (!this.st[n.id] || (this.st[n.id].o.length !== l && l)) this.st[n.id] = newState(n); if (!l) this.st[n.id].o.length ||= 1 }
    for (const e of p.equipment) this.plant[e.id] ??= newUnit()
    const at = (s?: { id: string; out?: string }) => { if (!s) return null; const n = this.byId.get(s.id); if (!n) return null; const i = Math.max(0, outPorts(n).findIndex(q => q.k === s.out)); return { st: this.st[s.id], i, id: s.id } }
    const writer = new Map(f.nodes.filter(n => n.type === 'VW' && n.name).map(n => [n.name!, n]))
    this.outs = new Map()
    this.runs = this.seq.map(id => {
      const n = this.byId.get(id)!, ps = inPorts(n), m = new Map(BLOCKS[n.type].par.map(x => [x.k, parOf(n, x.k)])); m.set('PT', n.pt ?? 0); m.set('n', parOf(n, 'n'))
      const src = n.type === 'VR' ? [at(n.name && writer.has(n.name) ? { id: writer.get(n.name)!.id } : undefined)] : ps.map(k => at(this.inp.get(id)?.get(k.k)))
      const r: Run = { n, st: this.st[id], io: !BLOCKS[n.type].ev, src, d: n.type === 'VR' ? [0] : ps.map(k => constOf(n, k)), pars: k => m.get(k) ?? 0 }
      if (isIO(n.type) && isOut(n.type) && n.sig) this.outs.set(n.sig, r)
      return r
    })
  }
  op(key: string, v: boolean | number) {
    const was = this.ops[key]; if ((typeof v === 'boolean' ? !!was : was) === v) return
    if (typeof v === 'number') {
      if (key === 'clock') { this.base = v * 60000 - this.t; return }
      const c = CONDS.find(c => c.key === key), s = this.sigMap.get(key), old = c ? cond(this, key) : this.hmi(key)
      if (this.started && old !== v) { const u = c?.unit ?? s?.spec.unit ?? '', text = `${c?.label ?? s?.name ?? key} ${num(old, 2)} → ${num(v, 2)}${u}`, l = this.events.at(-1); if (l?.sig === key && this.t - l.t < 2000) { l.text = l.text.replace(/→.*/, `→ ${num(v, 2)}${u}`) } else this.push(key, text, c ? '조건 바꾸기' : '설정값 바꾸기', true, 'SYS') }
    }
    this.ops[key] = v; this.opAt[key] = this.t
  }
  get now() { return this.base + this.t }
  /** 블록 단자의 현재 값 */
  num(id?: string, out?: string): number { if (!id) return 0; const m = this.flat.outMap.get(`${id}|${out ?? 'o0'}`); if (m) { id = m.id; out = m.out } const n = this.byId.get(id), s = this.st[id]; if (!n || !s) return 0; return s.o[Math.max(0, outPorts(n).findIndex(q => q.k === out))] ?? 0 }
  val(id?: string, out?: string) { return !!this.num(id, out) }
  placed(sig: string) { const s = this.sigMap.get(sig); return !!s && (needsChannel(s.spec.dir) ? this.ch.has(sig) : placed(this.p, s)) }
  hmi(sig: string) { const v = this.ops[sig]; return typeof v === 'number' ? v : this.sigMap.get(sig)?.eq.def ?? 0 }
  /** 배선과 전원까지 정상이어서 현장 기기에 전기가 실제로 가는지 */
  energized(sig: string) { return !!this.ch.get(sig)?.startsWith('DO') && this.p.com.DO === 'P24' && !!this.dout[sig] }
  /** 아날로그 출력이 기기에 전달된 값(기기의 단위) */
  ao(sig: string): number {
    const s = this.sigMap.get(sig); if (!s || !this.ch.get(sig)?.startsWith('AO') || this.ops[`cut:${sig}`]) return s?.spec.lo ?? 0
    const real = s.spec.sigt!, set = sigtOf(this.p, sig), raw = Math.max(0, Math.min(RAW, this.dout[sig] ?? 0)) / RAW, lo = s.spec.lo!, hi = s.spec.hi!
    return real === set ? lo + raw * (hi - lo) : lo // 신호 종류가 다르면 기기는 움직이지 않는다
  }
  /** 현장에서 본 값: 시험과 그래프가 사용한다 */
  field(sig: string): number {
    if (sig in this.world) return this.world[sig]
    const s = this.sigMap.get(sig); if (!s) return 0
    switch (s.spec.dir) { case 'DO': return this.energized(sig) ? 1 : 0; case 'AO': return this.ao(sig); case 'CO': return this.plant[s.eq.id].cmd[s.spec.key] ?? 0; case 'HMO': return this.dout[sig] ?? 0; case 'HMI': return this.hmi(sig); case 'AI': return physical(this, s); default: return s.spec.num ? physical(this, s) : this.active(s) ? 1 : 0 }
  }
  /** 화면에 보일 값: PLC가 가진 값을 기기의 단위로 바꾼 것 */
  shown(s: Sig): number {
    const v = isOut(s.spec.dir) ? this.dout[s.id] ?? 0 : this.di[s.id] ?? 0
    return s.spec.dir === 'AI' || s.spec.dir === 'AO' ? s.spec.lo! + v / RAW * (s.spec.hi! - s.spec.lo!) : v
  }
  /** 현장 기기의 상태(접점 종류를 적용하기 전) */
  active(s: Sig): boolean {
    const o = (k: string) => !!this.ops[`${s.eq.id}.${k}`], u = this.plant[s.eq.id]
    switch (s.spec.key) {
      case 'fb': return u.fbT >= 3000 && !o('nofb')
      case 'ol': case 'al': return o('olf')
      case 'alm': return o('olf') || !!u.trip
      case 'run': return u.fbT >= (s.eq.type === 'chiller' ? 30000 : 3000)
      case 'lso': return u.pos >= 1
      case 'lsc': return u.pos <= 0
      case 'main': return !o('out')
      case 'gen': return o('genon')
      case 'ctl': return !o('ctlf')
      case COM_OK: return !o('nocom') && (s.eq.type === 'cdev' || powerOk(this))
      default: return o('on')
    }
  }
  online(eq: string) { return !this.ops[`${eq}.nocom`] }
  read(s: Sig): number {
    if (s.spec.dir === 'HMI') return this.hmi(s.id)
    if (s.spec.dir === 'CI') {
      const u = this.plant[s.eq.id]; if (s.spec.key === COM_OK) return this.active(s) ? 1 : 0
      const r = this.p.comm?.[s.id]; if (!r) return 0
      if (!this.online(s.eq.id)) return u.last[s.id] ?? 0 // 통신이 끊기면 마지막 값이 그대로 남는다
      const d = this.sigs.find(x => x.eq === s.eq && x.spec.comm?.addr === r.addr && x.spec.dir === 'CI'); let v = 0
      if (d) { const c = d.spec.comm!, raw = c.fmt === 'BIT' ? (this.active(d) ? 1 : 0) : encode(physical(this, d), c.scale); v = r.fmt === 'BIT' ? (raw ? 1 : 0) : decode(raw, c.fmt, r.fmt) * r.scale }
      return u.last[s.id] = v
    }
    const ch = this.ch.get(s.id), cut = !!this.ops[`cut:${s.id}`]
    if (s.spec.dir === 'AI') {
      if (!ch?.startsWith('AI')) return 0
      const set = sigtOf(this.p, s.id); if (cut) return set === '420' ? -192 : set === 'rtd' ? RAW : 0
      if (set !== s.spec.sigt) return set === '420' ? -192 : 0
      return Math.max(0, Math.min(RAW, Math.round((physical(this, s) - s.spec.lo!) / (s.spec.hi! - s.spec.lo!) * RAW)))
    }
    if (!ch?.startsWith('DI') || this.p.com.DI !== 'N24' || cut) return 0
    return this.active(s) !== (contactOf(this.p, s) === 'b') ? 1 : 0
  }
  running(eq: string) { return (this.plant[eq]?.fbT ?? 0) > 0 }
  private write(s: Sig, v: number) { // 통신 쓰기: 상대 장비가 받아들인 값만 반영된다
    const r = this.p.comm?.[s.id], u = this.plant[s.eq.id]; if (!r || !this.online(s.eq.id)) return
    const d = this.sigs.find(x => x.eq === s.eq && x.spec.comm?.addr === r.addr && x.spec.dir === 'CO'); if (!d || r.rw !== 'W') return
    const c = d.spec.comm!, raw = c.fmt === 'BIT' ? (v ? 1 : 0) : decode(encode(v, r.fmt === 'BIT' ? 1 : r.scale), r.fmt === 'BIT' ? 'UINT16' : r.fmt, c.fmt), got = c.fmt === 'BIT' ? raw : raw * c.scale
    if (d.spec.key === 'sp' && (got < 15 || got > 30)) return
    u.cmd[d.spec.key] = got
  }
  step() {
    const first = !this.started
    if (!first) this.t += SCAN
    this.n++
    stepPlant(this, first ? 0 : SCAN)
    this.changedPrev = this.changed; this.changed = new Set()
    if (first) this.push('', 'PLC 운전 시작', '운전 버튼', true, 'SYS')
    for (const s of this.sigs) if (!isOut(s.spec.dir)) {
      const v = this.read(s), was = this.di[s.id]; this.di[s.id] = v
      if (s.spec.num) { this.sample(s.id, this.shown(s), s); continue }
      if (was === undefined) this.mark(s.id, v)
      else if (was !== v) { this.mark(s.id, v); if (this.placed(s.id)) this.push(s.id, `${s.name} ${s.spec.dir === 'DI' ? '입력' : '수신'} ${v ? 'ON' : 'OFF'}`, this.fieldCause(s), !!v, s.spec.dir === 'DI' ? 'DI' : 'CI') }
    }
    if (this.logicOn) for (const r of this.runs) {
      const st = r.st, i = r.src.map((s, k) => s ? s.st.o[s.i] ?? 0 : r.d[k])
      if (r.io) { const v = !r.src.length ? this.di[r.n.sig ?? ''] ?? 0 : i[0]; if (st.o[0] !== v) { st.o[0] = v; this.changed.add(r.n.id) } } else { const was = st.o; const now = evalBlock(r.n, i, st, SCAN, this.now, r.pars); if (was.some((x, k) => x !== now[k])) this.changed.add(r.n.id) }
    }
    for (const s of this.sigs) if (isOut(s.spec.dir)) {
      const r = this.logicOn ? this.outs.get(s.id) : undefined, v = this.logicOn ? r?.st.o[0] ?? 0 : +(this.force[s.id] ?? 0), was = this.dout[s.id] ?? 0
      this.dout[s.id] = v; if (s.spec.dir === 'CO') this.write(s, v)
      if (s.spec.num) { this.sample(s.id, this.shown(s), s); continue }
      if (!this.trace[s.id]) this.mark(s.id, v)
      if (!!was !== !!v) { this.mark(s.id, v); this.push(s.id, `${s.name} ${s.spec.dir === 'DO' ? '출력' : '송신'} ${v ? 'ON' : 'OFF'}`, r ? this.why(r.n.id) : '출력 시험', !!v, s.spec.dir === 'DO' ? 'DO' : 'CO') }
    }
    this.started = true
  }
  run(ms: number) { for (let e = this.t + ms; this.t < e;) this.step() }
  private mark(sig: string, v: number) { (this.trace[sig] ??= []).push([this.t, v]) }
  private sample(sig: string, v: number, s: Sig) {
    if (this.t % 1000) return
    const tr = this.trace[sig] ??= [], l = tr.at(-1), r = ((s.spec.hi ?? 100) - (s.spec.lo ?? 0)) || 100
    if (!l || Math.abs(l[1] - v) > r * .001) { if (l && this.t - l[0] > 1000) tr.push([this.t - 1000, l[1]]); tr.push([this.t, v]); if (tr.length > 20000) tr.splice(0, 5000) }
  }
  private push(sig: string, text: string, cause: string, v: boolean, dir: Ev['dir']) { this.events.push({ n: (this.events.at(-1)?.n ?? 0) + 1, t: this.t, sig, text, cause, v, dir }); if (this.events.length > 2000) this.events.shift() }
  private fieldCause(s: Sig) {
    const now = (k: string) => this.opAt[k] !== undefined && this.t - this.opAt[k] <= SCAN
    if (now(`cut:${s.id}`)) return this.ops[`cut:${s.id}`] ? '신호선 끊김' : '신호선 복구'
    const o = EQ[s.eq.type].ops.find(o => now(`${s.eq.id}.${o.key}`))
    if (o?.kind === 'toggle' && o.key === 'on') return this.ops[`${s.eq.id}.${o.key}`] ? '현장에서 켬' : '현장에서 끔'
    if (o) return `${o.kind === 'push' ? `현장에서 ${o.label}` : o.label}${this.ops[`${s.eq.id}.${o.key}`] ? '' : ' 해제'}`
    const u = this.plant[s.eq.id]
    if (s.spec.key === 'fb' || s.spec.key === 'run') return this.active(s) ? `기동 ${s.eq.type === 'chiller' ? 30 : 3}초 후 정상 운전` : !powerOk(this) && ['cwp', 'chiller', 'tower'].includes(s.eq.type) ? '정전으로 멈춤' : '장비 멈춤'
    if (s.spec.key === 'alm' && u.trip) return '물이 흐르지 않아 스스로 정지'
    if (s.spec.key === 'lso' || s.spec.key === 'lsc') return '밸브 이동'
    if (s.spec.key === COM_OK) return powerOk(this) ? '통신 복구' : '제어반 전원 없음'
    return '현장 상태 변화'
  }
  label(n: LNode) { return n.note ? `${n.type}(${n.note})` : n.name ? `${n.type}(${n.name})` : n.type }
  private src(id: string) { const r = this.runs.find(r => r.n.id === id); return r?.src.filter(Boolean).map(s => s!.id) ?? [] }
  /** 출력이 바뀐 원인을 신호를 거슬러 올라가 찾는다 */
  why(id: string, seen = new Set<string>()): string {
    const n = this.byId.get(id)!; if (seen.has(id)) return ''
    seen.add(id); const on = this.val(id), L = this.label(n), s = this.sigMap.get(n.sig ?? '')
    if (isIO(n.type) && !isOut(n.type)) return s?.spec.num ? `${s.name} ${num(this.shown(s))}${s.spec.unit ?? ''}` : `${sigName(this.p, n.sig)} ${on ? 'ON' : 'OFF'}`
    const src = this.src(id), hit = src.filter(s => this.changed.has(s) && !this.isNum(s)), prev = src.filter(s => !this.changed.has(s) && this.changedPrev.has(s) && !this.isNum(s)), pt = secs(n.pt ?? 0)
    if ((n.type === 'TON' && on) || (n.type === 'TONR' && on) || (['TOF', 'TP'].includes(n.type) && !on)) return `${L} ${pt} 경과`
    if (n.type === 'SEQ' && !hit.length) return `${L} ${pt} 간격`
    if (['ALM', 'PROOF', 'MTR', 'VLV', 'LEAK', 'STAGE', 'MODE', 'SCHED'].includes(n.type) && (n.type === 'STAGE' || !hit.length)) return n.type === 'STAGE' ? `${L} ${num(this.num(id), 0)}대` : n.type === 'SCHED' ? `${L} ${wall(this.now)}` : n.type === 'MODE' ? `${L} 모드 전환` : n.type === 'ALM' ? `${L} ${on || this.st[id].o[1] ? '기준을 벗어남' : '정상으로 돌아옴'}` : `${L} 제한 시간 경과`
    if (['GT', 'GE', 'LT', 'LE', 'EQ', 'NE', 'HYST'].includes(n.type)) { const r = this.runs.find(r => r.n.id === id)!, v = r.src.map((s, k) => num(s ? s.st.o[s.i] : r.d[k])); return n.type === 'HYST' ? `${L} ${on ? '켜는' : '끄는'} 값 도달(${v[0]})` : `${L} ${v[0]}과(와) ${v[1]} 비교` }
    const more = (['STBY', 'ROT', 'MUX', 'SEL'].includes(n.type) ? src.filter(s => this.changed.has(s) && this.byId.get(s)?.type !== 'HOURS') : hit.length ? hit : prev)
    const out = [...new Set(more.map(s => this.why(s, seen)).filter(Boolean))]
    if (!out.length && ['STBY', 'ROT'].includes(n.type)) return `${L} 겹침 시간 종료`
    return out.join(', ') || (this.n <= 2 ? 'PLC 시작 시 조건 충족' : '로직 변경')
  }
  private isNum(id: string) { const n = this.byId.get(id)!; return ['AI', 'HMI'].includes(n.type) || (n.type === 'CI' && !!this.sigMap.get(n.sig ?? '')?.spec.num) || ['연산', '아날로그'].includes(BLOCKS[n.type].group) && outPorts(n)[0]?.t === 'N' }
  /** 지금 이 값인 이유를 나무 모양으로 설명한다 */
  reason(id: string | undefined, out?: string, seen = new Set<string>()): Reason {
    if (!id) return { text: '입력이 연결되지 않음', v: false, kids: [] }
    const n = this.byId.get(id); if (!n) return { text: '없는 블록', v: false, kids: [] }
    const v = this.val(id, out), N = this.num(id, out), s = this.sigMap.get(n.sig ?? ''), op = outPorts(n), isN = isIO(n.type) || n.type === 'VR' ? !!s?.spec.num || (n.type === 'VR' && N !== 0 && N !== 1) : (op.find(q => q.k === out) ?? op[0])?.t === 'N', r: Reason = { text: '', v, node: id, kids: [], ...(isN ? { tag: num(N, 1) } : {}) }
    if (isIO(n.type) && !isOut(n.type)) {
      r.text = !s ? '(없는 포인트)' : s.spec.num ? `${s.name}: ${num(this.shown(s))}${s.spec.unit ?? ''}` : `${s.name} ${n.type === 'DI' ? '입력이' : '수신 값이'} ${v ? 'ON' : 'OFF'}`
      if (s && needsChannel(s.spec.dir)) {
        const ch = this.ch.get(s.id)
        if (!ch) r.text += '. 결선 화면에서 채널에 배치되지 않음'
        else if (ch.slice(0, 2) !== s.spec.dir) r.text += '. 종류가 다른 모듈에 결선됨'
        else if (s.spec.dir === 'DI' && this.p.com.DI !== 'N24') r.text += '. 입력 모듈 공통선이 0V에 연결되지 않음'
        else if (this.ops[`cut:${s.id}`]) r.text += '. 신호선이 끊어짐'
        else if (s.spec.dir === 'AI') { if (sigtOf(this.p, s.id) !== s.spec.sigt) r.text += '. 채널의 신호 종류가 센서와 다름' }
        else r.text += `. ${contactOf(this.p, s)}접점이고 현장은 ${this.active(s) ? '동작 상태' : '평상시 상태'}`
      } else if (s?.spec.dir === 'CI' && !this.online(s.eq.id)) r.text += '. 통신이 끊겨 마지막 값이 남아 있음'
      return r
    }
    const L = this.label(n); if (seen.has(id) || seen.size > 40) return { ...r, text: `${L} (앞에서 설명함)` }
    seen = new Set(seen).add(id)
    const run = this.runs.find(r => r.n.id === id)!, st = this.st[id], ports = n.type === 'VR' ? [{ k: 'IN', t: 'X' as const }] : inPorts(n), vals = run.src.map((s, i) => !!(s ? s.st.o[s.i] : run.d[i]))
    const kids = (f: (v: boolean) => boolean) => ports.flatMap((k, i) => { if (!f(vals[i]) || (k.t === 'N' && !run.src[i])) return []; const e = this.inp.get(id)?.get(k.k), c = n.type === 'VR' ? this.reason(run.src[0]?.id, undefined, seen) : this.reason(e?.id, e?.out, seen); return [ports.length > 1 ? { ...c, text: `${/^\d$/.test(k.k) ? k.k + '번' : k.k}: ${c.text}` } : c] })
    const any = () => true, on = isN ? num(N) : v ? 'ON' : 'OFF', pt = secs(n.pt ?? 0)
    switch (n.type) {
      case 'DO': r.text = `${sigName(this.p, n.sig)} 출력이 ${on}`; r.kids = kids(any); break
      case 'AO': case 'CO': case 'HMO': r.text = s ? `${s.name}: ${s.spec.num ? num(this.shown(s)) + (s.spec.unit ?? '') : on}` : '(없는 포인트)'; r.kids = kids(any); break
      case 'AND': r.text = v ? `${L}: 모든 입력이 ON` : `${L}: OFF인 입력이 막고 있음`; r.kids = kids(x => x === v); break
      case 'OR': r.text = v ? `${L}: ON인 입력이 있음` : `${L}: ON인 입력이 없음`; r.kids = kids(x => x === v); break
      case 'NAND': r.text = v ? `${L}: OFF인 입력이 있음` : `${L}: 모든 입력이 ON`; r.kids = kids(x => x !== v); break
      case 'NOR': r.text = v ? `${L}: ON인 입력이 없음` : `${L}: ON인 입력이 막고 있음`; r.kids = kids(x => x !== v); break
      case 'NOT': r.text = `${L}: 입력이 ${v ? 'OFF' : 'ON'}라서 ${on}`; r.kids = kids(any); break
      case 'SR': case 'RS': r.text = v ? `${L}: 켜진 상태를 기억 중` : vals[1] ? `${L}: 끄기 신호가 들어와 있음` : `${L}: 아직 켜기 신호가 없음`; r.kids = kids(any); break
      case 'TON': r.text = v ? `${L}: ${pt} 경과` : vals[0] ? `${L}: 시간 재는 중 (${secs(st.et)} / ${pt})` : `${L}: 입력이 OFF`; r.kids = kids(any); break
      case 'TOF': r.text = v && !vals[0] ? `${L}: 꺼짐 지연 중 (${secs(st.et)} / ${pt})` : `${L}: 입력이 ${vals[0] ? 'ON' : 'OFF'}`; r.kids = kids(any); break
      case 'TP': r.text = v ? `${L}: 동작 중 (${secs(st.et)} / ${pt})` : `${L}: 동작 시간이 아님`; r.kids = kids(any); break
      case 'GT': case 'GE': case 'LT': case 'LE': case 'EQ': case 'NE': { const x = run.src.map((s, i) => num(s ? s.st.o[s.i] : run.d[i])); r.text = `${L}: ${x[0]} ${{ GT: '>', GE: '≥', LT: '<', LE: '≤', EQ: '=', NE: '≠' }[n.type]} ${x[1]}, ${on}`; r.kids = kids(any); break }
      default: r.text = `${L}${out && op.length > 1 ? ` ${out}` : ''}: ${on}`; r.kids = kids(any)
    }
    return r
  }
  explain(sig: string): Reason {
    const run = this.outs.get(sig), s = this.sigMap.get(sig)
    if (!run || !s) return { text: `${sigName(this.p, sig)} 출력 블록이 로직에 없음`, v: false, kids: [] }
    const r = this.reason(run.n.id), ch = this.ch.get(sig), add = (text: string) => r.kids.unshift({ text, v: false, kids: [] })
    if (needsChannel(s.spec.dir)) {
      if (!ch) add('결선 화면에서 채널에 배치되지 않아 기기가 움직이지 않음')
      else if (ch.slice(0, 2) !== s.spec.dir) add('출력 포인트가 다른 종류의 모듈에 결선됨')
      else if (s.spec.dir === 'DO' && this.p.com.DO !== 'P24') add('출력 모듈 공통선에 24V가 없어 기기가 움직이지 않음')
      else if (s.spec.dir === 'AO' && sigtOf(this.p, sig) !== s.spec.sigt) add('채널의 신호 종류가 기기와 달라 움직이지 않음')
    } else if (s.spec.dir === 'CO') { if (!this.p.comm?.[sig]) add('통신 주소가 정해지지 않아 전달되지 않음'); else if (!this.online(s.eq.id)) add('통신이 끊겨 장비에 전달되지 않음') }
    return r
  }
  snapshot() { const { ops, force, di, dout, st, plant, world, events, trace, opAt, t, n, started, base } = this; return structuredClone({ ops, force, di, dout, st, plant, world, events, trace, opAt, t, n, started, base }) }
  restore(s: ReturnType<Sim['snapshot']>) { Object.assign(this, structuredClone(s)); this.changed = new Set(); this.changedPrev = new Set(); this.update(this.p) }
}

export type Want = boolean | [number, number]
export interface Case { name: string; make: string; expect: string; acts: [number, string, boolean | number][]; checks: [t: number, sig: string, want: Want, until?: number][]; end?: number }
export interface CaseResult { ok: boolean; detail: string }
export function runCase(p: Project, c: Case, peek?: (s: Sim) => void): CaseResult {
  const s = new Sim(p); for (const a of c.acts) if (a[0] === 0) s.op(a[1], a[2])
  s.step(); const ms = (x: number) => Math.round(x * 1000)
  const end = Math.max(...c.checks.map(x => x[3] ?? x[0])) * 1000, acts = c.acts.filter(a => a[0] > 0), checks = [...c.checks].sort((a, b) => a[0] - b[0])
  while (s.t <= end) {
    for (const a of acts) if (ms(a[0]) === s.t) s.op(a[1], a[2])
    peek?.(s)
    for (const [t, sig, w, u] of checks) if (s.t >= ms(t) && s.t <= ms(u ?? t)) {
      const v = s.field(sig), nm = worldName[sig] ?? sigName(p, sig)
      if (typeof w === 'boolean' ? !!v !== w : v < w[0] || v > w[1]) return { ok: false, detail: typeof w === 'boolean' ? `${clock(s.t)}에 ${nm}이(가) ${w ? 'ON' : 'OFF'}이어야 하는데 ${w ? 'OFF' : 'ON'}입니다.` : `${clock(s.t)}에 ${nm}이(가) ${num(w[0])}~${num(w[1])} 사이여야 하는데 ${num(v)}입니다.` }
    }
    s.step()
  }
  return { ok: true, detail: '기대한 대로 동작했습니다.' }
}
export const worldName: Record<string, string> = { tin: '서버실 온도', chw: '냉수 온도', cw: '냉각수 온도', dp: '냉수 차압' }
