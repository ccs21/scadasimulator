import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BLOCKS, portsOf } from './blocks'
import { check, Issue } from './checks'
import { Case, CaseResult, clock, Reason, runCase, Sim } from './engine'
import { Flow } from './Flow'
import { Help } from './Help'
import { BLOCK_HELP } from './help'
import { Lesson, LESSONS, Screen } from './lessons'
import { channels, chName, chOf, Com, contactOf, emptyProject, EQ, Eq, LNode, Project, signals } from './model'
import './style.css'
import { version } from '../package.json'

type Phase = 'follow' | 'solo' | 'review' | 'free'
interface Work { p: Project; past: Project[]; next: Project[]; step: number; judge: Record<string, 'pass' | 'fail'>; memo: string; submitted: boolean; results?: CaseResult[]; hints: number; latched: number[] }
const PHASE: Record<string, string> = { follow: '따라 만들기', solo: '혼자 만들기', review: '검토와 커미셔닝' }
const SCREENS: [Screen, string][] = [['wiring', '1 결선'], ['logic', '2 로직'], ['result', '3 결과']]
const newWork = (p: Project): Work => ({ p, past: [], next: [], step: 0, judge: {}, memo: '', submitted: false, hints: 0, latched: [] })
const uid = () => 'n' + Math.random().toString(36).slice(2, 9)

// exe로 실행할 때는 윈도우 저장 창을 exe가 대신 연다.
const host = (window as unknown as { chrome?: { webview?: { postMessage: (s: string) => void } } }).chrome?.webview
async function saveText(name: string, text: string, ext: string) {
  if (host) return new Promise<boolean>((ok, no) => {
    (window as unknown as { __saved: (v: boolean, m: string) => void }).__saved = (v, m) => m ? no(new Error(m)) : ok(v)
    host.postMessage(JSON.stringify({ Kind: 'save', Name: name, Text: text }))
  })
  const w = window as unknown as { showSaveFilePicker?: (o: object) => Promise<{ createWritable: () => Promise<{ write: (s: string) => Promise<void>; close: () => Promise<void> }> }> }
  if (w.showSaveFilePicker) try {
    const f = await (await w.showSaveFilePicker({ suggestedName: name, types: [{ accept: { [ext === '.json' ? 'application/json' : 'text/plain']: [ext] } }] })).createWritable()
    await f.write(text); await f.close(); return true
  } catch (e) { if ((e as Error).name === 'AbortError') return false }
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text])); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return true
}
export function parseProject(s: string): Project {
  const p = JSON.parse(s)?.project as Project, str = (x: unknown) => typeof x === 'string'
  const ok = p && Array.isArray(p.equipment) && p.equipment.every(e => str(e.id) && str(e.label) && EQ[e.type]) && Array.isArray(p.nodes) && p.nodes.length < 5000 && p.nodes.every(n => str(n.id) && BLOCKS[n.type] && Number.isFinite(n.x) && Number.isFinite(n.y))
    && Array.isArray(p.edges) && p.edges.every(e => str(e.from) && str(e.to) && str(e.port)) && p.wiring && p.com && p.contacts
  if (!ok) throw new Error('이 프로그램에서 저장한 파일이 아니거나 내용이 손상되었습니다.')
  const ids = new Set(p.nodes.map(n => n.id)); return { ...p, edges: p.edges.filter(e => ids.has(e.from) && ids.has(e.to)) }
}

