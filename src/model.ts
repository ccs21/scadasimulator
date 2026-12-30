// 설비 목록과 과제(프로젝트) 자료 구조
export type Dir = 'DI' | 'DO' | 'AI' | 'AO' | 'CI' | 'CO' | 'HMI' | 'HMO'
export type Contact = 'a' | 'b'
export type Com = 'none' | 'P24' | 'N24'
export type SigT = '420' | '010' | 'rtd'
export type Fmt = 'BIT' | 'INT16' | 'UINT16' | 'UINT32'
export interface CommSpec { addr: number; fmt: Fmt; scale: number; rw: 'R' | 'W' }
export interface SigSpec { key: string; dir: Dir; label: string; contact?: Contact; safe?: boolean; num?: boolean; sigt?: SigT; lo?: number; hi?: number; unit?: string; comm?: CommSpec }
export interface OpSpec { key: string; label: string; kind: 'toggle' | 'push' | 'fault' }
export interface EqSpec { type: string; label: string; desc: string; sigs: SigSpec[]; ops: OpSpec[]; info?: string }

export const SIGT: Record<SigT, string> = { '420': '4~20 mA', '010': '0~10 V', rtd: '측온저항(Pt100)' }
export const RAW = 16000 // 아날로그 모듈의 최댓값(디지털 값)
export const COM_OK = 'ok' // 통신 상태 포인트의 키
const t420 = (key: string, label: string, lo: number, hi: number, unit: string): SigSpec => ({ key, dir: 'AI', label, num: true, sigt: '420', lo, hi, unit })
export const EQ: Record<string, EqSpec> = {
  switch: { type: 'switch', label: '선택스위치', desc: '돌려 두면 상태가 유지되는 스위치', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '켬', kind: 'toggle' }] },
  button: { type: 'button', label: '누름버튼', desc: '누르는 동안만 동작하는 버튼', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '누름', kind: 'push' }] },
  stop: { type: 'stop', label: '정지버튼', desc: '정지용 누름버튼. b접점 결선을 권장', sigs: [{ key: 'x', dir: 'DI', label: '', contact: 'b', safe: true }], ops: [{ key: 'on', label: '누름', kind: 'push' }] },
  lamp: { type: 'lamp', label: '표시등', desc: '출력이 켜지면 빛나는 램프', sigs: [{ key: 'y', dir: 'DO', label: '' }], ops: [] },
  buzzer: { type: 'buzzer', label: '경보 부저', desc: '출력이 켜지면 울리는 경보기', sigs: [{ key: 'y', dir: 'DO', label: '' }], ops: [] },
  motor: { type: 'motor', label: '팬', desc: '기동 출력, 운전확인, 과부하 신호가 있는 전동기 설비', sigs: [{ key: 'y', dir: 'DO', label: '기동' }, { key: 'fb', dir: 'DI', label: '운전확인' }, { key: 'ol', dir: 'DI', label: '과부하', contact: 'b', safe: true }], ops: [{ key: 'olf', label: '과부하 발생', kind: 'fault' }, { key: 'nofb', label: '운전확인 안 됨', kind: 'fault' }] },
  leak: { type: 'leak', label: '누수감지기', desc: '바닥에 물이 닿으면 동작하는 감지기', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '누수 발생', kind: 'fault' }] },
  valve: { type: 'valve', label: '차단밸브', desc: '20초에 걸쳐 열리고 닫히는 밸브', sigs: [{ key: 'y', dir: 'DO', label: '개방' }, { key: 'lso', dir: 'DI', label: '열림확인' }, { key: 'lsc', dir: 'DI', label: '닫힘확인' }], ops: [{ key: 'stuck', label: '밸브 고착', kind: 'fault' }] },
  temp: { type: 'temp', label: '온도센서', desc: '서버가 빨아들이는 공기의 온도를 재는 센서', info: '4~20 mA, 0~50℃', sigs: [t420('t', '', 0, 50, '℃')], ops: [] },
  humi: { type: 'humi', label: '습도센서', desc: '서버실의 상대습도를 재는 센서', info: '4~20 mA, 0~100%', sigs: [t420('h', '', 0, 100, '%')], ops: [] },
  crah: { type: 'crah', label: '항온항습기(직접 제어)', desc: 'PLC가 냉수밸브와 팬 속도까지 조절하는 항온항습기', info: '급기온도 4~20 mA, 0~50℃ / 냉수밸브 0~10 V, 0~100% / 팬 속도 4~20 mA, 0~100%(0~60 Hz)', sigs: [{ key: 'y', dir: 'DO', label: '기동' }, { key: 'fb', dir: 'DI', label: '운전확인' }, { key: 'ol', dir: 'DI', label: '과부하', contact: 'b', safe: true }, t420('ts', '급기온도', 0, 50, '℃'), { key: 'vc', dir: 'AO', label: '냉수밸브', num: true, sigt: '010', lo: 0, hi: 100, unit: '%' }, { key: 'fc', dir: 'AO', label: '팬 속도', num: true, sigt: '420', lo: 0, hi: 100, unit: '%' }], ops: [{ key: 'olf', label: '과부하 발생', kind: 'fault' }, { key: 'nofb', label: '운전확인 안 됨', kind: 'fault' }, { key: 'stuck', label: '냉수밸브 고착', kind: 'fault' }] },
  unit: { type: 'unit', label: '항온항습기(자체 제어)', desc: '온도는 스스로 맞추고 PLC는 기동과 상태만 다루는 항온항습기', sigs: [{ key: 'y', dir: 'DO', label: '기동' }, { key: 'fb', dir: 'DI', label: '운전확인' }, { key: 'al', dir: 'DI', label: '이상', contact: 'b', safe: true }], ops: [{ key: 'olf', label: '장비 이상 발생', kind: 'fault' }, { key: 'nostart', label: '기동 안 됨', kind: 'fault' }] },
  cdev: { type: 'cdev', label: '항온항습기(통신)', desc: '장비 제어반과 Modbus 통신으로 연결하는 항온항습기', info: '온도 설정은 15~30℃만 받음', sigs: [
    { key: 'run', dir: 'CI', label: '운전 상태', comm: { addr: 10001, fmt: 'BIT', scale: 1, rw: 'R' } }, { key: 'alm', dir: 'CI', label: '종합 경보', comm: { addr: 10002, fmt: 'BIT', scale: 1, rw: 'R' } },
    { key: 'ts', dir: 'CI', label: '급기온도', num: true, unit: '℃', lo: 0, hi: 50, comm: { addr: 30001, fmt: 'INT16', scale: .1, rw: 'R' } }, { key: 'fan', dir: 'CI', label: '팬 속도', num: true, unit: '%', lo: 0, hi: 100, comm: { addr: 30003, fmt: 'UINT16', scale: .01, rw: 'R' } },
    { key: 'kwh', dir: 'CI', label: '전력량', num: true, unit: 'kWh', lo: 0, hi: 100000, comm: { addr: 30010, fmt: 'UINT32', scale: .1, rw: 'R' } },
    { key: 'cmd', dir: 'CO', label: '운전 명령', comm: { addr: 1, fmt: 'BIT', scale: 1, rw: 'W' } }, { key: 'sp', dir: 'CO', label: '온도 설정', num: true, unit: '℃', lo: 0, hi: 50, comm: { addr: 40001, fmt: 'INT16', scale: .1, rw: 'W' } },
    { key: COM_OK, dir: 'CI', label: '통신 정상' }], ops: [{ key: 'olf', label: '장비 이상 발생', kind: 'fault' }, { key: 'nocom', label: '통신선 분리', kind: 'fault' }] },
  creq: { type: 'creq', label: '냉열원 제어반', desc: '서버실에서 냉방이 필요하다는 신호를 받는 제어반', sigs: [{ key: 'y', dir: 'DO', label: '냉방 요구' }], ops: [] },
  disp: { type: 'disp', label: '화면 표시', desc: '로직에서 계산한 숫자를 감시 화면에 보여 주는 칸. 채널 결선이 필요 없음', sigs: [{ key: 'v', dir: 'HMO', label: '', num: true }], ops: [] },
  sp: { type: 'sp', label: '설정값', desc: '운전원이 화면에서 바꾸는 숫자. 채널 결선이 필요 없음', sigs: [{ key: 'v', dir: 'HMI', label: '', num: true }], ops: [] },
}
EQ.pump = { ...EQ.motor, type: 'pump', label: '펌프' }
// ── 냉열원 설비 ──
const inv = (type: string, label: string, desc: string): EqSpec => ({ type, label, desc, info: '인버터 속도 4~20 mA, 0~60 Hz', sigs: [{ key: 'y', dir: 'DO', label: '기동' }, { key: 'fb', dir: 'DI', label: '운전확인' }, { key: 'ol', dir: 'DI', label: '과부하', contact: 'b', safe: true }, { key: 'hz', dir: 'AO', label: '속도', num: true, sigt: '420', lo: 0, hi: 60, unit: 'Hz' }], ops: [{ key: 'olf', label: '과부하 발생', kind: 'fault' }, { key: 'nofb', label: '운전확인 안 됨', kind: 'fault' }, { key: 'nostop', label: '정지 안 됨', kind: 'fault' }] })
const vlv = (type: string, label: string, desc: string): EqSpec => ({ ...EQ.valve, type, label, desc })
const cdev = (type: string, label: string, desc: string, extra: SigSpec[]): EqSpec => ({ type, label, desc, info: '제어반과 Ethernet 통신', sigs: [
  { key: 'run', dir: 'CI', label: '운전 상태', comm: { addr: 10001, fmt: 'BIT', scale: 1, rw: 'R' } }, { key: 'alm', dir: 'CI', label: '종합 경보', comm: { addr: 10002, fmt: 'BIT', scale: 1, rw: 'R' } }, { key: 'cmd', dir: 'CO', label: '운전 명령', comm: { addr: 1, fmt: 'BIT', scale: 1, rw: 'W' } }, ...extra, { key: COM_OK, dir: 'CI', label: '통신 정상' }],
  ops: [{ key: 'olf', label: '장비 이상 발생', kind: 'fault' }, { key: 'nostart', label: '기동 안 됨', kind: 'fault' }, { key: 'nostop', label: '정지 안 됨', kind: 'fault' }, { key: 'nocom', label: '통신선 분리', kind: 'fault' }] })
