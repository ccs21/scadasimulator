// 가상 설비. 서버실의 열, 냉열원의 물 온도와 압력을 단순한 식으로 계산한다.
import type { Sim } from './engine'
import { CONDS, COOLERS, EQ, Fmt, PLANT, Project, RAW, Sig } from './model'
export interface Unit { fbT: number; pos: number; v: number; ts: number; trip?: boolean; flowT?: number; cmd: Record<string, number>; last: Record<string, number> }
export interface World { tin: number; chw: number; cw: number; dp: number; lv: number; off: number; [k: string]: number }
export const newUnit = (): Unit => ({ fbT: 0, pos: 0, v: 0, ts: 24, cmd: {}, last: {} })
export const newWorld = (p: Project): World => ({ tin: 24, chw: has(p, 'chiller', 'hxv') ? 20 : 19, cw: 25, dp: 0, lv: 80, off: 0 })
const clamp = (v: number, a: number, c: number) => Math.max(a, Math.min(c, v))
export const has = (p: Project, ...t: string[]) => p.equipment.some(e => t.includes(e.type))
export const condsOf = (p: Project) => CONDS.filter(c => c.when((...t) => has(p, ...t)))
export const cond = (s: Sim, k: string) => { const v = s.ops[k]; return typeof v === 'number' ? v : s.p.cond?.[k] ?? CONDS.find(c => c.key === k)!.def }
export const powerOk = (s: Sim) => { const e = s.p.equipment.find(e => e.type === 'power'); return !e || !s.ops[`${e.id}.out`] || !!s.ops[`${e.id}.genon`] }