function App() {
  const [at, setAt] = useState<{ l?: Lesson; ph: Phase } | null>(null)
  const works = useRef(new Map<string, Work>()), [, draw] = useReducer((x: number) => x + 1, 0)
  const [last, setLast] = useState<{ l?: Lesson; ph: Phase } | null>(null)
  const [screen, setScreen] = useState<Screen>('wiring'), [help, setHelp] = useState<string | null>(null), [sel, setSel] = useState<string[]>([]), [focus, setFocus] = useState<string>()
  const [running, setRunning] = useState(false), [speed, setSpeed] = useState(1), [testing, setTesting] = useState(false), [msg, setMsg] = useState(''), [passed, setPassed] = useState<string[]>([])
  const sim = useRef(new Sim(emptyProject())), rel = useRef<Record<string, number>>({}), script = useRef<Case['acts']>([]), tag = useRef(''), dirty = useRef(false), file = useRef<HTMLInputElement>(null)
  const key = at ? `${at.l?.id ?? 'free'}:${at.ph}` : '', work = works.current.get(key), p = work?.p ?? sim.current.p, s = sim.current
  const locked = at?.ph === 'review' && !work?.submitted
  const issues = useMemo(() => check(p), [p])

  const reset = (logic = true, q = p) => { sim.current = new Sim(q, logic); rel.current = {}; script.current = []; draw() }
  const setWork = (w: Partial<Work>) => { works.current.set(key, { ...works.current.get(key)!, ...w }); draw() }
  const change = (f: (p: Project) => Project, t = '') => {
    const w = works.current.get(key); if (!w || (at?.ph === 'review' && !w.submitted)) return
    const q = f(w.p); if (q === w.p) return
    const merge = t && t === tag.current; tag.current = t; setDirty(true)
    sim.current.update(q); setWork({ p: q, past: merge ? w.past : [...w.past.slice(-99), w.p], next: [], results: undefined })
  }
  const undo = (d: 1 | -1) => {
    const w = works.current.get(key); if (!w) return; const from = d < 0 ? w.past : w.next; if (!from.length) return
    const q = from.at(-1)!; tag.current = ''; sim.current.update(q); setWork(d < 0 ? { p: q, past: w.past.slice(0, -1), next: [...w.next, w.p] } : { p: q, next: w.next.slice(0, -1), past: [...w.past, w.p] })
  }
  const remove = () => { change(p => ({ ...p, nodes: p.nodes.filter(n => !sel.includes(n.id)), edges: p.edges.filter(e => !sel.includes(e.id) && !sel.includes(e.from) && !sel.includes(e.to)) })); setSel([]) }
  const enter = (l: Lesson | undefined, ph: Phase) => {
    const k = `${l?.id ?? 'free'}:${ph}`
    if (!works.current.has(k)) works.current.set(k, newWork(!l ? emptyProject() : ph === 'review' ? l.review.vendor() : emptyProject(ph === 'solo' ? l.solo.eq : l.eq)))
    setAt({ l, ph }); setScreen('wiring'); setSel([]); setRunning(false); setTesting(false); setMsg(''); reset(true, works.current.get(k)!.p)
  }
  const go = (x: Screen) => { if (testing && x !== 'wiring') { setTesting(false); setRunning(false); reset() } setScreen(x) }

  const stepOnce = () => {
    const s = sim.current
    for (const a of script.current) if (Math.round(a[0] * 1000) === s.t) s.op(a[1], a[2])
    for (const [k, t] of Object.entries(rel.current)) if (s.t >= t) { s.op(k, false); delete rel.current[k] }
    s.step()
  }
  useEffect(() => {
    if (!running) return
    let last = performance.now(), acc = 0
    const id = setInterval(() => { const now = performance.now(); acc += Math.min(now - last, 250) * speed; last = now; let n = 0; while (acc >= 100) { stepOnce(); acc -= 100; n++ } if (n) draw() }, 50)
    return () => clearInterval(id)
  }, [running, speed])
  const press = (k: string, v: boolean) => { if (v) { delete rel.current[k]; s.op(k, true); (s as { downAt?: number }).downAt = s.t } else rel.current[k] = Math.max(s.t, ((s as { downAt?: number }).downAt ?? s.t) + 300); draw() }
  const nextEvent = () => { const n = s.events.length, end = s.t + 600000; do stepOnce(); while (s.events.length === n && s.t < end); draw() }
  const replay = (c: Case) => { setTesting(false); reset(); script.current = c.acts; setScreen('result'); setRunning(true); setMsg(`재현 중: ${c.name}. ${c.make}`) }
  const openHelp = () => {
    const n = p.nodes.find(n => sel.includes(n.id)); setHelp(!at ? 'home' : screen === 'logic' && n ? 'b:' + n.type : 'g:' + (at.ph === 'review' && screen === 'logic' ? 'review' : screen))
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'F1') { e.preventDefault(); openHelp(); return }
      if ((e.target as HTMLElement).closest?.('input,select,textarea')) return
      if (e.key === 'Delete' && screen === 'logic' && sel.length) remove()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1) }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); undo(1) }
    }
    const up = () => { tag.current = '' }, bye = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('keydown', k); addEventListener('pointerup', up); addEventListener('beforeunload', bye)
    return () => { removeEventListener('keydown', k); removeEventListener('pointerup', up); removeEventListener('beforeunload', bye) }
  })
  const add = (d: string, x?: number, y?: number) => {
    const [t, sig] = d.split('|'); if (!BLOCKS[t] || locked) return
    const id = uid(), inner = p.nodes.filter(n => n.type !== 'DO').map(n => n.x), col = t === 'DI' ? 0 : t === 'DO' ? Math.max(440, ...inner.map(x => x + 220)) : 220
    let py = y ?? 0; if (y === undefined) while (p.nodes.some(n => Math.abs(n.x - col) < 180 && Math.abs(n.y - py) < 90)) py += 100
    change(p => ({ ...p, nodes: [...p.nodes, { id, type: t, x: Math.round((x ?? col) / 10) * 10, y: Math.round(py / 10) * 10, ...(sig ? { sig } : {}), ...(BLOCKS[t].vary ? { n: 2 } : {}), ...(BLOCKS[t].time ? { pt: 5000 } : {}) }] })); setSel([id]); if (x === undefined) setFocus(`*#${id}`)
  }
  const setDirty = (v: boolean) => { if (dirty.current !== v) { dirty.current = v; host?.postMessage(JSON.stringify({ Kind: 'dirty', Dirty: v })) } }
  const save = async () => { try { if (await saveText(`교육과제-${at?.l?.title ?? '프리모드'}.json`, JSON.stringify({ app: 'scada-sim', version: 1, project: p }, null, 1), '.json')) { setDirty(false); setMsg('저장했습니다.') } } catch (e) { setMsg((e as Error).message) } }
  const open = async (f?: File) => { if (!f) return; try { const q = parseProject(await f.text()); if (at?.l) works.current.set('free:free', newWork(q)), enter(undefined, 'free'); else change(() => q); setMsg('파일을 열었습니다.') } catch (e) { setMsg(e instanceof SyntaxError ? '읽을 수 없는 파일입니다. 이 프로그램에서 저장한 .json 파일을 고르세요.' : (e as Error).message) } }
  const markPass = (k: string) => setPassed(x => x.includes(k) ? x : [...x, k])

  const helpEl = help !== null && <Help topic={help} setTopic={setHelp} close={() => setHelp(null)} />
  if (!at || !work) return <div className="shell"><header className="top"><h1>데이터센터 자동제어 교육 시뮬레이터 <small>v{version}</small></h1><span className="grow" /><button onClick={() => setHelp('g:start')}>도움말 (F1)</button></header>
    <div className="row"><main className="home">
      {last && <div className="back"><button className="primary" autoFocus onClick={() => setAt(last)}>← 돌아가기</button><span>하던 과정: <b>{last.l ? `${last.l.no}. ${last.l.title}, ${PHASE[last.ph]}` : '프리모드'}</b></span></div>}
      <p className="lead">결선하고, 로직을 만들고, 동작을 확인합니다. 처음이면 과정 1의 따라 만들기부터 시작하세요.</p>
      {LESSONS.map(l => <section key={l.id} className="course"><div className="cn">{l.no}</div><div><h2>{l.title}</h2><p>{l.goal}</p></div><div className="phases">{(['follow', 'solo', 'review'] as Phase[]).map(ph => <button key={ph} onClick={() => enter(l, ph)}>{passed.includes(`${l.id}:${ph}`) && <b>✓ </b>}{PHASE[ph]}</button>)}</div></section>)}
      <section className="course free"><div className="cn">∞</div><div><h2>프리모드</h2><p>설비를 골라 원하는 로직을 자유롭게 만듭니다. 운전 중에도 고칠 수 있습니다.</p></div><div className="phases"><button onClick={() => enter(undefined, 'free')}>시작</button></div></section>
      <p className="dim">과정 4~16은 다음 개발 단계에서 추가됩니다. 이 프로그램은 스스로 파일을 남기지 않으므로, 창을 닫기 전에 필요한 작업을 저장하세요.</p>
    </main>{helpEl}</div></div>

  return <div className="shell">
    <header className="top"><button onClick={() => { setRunning(false); setHelp(null); setMsg(''); if (testing) { setTesting(false); reset() } setLast(at); setAt(null) }}>과정 목록</button><h1>{at.l ? `${at.l.no}. ${at.l.title}` : '프리모드'}</h1>
      {at.l && <nav className="seg" aria-label="학습 단계">{(['follow', 'solo', 'review'] as Phase[]).map(ph => <button key={ph} aria-pressed={at.ph === ph} onClick={() => enter(at.l, ph)}>{PHASE[ph]}</button>)}</nav>}
      <span className="grow" /><button onClick={() => undo(-1)} disabled={!work.past.length} title="Ctrl+Z">되돌리기</button><button onClick={() => undo(1)} disabled={!work.next.length} title="Ctrl+Y">다시 하기</button>
      <button onClick={save}>저장</button><button onClick={() => file.current?.click()}>열기</button><input ref={file} type="file" accept=".json" hidden onChange={e => { void open(e.target.files?.[0]); e.target.value = '' }} /><button onClick={openHelp}>도움말 (F1)</button></header>
    <div className="bar"><nav className="seg big" aria-label="작업 화면">{SCREENS.map(([k, n]) => <button key={k} aria-pressed={screen === k} onClick={() => go(k)}>{n}</button>)}</nav>
      {screen !== 'wiring' && <><button className={running ? 'warn' : 'primary'} onClick={() => { setRunning(!running); setMsg('') }}>{running ? '일시정지' : s.started ? '계속 운전' : '운전'}</button>
        <button disabled={!s.started} onClick={() => { setRunning(false); setMsg(''); reset() }}>초기화</button><button disabled={running} onClick={() => { stepOnce(); draw() }}>한 스캔</button><button disabled={running} onClick={nextEvent}>다음 동작까지</button>
        <span className="seg" role="group" aria-label="속도">{[1, 10, 60].map(v => <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}배</button>)}</span><output className={running ? 'live' : ''}>{running ? '운전 중' : s.started ? '멈춤' : '운전 전'} {clock(s.t)}</output></>}
      {screen === 'wiring' && <button className={testing ? 'warn' : ''} onClick={() => { const v = !testing; setTesting(v); reset(!v); setRunning(v); setSpeed(1) }}>{testing ? '통전 시험 끝내기' : '통전 시험 시작'}</button>}
      <span className="msg" role="status">{msg}</span></div>
    <div className="row">
      {at.l ? <Guide l={at.l} ph={at.ph} work={work} setWork={setWork} sim={s} screen={screen} go={go} change={change} replay={replay} markPass={() => markPass(key)} enter={enter} setMsg={setMsg} openHelp={setHelp} /> : <Equip p={p} change={change} />}
      <main className="main">
        {screen === 'wiring' && <Wiring p={p} change={change} locked={locked} sim={s} testing={testing} press={press} draw={draw} why={() => setHelp('g:com')} />}
        {screen === 'logic' && <div className="logic"><Palette p={p} add={add} locked={locked} /><div className="canvas"><Flow key={key} p={p} sim={s} live={s.started && s.logicOn} sel={sel} focus={focus} bad={new Set(issues.filter(i => i.level === '오류' && i.node).map(i => i.node!))} readOnly={locked} onSel={setSel} onChange={change} onDrop={add} />
          {!p.nodes.length && <div className="empty">왼쪽 목록에서 블록을 누르거나 끌어다 놓으세요.</div>}</div><Inspector p={p} sel={sel} change={change} remove={remove} locked={locked} openHelp={t => setHelp('b:' + t)} /></div>}
        {screen === 'result' && <Result p={p} sim={s} press={press} draw={draw} show={id => { setSel([id]); setFocus(`${id}#${Date.now()}`); go('logic') }} />}
        {screen !== 'result' && <Issues list={issues.filter(i => i.screen === screen)} pick={i => { setHelp('c:' + i.code); if (i.node) { setSel([i.node]); setFocus(`${i.node}#${Date.now()}`) } }} />}
      </main>{helpEl}
    </div></div>
}