Object.assign(EQ, {
  chp: inv('chp', '냉수펌프', '냉수를 부하로 보내는 인버터 펌프. UPS 전원'), cwp: inv('cwp', '냉각수펌프', '냉각수를 냉각탑으로 돌리는 인버터 펌프'),
  chiller: cdev('chiller', '냉동기', '냉수를 만드는 장비. 물이 흐르지 않으면 스스로 정지', [{ key: 'lwt', dir: 'CI', label: '출구온도', num: true, unit: '℃', lo: 0, hi: 50, comm: { addr: 30001, fmt: 'INT16', scale: .1, rw: 'R' } }]),
  tower: cdev('tower', '냉각탑', '냉각수를 외기로 식히는 장비', [{ key: 'spd', dir: 'CO', label: '팬 속도', num: true, unit: '%', lo: 0, hi: 100, comm: { addr: 40001, fmt: 'UINT16', scale: .1, rw: 'W' } }]),
  isov: vlv('isov', '냉열원 차단밸브', '냉동기로 가는 물길을 여닫는 밸브'), hxv: vlv('hxv', '열교환기 밸브', '열면 냉각수와 냉수가 열교환기를 지나는 밸브'), chbv: vlv('chbv', '냉동기 우회밸브', '열면 냉수가 냉동기를 거치지 않는 밸브'), byv: vlv('byv', '버퍼탱크 바이패스밸브', '닫으면 냉수가 버퍼탱크를 거쳐 공급되는 밸브'),
  dps: { type: 'dps', label: '냉수 차압센서', desc: '공급관과 환수관의 압력 차이를 재는 센서', info: '4~20 mA, 0~250 kPa', sigs: [t420('p', '', 0, 250, 'kPa')], ops: [] },
  tchw: { type: 'tchw', label: '냉수 공급온도', desc: '부하로 보내는 냉수의 온도센서', info: '4~20 mA, 0~50℃', sigs: [t420('t', '', 0, 50, '℃')], ops: [] },
  tcw: { type: 'tcw', label: '냉각수 출구온도', desc: '냉각탑에서 나오는 냉각수의 온도센서', info: '4~20 mA, 0~50℃', sigs: [t420('t', '', 0, 50, '℃')], ops: [] },
  tank: { type: 'tank', label: '버퍼탱크 온도', desc: '정전에 대비해 냉수를 담아 두는 탱크의 온도센서', info: '4~20 mA, 0~50℃', sigs: [t420('t', '', 0, 50, '℃')], ops: [] },
  loadv: { type: 'loadv', label: '부하측 냉수밸브 개도', desc: '서버실 항온항습기들의 냉수밸브가 얼마나 열렸는지 알려 주는 신호', info: '4~20 mA, 0~100%', sigs: [t420('v', '', 0, 100, '%')], ops: [] },
  power: { type: 'power', label: '전원', desc: '상용전원과 비상발전기 전원의 상태 신호', sigs: [{ key: 'main', dir: 'DI', label: '상용 정상' }, { key: 'gen', dir: 'DI', label: '발전기 정상' }, { key: 'ctl', dir: 'DI', label: '제어전원 정상' }], ops: [{ key: 'out', label: '정전', kind: 'fault' }, { key: 'genon', label: '비상발전기 투입', kind: 'toggle' }, { key: 'ctlf', label: '제어전원 이상', kind: 'fault' }] },
} satisfies Record<string, EqSpec>)
export const COOLERS = ['crah', 'unit', 'cdev']
export const PLANT = ['chp', 'cwp', 'chiller', 'tower', 'hxv', 'dps', 'tchw', 'tcw', 'tank', 'loadv']
export interface Cond { key: string; label: string; unit: string; min: number; max: number; step: number; def: number; when: (has: (...t: string[]) => boolean) => boolean }
export const CONDS: Cond[] = [
  { key: 'cond.it', label: 'IT 부하', unit: 'kW', min: 0, max: 160, step: 5, def: 50, when: h => h(...COOLERS) },
  { key: 'cond.chw', label: '냉수 온도', unit: '℃', min: 7, max: 30, step: .5, def: 19, when: h => (h('crah') && !h('chiller', 'hxv')) || (h('tchw') && !h('chiller', 'hxv')) },
  { key: 'cond.tin', label: '서버실 온도', unit: '℃', min: 5, max: 45, step: .5, def: 24, when: h => h('temp') && !h(...COOLERS) },
  { key: 'cond.rh', label: '습도(24℃ 기준)', unit: '%', min: 5, max: 95, step: 1, def: 45, when: h => h('humi') },
  { key: 'cond.load', label: '냉열원 부하', unit: '%', min: 0, max: 130, step: 5, def: 80, when: h => h(...PLANT) },
  { key: 'cond.oa', label: '외기 온도', unit: '℃', min: -10, max: 35, step: 1, def: 20, when: h => h('tower', 'tcw', 'hxv') },
]

