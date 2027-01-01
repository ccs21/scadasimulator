// 로직 화면의 블록 목록과 설정 칸, 프리모드의 설비 목록
import { useEffect, useState } from 'react'
import { BLOCKS, constOf, countOf, inPorts, LOGIC_BLOCKS, outPorts, parOf, PT_LABEL } from './blocks'
import { isMacro, portLabel, portsIn, portsOut } from './flat'
import { BLOCK_HELP } from './help'
import { nodeName } from './checks'
import { LESSONS } from './lessons'
import { emptyProject, EQ, isIO, isOut, LNode, Macro, placed, Project, signals } from './model'
import type { Change } from './ui'
export function Num({ v, set, ...x }: { v: number; set: (v: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [t, setT] = useState(String(v)); useEffect(() => { if (t === '' || Number(t) !== v) setT(String(v)) }, [v])
  return <input type="number" step="any" {...x} value={t} onChange={e => { setT(e.target.value); const n = e.target.valueAsNumber; if (Number.isFinite(n)) set(n) }} onBlur={() => setT(String(v))} />
}
const GROUPS = [...new Set(LOGIC_BLOCKS.map(b => b.group))]
export function Palette({ p, add, locked, lib }: { p: Project; add: (d: string) => void; locked: boolean; lib: Record<string, Macro> }) {
  const [q, setQ] = useState(''), f = q.trim().toLowerCase(), sigs = signals(p).filter(s => placed(p, s)), hit = (...x: string[]) => !f || x.join(' ').toLowerCase().includes(f)
  const item = (d: string, a: string, b: string, tip?: string) => <button key={d} disabled={locked} draggable={!locked} onDragStart={e => e.dataTransfer.setData('text/plain', d)} onClick={() => add(d)} title={tip ?? BLOCK_HELP[d.split('|')[0]]?.role}><b>{a}</b> {b}</button>
  const pts = (out: boolean) => sigs.filter(s => isOut(s.spec.dir) === out && hit(s.name, s.spec.dir)).map(s => item(`${s.spec.dir}|${s.id}`, s.spec.dir, s.name)), I = pts(false), O = pts(true), macs = Object.entries({ ...lib, ...p.macros }).filter(([k]) => hit(k))
  const vars = (['VW', 'VR'] as const).filter(t => hit(t, BLOCKS[t].title, '변수'))
  return <div className="palette"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="블록 찾기" aria-label="블록 찾기" />
    {I.length > 0 && <><h4>입력 포인트</h4>{I}</>}{O.length > 0 && <><h4>출력 포인트</h4>{O}</>}{!sigs.length && <p className="dim">결선 화면에서 포인트를 먼저 배치하세요.</p>}
    {vars.length > 0 && <><h4>변수</h4>{vars.map(t => item(t, t, BLOCKS[t].title))}</>}
    {GROUPS.map(g => { const l = LOGIC_BLOCKS.filter(b => b.group === g && hit(b.type, b.title, g)); return l.length > 0 && <div key={g}><h4>{g}</h4>{l.map(b => item(b.type, b.type, b.title))}</div> })}
    {macs.length > 0 && <><h4>내 블록</h4>{macs.map(([k, m]) => item(`U:${k}`, '묶음', k, `입력 ${m.ins.length}개, 출력 ${m.outs.length}개`))}</>}</div>
}

export function Inspector({ p, sel, change, remove, locked, openHelp, group, ungroup, copy }: { p: Project; sel: string[]; change: Change; remove: () => void; locked: boolean; openHelp: (t: string) => void; group: (name: string) => void; ungroup: (id: string) => void; copy: () => void }) {
  const ns = p.nodes.filter(n => sel.includes(n.id)), n = ns[0], [name, setName] = useState('')
  const set = (x: Partial<LNode>, t = '') => change(p => ({ ...p, nodes: p.nodes.map(m => m.id === n!.id ? { ...m, ...x } : m) }), t && t + n!.id)
  if (!n) return <div className="insp"><h4>선택한 블록</h4><p className="dim">{sel.length ? '선을 선택했습니다.' : '블록을 누르면 설정과 설명이 나옵니다. 여러 개를 고르려면 Shift를 누른 채 빈 곳에서 끌거나, Ctrl을 누른 채 블록을 누르세요.'}</p>{sel.length > 0 && !locked && <button onClick={remove}>선 지우기</button>}</div>
  const pack = ns.filter(n => !isIO(n.type) && n.type !== 'VW' && n.type !== 'VR').length
  if (ns.length > 1) return <div className="insp"><h4>블록 {ns.length}개 선택</h4>{!locked && <><div className="btns"><button onClick={copy}>복사 (Ctrl+C)</button><button onClick={remove}>지우기</button></div>
    <h4>사용자 블록으로 묶기</h4><p>고른 블록을 하나로 묶어 “내 블록”에 넣습니다. 포인트와 변수 블록은 밖에 남습니다.</p><label>묶음 이름<input value={name} placeholder="예: 팬 기동" onChange={e => setName(e.target.value)} /></label><button className="primary" disabled={!name.trim() || pack < 2} onClick={() => { group(name.trim()); setName('') }}>묶기</button>{pack < 2 && <p className="dim">포인트가 아닌 블록을 두 개 이상 고르세요.</p>}</>}</div>
  const mac = isMacro(n.type), b = mac ? undefined : BLOCKS[n.type], cnt = countOf(n), linked = new Set(p.edges.filter(e => e.to === n.id).map(e => e.port)), free = portsIn(p, n).filter(q => q.t === 'N' && !linked.has(q.k) && !isIO(n.type)), io = isIO(n.type)
  const resize = (k: number) => change(p => { const m = { ...n, n: k }, I = new Set(inPorts(m).map(q => q.k)), O = new Set(outPorts(m).map(q => q.k)); return { ...p, nodes: p.nodes.map(x => x.id === n.id ? m : x), edges: p.edges.filter(e => (e.to !== n.id || I.has(e.port)) && (e.from !== n.id || !e.out || O.has(e.out))) } })
  return <div className="insp"><h4>{mac ? '내 블록' : n.type} <small>{mac ? n.type.slice(2) : b!.title}</small></h4>
    {!io && n.type !== 'VW' && n.type !== 'VR' && <label>이름<input disabled={locked} value={n.note ?? ''} placeholder="예: 정지 조건" onChange={e => set({ note: e.target.value }, 'note')} /></label>}
    {io && <label>포인트<select disabled={locked} value={n.sig ?? ''} onChange={e => set({ sig: e.target.value })}>{!signals(p).some(s => s.id === n.sig) && <option value={n.sig ?? ''}>없는 포인트</option>}{signals(p).filter(s => s.spec.dir === n.type && (s.id === n.sig || placed(p, s))).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {(n.type === 'VW' || n.type === 'VR') && <label>변수 이름<input disabled={locked} list="vars" value={n.name ?? ''} placeholder="예: 전체 정지" onChange={e => set({ name: e.target.value }, 'name')} /><datalist id="vars">{[...new Set(p.nodes.filter(x => x.type === 'VW' && x.name).map(x => x.name!))].map(x => <option key={x} value={x} />)}</datalist></label>}
    {b?.vary && <label>{b.vary[3]}<span className="num"><button aria-label="입력 줄이기" disabled={locked || cnt <= b.vary[0]} onClick={() => resize(cnt - 1)}>−</button><b>{cnt}개</b><button aria-label="입력 늘리기" disabled={locked || cnt >= b.vary[1]} onClick={() => resize(cnt + 1)}>+</button></span></label>}
    {b?.time && <label>{PT_LABEL[n.type] ?? '설정 시간(초)'}<Num key={n.id} min="0.1" disabled={locked} v={(n.pt ?? 0) / 1000} set={v => set({ pt: v > 0 ? Math.round(v * 10) * 100 : 0 }, 'pt')} /></label>}
    {b?.par.map(x => <label key={n.id + x.k}>{x.label}{x.opts ? <select disabled={locked} value={parOf(n, x.k)} onChange={e => set({ c: { ...n.c, [x.k]: +e.target.value } })}>{x.opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select> : <Num disabled={locked} min={x.min} v={parOf(n, x.k)} set={v => { if (x.min === undefined || v >= x.min) set({ c: { ...n.c, [x.k]: v } }, 'par' + x.k) }} />}</label>)}
    {!locked && <Cross p={p} n={n} change={change} />}
    {free.length > 0 && <><h4>선이 없는 숫자 단자의 값</h4>{free.map(q => <label key={n.id + q.k}>{portLabel(p, n, q.k)}<Num disabled={locked} v={mac ? n.c?.[q.k] ?? 0 : constOf(n, q)} set={v => set({ c: { ...n.c, [q.k]: v } }, 'c' + q.k)} /></label>)}</>}
    <p>{mac ? `여러 블록을 묶은 사용자 블록입니다. 입력 ${portsIn(p, n).length}개, 출력 ${portsOut(p, n).length}개입니다. 안을 보거나 고치려면 “풀기”를 누르세요.` : BLOCK_HELP[n.type].role}</p>
    <div className="btns">{!mac && <button onClick={() => openHelp(n.type)}>자세한 설명</button>}{mac && !locked && <button onClick={() => ungroup(n.id)}>풀기</button>}{!locked && <button onClick={remove}>지우기</button>}</div></div>
}

/** 목록에서 골라 잇기. 다른 페이지에 있거나 멀리 떨어져 선을 끌기 어려운 블록에 쓴다. */
function Cross({ p, n, change }: { p: Project; n: LNode; change: Change }) {
  const ps = portsIn(p, n), rest = p.nodes.filter(m => m.id !== n.id), here = n.page ?? 0, pages = p.pages?.length ? p.pages : ['1 페이지']; if (!ps.length || !rest.length) return null
  const from = (k: string) => p.edges.find(e => e.to === n.id && e.port === k), order = [here, ...pages.map((_, i) => i).filter(i => i !== here)]
  const set = (k: string, v: string) => change(p => { const [a, out] = v.split('|'); return { ...p, edges: [...p.edges.filter(e => !(e.to === n.id && e.port === k)), ...(v ? [{ id: `${a}.${out}-${n.id}-${k}`, from: a, to: n.id, port: k, out }] : [])] } })
  const opts = order.map(i => [pages[i], rest.filter(m => (m.page ?? 0) === i).sort((a, b) => a.y - b.y || a.x - b.x).flatMap(m => portsOut(p, m).map((o, _, r) => [`${m.id}|${o.k}`, `${nodeName(p, m)}${r.length > 1 ? `의 ${portLabel(p, m, o.k)}` : ''}`]))] as const)
  return <details className="cross" open={pages.length > 1}><summary>목록에서 골라 잇기</summary>{ps.map(q => { const e = from(q.k), m = e && p.nodes.find(m => m.id === e.from); return <label key={q.k}>{portLabel(p, n, q.k)} 단자<select value={e && m ? `${e.from}|${e.out ?? portsOut(p, m)[0]?.k}` : ''} onChange={x => set(q.k, x.target.value)}><option value="">연결 없음</option>{opts.map(([g, l], i) => l.length > 0 && <optgroup key={i} label={g}>{l.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</optgroup>)}</select></label> })}</details>
}
const KINDS: [string, string[]][] = [
  ['제어반과 화면', ['switch', 'button', 'stop', 'lamp', 'buzzer', 'creq', 'sp', 'disp']],
  ['서버실', ['crah', 'unit', 'cdev', 'temp', 'humi', 'leak', 'motor', 'pump', 'valve']],
  ['냉열원', ['chiller', 'tower', 'chp', 'cwp', 'isov', 'hxv', 'chbv', 'byv', 'dps', 'tchw', 'tcw', 'tank', 'loadv', 'power']]]
export function Equip({ p, change, hints, setHints }: { p: Project; change: Change; hints: boolean; setHints: (v: boolean) => void }) {
  const add = (t: string) => change(p => { let i = 1; while (p.equipment.some(e => e.id === t + i)) i++; const x = t === 'sp' ? { def: 24, min: 0, max: 100, unit: '℃' } : t === 'disp' ? { unit: '' } : {}; return { ...p, equipment: [...p.equipment, { id: t + i, type: t, label: `${EQ[t].label} ${i}`, ...x }] } })
  const del = (id: string) => change(p => { const gone = (s?: string) => !!s?.startsWith(id + '.'), nodes = p.nodes.filter(n => !gone(n.sig)), k = new Set(nodes.map(n => n.id)), keep = <T,>(o?: Record<string, T>) => o && Object.fromEntries(Object.entries(o).filter(([s]) => !gone(s))); return { ...p, equipment: p.equipment.filter(e => e.id !== id), wiring: Object.fromEntries(Object.entries(p.wiring).filter(([, s]) => !gone(s))), contacts: keep(p.contacts)!, sigt: keep(p.sigt), comm: keep(p.comm), nodes, edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)) } })
  const upd = (id: string, x: object, t: string) => change(p => ({ ...p, equipment: p.equipment.map(e => e.id === id ? { ...e, ...x } : e) }), 'eq' + t + id)
  return <aside className="guide"><h3>설비 고르기</h3><p className="dim">누르면 하나씩 추가됩니다.</p>{KINDS.map(([g, l], i) => <details key={g} open={i < 2}><summary>{g}</summary><div className="addeq">{l.map(t => <button key={t} title={EQ[t].desc} onClick={() => add(t)}>+ {EQ[t].label}</button>)}</div></details>)}
    <h4>사용 중인 설비 {p.equipment.length}개</h4>{p.equipment.map(e => <div key={e.id}><div className="eqrow"><input aria-label="설비 이름" value={e.label} onChange={ev => upd(e.id, { label: ev.target.value }, 'l')} /><button onClick={() => del(e.id)} aria-label={`${e.label} 삭제`}>삭제</button></div>
      {(e.type === 'sp' || e.type === 'disp') && <div className="eqnum">{e.type === 'sp' && ([['def', '추천값'], ['min', '최소'], ['max', '최대']] as const).map(([k, n]) => <label key={k}>{n}<Num v={e[k] ?? 0} set={v => upd(e.id, { [k]: v }, k)} /></label>)}<label>단위<input value={e.unit ?? ''} onChange={ev => upd(e.id, { unit: ev.target.value }, 'u')} /></label></div>}</div>)}
    <h4>도움 받기</h4><label className="chk"><input type="checkbox" checked={hints} onChange={e => setHints(e.target.checked)} /> 점검 결과 보기</label>
    <h4>예제로 시작</h4><p className="dim">지금 작업을 예제로 바꿉니다. 되돌리기를 누르면 돌아옵니다.</p>{LESSONS.map(l => { const a = l.solo?.answer ?? l.follow?.answer; return a && <button key={l.id} onClick={() => change(() => a())}>{l.title}</button> })}<button onClick={() => change(() => emptyProject())}>모두 비우기</button></aside>
}
