// 펑션블록의 단자와 동작. 값은 모두 숫자이며 ON은 1, OFF는 0이다.
import { LNode, VT } from './model'
export type Group = '입출력' | '변수' | '논리' | '기억과 에지' | '타이머와 카운터' | '비교와 선택' | '연산' | '아날로그' | '제어' | '설비' | '냉열원'
export interface Port { k: string; t: VT; d?: number } // d: 선이 없을 때 쓰는 값(숫자 단자)
export interface Par { k: string; label: string; d: number; min?: number; opts?: [number, string][] }
export interface BState { o: number[]; et: number; prev: boolean; run?: boolean; m: number[] }
type Ev = (i: number[], c: (k: string) => number, s: BState, dt: number, clock: number) => number | number[]
export interface BlockSpec { type: string; group: Group; title: string; in: (n: number) => Port[]; out: (n: number) => Port[]; vary?: [min: number, max: number, def: number, label: string]; par: Par[]; time?: boolean; ev?: Ev }

const P = (s: string): Port[] => s ? s.split(' ').map(x => { const [a, d] = x.split('='), num = a.startsWith('#'); return { k: num ? a.slice(1) : a.replace('?', ''), t: a.endsWith('?') ? 'X' : num ? 'N' : 'B', ...(d !== undefined ? { d: +d } : {}) } }) : []
const seq = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i + 1)).join(' ')
const L: BlockSpec[] = []
interface Opt { vary?: BlockSpec['vary']; par?: Par[]; time?: boolean }
const b = (group: Group, type: string, title: string, i: string | ((n: number) => string), o: string | ((n: number) => string), ev?: Ev, x: Opt = {}) =>
  L.push({ type, group, title, in: n => P(typeof i === 'string' ? i : i(n)), out: n => P(typeof o === 'string' ? o : o(n)), ev, par: x.par ?? [], vary: x.vary, time: x.time })
const B = (v: unknown) => v ? 1 : 0, cnt: BlockSpec['vary'] = [2, 8, 2, '입력 수'], clamp = (v: number, a: number, c: number) => Math.max(a, Math.min(c, v))
const rise = (s: BState, k: number, v: number) => { const r = v && !s.m[k]; s.m[k] = v ? 1 : 0; return !!r }

b('입출력', 'DI', '입력 포인트', '', 'Q'); b('입출력', 'DO', '출력 포인트', 'IN', '')
b('입출력', 'AI', '아날로그 입력', '', '#Q'); b('입출력', 'AO', '아날로그 출력', '#IN', '')
b('입출력', 'CI', '통신 읽기', '', 'Q?'); b('입출력', 'CO', '통신 쓰기', 'IN?', ''); b('입출력', 'HMI', '설정값', '', '#Q'); b('입출력', 'HMO', '화면 표시', '#IN', '')
b('변수', 'VW', '변수에 쓰기', 'IN?', ''); b('변수', 'VR', '변수 읽기', '', 'Q?')