export interface Eq { id: string; type: string; label: string; def?: number; min?: number; max?: number; unit?: string }
export interface LNode { id: string; type: string; x: number; y: number; sig?: string; pt?: number; n?: number; note?: string; page?: number; c?: Record<string, number>; name?: string }
export interface LEdge { id: string; from: string; to: string; port: string; out?: string }
export type VT = 'B' | 'N' | 'X'
export interface Pin { name: string; t: VT; node: string; port: string }
export interface Macro { nodes: LNode[]; edges: LEdge[]; ins: { name: string; t: VT; to: { node: string; port: string }[] }[]; outs: Pin[] }
export interface CommRow { addr: number; fmt: Fmt; scale: number; rw: 'R' | 'W' }
export interface Project {
  equipment: Eq[]; wiring: Record<string, string>; com: { DI: Com; DO: Com }
  contacts: Record<string, Contact>; nodes: LNode[]; edges: LEdge[]
  cond?: Record<string, number>
  size?: Partial<Record<ChDir, number>>
  sigt?: Record<string, SigT>; comm?: Record<string, CommRow>; pages?: string[]; macros?: Record<string, Macro>
}
export const CHANNEL_DIRS = ['DI', 'DO', 'AI', 'AO'] as const
export type ChDir = typeof CHANNEL_DIRS[number]
export const N_CH: Record<ChDir, number> = { DI: 16, DO: 16, AI: 8, AO: 8 }
export const channels = (d: ChDir, p?: Project) => Array.from({ length: p?.size?.[d] ?? N_CH[d] }, (_, i) => `${d}${i}`)
export const chName = (ch: string) => `${ch.slice(0, 2)} ${ch.slice(2).padStart(2, '0')}`
export const emptyProject = (equipment: Eq[] = []): Project => ({ equipment, wiring: {}, com: { DI: 'none', DO: 'none' }, contacts: {}, nodes: [], edges: [] })
export const isIO = (t: string) => ['DI', 'DO', 'AI', 'AO', 'CI', 'CO', 'HMI', 'HMO'].includes(t)
export const isOut = (d: string) => d === 'DO' || d === 'AO' || d === 'CO' || d === 'HMO'
export const needsChannel = (d: string) => (CHANNEL_DIRS as readonly string[]).includes(d)

