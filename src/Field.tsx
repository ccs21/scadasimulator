// 현장 설비 조작과 상태
import { num, Sim, wall, WEEK } from './engine'
import { Eq, EQ, Project } from './model'
import { cond, condsOf, powerOk } from './plant'
export function stateOf(sim: Sim, e: Eq): [string, boolean] {
  const u = sim.plant[e.id], on = sim.energized(`${e.id}.y`), o = !!sim.ops[`${e.id}.on`], f = (k: string) => num(sim.field(`${e.id}.${k}`))
  switch (e.type) {
    case 'motor': case 'pump': return sim.ops[`${e.id}.olf`] ? ['과부하', false] : u.fbT >= 3000 ? ['운전', true] : u.fbT ? ['기동 중', true] : ['정지', false]
    case 'chp': case 'cwp': return sim.ops[`${e.id}.olf`] ? ['과부하', false] : u.fbT ? [`${u.fbT >= 3000 ? '운전' : '기동 중'} ${num(u.v)}Hz`, true] : ['정지', false]
    case 'crah': case 'unit': case 'cdev': return sim.ops[`${e.id}.olf`] ? ['이상', false] : u.fbT ? [`${u.fbT >= 3000 ? '운전' : '기동 중'} ${num(u.v, 0)}%`, true] : ['정지', false]
    case 'tower': return sim.ops[`${e.id}.olf`] ? ['이상', false] : !powerOk(sim) ? ['전원 없음', false] : u.fbT ? [`${u.fbT >= 3000 ? '운전' : '기동 중'} ${num(u.v, 0)}%`, true] : ['정지', false]
    case 'chiller': return sim.ops[`${e.id}.olf`] ? ['이상', false] : !powerOk(sim) ? ['전원 없음', false] : u.trip ? ['유량 부족 정지', false] : u.fbT >= 30000 ? [`운전, 부하 ${num(u.v, 0)}%`, true] : u.fbT ? ['기동 중', true] : ['정지', false]
    case 'lamp': return on ? ['켜짐', true] : ['꺼짐', false]
    case 'buzzer': return on ? ['울림', true] : ['조용함', false]
    case 'creq': return on ? ['냉방 요구 받음', true] : ['요구 없음', false]
    case 'switch': return o ? ['켬', true] : ['끔', false]
    case 'leak': return o ? ['누수 감지', true] : ['정상', false]
    case 'power': return !sim.ops[`${e.id}.out`] ? ['상용전원', true] : sim.ops[`${e.id}.genon`] ? ['비상발전기', true] : ['정전', false]
    case 'sp': return [`${num(sim.hmi(`${e.id}.v`), 2)}${e.unit ?? ''}`, true]
    case 'disp': return [`${num(sim.field(`${e.id}.v`))}${e.unit ?? ''}`, true]
  }
  if (EQ[e.type].sigs.some(s => s.key === 'lso')) return u.pos >= 1 ? ['열림', true] : u.pos <= 0 ? ['닫힘', false] : [`이동 중 ${Math.round(u.pos * 100)}%`, true]
  const a = EQ[e.type].sigs.find(s => s.dir === 'AI'); if (a) return [`${f(a.key)}${a.unit}`, true]
  return o ? ['누름', true] : ['평상시', false]
}
export function Field({ p, sim, press, draw }: { p: Project; sim: Sim; press: (k: string, v: boolean) => void; draw: () => void }) {
  return <div className="field">{p.equipment.filter(e => e.type !== 'sp').map(e => { const [t, on] = stateOf(sim, e), T = EQ[e.type], wires = T.sigs.filter(s => ['DI', 'AI', 'AO'].includes(s.dir)), scr = T.sigs.filter(s => s.num && s.dir !== 'HMO' && s.dir !== 'HMI'); return <div key={e.id} className="dev" data-eq={e.id}><div className="dh"><b>{e.label}</b><span className={on ? 'st on' : 'st'}>{t}</span></div>
    {scr.length > 1 || ['cdev', 'chiller', 'tower'].includes(e.type) ? <p className="scr">{T.sigs.some(s => s.comm) ? '장비 화면: ' : ''}{scr.map(s => `${s.label} ${num(sim.field(`${e.id}.${s.key}`))}${s.unit}`).join(', ')}</p> : null}
    <div className="ops">{T.ops.map(o => { const k = `${e.id}.${o.key}`, v = !!sim.ops[k]
      return o.kind === 'push' ? <span key={k} className="pair"><button className={`push ${v ? 'on' : ''}`} onPointerDown={ev => { ev.currentTarget.setPointerCapture(ev.pointerId); press(k, true) }} onPointerUp={() => press(k, false)} onPointerCancel={() => press(k, false)} onClick={ev => { if (ev.detail === 0) { press(k, true); press(k, false) } }}>누르기</button><button aria-pressed={v} title="다른 버튼과 함께 누를 때 사용합니다" onClick={() => { if (v) press(k, false); else press(k, true) }}>{v ? '놓기' : '누른 채 유지'}</button></span>
        : <button key={k} className={o.kind === 'fault' ? 'fault' : ''} aria-pressed={v} onClick={() => { sim.op(k, !v); draw() }}>{o.key === 'on' && o.kind === 'toggle' ? (v ? '끄기' : '켜기') : v ? `${o.label} 해제` : o.label}</button> })}
      {wires.length > 0 && <details className="cuts"><summary>신호선 끊기</summary>{wires.map(s => { const k = `cut:${e.id}.${s.key}`, v = !!sim.ops[k]; return <button key={k} className="fault" aria-pressed={v} onClick={() => { sim.op(k, !v); draw() }}>{s.label || '신호'} {v ? '복구' : '끊기'}</button> })}</details>}</div></div> })}{!p.equipment.length && <p className="dim">설비가 없습니다. 왼쪽에서 추가하세요.</p>}</div>
}
/** 조건, 설정값, 시각을 운전 중에 바꾼다 */
export function Knobs({ p, sim, draw }: { p: Project; sim: Sim; draw: () => void }) {
  const cs = condsOf(p), sps = p.equipment.filter(e => e.type === 'sp'), m = Math.floor(sim.now / 60000) % 10080, set = (k: string, v: number) => { if (Number.isFinite(v)) { sim.op(k, v); draw() } }
  const Row = ({ k, label, unit, v, def, min, max, step }: { k: string; label: string; unit: string; v: number; def: number; min: number; max: number; step: number }) => <div className="knob" key={k}><label>{label}<span><input type="number" aria-label={label} value={+v.toFixed(2)} min={min} max={max} step={step} onChange={e => set(k, e.target.valueAsNumber)} /> {unit}</span></label><input type="range" aria-label={`${label} 조절`} value={v} min={min} max={max} step={step} onChange={e => set(k, +e.target.value)} />{v !== def && <button onClick={() => set(k, def)}>추천값 {num(def, 2)}(으)로</button>}</div>
  const clk = p.nodes.some(n => n.type === 'SCHED') || Object.values(p.macros ?? {}).some(x => x.nodes.some(n => n.type === 'SCHED')), hm = m % 1440, day = Math.floor(m / 1440)
  return <>{sps.length > 0 && <><h3>설정값</h3>{sps.map(e => Row({ k: `${e.id}.v`, label: e.label, unit: e.unit ?? '', v: sim.hmi(`${e.id}.v`), def: e.def ?? 0, min: e.min ?? 0, max: e.max ?? 100, step: ((e.max ?? 100) - (e.min ?? 0)) > 60 ? 1 : .5 }))}</>}
    {cs.length > 0 && <><h3>조건 바꾸기</h3>{cs.map(c => Row({ k: c.key, label: c.label, unit: c.unit, v: cond(sim, c.key), def: p.cond?.[c.key] ?? c.def, min: c.min, max: c.max, step: c.step }))}</>}
    {clk && <><h3>시각 맞추기</h3><p>지금 {wall(sim.now)}</p><div className="btns"><select aria-label="요일" value={day} onChange={e => { sim.op('clock', +e.target.value * 1440 + hm); draw() }}>{[...WEEK].map((w, i) => <option key={w} value={i}>{w}요일</option>)}</select><input type="time" aria-label="시각" value={`${String(Math.floor(hm / 60)).padStart(2, '0')}:${String(hm % 60).padStart(2, '0')}`} onChange={e => { const [a, b] = e.target.value.split(':').map(Number); if (Number.isFinite(a) && Number.isFinite(b)) { sim.op('clock', day * 1440 + a * 60 + b); draw() } }} /></div></>}</>
}