const many = (n: number) => seq(n, i => `${i}`), nums = (n: number) => seq(n, i => `#${i}=0`)
b('논리', 'AND', '모두 ON이면 ON', many, 'Q', i => B(i.every(Boolean)), { vary: cnt })
b('논리', 'OR', '하나라도 ON이면 ON', many, 'Q', i => B(i.some(Boolean)), { vary: cnt })
b('논리', 'NOT', '반대로 뒤집기', 'IN', 'Q', i => B(!i[0]))
b('논리', 'XOR', '둘이 다르면 ON', '1 2', 'Q', i => B(!!i[0] !== !!i[1]))
b('논리', 'NAND', 'AND의 반대', many, 'Q', i => B(!i.every(Boolean)), { vary: cnt })
b('논리', 'NOR', 'OR의 반대', many, 'Q', i => B(!i.some(Boolean)), { vary: cnt })
b('기억과 에지', 'SR', '기억(켜기 우선)', 'S1 R', 'Q', (i, _, s) => B(i[0] || (s.o[0] && !i[1])))
b('기억과 에지', 'RS', '기억(끄기 우선)', 'S R1', 'Q', (i, _, s) => B(!i[1] && (i[0] || s.o[0])))
b('기억과 에지', 'R_TRIG', '켜지는 순간 감지', 'CLK', 'Q', (i, _, s) => B(i[0] && !s.prev))
b('기억과 에지', 'F_TRIG', '꺼지는 순간 감지', 'CLK', 'Q', (i, _, s) => B(!i[0] && s.prev))
b('타이머와 카운터', 'TON', '켜짐 지연', 'IN', 'Q', (i, c, s, dt) => { s.et = i[0] ? (s.prev ? Math.min(s.et + dt, c('PT')) : 0) : 0; return B(i[0] && s.et >= c('PT')) }, { time: true })
b('타이머와 카운터', 'TOF', '꺼짐 지연', 'IN', 'Q', (i, c, s, dt) => { if (i[0]) { s.et = 0; return 1 } if (!s.o[0]) return 0; s.et = s.prev ? 0 : Math.min(s.et + dt, c('PT')); return B(s.et < c('PT')) }, { time: true })
b('타이머와 카운터', 'TP', '정해진 시간만 ON', 'IN', 'Q', (i, c, s, dt) => {
  if (s.run) { s.et = Math.min(s.et + dt, c('PT')); if (s.et >= c('PT')) { s.run = false; if (!i[0]) s.et = 0; return 0 } return 1 }
  if (i[0] && !s.prev) { s.run = true; s.et = 0; return B(c('PT') > 0) }
  if (!i[0]) s.et = 0
  return 0
}, { time: true })
b('타이머와 카운터', 'TONR', '적산 타이머', 'IN R', 'Q', (i, c, s, dt) => { if (i[1]) s.et = 0; else if (i[0] && s.prev) s.et = Math.min(s.et + dt, c('PT')); return B(!i[1] && s.et >= c('PT')) }, { time: true })
b('타이머와 카운터', 'CTU', '증가 카운터', 'CU R #PV=5', 'Q #CV', (i, _, s) => { let v = s.o[1] ?? 0; const r = rise(s, 0, i[0]); v = i[1] ? 0 : r ? Math.min(v + 1, 32767) : v; return [B(v >= i[2]), v] })
b('타이머와 카운터', 'CTD', '감소 카운터', 'CD LD #PV=5', 'Q #CV', (i, _, s) => { let v = s.o[1] ?? 0; const r = rise(s, 0, i[0]); v = i[1] ? i[2] : r ? Math.max(v - 1, -32768) : v; return [B(v <= 0), v] })
b('타이머와 카운터', 'CTUD', '증감 카운터', 'CU CD R LD #PV=5', 'QU QD #CV', (i, _, s) => { let v = s.o[2] ?? 0; const u = rise(s, 0, i[0]), d = rise(s, 1, i[1]); v = i[2] ? 0 : i[3] ? i[4] : u && !d ? v + 1 : d && !u ? v - 1 : v; return [B(v >= i[4]), B(v <= 0), v] })
const cmp = (t: string, title: string, f: (a: number, b: number) => boolean) => b('비교와 선택', t, title, '#1=0 #2=0', 'Q', i => B(f(i[0], i[1])))
cmp('GT', '1번이 크면 ON', (a, c) => a > c); cmp('GE', '1번이 크거나 같으면 ON', (a, c) => a >= c); cmp('EQ', '같으면 ON', (a, c) => a === c)
cmp('NE', '다르면 ON', (a, c) => a !== c); cmp('LE', '1번이 작거나 같으면 ON', (a, c) => a <= c); cmp('LT', '1번이 작으면 ON', (a, c) => a < c)
b('비교와 선택', 'SEL', '둘 중 하나 고르기', 'G #IN0=0 #IN1=0', '#Q', i => i[0] ? i[2] : i[1])
b('비교와 선택', 'MUX', '번호로 고르기', n => '#K=0 ' + Array.from({ length: n }, (_, i) => `#IN${i}=0`).join(' '), '#Q', i => i[1 + clamp(Math.round(i[0]), 0, i.length - 2)], { vary: [2, 8, 3, '선택할 값의 수'] })
b('비교와 선택', 'MIN', '가장 작은 값', nums, '#Q', i => Math.min(...i), { vary: cnt }); b('비교와 선택', 'MAX', '가장 큰 값', nums, '#Q', i => Math.max(...i), { vary: cnt })
b('비교와 선택', 'LIMIT', '범위 안으로 제한', '#MN=0 #IN=0 #MX=100', '#Q', i => clamp(i[1], i[0], i[2]))
b('연산', 'ADD', '더하기', nums, '#Q', i => i.reduce((a, c) => a + c, 0), { vary: cnt }); b('연산', 'SUB', '빼기', '#1=0 #2=0', '#Q', i => i[0] - i[1])
b('연산', 'MUL', '곱하기', n => seq(n, i => `#${i}=1`), '#Q', i => i.reduce((a, c) => a * c, 1), { vary: cnt }); b('연산', 'DIV', '나누기', '#1=0 #2=1', '#Q', i => i[1] ? i[0] / i[1] : 0)
b('연산', 'MOD', '나머지', '#1=0 #2=1', '#Q', i => Math.trunc(i[1]) ? Math.trunc(i[0]) % Math.trunc(i[1]) : 0); b('연산', 'ABS', '절댓값', '#IN=0', '#Q', i => Math.abs(i[0]))
b('연산', 'SQRT', '제곱근', '#IN=0', '#Q', i => Math.sqrt(Math.max(0, i[0]))); b('연산', 'MOVE', '조건이 맞으면 값 복사', 'EN #IN=0', '#Q', (i, _, s) => i[0] ? i[1] : s.o[0] ?? 0)
b('연산', 'AVG', '평균', nums, '#Q', i => i.reduce((a, c) => a + c, 0) / i.length, { vary: cnt })
b('아날로그', 'SCALE', '스케일 변환', '#IN=0', '#Q', (i, c) => c('IMAX') === c('IMIN') ? 0 : c('OMIN') + (i[0] - c('IMIN')) * (c('OMAX') - c('OMIN')) / (c('IMAX') - c('IMIN')), { par: [{ k: 'IMIN', label: '입력 최소', d: 0 }, { k: 'IMAX', label: '입력 최대', d: 16000 }, { k: 'OMIN', label: '출력 최소', d: 0 }, { k: 'OMAX', label: '출력 최대', d: 100 }] })
b('아날로그', 'INT_REAL', '정수를 실수로', '#IN=0', '#Q', i => Math.trunc(i[0])); b('아날로그', 'REAL_INT', '실수를 정수로', '#IN=0', '#Q', i => clamp(Math.round(i[0]), -32768, 32767))
b('아날로그', 'FILTER', '흔들림 줄이기', '#IN=0', '#Q', (i, c, s, dt) => { if (!s.run) { s.run = true; return i[0] } const T = c('T') * 1000; return s.o[0] + (i[0] - s.o[0]) * (T > 0 ? dt / (T + dt) : 1) }, { par: [{ k: 'T', label: '시정수(초)', d: 10, min: 0 }] })
b('아날로그', 'RAMP', '천천히 바꾸기', '#IN=0', '#Q', (i, c, s, dt) => { const v = s.o[0] ?? 0, d = c('RATE') * dt / 1000; return v + clamp(i[0] - v, -d, d) }, { par: [{ k: 'RATE', label: '1초에 바뀌는 양', d: 1, min: 0 }] })
b('아날로그', 'HYST', '켜고 끄는 값 다르게', '#IN=0 #ON=28 #OFF=26', 'Q', (i, _, s) => { const [v, on, off] = i; return on >= off ? B(v >= on || (s.o[0] && v > off)) : B(v <= on || (s.o[0] && v < off)) })
b('아날로그', 'DEADBAND', '작은 변화 무시', '#IN=0', '#Q', (i, c, s) => { if (!s.run) { s.run = true; return i[0] } return Math.abs(i[0] - s.o[0]) >= c('W') ? i[0] : s.o[0] }, { par: [{ k: 'W', label: '무시할 폭', d: 1, min: 0 }] })
b('아날로그', 'ALM', '상하한 경보', '#IN=0 #HI=27 #LO=15', 'H L', (i, c, s, dt) => {
  const f = (k: number, over: boolean, back: boolean) => { if (over) s.m[k] = Math.min((s.m[k] ?? -dt) + dt, 1e9); else if (back || !s.o[k]) s.m[k] = -dt; return B((s.o[k] && !back) || (over && s.m[k] >= c('DLY') * 1000)) }
  return [f(0, i[0] > i[1], i[0] <= i[1] - c('DB')), f(1, i[0] < i[2], i[0] >= i[2] + c('DB'))]
}, { par: [{ k: 'DB', label: '해제 폭', d: 1, min: 0 }, { k: 'DLY', label: '지연 시간(초)', d: 30, min: 0 }] })
b('제어', 'PID', '목표에 맞춰 출력 조절', 'EN #PV=0 #SP=0', '#Q', (i, c, s, dt) => {
  const h = dt / 1000, [mn, mx] = [c('MN'), c('MX')]
  if (!i[0]) { s.run = false; return 0 }
  const e = (c('DIR') ? 1 : -1) * (i[1] - i[2]), kp = c('KP'), ti = c('TI')
  if (!s.run) { s.run = true; s.m[0] = mn; s.m[1] = i[1] } // 최소 출력에서 부드럽게 시작
  const d = (c('DIR') ? 1 : -1) * (i[1] - s.m[1]) / h; s.m[1] = i[1]
  s.m[0] = clamp(s.m[0] + (ti > 0 ? kp * e * h / ti : 0), mn, mx) // 적분이 한계를 넘지 않게 막음
  return clamp(kp * e + s.m[0] + kp * c('TD') * d, mn, mx)
}, { par: [{ k: 'DIR', label: '동작 방향', d: 1, opts: [[1, '측정값이 높으면 출력 증가(냉방)'], [0, '측정값이 낮으면 출력 증가(난방)']] }, { k: 'KP', label: '비례값 Kp', d: 5, min: 0 }, { k: 'TI', label: '적분 시간(초)', d: 60, min: 0 }, { k: 'TD', label: '미분 시간(초)', d: 0, min: 0 }, { k: 'MN', label: '최소 출력', d: 0 }, { k: 'MX', label: '최대 출력', d: 100 }] })
b('제어', 'THREE', '3위치 제어', 'EN #PV=0 #SP=0', 'UP DN', (i, c) => [B(i[0] && i[1] > i[2] + c('DB')), B(i[0] && i[1] < i[2] - c('DB'))], { par: [{ k: 'DB', label: '움직이지 않는 폭(±)', d: 1, min: 0 }] })
b('제어', 'SPRESET', '설정값 리셋', '#IN=0', '#Q', (i, c) => { const [a, z, y, w] = [c('X1'), c('X2'), c('Y1'), c('Y2')]; return a === z ? y : clamp(y + (i[0] - a) * (w - y) / (z - a), Math.min(y, w), Math.max(y, w)) }, { par: [{ k: 'X1', label: '조건값 1', d: 20 }, { k: 'X2', label: '조건값 2', d: 80 }, { k: 'Y1', label: '조건값 1일 때 설정', d: 24 }, { k: 'Y2', label: '조건값 2일 때 설정', d: 20 }] })
b('제어', 'STEP', '단계 제어', '#IN=0', n => seq(n, i => `Q${i}`), (i, c, s) => Array.from({ length: c('n') }, (_, k) => { const on = c('S') + k * c('GAP'); return B(i[0] >= on || (s.o[k] && i[0] > on - c('DB'))) }), { vary: [2, 4, 3, '단계 수'], par: [{ k: 'S', label: '1단 켜는 값', d: 26 }, { k: 'GAP', label: '단 간격', d: 1, min: 0 }, { k: 'DB', label: '끄는 폭', d: 1, min: 0 }] })
b('설비', 'MTR', '모터 기동', 'CMD FB OL RST', 'RUN FAIL', (i, c, s, dt) => {
  let f = s.o[1]; if (i[3]) { f = 0; s.et = 0 }
  s.et = i[0] && !i[1] && !f ? (s.prev ? s.et + dt : 0) : 0
  if (i[2] || (i[0] && s.et >= c('PT'))) f = 1
  return [B(i[0] && !f), f || 0]
}, { time: true })
b('설비', 'VLV', '밸브와 댐퍼', 'CMD LSO LSC RST', 'OPEN OK FAIL', (i, c, s, dt) => { let f = s.o[2]; const ok = i[0] ? i[1] && !i[2] : i[2] && !i[1]; if (i[3]) { f = 0; s.et = 0 } if (s.prev !== !!i[0]) s.et = 0; s.et = ok || f ? 0 : s.et + dt; if (s.et >= c('PT')) f = 1; return [B(i[0]), B(ok), f || 0] }, { time: true })
b('설비', 'ILK', '인터록', n => `IN ${seq(n, i => `C${i}`)} RST`, 'Q TRIP', (i, _, s) => { const ok = i.slice(1, -1).every(Boolean); const t = B((s.o[1] && !(i.at(-1) && ok)) || (i[0] && !ok)); return [B(i[0] && ok && !t), t] }, { vary: [1, 8, 2, '조건 수'] })
b('설비', 'SEQ', '순차 기동', 'IN', n => seq(n, i => `Q${i}`), (i, c, s, dt) => { const n = c('n'); let k = s.m[0] ?? 0; const go = i[0] ? n : 0; if (k !== go) { if (s.prev !== !!i[0]) s.et = c('PT'); else s.et += dt; if (s.et >= c('PT')) { k += k < go ? 1 : -1; s.et = 0 } } s.m[0] = k; return Array.from({ length: n }, (_, j) => B(j < k)) }, { vary: [2, 4, 3, '대수'], time: true })
b('설비', 'ROT', '교번 운전', n => `EN NEXT #N=1 ${seq(n, i => `F${i}`)}`, n => seq(n, i => `Q${i}`), (i, c, s, dt) => {
  const n = c('n'), r = rise(s, 0, i[1]); let lead = s.m[1] ?? 0; const need = clamp(Math.round(i[2]), 0, n)
  if (r && i[0]) { lead = (lead + 1) % n; s.et = c('PT') } else s.et = Math.max(0, s.et - dt)
  s.m[1] = lead
  const want = new Set<number>(); for (let k = 0; k < n && want.size < need; k++) { const u = (lead + k) % n; if (!i[3 + u]) want.add(u) }
  return Array.from({ length: n }, (_, u) => B(i[0] && !i[3 + u] && (want.has(u) || (s.et > 0 && s.o[u]))))
}, { vary: [2, 4, 3, '대수'], time: true })
b('설비', 'SCHED', '시간 스케줄', '', 'Q', (_, c, _s, _dt, t) => { const m = Math.floor(t / 60000), day = Math.floor(m / 1440) % 7 + 1, hm = m % 1440, f = (v: number) => Math.floor(v / 100) * 60 + v % 100, d = c('DAY'), on = f(c('ON')), off = f(c('OFF')); return B((d === 0 || d === day || (d === 8 && day <= 5)) && (on <= off ? hm >= on && hm < off : hm >= on || hm < off)) }, { par: [{ k: 'DAY', label: '요일', d: 0, opts: [[0, '매일'], [8, '평일'], [1, '월요일'], [2, '화요일'], [3, '수요일'], [4, '목요일'], [5, '금요일'], [6, '토요일'], [7, '일요일']] }, { k: 'ON', label: '켜는 시각(시분, 예: 1000)', d: 1000, min: 0 }, { k: 'OFF', label: '끄는 시각(시분)', d: 1001, min: 0 }] })
b('설비', 'HOURS', '운전 시간 적산', 'IN R', '#H', (i, _, s, dt) => i[1] ? 0 : (s.o[0] ?? 0) + (i[0] ? dt / 3600000 : 0))
b('설비', 'LEAK', '누수 감시', n => `${seq(n, i => `Z${i}`)} RST`, 'Q #ZONE', (i, c, s, dt) => { const z = i.slice(0, -1).findIndex(Boolean); s.et = z >= 0 ? s.et + dt : 0; const hit = z >= 0 && s.et >= c('PT'), keep = s.o[0] && !i.at(-1); return [B(hit || keep), hit && !s.o[0] ? z + 1 : hit || keep ? s.o[1] : 0] }, { vary: [1, 8, 2, '구역 수'], time: true })