type Change = (f: (p: Project) => Project, t?: string) => void
function Issues({ list, pick }: { list: Issue[]; pick: (i: Issue) => void }) {
  const bad = list.filter(i => i.level === '오류').length
  return <details className="issues" open={bad > 0}><summary>점검 결과: 오류 {bad}건, 주의 {list.filter(i => i.level === '주의').length}건, 참고 {list.filter(i => i.level === '참고').length}건</summary><ul>{list.map((i, k) => <li key={k}><button className="link" onClick={() => pick(i)}><b className={'lv ' + (i.level === '오류' ? 'e' : i.level === '주의' ? 'w' : '')}>{i.level}</b> {i.msg}</button></li>)}{!list.length && <li>발견된 문제가 없습니다.</li>}</ul></details>
}

function Wiring({ p, change, locked, sim, testing, press, draw, why }: { why: () => void; p: Project; change: Change; locked: boolean; sim: Sim; testing: boolean; press: (k: string, v: boolean) => void; draw: () => void }) {
  const sigs = signals(p)
  const setCh = (ch: string, id: string) => change(p => { const w = { ...p.wiring }; if (id) w[ch] = id; else delete w[ch]; return { ...p, wiring: w } })
  const mod = (d: 'DI' | 'DO') => {
    const comOk = d === 'DI' ? p.com.DI === 'N24' : p.com.DO === 'P24'
    return <section className="module"><header><b>{d === 'DI' ? '입력 모듈 DI 16점' : '출력 모듈 DO 16점'}</b><small>{d === 'DI' ? '현장에서 PLC로' : 'PLC에서 현장으로'}</small></header>
      <div className={`ch com ${comOk ? 'ok' : ''}`}><span className="term">COM</span><Wire kind="com" on={comOk} /><select disabled={locked} aria-label={`${d} 공통선`} value={p.com[d]} onChange={e => { const v = e.target.value as Com; change(p => ({ ...p, com: { ...p.com, [d]: v } })) }}><option value="none">연결 안 함</option><option value="P24">+24V</option><option value="N24">0V</option></select><button className="whycom" onClick={why}>왜?</button></div>
      {channels(d).map(ch => {
        const id = p.wiring[ch], g = sigs.find(s => s.id === id), c = g && contactOf(p, g), on = testing && (d === 'DI' ? !!id && !!g && g.spec.dir === 'DI' && !!sim.di[id] : !!id && !!sim.dout[id])
        return <div className={`ch ${id ? 'used' : ''}`} key={ch}><i className={on ? 'lamp on' : 'lamp'} title={on ? 'ON' : 'OFF'} /><span className="term">{chName(ch)}</span><Wire kind={!g ? '' : g.spec.dir === 'DO' ? 'load' : c!} on={on} />
          <select disabled={locked} aria-label={chName(ch)} value={id ?? ''} onChange={e => setCh(ch, e.target.value)}><option value="">비어 있음</option>{(['DI', 'DO'] as const).map(k => <optgroup key={k} label={k === 'DI' ? '입력 포인트' : '출력 포인트'}>{sigs.filter(s => s.spec.dir === k).map(s => <option key={s.id} value={s.id}>{s.name}{chOf(p, s.id) && chOf(p, s.id) !== ch ? ' (배치됨)' : ''}</option>)}</optgroup>)}</select>
          {g?.spec.dir === 'DI' ? <span className="seg ab" role="group" aria-label={`${chName(ch)} 접점`}>{(['a', 'b'] as const).map(x => <button key={x} disabled={locked} aria-pressed={c === x} onClick={() => change(p => ({ ...p, contacts: { ...p.contacts, [g.id]: x } }))}>{x}</button>)}</span>
            : testing && g ? <button onClick={() => { sim.force[g.id] = !sim.force[g.id]; draw() }}>{sim.force[g.id] ? '끄기' : '켜기'}</button> : <span />}</div>
      })}</section>
  }
  return <div className="wiring">{testing && <div className="test"><p>로직 없이 결선만 확인합니다. 아래 버튼을 눌러 입력 램프를 보고, 출력 줄의 “켜기”로 기기가 반응하는지 보세요.</p><Field p={p} sim={sim} press={press} draw={draw} /></div>}<div className="mods">{mod('DI')}{mod('DO')}</div></div>
}
function Wire({ kind, on }: { kind: string; on: boolean }) {
  return <svg className={`wire ${on ? 'on' : ''}`} viewBox="0 0 70 24" aria-hidden="true">{kind === '' ? <line x1="0" y1="12" x2="12" y2="12" strokeDasharray="3 3" /> : kind === 'load' ? <><line x1="0" y1="12" x2="24" y2="12" /><circle cx="35" cy="12" r="9" /><path d="M29 6 41 18M41 6 29 18" /><line x1="46" y1="12" x2="70" y2="12" /></>
    : kind === 'com' ? <line x1="0" y1="12" x2="70" y2="12" strokeDasharray={on ? '' : '3 3'} /> : <><line x1="0" y1="12" x2="24" y2="12" /><line x1="46" y1="12" x2="70" y2="12" /><path d={kind === 'a' ? 'M24 12 44 3' : 'M24 12 47 7M46 4V12'} /></>}</svg>
}