export interface Sig { id: string; eq: Eq; spec: SigSpec; name: string }
export function signals(p: Project): Sig[] {
  return p.equipment.flatMap(eq => EQ[eq.type].sigs.map(s => {
    const spec = eq.type === 'sp' || eq.type === 'disp' ? { ...s, unit: eq.unit, lo: eq.min, hi: eq.max } : s
    return { id: `${eq.id}.${spec.key}`, eq, spec, name: spec.label ? `${eq.label} ${spec.label}` : eq.label }
  }))
}
export const sigOf = (p: Project, id?: string) => signals(p).find(s => s.id === id)
export const sigName = (p: Project, id?: string) => sigOf(p, id)?.name ?? '(없는 포인트)'
export const contactOf = (p: Project, s: Sig): Contact => p.contacts[s.id] ?? 'a'
export const sigtOf = (p: Project, id: string): SigT => p.sigt?.[id] ?? '420'
export const chOf = (p: Project, sig: string) => Object.keys(p.wiring).find(c => p.wiring[c] === sig)
/** 로직에서 쓸 준비가 된 포인트인지: 채널에 배치했거나, 통신 주소를 넣었거나, 결선이 필요 없는 값 */
export const placed = (p: Project, s: Sig) => needsChannel(s.spec.dir) ? !!chOf(p, s.id) : s.spec.comm ? !!p.comm?.[s.id] : true