b('냉열원', 'STAGE', '대수제어', 'EN ADD SUB HOLD #MX=3', '#N LOCK', (i, c, s, dt) => {
  // m: [증가 유지 시간, 감소 유지 시간, 남은 정지 억제 시간]
  let n = s.o[0] ?? 0; const mn = c('MN'); s.m[2] = Math.max(0, (s.m[2] ?? 0) - dt)
  if (!i[0]) { s.m = [0, 0, 0]; return [0, 0] }
  if (n < mn) { n = mn; s.m[0] = s.m[1] = 0 }
  if (!i[3]) {
    s.m[0] = i[1] && n < i[4] ? (s.m[0] ?? 0) + dt : 0; s.m[1] = i[2] && n > mn ? (s.m[1] ?? 0) + dt : 0
    if (s.m[0] >= c('TA') * 1000) { n++; s.m = [0, 0, c('LK') * 1000] } else if (s.m[1] >= c('TS') * 1000 && !s.m[2]) { n--; s.m[0] = s.m[1] = 0 }
  }
  s.et = Math.max(s.m[0], s.m[1]); return [clamp(n, 0, Math.max(mn, i[4])), B(s.m[2])]
}, { par: [{ k: 'TA', label: '증가 유지 시간(초)', d: 300, min: 0 }, { k: 'TS', label: '감소 유지 시간(초)', d: 300, min: 0 }, { k: 'LK', label: '증가 후 정지 억제(초)', d: 900, min: 0 }, { k: 'MN', label: '최소 대수', d: 1, min: 0 }] })
b('냉열원', 'PROOF', '운전 확인 감시', 'CMD FB INH RST', 'OK FAIL SFAIL', (i, c, s, dt) => {
  // m: [기동 후 확인 없는 시간, 확인된 적 있음, 정지 후 확인 남은 시간]
  let [, f, sf] = s.o; if (i[3]) { f = sf = 0; s.m[0] = s.m[1] = 0 } // 명령이 켜진 채 해제하면 기동부터 다시 센다
  if (i[2]) s.m = [0, 0, 0] // 감시를 멈췄다 다시 시작하면 기동부터 다시 본다
  else if (i[0]) { s.m[2] = 0; if (i[1]) { s.m[0] = 0; s.m[1] = 1 } else { s.m[0] = (s.m[0] ?? 0) + dt; if (s.m[0] >= (s.m[1] ? c('LOST') : c('START')) * 1000) f = 1 } }
  else { s.m[0] = 0; s.m[1] = 0; s.m[2] = i[1] ? (s.m[2] ?? 0) + dt : 0; if (s.m[2] >= c('STOP') * 1000) sf = 1 }
  return [B(i[0] && i[1] && !f), f || 0, sf || 0]
}, { par: [{ k: 'START', label: '기동 확인 제한(초)', d: 15, min: 0 }, { k: 'LOST', label: '운전 중 확인 끊김(초)', d: 3, min: 0 }, { k: 'STOP', label: '정지 확인 제한(초)', d: 10, min: 0 }] })
b('냉열원', 'STBY', '예비기 절체', n => `EN NEXT #N=1 ${seq(n, i => `F${i}`)} ${seq(n, i => `#H${i}=0`)}`, n => `${seq(n, i => `Q${i}`)} #AV`, (i, c, s, dt) => {
  // 운전 시간이 적은 장비부터 넣고 많은 장비부터 뺀다. 고장이나 정비 중인 장비는 건너뛴다.
  const n = c('n'), F = i.slice(3, 3 + n), H = i.slice(3 + n), r = rise(s, 0, i[1]), av = F.filter(x => !x).length, need = i[0] ? clamp(Math.round(i[2]), 0, av) : 0
  const cur = new Set<number>(); for (let k = 0; k < n; k++) if ((s.m[1 + k] ?? 0) && !F[k] && i[0]) cur.add(k)
  const idle = () => Array.from({ length: n }, (_, k) => k).filter(k => !F[k] && !cur.has(k)).sort((a, z) => H[a] - H[z] || a - z), busy = () => [...cur].sort((a, z) => H[z] - H[a] || z - a)
  s.m[9] = Math.max(0, (s.m[9] ?? 0) - dt)
  if (r && need && idle().length) { const out = busy()[0], x = idle()[0]; cur.delete(out); cur.add(x); s.m[8] = out + 1; s.m[9] = c('PT') }
  while (cur.size < need) cur.add(idle()[0]); while (cur.size > need) cur.delete(busy()[0])
  for (let k = 0; k < n; k++) s.m[1 + k] = B(cur.has(k))
  s.et = s.m[9]; return [...Array.from({ length: n }, (_, k) => B(cur.has(k) || (i[0] && !F[k] && s.m[9] > 0 && s.m[8] === k + 1))), av]
}, { vary: [2, 4, 3, '대수'], time: true })
b('냉열원', 'PGRP', '펌프 그룹 속도', n => `#SPD=0 ${seq(n, i => `R${i}`)}`, n => `${seq(n, i => `#S${i}`)} SYNC`, (i, c, s, dt) => {
  // 새 펌프는 최소 속도에서 시작해 올라가고, 기존 펌프는 내려와 같은 속도에서 만난다.
  const n = c('n'), d = c('RATE') * dt / 1000, mn = c('MIN'), R = i.slice(1), out: number[] = []; let any = 0
  const on = R.map((x, k) => x ? k : -1).filter(k => k >= 0), tgt = clamp(i[0], mn, c('MAX')), was = on.filter(k => s.o[k])
  const share = was.length && was.length < on.length ? clamp(was.reduce((a, k) => a + s.o[k], 0) / on.length, mn, c('MAX')) : 0
  if (share) s.m[0] = share; if (s.m[0]) any = 1
  for (let k = 0; k < n; k++) out.push(!R[k] ? 0 : !s.o[k] ? mn : any ? s.o[k] + clamp(s.m[0] - s.o[k], -d, d) : s.o[k] + clamp(tgt - s.o[k], -d * 5, d * 5))
  const v = on.map(k => out[k]), sync = !v.length || Math.max(...v) - Math.min(...v) <= 1
  if (sync || !on.length) s.m[0] = 0
  return [...out, B(sync)]
}, { vary: [2, 4, 3, '대수'], par: [{ k: 'MIN', label: '최소 속도(Hz)', d: 30, min: 0 }, { k: 'MAX', label: '최대 속도(Hz)', d: 60, min: 0 }, { k: 'RATE', label: '맞추는 빠르기(Hz/초)', d: 1, min: 0 }] })
b('냉열원', 'MODE', '냉방 모드 선택', '#T=25 ACK DONE RST', '#M FREE PART FULL REQ FAIL', (i, c, s, dt) => {
  // M: 1 프리쿨링, 2 부분 기계 냉방, 3 전체 기계 냉방
  let m = s.o[0] || 2, f = s.o[5] || 0; const t = i[0], ack = rise(s, 0, i[1]); if (i[3]) { f = 0; s.et = 0 }
  const want = t < c('T1') ? 1 : t >= c('T3') ? 3 : t < c('T2') ? 2 : m === 1 ? 2 : m // T2~T3 사이는 지금 모드를 유지
  s.m[1] = want !== m ? (s.m[1] ?? 0) + dt : 0; const req = s.m[1] > 0 && s.m[1] >= c('HOLD') * 1000 && !f
  if (req && ack) { m = want; s.et = 0; s.m[1] = 0; s.m[2] = 1 }
  if (s.m[2]) { if (i[2] && s.et >= 1000) { s.m[2] = 0; s.et = 0 } else { s.et += dt; if (s.et >= c('CONF') * 1000) { f = 1; s.m[2] = 0 } } }
  return [m, B(m === 1), B(m === 2), B(m === 3), B(req && !s.m[2] && m !== want), f]
}, { par: [{ k: 'T1', label: '프리쿨링 온도(미만)', d: 20 }, { k: 'T2', label: '부분 냉방으로 내려가는 온도(미만)', d: 26.5 }, { k: 'T3', label: '전체 냉방으로 올라가는 온도(이상)', d: 28 }, { k: 'HOLD', label: '조건 유지 시간(초)', d: 300, min: 0 }, { k: 'CONF', label: '전환 확인 제한(초)', d: 60, min: 0 }] })