function Field({ p, sim, press, draw }: { p: Project; sim: Sim; press: (k: string, v: boolean) => void; draw: () => void }) {
  const state = (e: Eq): [string, boolean] => {
    const pl = sim.plant[e.id], on = sim.energized(`${e.id}.y`), o = !!sim.ops[`${e.id}.on`]
    if (e.type === 'motor' || e.type === 'pump') return sim.ops[`${e.id}.olf`] ? ['과부하', false] : pl?.fbT >= 3000 ? ['운전', true] : on ? ['기동 중', true] : ['정지', false]
    if (e.type === 'valve') return pl.pos >= 1 ? ['열림', true] : pl.pos <= 0 ? ['닫힘', false] : [`이동 중 ${Math.round(pl.pos * 100)}%`, true]
    if (e.type === 'lamp') return on ? ['켜짐', true] : ['꺼짐', false]
    if (e.type === 'buzzer') return on ? ['울림', true] : ['조용함', false]
    if (e.type === 'switch') return o ? ['켬', true] : ['끔', false]
    if (e.type === 'leak') return o ? ['누수 감지', true] : ['정상', false]
    return o ? ['누름', true] : ['평상시', false]
  }
  return <div className="field">{p.equipment.map(e => { const [t, on] = state(e); return <div key={e.id} className="dev" data-eq={e.id}><div className="dh"><b>{e.label}</b><span className={on ? 'st on' : 'st'}>{t}</span></div>
    <div className="ops">{EQ[e.type].ops.map(o => { const k = `${e.id}.${o.key}`, v = !!sim.ops[k]
      return o.kind === 'push' ? <span key={k} className="pair"><button className={`push ${v ? 'on' : ''}`} onPointerDown={ev => { ev.currentTarget.setPointerCapture(ev.pointerId); press(k, true) }} onPointerUp={() => press(k, false)} onPointerCancel={() => press(k, false)} onClick={ev => { if (ev.detail === 0) { press(k, true); press(k, false) } }}>누르기</button><button aria-pressed={v} title="다른 버튼과 함께 누를 때 사용합니다" onClick={() => { if (v) press(k, false); else press(k, true) }}>{v ? '놓기' : '누른 채 유지'}</button></span>
        : <button key={k} className={o.kind === 'fault' ? 'fault' : ''} aria-pressed={v} onClick={() => { sim.op(k, !v); draw() }}>{o.kind === 'toggle' ? (v ? '끄기' : '켜기') : v ? `${o.label} 해제` : o.label}</button> })}
      {EQ[e.type].sigs.filter(s => s.dir === 'DI').length > 0 && <details className="cuts"><summary>신호선 끊기</summary>{EQ[e.type].sigs.filter(s => s.dir === 'DI').map(s => { const k = `cut:${e.id}.${s.key}`, v = !!sim.ops[k]; return <button key={k} className="fault" aria-pressed={v} onClick={() => { sim.op(k, !v); draw() }}>{s.label || '신호'} {v ? '복구' : '끊기'}</button> })}</details>}</div></div> })}{!p.equipment.length && <p className="dim">설비가 없습니다. 왼쪽에서 추가하세요.</p>}</div>
}

