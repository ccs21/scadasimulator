// 설비 목록과 과제(프로젝트) 자료 구조
export type Dir = 'DI' | 'DO'
export type Contact = 'a' | 'b'
export type Com = 'none' | 'P24' | 'N24'
export interface SigSpec { key: string; dir: Dir; label: string; contact?: Contact; safe?: boolean }
export interface OpSpec { key: string; label: string; kind: 'toggle' | 'push' | 'fault' }
export interface EqSpec { type: string; label: string; desc: string; sigs: SigSpec[]; ops: OpSpec[] }

export const EQ: Record<string, EqSpec> = {
  switch: { type: 'switch', label: '선택스위치', desc: '돌려 두면 상태가 유지되는 스위치', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '켬', kind: 'toggle' }] },
  button: { type: 'button', label: '누름버튼', desc: '누르는 동안만 동작하는 버튼', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '누름', kind: 'push' }] },
  stop: { type: 'stop', label: '정지버튼', desc: '정지용 누름버튼. b접점 결선을 권장', sigs: [{ key: 'x', dir: 'DI', label: '', contact: 'b', safe: true }], ops: [{ key: 'on', label: '누름', kind: 'push' }] },
  lamp: { type: 'lamp', label: '표시등', desc: '출력이 켜지면 빛나는 램프', sigs: [{ key: 'y', dir: 'DO', label: '' }], ops: [] },
  buzzer: { type: 'buzzer', label: '경보 부저', desc: '출력이 켜지면 울리는 경보기', sigs: [{ key: 'y', dir: 'DO', label: '' }], ops: [] },
  motor: { type: 'motor', label: '팬', desc: '기동 출력, 운전확인, 과부하 신호가 있는 전동기 설비', sigs: [{ key: 'y', dir: 'DO', label: '기동' }, { key: 'fb', dir: 'DI', label: '운전확인' }, { key: 'ol', dir: 'DI', label: '과부하', contact: 'b', safe: true }], ops: [{ key: 'olf', label: '과부하 발생', kind: 'fault' }, { key: 'nofb', label: '운전확인 안 됨', kind: 'fault' }] },
  leak: { type: 'leak', label: '누수감지기', desc: '바닥에 물이 닿으면 동작하는 감지기', sigs: [{ key: 'x', dir: 'DI', label: '' }], ops: [{ key: 'on', label: '누수 발생', kind: 'fault' }] },
  valve: { type: 'valve', label: '차단밸브', desc: '20초에 걸쳐 열리고 닫히는 밸브', sigs: [{ key: 'y', dir: 'DO', label: '개방' }, { key: 'lso', dir: 'DI', label: '열림확인' }, { key: 'lsc', dir: 'DI', label: '닫힘확인' }], ops: [{ key: 'stuck', label: '밸브 고착', kind: 'fault' }] },
}
EQ.pump = { ...EQ.motor, type: 'pump', label: '펌프' }

export interface Eq { id: string; type: string; label: string }
export interface LNode { id: string; type: string; x: number; y: number; sig?: string; pt?: number; n?: number; note?: string }
export interface LEdge { id: string; from: string; to: string; port: string }
export interface Project {
  equipment: Eq[]; wiring: Record<string, string>; com: { DI: Com; DO: Com }
  contacts: Record<string, Contact>; nodes: LNode[]; edges: LEdge[]
}
export const N_CH = 16
export const channels = (d: Dir) => Array.from({ length: N_CH }, (_, i) => `${d}${i}`)
export const chName = (ch: string) => `${ch.slice(0, 2)} ${ch.slice(2).padStart(2, '0')}`
export const emptyProject = (equipment: Eq[] = []): Project => ({ equipment, wiring: {}, com: { DI: 'none', DO: 'none' }, contacts: {}, nodes: [], edges: [] })

export interface Sig { id: string; eq: Eq; spec: SigSpec; name: string }
export function signals(p: Project): Sig[] {
  return p.equipment.flatMap(eq => EQ[eq.type].sigs.map(spec => ({ id: `${eq.id}.${spec.key}`, eq, spec, name: spec.label ? `${eq.label} ${spec.label}` : eq.label })))
}
export const sigOf = (p: Project, id?: string) => signals(p).find(s => s.id === id)
export const sigName = (p: Project, id?: string) => sigOf(p, id)?.name ?? '(없는 포인트)'
export const contactOf = (p: Project, s: Sig): Contact => p.contacts[s.id] ?? 'a'
export const chOf = (p: Project, sig: string) => Object.keys(p.wiring).find(c => p.wiring[c] === sig)