export function stepPlant(s: Sim, dt: number) {
  const h = dt / 1000, w = s.world, p = s.p, of = (...t: string[]) => p.equipment.filter(e => t.includes(e.type)), pw = powerOk(s)
  const op = (id: string, k: string) => !!s.ops[`${id}.${k}`]
  for (const e of p.equipment) {
    const u = s.plant[e.id], on = s.energized(`${e.id}.y`)
    if (['motor', 'pump', 'crah', 'chp', 'cwp', 'unit'].includes(e.type)) {
      const go = (on || (op(e.id, 'nostop') && u.fbT > 0)) && !op(e.id, 'olf') && !op(e.id, 'nostart') && (e.type !== 'cwp' || pw)
      u.fbT = go ? Math.min(u.fbT + dt, 3000) : 0
      if (e.type === 'chp' || e.type === 'cwp') u.v = u.fbT ? (s.placed(`${e.id}.hz`) ? clamp(s.ao(`${e.id}.hz`), 0, 60) : 45) : 0 // 속도 선이 없으면 인버터 자체 설정 45 Hz
    }
    if (EQ[e.type].sigs.some(x => x.key === 'lso') && !op(e.id, 'stuck')) u.pos = clamp(u.pos + (on ? 1 : -1) * h / 20, 0, 1)
    if (['cdev', 'chiller', 'tower'].includes(e.type)) {
      const go = (!!u.cmd.cmd || (op(e.id, 'nostop') && u.fbT > 0)) && !op(e.id, 'olf') && !op(e.id, 'nostart') && !u.trip && (e.type === 'cdev' || pw)
      u.fbT = go ? Math.min(u.fbT + dt, 60000) : 0; if (!u.cmd.cmd) u.trip = false
      if (e.type === 'tower') u.v = u.fbT >= 3000 ? clamp(u.cmd.spd ?? 60, 0, 100) : 0
    }
  }
  // 서버실
  if (has(p, ...COOLERS)) {
    let q = 0; const chw = has(p, 'chiller', 'hxv') ? w.chw : cond(s, 'cond.chw')
    for (const e of of(...COOLERS)) {
      const u = s.plant[e.id]
      if (e.type === 'crah') {
        if (!op(e.id, 'stuck')) u.pos += clamp(s.ao(`${e.id}.vc`) / 100 - u.pos, -h / 30, h / 30)
        const fan = u.fbT >= 3000 ? clamp(s.ao(`${e.id}.fc`), 0, 100) / 100 : 0, ret = w.tin + 11; u.v = fan * 100
        const goal = fan > 0 ? ret - Math.sqrt(u.pos) * (ret - chw - 1) : w.tin; u.ts += (goal - u.ts) * h / 15; q += 5 * fan * Math.max(0, ret - u.ts)
      } else {
        const run = u.fbT >= 3000 ? 1 : 0, sp = e.type === 'cdev' ? u.cmd.sp || 23 : 23, f = run * clamp((w.tin - sp + 1) / 2, 0, 1); q += 45 * f; u.v = run ? 30 + 70 * f : 0; u.ts += ((run ? sp - 2 : w.tin) - u.ts) * h / 15; u.last.kwhAcc = (u.last.kwhAcc ?? 1234.5) + u.v / 100 * 7.5 * h / 3600
      }
    }
    w.tin = clamp(w.tin + (cond(s, 'cond.it') - q) / 1000 * h, 10, 60)
  } else w.tin = cond(s, 'cond.tin')
  // 냉열원
  if (!has(p, ...PLANT)) return
  const load = cond(s, 'cond.load'), oa = cond(s, 'cond.oa'), chs = of('chiller'), iso = of('isov'), hx = of('hxv')
  const open = !iso.length || iso.some(e => s.plant[e.id].pos > .5), flow = !has(p, 'chp') ? 1 : open ? of('chp').reduce((a, e) => a + (s.plant[e.id].fbT >= 3000 ? s.plant[e.id].v / 60 : 0), 0) : 0
  const cwf = !has(p, 'cwp') || of('cwp').some(e => s.plant[e.id].fbT >= 3000), taken = flow > 0 ? load : 0
  w.lv += (clamp(load * (1 + (w.chw - 19.5) * .08), 0, 100) - w.lv) * h / 10
  w.dp += (clamp(100 * (flow / (1.66 * Math.max(w.lv, 15) / 100)) ** 2, 0, 250) * (has(p, 'chp') ? 1 : 0) - w.dp) * h / 2
  let made = 0; const tanks = of('tank'), by = of('byv'), shut = tanks.map((_, i) => !by.length || s.plant[(by[i] ?? by[0]).id].pos < .5)
  // 탱크가 둘 이상이고 하나만 닫혀 있으면, 냉동기 한 대는 부하를 떠나 그 탱크를 식힌다
  const solo = by.length > 1 && shut.filter(Boolean).length === 1 && chs.filter(e => s.plant[e.id].fbT >= 30000).length > 1 ? shut.indexOf(true) : -1; let busy = solo >= 0
  for (const e of chs) {
    const u = s.plant[e.id]
    if (u.fbT > 0) { u.flowT = flow > 0 && cwf ? 0 : (u.flowT ?? 0) + dt; if (u.flowT >= 10000) u.trip = true } else u.flowT = 0
    const tank = u.fbT >= 30000 && busy, q = u.fbT >= 30000 ? 60 * (tank ? clamp((s.plant[tanks[solo].id].ts - 16.5) / 2, 0, 1) : clamp((w.chw - 17.5) / 2.5, 0, 1)) : 0; if (tank) { busy = false; s.plant[tanks[solo].id].ts -= q / 2000 * h } else made += q; u.v = q / .6; u.ts += (w.chw - q / 20 - u.ts) * h / 10
  }
  const hxOn = hx.some(e => s.plant[e.id].pos > .5), free = hxOn && flow > 0 && cwf ? Math.max(0, 25 * (w.chw - w.cw)) * clamp((w.chw - 17) / 1.5, 0, 1) : 0
  if (chs.length || hx.length) {
    const m = 2500 // 배관 속 물의 양
    tanks.forEach((e, i) => { const u = s.plant[e.id]; if (!u.last.init) { u.ts = w.chw; u.last.init = 1 } if (shut[i] && i !== solo && flow > 0) { const x = clamp(200 * (w.chw - u.ts), -400, 400); u.ts += x * h / 3000; w.chw -= x * h / m } })
    w.chw = clamp(w.chw + (taken - made - free) / m * h, 5, 45)
  } else w.chw = cond(s, 'cond.chw')
  if (has(p, 'tower')) {
    const heat = chs.length ? made * 1.2 + free : load * 1.2, t = of('tower').reduce((a, e) => a + .25 + .75 * s.plant[e.id].v / 100, 0)
    w.cw = clamp(w.cw + (heat - (cwf ? 12 * t * (w.cw - oa) : 0)) / 2000 * h, -5, 60)
  } else w.cw = oa + 5
}
/** 현장 기기가 가진 실제 숫자 값 */
export function physical(s: Sim, x: Sig): number {
  const w = s.world, u = s.plant[x.eq.id]
  switch (`${x.eq.type}.${x.spec.key}`) {
    case 'temp.t': return w.tin; case 'humi.h': return clamp(cond(s, 'cond.rh') * Math.exp(-.06 * (w.tin - 24)), 0, 100)
    case 'crah.ts': case 'cdev.ts': case 'chiller.lwt': case 'tank.t': return u.ts
    case 'cdev.fan': return u.v; case 'cdev.kwh': return u.last.kwhAcc ?? 1234.5
    case 'dps.p': return w.dp; case 'tchw.t': return w.chw; case 'tcw.t': return w.cw; case 'loadv.v': return w.lv
  }
  return 0
}
/** 레지스터에 담긴 정수로 바꾸고, 정해진 형식으로 다시 읽는다. */
export const encode = (v: number, scale: number) => Math.round(v / scale)
export const decode = (raw: number, dev: Fmt, plc: Fmt) => plc === 'BIT' ? (raw ? 1 : 0) : dev === 'BIT' ? raw : plc === 'UINT32' ? (dev === 'UINT32' ? raw >>> 0 : (raw & 0xffff) * 65536) : dev === 'UINT32' ? (r => plc === 'INT16' && r > 32767 ? r - 65536 : r)(Math.floor(raw / 65536) & 0xffff) : (r => plc === 'INT16' && r > 32767 ? r - 65536 : r)(raw & 0xffff)
export const toRaw = (v: number, lo: number, hi: number) => clamp(Math.round((v - lo) / (hi - lo) * RAW), 0, RAW)
