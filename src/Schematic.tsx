// 결과 화면의 간단한 계통도. 현장 기기가 실제로 움직이는 상태를 그림으로 보여 준다.
import { stateOf } from './Field'
import { num, Sim } from './engine'
import { Eq, EQ, isOut, Project } from './model'
const ROT = new Set(['motor', 'pump', 'chp', 'cwp', 'tower', 'crah', 'unit', 'cdev', 'chiller'])
const heat = (t: number) => t < 17 ? '#2f7fb5' : t < 20 ? '#4f9fc4' : t < 23 ? '#7ea9a0' : t < 27 ? '#c9953a' : '#b3472e'
function Icon({ e, sim, on }: { e: Eq; sim: Sim; on: boolean }) {
  const u = sim.plant[e.id], spin = ROT.has(e.type) && u.fbT > 0, sp = u.v || 60, style = spin ? { animationDuration: `${Math.max(.5, 60 / Math.max(sp, 15) * .8).toFixed(2)}s` } : undefined
  const fan = (x: number, y: number, r: number) => <g transform={`translate(${x} ${y})`}><circle r={r} className="ib" /><g className={spin ? 'spin' : ''} style={style}>{[0, 120, 240].map(a => <ellipse key={a} cx="0" cy={-r * .48} rx={r * .24} ry={r * .44} transform={`rotate(${a})`} className={spin ? 'bl on' : 'bl'} />)}<circle r={r * .14} className="hub" /></g></g>
  switch (e.type) {
    case 'motor': return fan(35, 32, 24)
    case 'pump': case 'chp': case 'cwp': return <><path d="M35 8H62V22H48" className="ib" />{fan(33, 34, 21)}</>
    case 'tower': return <><path d="M10 58 18 22H52L60 58Z" className="ib" />{fan(35, 16, 12)}<path d="M22 34H48M20 42H50M18 50H52" className={u.fbT ? 'wt on' : 'wt'} /></>
    case 'chiller': return <><rect x="6" y="14" width="58" height="18" rx="9" className="ib" /><rect x="6" y="36" width="58" height="18" rx="9" className="ib" />{spin && <path d="M12 23H58" className="wt on" />}<circle cx="35" cy="34" r="9" className="ib" /><g transform="translate(35 34)"><path d="M-6 0H6M0 -6V6" className={spin ? 'spin wl' : 'wl'} style={style} /></g></>
    case 'crah': case 'unit': case 'cdev': return <><rect x="10" y="4" width="50" height="58" rx="3" className="ib" />{fan(35, 24, 15)}<path d="M18 46H52M18 52H52" className={spin ? 'wt on' : 'wt'} /></>
    case 'lamp': return <>{on && <circle cx="35" cy="32" r="28" className="glow" />}<circle cx="35" cy="32" r="17" className={on ? 'lm on' : 'lm'} /></>
    case 'buzzer': return <><path d="M20 24H30L44 12V52L30 40H20Z" className={on ? 'lm on' : 'ib'} />{on && <path d="M50 22q8 10 0 20M56 16q13 16 0 32" className="wv" />}</>
    case 'switch': return <><circle cx="35" cy="32" r="20" className="ib" /><path d="M35 32V14" transform={`rotate(${on ? 45 : -45} 35 32)`} className={on ? 'kn on' : 'kn'} /></>
    case 'button': case 'stop': return <><circle cx="35" cy="32" r="20" className="ib" /><circle cx="35" cy="32" r={on ? 12 : 15} className={on ? 'lm on' : e.type === 'stop' ? 'lm st' : 'lm'} /></>
    case 'leak': return <path d="M35 8Q52 32 52 42A17 17 0 0 1 18 42Q18 32 35 8Z" className={on ? 'dr on' : 'ib'} />
    case 'tank': return <><rect x="18" y="4" width="34" height="56" rx="8" className="ib" /><rect x="20" y="14" width="30" height="44" rx="6" fill={heat(sim.field(`${e.id}.t`))} /></>
    case 'power': return <path d="M38 6 20 36H33L29 58 50 26H37Z" className={on ? 'lm on' : 'lm st'} />
    case 'creq': return <><rect x="12" y="8" width="46" height="50" rx="3" className="ib" /><circle cx="35" cy="24" r="8" className={on ? 'lm on' : 'lm'} /><path d="M20 42H50M20 49H50" className="wt" /></>
    case 'sp': case 'disp': return <><rect x="6" y="14" width="58" height="34" rx="4" className="scrn" /><text x="35" y="36" textAnchor="middle" className="dg">{num(e.type === 'sp' ? sim.hmi(`${e.id}.v`) : sim.field(`${e.id}.v`))}</text></>
  }
  if (EQ[e.type].sigs.some(s => s.key === 'lso')) return <><path d="M12 22 58 50V22L12 50Z" className={u.pos >= 1 ? 'vv on' : u.pos <= 0 ? 'vv' : 'vv mid'} /><path d="M35 36V16M26 16H44" className="kn" /></>
  const a = EQ[e.type].sigs.find(s => s.dir === 'AI'); if (a) return <><circle cx="35" cy="32" r="24" className="ib" /><path d="M35 32V14" className="kn" transform={`rotate(${-120 + 240 * Math.max(0, Math.min(1, (sim.field(`${e.id}.${a.key}`) - a.lo!) / (a.hi! - a.lo!)))} 35 32)`} /></>
  return <rect x="10" y="10" width="50" height="44" className="ib" />
}
/** 기동 중(start), 운전(run), 이상(bad), 정지(off) */
export const phaseOf = (text: string, on: boolean) => /과부하|이상|정전|전원 없음|유량 부족|누수 감지/.test(text) ? 'bad' : /기동 중|이동 중/.test(text) ? 'start' : on ? 'run' : 'off'
const MOVE = new Set([...ROT, 'lamp', 'buzzer', 'creq', 'valve', 'isov', 'hxv', 'chbv', 'byv'])
const cut = (t: string, n: number) => t.length > n ? t.slice(0, n - 1) + '…' : t
interface Pt { e: Eq; x: number; y: number }
/** 지금 켜져 있는 설비가 켜진 순서 */
export function startOrder(p: Project, sim: Sim) {
  const at = new Map<string, number>(); for (const e of sim.events) if (e.sig && (e.dir === 'DO' || e.dir === 'CO') && e.v) at.set(e.sig.split('.')[0], e.n)
  return new Map(p.equipment.filter(e => MOVE.has(e.type) && at.has(e.id) && stateOf(sim, e)[1]).sort((a, b) => at.get(a.id)! - at.get(b.id)!).map((e, i) => [e.id, i + 1]))
}
export function Schematic({ p, sim, pick }: { p: Project; sim: Sim; pick: (id: string) => void }) {
  const of = (...t: string[]) => p.equipment.filter(e => t.includes(e.type)), U = (e: Eq) => sim.plant[e.id], w = sim.world, rank = startOrder(p, sim), many = rank.size > 1
  const Node = ({ e, x, y }: Pt) => { const [t, on] = stateOf(sim, e), ph = MOVE.has(e.type) || ['power', 'leak'].includes(e.type) ? phaseOf(t, on) : '', out = EQ[e.type].sigs.some(s => isOut(s.dir)), n = rank.get(e.id)
    return <g key={e.id} className={`nd ${ph} ${out ? 'hit' : ''}`} data-eq={e.id} data-on={on} data-phase={ph} transform={`translate(${x} ${y})`} onClick={() => out && pick(e.id)}><title>{`${e.label}: ${t}`}</title><rect x="-40" y="-25" width="80" height="76" fill="transparent" />
      {ph === 'run' && MOVE.has(e.type) && <><circle r="24" className="burst" /><circle r="24" className="burst b2" /></>}{(ph === 'start' || ph === 'bad') && <rect x="-29" y="-25" width="58" height="48" rx="9" className={`ring ${ph}`} />}
      <svg x="-24" y="-23" width="48" height="45" viewBox="0 0 70 66" overflow="visible"><Icon e={e} sim={sim} on={on} /></svg>
      {many && n && <g className="rk" transform="translate(-27 -17)"><circle r="8" /><text y="4" textAnchor="middle">{n}</text></g>}
      <text y="34" textAnchor="middle" className="nl">{cut(e.label, 13)}</text><text y="48" textAnchor="middle" className="ns">{t}</text></g> }
  const Pipe = (key: string, d: string, on: boolean, temp?: number) => <g key={key} className={`pp ${on ? 'go' : ''}`} data-flow={on}><path d={d} className="pb" style={on && temp !== undefined ? { stroke: heat(temp) } : undefined} />{on && <path d={d} className="pf" />}</g>
  if (!p.equipment.length) return <div className="scroll sch"><p className="empty2">설비가 없습니다.</p></div>
  if (!of('tower', 'chiller', 'chp', 'cwp', 'hxv').length) return <Signals p={p} sim={sim} Node={Node} Pipe={Pipe} />
  // 냉열원: 왼쪽 냉각탑에서 오른쪽 서버실까지 물이 도는 길
  const H = 79, CW = 126, cool = [of('tower'), of('cwp')].filter(c => c.length), mid = [...of('chiller'), ...of('hxv'), ...of('chbv')], rooms = of('crah', 'unit', 'cdev')
  const chilled = [of('isov'), [...of('tank'), ...of('byv')], of('chp')].filter(c => c.length), hasCh = mid.length > 0 || chilled.length > 0
  const rows = Math.max(1, ...[...cool, mid, ...chilled, rooms].map(c => c.length)), top = 54, bot = top + (rows - 1) * H + 62, st = sim.started
  const up = (c: Eq[]) => c.some(e => U(e).fbT > 0), open = (e: Eq) => U(e).pos > .5
  const cf = st && (of('cwp').length ? up(of('cwp')) : up(of('tower'))), pf = st && (of('chp').length ? up(of('chp')) && (!of('isov').length || of('isov').some(open)) : up(of('chiller')))
  const pipes: React.ReactNode[] = [], nodes: Pt[] = [], ys = (n: number) => top + (n - 1) * H; let x = 34
  const live = (e: Eq, flow: boolean) => flow && (EQ[e.type].sigs.some(s => s.key === 'lso') ? open(e) : e.type === 'tank' ? !of('byv')[of('tank').indexOf(e)] || !open(of('byv')[of('tank').indexOf(e)]) : e.type === 'tower' ? U(e).fbT > 0 || !up(of('tower')) : U(e).fbT > 0)
  const column = (c: Eq[], flow: boolean, temp: number, k: string) => { const x2 = x + CW; c.forEach((e, i) => { const y = top + i * H; pipes.push(Pipe(`${k}${i}`, `M${x} ${y}H${x2}`, live(e, flow), temp)); nodes.push({ e, x: (x + x2) / 2, y }) }); const nx = ys(c.length); if (c.length > 1) pipes.push(Pipe(`${k}l`, `M${x} ${top}V${nx}`, flow, temp), Pipe(`${k}r`, `M${x2} ${nx}V${top}`, flow, temp)); x = x2 }
  const box = (t: string, s: string, bx: number, y: number) => <g transform={`translate(${bx} ${y})`} className="room"><rect x="-42" y="-24" width="84" height="48" rx="5" /><text y="-3" textAnchor="middle" className="nl">{t}</text><text y="13" textAnchor="middle" className="ns">{s}</text></g>
  const boxes: React.ReactNode[] = [], caps: React.ReactNode[] = []
  if (cool.length) {
    const x0 = x; caps.push(<text key="c1" x={x0} y="13" className="cap cw">냉각수 {num(w.cw)}℃</text>)
    cool.forEach((c, i) => column(c, cf, w.cw, `c${i}`))
    const end = x
    if (mid.length) {
      const sup = mid.filter(e => e.type !== 'chbv'), lx = end + 14, bx = end + 30, cx = end + 30 + CW / 2 // 공급은 아래 선, 환수는 위 선
      pipes.push(Pipe('cs', `M${end} ${top}H${lx}`, cf, w.cw)); pipes.push(Pipe('csv', `M${lx} ${top}V${ys(sup.length) + 7}`, cf, w.cw))
      sup.forEach((e, i) => { const y = top + i * H, on = live(e, cf); pipes.push(Pipe(`cs${i}`, `M${lx} ${y + 7}H${cx}`, on, w.cw), Pipe(`cr${i}`, `M${cx} ${y - 9}H${bx}`, on, w.cw + 5)) })
      pipes.push(Pipe('crv', `M${bx} ${ys(sup.length) - 9}V22H${x0}V${top}`, cf, w.cw + 5)); x = bx
    } else { boxes.push(<g key="bh">{box('냉동기', '냉각수 사용', x + CW / 2 - 8, top)}</g>); pipes.push(Pipe('ce', `M${end} ${top}H${end + CW / 2}`, cf, w.cw), Pipe('cb', `M${end + CW / 2} ${top}V22H${x0}V${top}`, cf, w.cw + 5)); x += CW - 20 }
  }
  if (hasCh) {
    const x0 = x, hot = w.chw + 5; let rx = x0 + 10
    if (mid.length) { const cx = x0 + CW / 2, a = x0 + CW - 14, b = x0 + CW + 4; mid.forEach((e, i) => { const y = top + i * H, on = live(e, pf); nodes.push({ e, x: cx, y }); pipes.push(Pipe(`m${i}`, `M${cx} ${y - 7}H${b}`, on, w.chw), Pipe(`n${i}`, `M${a} ${y + 9}H${cx}`, on, hot)) }); rx = a
      pipes.push(Pipe('mv', `M${b} ${ys(mid.length) - 7}V${top}`, pf, w.chw), Pipe('nv', `M${a} ${bot}V${top + 9}`, pf, hot)); x = b }
    else pipes.push(Pipe('nv', `M${rx} ${bot}V${top}H${x0 + 10}`, pf, hot))
    if (!mid.length) x = rx
    const capx = x + 8
    chilled.forEach((c, i) => column(c, pf, w.chw, `h${i}`))
    const sensors = [...of('dps').map(e => `차압 ${stateOf(sim, e)[0]}`)].join(', '), lv = of('loadv')[0]
    caps.push(<text key="c2" x={capx} y="13" className="cap hw">냉수 {num(w.chw)}℃{sensors && `, ${sensors}`}</text>)
    const r0 = x; if (rooms.length) column(rooms, pf, w.chw, 'r'); else { pipes.push(Pipe('ld', `M${x} ${top}H${x + 70}`, pf, w.chw)); boxes.push(<g key="bl">{box('서버실', lv ? `밸브 ${stateOf(sim, lv)[0]}` : '냉수 사용', x + 70, top)}</g>); x = r0 + 70 }
    pipes.push(Pipe('ret', `M${x} ${rooms.length ? ys(rooms.length) : top + 24}V${bot}H${rx}`, pf, hot)); x += 44
  }
  const strip = p.equipment.filter(e => ['power', 'lamp', 'buzzer', 'creq', 'disp', 'switch', 'temp', 'humi', 'leak'].includes(e.type))
  return <div className="sch plant"><svg className="dia" viewBox={`0 0 ${Math.max(x + 6, 560)} ${bot + 6}`} role="img" aria-label="냉열원 계통도">{pipes}{boxes}{caps}{nodes.map(n => Node(n))}</svg>
    {strip.length > 0 && <div className="strip">{strip.map(e => { const [t, on] = stateOf(sim, e); return <span key={e.id} className={`sp ${phaseOf(t, on)}`} data-eq={e.id} data-on={on}><svg viewBox="0 0 70 66" aria-hidden="true"><Icon e={e} sim={sim} on={on} /></svg><span><b>{e.label}</b><i>{t}</i></span></span> })}</div>}</div>
}
/** 기초와 서버실 과정: 입력, PLC, 출력의 신호 흐름 */
function Signals({ p, sim, Node, Pipe }: { p: Project; sim: Sim; Node: (n: Pt) => React.ReactNode; Pipe: (k: string, d: string, on: boolean, t?: number) => React.ReactNode }) {
  const isO = (e: Eq) => EQ[e.type].sigs.some(s => isOut(s.dir)), L = p.equipment.filter(e => !isO(e)), R = p.equipment.filter(isO), W = 116, H = 82
  const deep = (n: number) => n > 12 ? Math.ceil(n / 4) : Math.min(n, 3), rows = Math.max(deep(L.length), deep(R.length), 1), cl = Math.ceil(L.length / rows), cr = Math.ceil(R.length / rows), px = cl * W + 20, h = rows * H + 16
  const y = (i: number) => 38 + (i % rows) * H, pipes: React.ReactNode[] = [], nodes: Pt[] = []
  L.forEach((e, i) => { const c = Math.floor(i / rows), x = px - 20 - W * (c + .5); nodes.push({ e, x, y: y(i) }); pipes.push(Pipe('l' + i, `M${x} ${y(i)}H${c ? x + W : px}`, sim.started && (stateOf(sim, e)[1] || L.some((o, j) => j > i && j % rows === i % rows && stateOf(sim, o)[1])))) })
  R.forEach((e, i) => { const c = Math.floor(i / rows), x = px + 130 + W * (c + .5); nodes.push({ e, x, y: y(i) }); pipes.push(Pipe('r' + i, `M${c ? x - W : px + 110} ${y(i)}H${x}`, sim.started && (stateOf(sim, e)[1] || R.some((o, j) => j > i && j % rows === i % rows && stateOf(sim, o)[1])))) })
  return <div className="sch"><svg className="dia" viewBox={`0 0 ${Math.max(px + 140 + cr * W, 520)} ${h}`} role="img" aria-label="입력, PLC, 출력 계통도">{pipes}<g className={`plc ${sim.started ? 'on' : ''}`}><rect x={px} y="8" width="110" height={h - 20} rx="6" /><text x={px + 55} y={h / 2 - 2} textAnchor="middle" className="pt">PLC</text><circle cx={px + 36} cy={h / 2 + 13} r="5" /><text x={px + 47} y={h / 2 + 17} className="ps">{sim.started ? '운전' : '정지'}</text></g>{nodes.map(n => Node(n))}</svg></div>
}