function Palette({ p, add, locked }: { p: Project; add: (d: string) => void; locked: boolean }) {
  const sigs = signals(p).filter(s => chOf(p, s.id)), item = (d: string, a: string, b: string) => <button key={d} disabled={locked} draggable={!locked} onDragStart={e => e.dataTransfer.setData('text/plain', d)} onClick={() => add(d)} title={BLOCK_HELP[d.split('|')[0]].role}><b>{a}</b> {b}</button>
  return <div className="palette"><h4>입력 포인트</h4>{sigs.filter(s => s.spec.dir === 'DI').map(s => item(`DI|${s.id}`, 'DI', s.name))}<h4>출력 포인트</h4>{sigs.filter(s => s.spec.dir === 'DO').map(s => item(`DO|${s.id}`, 'DO', s.name))}{!sigs.length && <p className="dim">결선 화면에서 포인트를 먼저 배치하세요.</p>}
    {(['논리', '기억과 에지', '타이머'] as const).map(g => <div key={g}><h4>{g}</h4>{Object.values(BLOCKS).filter(b => b.group === g).map(b => item(b.type, b.type, b.title))}</div>)}</div>
}
function Inspector({ p, sel, change, remove, locked, openHelp }: { p: Project; sel: string[]; change: Change; remove: () => void; locked: boolean; openHelp: (t: string) => void }) {
  const n = p.nodes.find(n => sel.includes(n.id)), set = (x: Partial<LNode>, t = '') => change(p => ({ ...p, nodes: p.nodes.map(m => m.id === n!.id ? { ...m, ...x } : m) }), t)
  if (!n) return <div className="insp"><h4>선택한 블록</h4><p className="dim">{sel.length ? '선을 선택했습니다.' : '블록을 누르면 설정과 설명이 나옵니다.'}</p>{sel.length > 0 && !locked && <button onClick={remove}>선 지우기</button>}</div>
  const b = BLOCKS[n.type], cnt = portsOf(n).length
  return <div className="insp"><h4>{n.type} <small>{b.title}</small></h4>
    {!['DI', 'DO'].includes(n.type) && <label>이름<input disabled={locked} value={n.note ?? ''} placeholder="예: 정지 조건" onChange={e => set({ note: e.target.value }, 'note' + n.id)} /></label>}
    {b.vary && <label>입력 수<span className="num"><button aria-label="입력 줄이기" disabled={locked || cnt <= 2} onClick={() => change(p => ({ ...p, nodes: p.nodes.map(m => m.id === n.id ? { ...m, n: cnt - 1 } : m), edges: p.edges.filter(e => e.to !== n.id || +e.port < cnt) }))}>−</button><b>{cnt}개</b><button aria-label="입력 늘리기" disabled={locked || cnt >= 8} onClick={() => set({ n: cnt + 1 })}>+</button></span></label>}
    {b.time && <label>설정 시간(초)<input key={n.id} type="number" min="0.1" step="0.1" disabled={locked} defaultValue={(n.pt ?? 0) / 1000} onChange={e => { const v = e.target.valueAsNumber; set({ pt: Number.isFinite(v) && v > 0 ? Math.round(v * 10) * 100 : 0 }, 'pt' + n.id) }} /></label>}
    <p>{BLOCK_HELP[n.type].role}</p><div className="btns"><button onClick={() => openHelp(n.type)}>자세한 설명</button>{!locked && <button onClick={remove}>지우기</button>}</div></div>
}

