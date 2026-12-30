// 결과 화면의 간단한 계통도. 현장 기기가 실제로 움직이는 상태를 그림으로 보여 준다.
import { stateOf } from './Field'
import { num, Sim } from './engine'
import { Eq, EQ, Project } from './model'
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
const Item = ({ e, sim }: { e: Eq; sim: Sim }) => { const [t, on] = stateOf(sim, e); return <figure className={`it ${on ? 'on' : ''}`} data-on={on}><svg viewBox="0 0 70 66" aria-hidden="true"><Icon e={e} sim={sim} on={on} /></svg><figcaption><b>{e.label}</b><span>{t}</span></figcaption></figure> }
export function Schematic({ p, sim }: { p: Project; sim: Sim }) {
  const of = (...t: string[]) => p.equipment.filter(e => t.includes(e.type)), run = (...t: string[]) => of(...t).some(e => sim.plant[e.id].fbT >= 3000 || sim.plant[e.id].pos > .5), w = sim.world
  const plant = p.equipment.some(e => ['tower', 'chiller', 'chp', 'cwp', 'hxv'].includes(e.type))
  const G = (t: string, l: Eq[], flow?: boolean, temp?: number) => l.length ? <section className="grp" key={t}><h4>{t}{temp !== undefined && <small> {num(temp)}℃</small>}</h4>{flow !== undefined && <svg className={`pipe ${flow ? 'go' : ''}`} viewBox="0 0 600 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5H600" style={{ stroke: temp !== undefined ? heat(temp) : undefined }} /></svg>}<div>{l.map(e => <Item key={e.id} e={e} sim={sim} />)}</div></section> : null
  const pf = !of('chp').length || run('chp'), cf = !of('cwp').length || run('cwp')
  return <div className="scroll sch">{plant && <>{G('냉각수: 냉각탑과 냉각수펌프', of('tower', 'tcw', 'cwp'), cf && sim.started, w.cw)}{G('열교환기와 냉동기', of('hxv', 'chbv', 'isov', 'chiller'), pf && sim.started, w.chw)}{G('냉수: 버퍼탱크와 냉수펌프', of('tchw', 'tank', 'byv', 'chp', 'dps', 'loadv'), pf && sim.started, w.chw)}</>}
    {G('서버실', of('crah', 'unit', 'cdev', 'temp', 'humi', 'leak'), of('crah', 'unit', 'cdev').length ? run('crah', 'unit', 'cdev') : undefined, of('crah', 'unit', 'cdev').length ? w.tin : undefined)}{G('설비', of('motor', 'pump', 'valve'))}{G('제어반과 화면', of('power', 'switch', 'button', 'stop', 'lamp', 'buzzer', 'creq', 'sp', 'disp'))}{!p.equipment.length && <p className="empty2">설비가 없습니다.</p>}
    {plant || of('crah', 'unit', 'cdev').length ? <p className="dim">선의 색은 물이나 공기의 온도입니다. 파랑은 차갑고 빨강은 뜨겁습니다. 선이 흐르면 펌프나 팬이 돌고 있다는 뜻입니다.</p> : null}</div>
}