export const BLOCKS: Record<string, BlockSpec> = Object.fromEntries(L.map(x => [x.type, x]))
export const LOGIC_BLOCKS = L.filter(x => x.ev)
export const PT_DEF: Record<string, number> = { MTR: 15000, VLV: 60000, SEQ: 10000, ROT: 30000, STBY: 30000, LEAK: 1000 }
export const PT_LABEL: Record<string, string> = { MTR: '운전확인 대기(초)', VLV: '동작 제한 시간(초)', SEQ: '대수 간격(초)', ROT: '교대할 때 겹치는 시간(초)', STBY: '교대할 때 겹치는 시간(초)', LEAK: '지연 시간(초)' }
type N = Pick<LNode, 'type' | 'n' | 'c' | 'pt'>
export const countOf = (n: N) => n.n ?? BLOCKS[n.type]?.vary?.[2] ?? 0
export const inPorts = (n: N) => BLOCKS[n.type]?.in(countOf(n)) ?? []
export const outPorts = (n: N) => BLOCKS[n.type]?.out(countOf(n)) ?? []
export const parOf = (n: N, k: string) => k === 'PT' ? n.pt ?? 0 : k === 'n' ? countOf(n) : n.c?.[k] ?? BLOCKS[n.type].par.find(p => p.k === k)?.d ?? 0
export const constOf = (n: N, p: Port) => n.c?.[p.k] ?? p.d ?? 0
export const newState = (n: N): BState => ({ o: outPorts(n).map(() => 0), et: 0, prev: false, m: [] })
export function evalBlock(n: N, i: number[], s: BState, dt: number, clock = 0, par = (k: string) => parOf(n, k)): number[] {
  const r = BLOCKS[n.type].ev!(i, par, s, dt, clock); s.o = Array.isArray(r) ? r : [r]; s.prev = !!i[0]; return s.o
}