function Result({ p, sim, press, draw, show }: { p: Project; sim: Sim; press: (k: string, v: boolean) => void; draw: () => void; show: (node: string) => void }) {
  const outs = signals(p).filter(s => s.spec.dir === 'DO'), [w, setW] = useState(''), [span, setSpan] = useState(30), sig = outs.some(o => o.id === w) ? w : outs[0]?.id
  const lanes = signals(p).filter(s => chOf(p, s.id)), t0 = Math.max(0, sim.t - span * 1000), X = (t: number) => 130 + (t - t0) / (span * 1000) * 560
  const path = (id: string, y: number) => { const tr = sim.trace[id] ?? []; let i = tr.length - 1; while (i > 0 && tr[i][0] > t0) i--; let d = ''; for (; i >= 0 && i < tr.length; i++) { const x = X(Math.max(t0, tr[i][0])), yy = y + (tr[i][1] ? 3 : 15); d += d ? `H${x} V${yy}` : `M${x} ${yy}` } return d && d + `H${X(sim.t)}` }
  const Tree = ({ r }: { r: Reason }) => <li><button className="link" disabled={!r.node} onClick={() => r.node && show(r.node)}><b className={r.v ? 'tv on' : 'tv'}>{r.v ? 'ON' : 'OFF'}</b> {r.text}</button>{r.kids.length > 0 && <ul>{r.kids.map((k, i) => <Tree key={i} r={k} />)}</ul>}</li>
  return <div className="result"><section className="ops-pane"><h3>현장 조작</h3><Field p={p} sim={sim} press={press} draw={draw} /></section>
    <section className="ev"><h3>동작 순서</h3><div className="scroll"><table><thead><tr><th>순서</th><th>시간</th><th>동작</th><th>원인</th></tr></thead><tbody>{[...sim.events].reverse().slice(0, 300).map(e => <tr key={e.n} className={e.dir === 'DO' ? 'out' : ''}><td>{e.n}</td><td>{clock(e.t)}</td><td><b className={e.v ? 'tv on' : 'tv'}>{e.dir === 'SYS' ? 'PLC' : e.dir}</b> {e.text}</td><td>{e.cause}</td></tr>)}</tbody></table>{!sim.started && <p className="empty2">위쪽의 “운전”을 누르고 현장 조작 버튼을 눌러 보세요. 최신 동작이 맨 위에 쌓입니다.</p>}</div>
      <div className="lh"><h3>시간 흐름</h3><span className="seg">{[30, 120, 600].map(x => <button key={x} aria-pressed={span === x} onClick={() => setSpan(x)}>{x < 60 ? `${x}초` : `${x / 60}분`}</button>)}</span></div>
      <div className="scroll lanes"><svg viewBox={`0 0 700 ${lanes.length * 24 + 18}`}>{lanes.map((l, i) => <g key={l.id}><text x="0" y={i * 24 + 14}>{l.name}</text><line x1="130" x2="690" y1={i * 24 + 20} y2={i * 24 + 20} className="gl" /><path d={path(l.id, i * 24)} className={l.spec.dir === 'DO' ? 'wq' : 'wi'} /></g>)}{[0, .25, .5, .75, 1].map(f => <text key={f} className="tk" x={130 + f * 560} y={lanes.length * 24 + 14} textAnchor={f === 1 ? 'end' : f ? 'middle' : 'start'}>{Math.round(t0 / 1000 + f * span)}초</text>)}</svg></div></section>
    <section className="why"><h3>왜 이 상태인가</h3>{outs.length ? <select aria-label="출력 고르기" value={sig} onChange={e => setW(e.target.value)}>{outs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select> : null}{sim.started && sig ? <ul className="tree"><Tree r={sim.explain(sig)} /></ul> : <p className="dim">운전을 시작하면 출력이 켜지거나 꺼진 이유를 거슬러 올라가 보여 줍니다.</p>}</section></div>
}

function Equip({ p, change }: { p: Project; change: Change }) {
  const add = (t: string) => change(p => { let i = 1; while (p.equipment.some(e => e.id === t + i)) i++; return { ...p, equipment: [...p.equipment, { id: t + i, type: t, label: `${EQ[t].label} ${i}` }] } })
  const del = (id: string) => change(p => { const nodes = p.nodes.filter(n => !n.sig?.startsWith(id + '.')), k = new Set(nodes.map(n => n.id)); return { ...p, equipment: p.equipment.filter(e => e.id !== id), wiring: Object.fromEntries(Object.entries(p.wiring).filter(([, s]) => !s.startsWith(id + '.'))), nodes, edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)) } })
  return <aside className="guide"><h3>설비 고르기</h3><p className="dim">누르면 하나씩 추가됩니다.</p><div className="addeq">{Object.values(EQ).map(e => <button key={e.type} title={e.desc} onClick={() => add(e.type)}>+ {e.label}</button>)}</div>
    <h4>사용 중인 설비 {p.equipment.length}개</h4>{p.equipment.map(e => <div className="eqrow" key={e.id}><input aria-label="설비 이름" value={e.label} onChange={ev => { const v = ev.target.value; change(p => ({ ...p, equipment: p.equipment.map(x => x.id === e.id ? { ...x, label: v } : x) }), 'eq' + e.id) }} /><button onClick={() => del(e.id)} aria-label={`${e.label} 삭제`}>삭제</button></div>)}
    <h4>예제로 시작</h4><p className="dim">지금 작업을 예제로 바꿉니다. 되돌리기를 누르면 돌아옵니다.</p>{LESSONS.map(l => <button key={l.id} onClick={() => change(() => l.solo.answer())}>{l.title}</button>)}<button onClick={() => change(() => emptyProject())}>모두 비우기</button></aside>
}

function Guide({ l, ph, work, setWork, sim, screen, go, change, replay, markPass, enter, setMsg, openHelp }: { openHelp: (t: string) => void; l: Lesson; ph: Phase; work: Work; setWork: (w: Partial<Work>) => void; sim: Sim; screen: Screen; go: (s: Screen) => void; change: Change; replay: (c: Case) => void; markPass: () => void; enter: (l: Lesson, ph: Phase) => void; setMsg: (s: string) => void }) {
  const steps = l.follow.steps, i = work.step, st = steps[i], live = ph === 'follow' && !!st && st.done(work.p, sim), ok = live || work.latched.includes(i)
  useEffect(() => { if (live && st.screen === 'result' && !work.latched.includes(i)) setWork({ latched: [...work.latched, i] }) })
  const grade = (cs: Case[]) => { const r = cs.map(c => runCase(work.p, c)); setWork({ results: r }); if (r.every(x => x.ok)) markPass() }
  const Res = ({ cs }: { cs: Case[] }) => work.results ? <><p className={work.results.every(r => r.ok) ? 'good' : 'poor'}>{work.results.filter(r => r.ok).length} / {cs.length}개 통과</p>{cs.map((c, k) => <div key={c.name} className="case"><b className={work.results![k].ok ? 'good' : 'poor'}>{work.results![k].ok ? '통과' : '실패'}</b> <b>{c.name}</b><p>{c.make}: {c.expect}</p>{!work.results![k].ok && <><p>{work.results![k].detail}</p><button onClick={() => replay(c)}>이 상황 재현</button></>}</div>)}</> : null
  if (ph === 'follow') return <aside className="guide">{i === 0 && <p>{l.follow.intro}</p>}
    <ol className="prog">{steps.map((x, k) => <li key={k} className={k === i ? 'cur' : k < i ? 'fin' : ''}><button className="link" disabled={k > i} onClick={() => setWork({ step: k })}>{k < i ? '✓ ' : ''}{x.title}</button></li>)}</ol>
    {st ? <div className="step"><small>{i + 1} / {steps.length}단계</small><h3>{st.title}</h3>{screen !== st.screen && <button className="primary" onClick={() => go(st.screen)}>{SCREENS.find(s => s[0] === st.screen)![1]} 화면으로 이동</button>}<ol>{st.todo.map(t => <li key={t}>{t}</li>)}</ol><h4>왜 하나요?</h4><p>{st.why}</p>{st.help && <button onClick={() => openHelp(st.help!)}>그림으로 자세히 보기</button>}
      <p className={ok ? 'good' : 'dim'} role="status">{ok ? '확인했습니다. 다음으로 넘어가세요.' : '아직 완료되지 않았습니다. 맞게 하면 자동으로 확인됩니다.'}</p><div className="btns"><button disabled={!i} onClick={() => setWork({ step: i - 1 })}>이전</button><button className="primary" disabled={!ok} onClick={() => { setWork({ step: i + 1 }); if (i + 1 < steps.length) go(steps[i + 1].screen); else markPass() }}>{i + 1 < steps.length ? '다음' : '마치기'}</button></div></div>
      : <div className="step"><h3>따라 만들기를 마쳤습니다</h3><p>이제 안내 없이 직접 만들어 보세요.</p><button className="primary" onClick={() => enter(l, 'solo')}>혼자 만들기 시작</button></div>}
    <details><summary>막혔을 때</summary><p>완성된 예제를 불러옵니다. 지금 작업은 되돌리기로 돌아올 수 있습니다.</p><button onClick={() => change(() => l.follow.answer())}>완성된 예제 보기</button></details></aside>
  const seq = <><h3>제어 시퀀스 <small>Sequence of Operations</small></h3><ol className="seq">{(ph === 'solo' ? l.solo.seq : l.review.seq).map(s => <li key={s}>{s}</li>)}</ol></>
  if (ph === 'solo') return <aside className="guide">{seq}<p className="dim">결선부터 로직까지 직접 만든 뒤 채점하세요.</p><button className="primary" onClick={() => grade(l.solo.cases)}>채점</button><Res cs={l.solo.cases} />
    {work.results?.every(r => r.ok) && <button className="primary" onClick={() => enter(l, 'review')}>검토와 커미셔닝 시작</button>}
    <h4>힌트</h4>{l.solo.hints.slice(0, work.hints).map(h => <p key={h} className="hint">{h}</p>)}{work.hints < l.solo.hints.length ? <button onClick={() => setWork({ hints: work.hints + 1 })}>힌트 보기 ({work.hints}/{l.solo.hints.length})</button> : <button onClick={() => change(() => l.solo.answer())}>모범 답안 불러오기</button>}</aside>
  const cs = l.review.cases, all = cs.every(c => work.judge[c.name]), real = () => cs.map(c => runCase(l.review.vendor(), c))
  const right = () => real().filter((r, k) => (r.ok ? 'pass' : 'fail') === work.judge[cs[k].name]).length
  const report = () => {
    const d = new Date(), r = real(), L = [`커미셔닝 검토 보고서`, `과정: ${l.no}. ${l.title}`, `작성일: ${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, '', '[시험 결과]']
    cs.forEach((c, k) => L.push(`${k + 1}. ${c.name}: ${work.judge[c.name] === 'pass' ? '합격' : '불합격'}`, `   조작: ${c.make}`, `   기대: ${c.expect}`, `   실제: ${r[k].detail}`)); L.push('', '[원인과 수정 요청]', work.memo || '(작성하지 않음)')
    void saveText(`검토보고서-${l.title}.txt`, '\uFEFF' + L.join('\r\n'), '.txt').then(v => v && setMsg('보고서를 저장했습니다.')).catch((e: Error) => setMsg(e.message))
  }
  return <aside className="guide"><p>{l.review.intro}</p>{seq}<h3>시험 항목</h3>{cs.map((c, k) => { const v = work.judge[c.name]; const r = work.submitted ? real()[k] : null, hit = r && (r.ok ? 'pass' : 'fail') === v
    return <div className="case" key={c.name}><b>{k + 1}. {c.name}</b><p>조작: {c.make}</p><p>기대: {c.expect}</p><div className="btns"><button onClick={() => replay(c)}>재현</button><span className="seg">{(['pass', 'fail'] as const).map(x => <button key={x} disabled={work.submitted} aria-pressed={v === x} onClick={() => setWork({ judge: { ...work.judge, [c.name]: x } })}>{x === 'pass' ? '합격' : '불합격'}</button>)}</span></div>{r && <p className={hit ? 'good' : 'poor'}>{hit ? '맞게 판정했습니다. ' : '다시 확인하세요. '}{r.detail}</p>}</div> })}
    <label>원인과 수정 요청<textarea rows={6} value={work.memo} placeholder="조건, 실제 결과, 기대 결과, 요청할 수정 내용을 적으세요." onChange={e => setWork({ memo: e.target.value })} /></label>
    {!work.submitted ? <><button className="primary" disabled={!all} onClick={() => { setWork({ submitted: true }); if (right() === cs.length) markPass() }}>제출</button>{!all && <p className="dim">모든 항목을 판정하면 제출할 수 있습니다.</p>}</>
      : <><p className={right() === cs.length ? 'good' : 'poor'}>{cs.length}개 중 {right()}개를 맞게 판정했습니다.</p><h3>모범 답안</h3>{l.review.defects.map(d => <div className="case" key={d.title}><b>{d.title}</b><p>원인: {d.cause}</p><p>수정 요청: {d.fix}</p></div>)}<div className="btns"><button onClick={report}>보고서 저장</button><button onClick={() => { setWork({ submitted: false, judge: {}, results: undefined, p: l.review.vendor(), past: [], next: [] }); sim.update(l.review.vendor()) }}>다시 풀기</button></div>
        <h3>직접 고쳐 보기</h3><p>이제 로직을 수정할 수 있습니다. 고친 뒤 다시 시험하세요.</p><button className="primary" onClick={() => grade(cs)}>수정한 로직 시험</button><Res cs={cs} /></>}</aside>
}
createRoot(document.getElementById('root')!).render(<App />)
