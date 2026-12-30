// 과정 1~3. 각 과정은 따라 만들기, 혼자 만들기, 검토와 커미셔닝의 세 단계로 되어 있다.
import { Case, Sim } from './engine'
import { chOf, Contact, contactOf, emptyProject, Eq, LEdge, LNode, Project } from './model'

export type Screen = 'wiring' | 'logic' | 'result'
export interface Step { title: string; screen: Screen; todo: string[]; why: string; help?: string; done: (p: Project, s: Sim) => boolean }
export interface Defect { title: string; cause: string; fix: string }
export interface Lesson {
  id: string; no: number; title: string; goal: string; eq: Eq[]
  follow: { intro: string; steps: Step[]; answer: () => Project; cases: Case[] }
  solo: { eq: Eq[]; seq: string[]; hints: string[]; cases: Case[]; answer: () => Project }
  review: { seq: string[]; intro: string; vendor: () => Project; cases: Case[]; defects: Defect[] }
}

/** 예제 로직을 짧게 적기 위한 도우미. 'A=TYPE:인자 <- 입력1, 입력2' 순서로 배치한다. */
type Row = [id: string, type: string, x: number, y: number, from: string[], extra?: Partial<LNode>]
const PORT: Record<string, string[]> = { SR: ['S1', 'R'], RS: ['S', 'R1'], R_TRIG: ['CLK'], F_TRIG: ['CLK'] }
function build(eq: Eq[], wires: string[][], contacts: Record<string, Contact>, rows: Row[]): Project {
  const p = emptyProject(eq); p.com = { DI: 'N24', DO: 'P24' }; p.contacts = { ...contacts }
  wires[0].forEach((s, i) => { p.wiring[`DI${i}`] = s }); wires[1].forEach((s, i) => { p.wiring[`DO${i}`] = s })
  for (const [id, type, x, y, from, extra] of rows) {
    const vary = ['AND', 'OR', 'NAND', 'NOR', 'XOR'].includes(type)
    p.nodes.push({ id, type, x: x * 210, y: y * 104, ...(vary ? { n: Math.max(2, from.length) } : {}), ...extra })
    from.forEach((f, i) => { const port = PORT[type]?.[i] ?? (vary ? String(i + 1) : 'IN'); p.edges.push({ id: `${f}-${id}-${port}`, from: f, to: id, port } as LEdge) })
  }
  return p
}
const eq = (id: string, type: string, label: string): Eq => ({ id, type, label })

// ── 확인용 도우미 ─────────────────────────────────────────────
const wired = (p: Project, s: string) => !!chOf(p, s)?.startsWith(s.endsWith('.y') ? 'DO' : 'DI')
const isB = (p: Project, s: string) => p.contacts[s] === 'b'
type M = string | ((n: LNode) => boolean)
const match = (p: Project, m: M) => p.nodes.filter(n => typeof m === 'function' ? m(n) : m.includes('.') ? n.sig === m : n.type === m)
const link = (p: Project, a: M, b: M, port?: string) => p.edges.some(e => match(p, a).some(n => n.id === e.from) && match(p, b).some(n => n.id === e.to) && (!port || e.port === port))
/** a에서 b까지 신호가 이어지는지(중간에 다른 블록이 있어도 됨) */
const path = (p: Project, a: M, b: M, port?: string): boolean => {
  const seen = new Set<string>(), q = match(p, a).map(n => n.id), goal = new Set(match(p, b).map(n => n.id))
  while (q.length) { const c = q.shift()!; for (const e of p.edges) if (e.from === c) { if (goal.has(e.to) && (!port || e.port === port)) return true; if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to) } } }
  return false
}
const did = (s: Sim, sig: string, v: boolean) => s.events.some(e => e.sig === sig && e.v === v)

// ── 과정 1 ───────────────────────────────────────────────────
const SS1 = eq('SS1', 'switch', '점검 스위치'), SS2 = eq('SS2', 'switch', '원격 스위치'), PL1 = eq('PL1', 'lamp', '제어반 표시등')
const l1: Lesson = {
  id: 'L1', no: 1, title: '표시등 켜기', goal: '스위치 신호가 PLC를 거쳐 표시등까지 가는 길을 이해합니다.', eq: [SS1, PL1],
  follow: {
    intro: '스위치를 켜면 제어반 표시등이 켜지는 가장 작은 제어를 만듭니다. 결선, 로직, 결과의 세 화면을 한 번씩 거칩니다.',
    steps: [
      { title: '스위치를 입력 채널에 연결', screen: 'wiring', todo: ['왼쪽 입력 모듈(DI)의 DI 00 줄을 찾습니다.', '포인트 목록에서 “점검 스위치”를 고릅니다.'], why: 'DI는 Digital Input, 곧 켜짐과 꺼짐을 읽는 입력입니다. PLC는 스위치를 직접 보는 것이 아니라 채널에 전기가 들어오는지를 봅니다.', done: p => wired(p, 'SS1.x') },
      { title: '표시등을 출력 채널에 연결', screen: 'wiring', todo: ['오른쪽 출력 모듈(DO)의 DO 00 줄에서 “제어반 표시등”을 고릅니다.'], why: 'DO는 Digital Output, 곧 PLC가 현장 기기를 켜고 끄는 출력입니다.', done: p => wired(p, 'PL1.y') },
      { title: '공통선(COM) 연결', screen: 'wiring', todo: ['입력 모듈의 COM을 “0V”로 고릅니다.', '출력 모듈의 COM을 “+24V”로 고릅니다.'], why: '전기는 24V에서 나와 0V로 돌아갈 때만 흐릅니다. 입력은 스위치가 +24V를 채널로 보내 주므로 모듈의 COM이 돌아갈 길인 0V가 됩니다. 출력은 반대로 모듈이 기기에 전기를 보내 주므로 COM으로 +24V를 받아 둡니다. 기기의 반대쪽 선은 0V에 연결되어 있습니다.', help: 'g:com', done: p => p.com.DI === 'N24' && p.com.DO === 'P24' },
      { title: '입력과 출력 블록 놓기', screen: 'logic', todo: ['왼쪽 목록의 입력 포인트에서 “점검 스위치”를 눌러 놓습니다.', '출력 포인트에서 “제어반 표시등”을 눌러 놓습니다.'], why: '결선한 포인트가 로직 화면에 자동으로 나타납니다. 현장 단자와 로직이 같은 이름을 쓰므로 나중에 찾기 쉽습니다.', done: p => match(p, 'SS1.x').length > 0 && match(p, 'PL1.y').length > 0 },
      { title: '두 블록을 선으로 연결', screen: 'logic', todo: ['입력 블록 오른쪽의 동그란 단자를 누른 채 끌어서 출력 블록의 왼쪽 단자에 놓습니다.'], why: '선은 신호가 흐르는 길입니다. 왼쪽의 결과가 오른쪽 블록의 조건이 됩니다.', done: p => path(p, 'SS1.x', 'PL1.y') },
      { title: '운전하고 스위치 켜 보기', screen: 'result', todo: ['위쪽의 “운전”을 누릅니다.', '현장 조작에서 점검 스위치를 켰다가 끕니다.', '동작 순서 표에서 입력 다음에 출력이 바뀌는지 확인합니다.'], why: 'PLC는 입력 읽기, 로직 계산, 출력 쓰기를 짧은 간격으로 반복합니다. 이 한 바퀴를 스캔이라고 합니다. 이 프로그램은 0.1초마다 한 번 스캔합니다.', done: (_p, s) => did(s, 'PL1.y', true) && did(s, 'PL1.y', false) },
    ],
    answer: () => build([SS1, PL1], [['SS1.x'], ['PL1.y']], {}, [['a', 'DI', 0, 0, [], { sig: 'SS1.x' }], ['z', 'DO', 1, 0, ['a'], { sig: 'PL1.y' }]]),
    cases: [{ name: '켜기와 끄기', make: '점검 스위치를 켰다가 끔', expect: '표시등이 켜졌다가 꺼짐', acts: [[1, 'SS1.on', true], [3, 'SS1.on', false]], checks: [[.5, 'PL1.y', false], [2, 'PL1.y', true], [4, 'PL1.y', false]] }],
  },
  solo: {
    eq: [SS1, SS2, PL1],
    seq: ['점검 스위치와 원격 스위치 중 하나라도 켜져 있으면 제어반 표시등을 켠다.', '두 스위치가 모두 꺼지면 표시등을 끈다.'],
    hints: ['포인트는 입력 2개, 출력 1개입니다. 공통선도 잊지 마세요.', '“하나라도”에 맞는 논리 블록은 OR입니다.', '두 입력을 OR의 1번과 2번 단자에, OR의 결과를 표시등에 연결합니다.'],
    cases: [
      { name: '점검 스위치만', make: '점검 스위치만 켬', expect: '표시등 ON', acts: [[1, 'SS1.on', true]], checks: [[.5, 'PL1.y', false], [2, 'PL1.y', true]] },
      { name: '원격 스위치만', make: '원격 스위치만 켬', expect: '표시등 ON', acts: [[1, 'SS2.on', true]], checks: [[2, 'PL1.y', true]] },
      { name: '하나만 끄기', make: '둘 다 켠 뒤 점검 스위치만 끔', expect: '표시등 ON 유지', acts: [[1, 'SS1.on', true], [1, 'SS2.on', true], [3, 'SS1.on', false]], checks: [[2, 'PL1.y', true], [4, 'PL1.y', true]] },
      { name: '모두 끄기', make: '둘 다 켠 뒤 모두 끔', expect: '표시등 OFF', acts: [[1, 'SS1.on', true], [1, 'SS2.on', true], [3, 'SS1.on', false], [3, 'SS2.on', false]], checks: [[4, 'PL1.y', false]] },
    ],
    answer: () => build([SS1, SS2, PL1], [['SS1.x', 'SS2.x'], ['PL1.y']], {}, [['a', 'DI', 0, 0, [], { sig: 'SS1.x' }], ['b', 'DI', 0, 1, [], { sig: 'SS2.x' }], ['o', 'OR', 1, .5, ['a', 'b']], ['z', 'DO', 2, .5, ['o'], { sig: 'PL1.y' }]]),
  },
  review: {
    seq: ['점검 스위치와 원격 스위치 중 하나라도 켜져 있으면 제어반 표시등을 켠다.', '두 스위치가 모두 꺼지면 표시등을 끈다.'],
    intro: '자동제어 업체가 완료했다고 제출한 로직입니다. 시퀀스대로 동작하는지 하나씩 시험하고 판정하세요.',
    vendor: () => build([SS1, SS2, PL1], [['SS1.x', 'SS2.x'], ['PL1.y']], {}, [['a', 'DI', 0, 0, [], { sig: 'SS1.x' }], ['b', 'DI', 0, 1, [], { sig: 'SS2.x' }], ['o', 'AND', 1, .5, ['a', 'b'], { note: '표시등 조건' }], ['z', 'DO', 2, .5, ['o'], { sig: 'PL1.y' }]]),
    cases: [
      { name: '점검 스위치만', make: '점검 스위치만 켬', expect: '표시등 ON', acts: [[1, 'SS1.on', true]], checks: [[2, 'PL1.y', true]] },
      { name: '원격 스위치만', make: '원격 스위치만 켬', expect: '표시등 ON', acts: [[1, 'SS2.on', true]], checks: [[2, 'PL1.y', true]] },
      { name: '두 스위치 모두', make: '두 스위치를 모두 켬', expect: '표시등 ON', acts: [[1, 'SS1.on', true], [1, 'SS2.on', true]], checks: [[2, 'PL1.y', true]] },
      { name: '모두 끔', make: '켠 뒤 두 스위치를 모두 끔', expect: '표시등 OFF', acts: [[1, 'SS1.on', true], [1, 'SS2.on', true], [2, 'SS1.on', false], [2, 'SS2.on', false]], checks: [[3, 'PL1.y', false]] },
    ],
    defects: [{ title: '스위치 하나만으로는 표시등이 켜지지 않음', cause: '“하나라도”라는 조건에 OR 대신 AND를 사용했습니다.', fix: '표시등 조건 블록을 AND에서 OR로 바꾸고, 스위치를 하나씩 켜는 시험을 다시 진행하도록 요청합니다.' }],
  },
}

// ── 과정 2 ───────────────────────────────────────────────────
const PB1 = eq('PB1', 'button', '기동버튼'), PB2 = eq('PB2', 'stop', '정지버튼'), MF1 = eq('MF1', 'motor', '항온항습기 팬'), RL1 = eq('RL1', 'lamp', '운전 표시등')
const E2 = [PB1, PB2, MF1, RL1], B2: Record<string, Contact> = { 'PB2.x': 'b', 'MF1.ol': 'b' }
const W2 = [['PB1.x', 'PB2.x', 'MF1.ol'], ['MF1.y', 'RL1.y']]
const base2: Row[] = [
  ['s', 'DI', 0, 0, [], { sig: 'PB1.x' }], ['p', 'DI', 0, 1.2, [], { sig: 'PB2.x' }], ['o', 'DI', 0, 2.4, [], { sig: 'MF1.ol' }],
  ['np', 'NOT', 1, 1.2, ['p'], { note: '정지 누름' }], ['no', 'NOT', 1, 2.4, ['o'], { note: '과부하' }], ['r', 'OR', 2, 1.7, ['np', 'no'], { note: '정지 조건' }],
  ['m', 'RS', 3, .5, ['s', 'r'], { note: '운전 기억' }], ['f', 'DO', 4, .2, ['m'], { sig: 'MF1.y' }], ['l', 'DO', 4, 1.3, ['m'], { sig: 'RL1.y' }]]
const seq2 = ['기동버튼을 눌렀다 놓으면 항온항습기 팬을 기동하고, 손을 떼어도 계속 운전한다.', '정지버튼을 누르면 팬을 정지한다. 기동과 정지를 함께 누르면 정지가 우선한다.', '과부하가 발생하면 팬을 정지한다. 과부하가 해제되어도 기동버튼을 다시 누를 때까지 기동하지 않는다.', '정지버튼이나 과부하의 신호선이 끊어지면 팬을 정지한다.', '팬 기동 출력이 켜져 있는 동안 운전 표시등을 켠다.']
const press = (t: number, b: string): [number, string, boolean][] => [[t, `${b}.on`, true], [t + .5, `${b}.on`, false]]
const cases2: Case[] = [
  { name: '기동 유지', make: '기동버튼을 눌렀다 놓음', expect: '팬이 계속 운전하고 표시등 ON', acts: press(1, 'PB1'), checks: [[.5, 'MF1.y', false], [5, 'MF1.y', true], [5, 'RL1.y', true]] },
  { name: '정지', make: '운전 중 정지버튼을 눌렀다 놓음', expect: '팬 정지, 다시 기동하지 않음', acts: [...press(1, 'PB1'), ...press(5, 'PB2')], checks: [[4, 'MF1.y', true], [6, 'MF1.y', false], [8, 'RL1.y', false]] },
  { name: '정지 우선', make: '기동버튼과 정지버튼을 함께 누름', expect: '팬이 기동하지 않음', acts: [[1, 'PB1.on', true], [1, 'PB2.on', true]], checks: [[2, 'MF1.y', false]] },
  { name: '과부하 정지', make: '운전 중 과부하 발생', expect: '팬 정지', acts: [...press(1, 'PB1'), [5, 'MF1.olf', true]], checks: [[4, 'MF1.y', true], [6, 'MF1.y', false]] },
  { name: '과부하 해제 후', make: '과부하 발생 후 해제', expect: '저절로 재기동하지 않음', acts: [...press(1, 'PB1'), [5, 'MF1.olf', true], [8, 'MF1.olf', false]], checks: [[4, 'MF1.y', true], [10, 'MF1.y', false]] },
  { name: '정지선 단선', make: '운전 중 정지버튼의 선 끊기', expect: '팬 정지', acts: [...press(1, 'PB1'), [5, 'cut:PB2.x', true]], checks: [[4, 'MF1.y', true], [6, 'MF1.y', false]] },
]
const l2: Lesson = {
  id: 'L2', no: 2, title: '항온항습기 팬 기동과 정지', goal: '누름버튼으로 켜고 끄는 자기유지와, 고장이 나면 멈추는 인터록을 익힙니다.', eq: E2,
  follow: {
    intro: '누름버튼은 손을 떼면 신호가 사라집니다. 켜진 상태를 기억하는 블록으로 팬을 계속 돌리고, 정지와 과부하가 언제나 이기도록 만듭니다.',
    steps: [
      { title: '포인트 배치와 공통선', screen: 'wiring', todo: ['입력 채널에 기동버튼, 정지버튼, 항온항습기 팬 과부하를 배치합니다.', '출력 채널에 항온항습기 팬 기동과 운전 표시등을 배치합니다.', '입력 COM은 0V, 출력 COM은 +24V로 연결합니다.'], why: '팬 한 대에도 기동 출력과 여러 상태 신호가 함께 붙습니다. 어떤 신호를 몇 개 받을지 정리한 것이 포인트 리스트입니다.', done: p => [...W2[0], ...W2[1]].every(s => wired(p, s)) && p.com.DI === 'N24' && p.com.DO === 'P24' },
      { title: '정지와 과부하를 b접점으로', screen: 'wiring', todo: ['정지버튼 줄의 접점을 b로 바꿉니다.', '항온항습기 팬 과부하 줄의 접점을 b로 바꿉니다.', '입력 램프가 평상시에 켜지는지 “통전 시험”으로 확인합니다.'], why: 'b접점은 평상시에 이어져 있고 동작하면 끊어집니다. 선이 끊어져도 정지 신호와 같은 상태가 되므로 안전한 쪽으로 멈춥니다. 이런 설계를 페일세이프(Fail-safe)라고 합니다.', done: p => isB(p, 'PB2.x') && isB(p, 'MF1.ol') },
      { title: '정지 조건 만들기', screen: 'logic', todo: ['정지버튼 입력을 NOT에 연결합니다.', '팬 과부하 입력을 다른 NOT에 연결합니다.', '두 NOT의 결과를 OR의 1번과 2번에 연결합니다.'], why: 'b접점은 정상일 때 ON입니다. NOT으로 뒤집어야 “정지를 눌렀다”, “과부하가 났다”라는 뜻이 됩니다. 둘 중 하나만 생겨도 멈춰야 하므로 OR를 씁니다.', done: p => match(p, 'OR').some(o => path(p, 'PB2.x', n => n.id === o.id) && path(p, 'MF1.ol', n => n.id === o.id)) && link(p, 'PB2.x', 'NOT') && link(p, 'MF1.ol', 'NOT') },
      { title: 'RS로 운전 상태 기억', screen: 'logic', todo: ['RS 블록을 놓습니다.', '기동버튼을 RS의 S에 연결합니다.', 'OR의 결과를 RS의 R1에 연결합니다.'], why: 'RS는 한 번 켜지면 끄기 신호가 올 때까지 기억합니다. 이름에 1이 붙은 쪽이 우선이므로, RS는 켜기와 끄기가 함께 오면 끕니다.', done: p => path(p, 'PB1.x', 'RS', 'S') && link(p, 'OR', 'RS', 'R1') },
      { title: '팬과 표시등에 연결', screen: 'logic', todo: ['RS의 결과를 팬 기동 출력에 연결합니다.', 'RS의 결과를 운전 표시등 출력에도 연결합니다.'], why: '한 블록의 결과를 여러 곳에서 써도 됩니다.', done: p => link(p, 'RS', 'MF1.y') && path(p, 'RS', 'RL1.y') },
      { title: '운전과 고장 시험', screen: 'result', todo: ['“운전”을 누르고 기동버튼을 눌렀다 놓습니다.', '정지버튼으로 멈춥니다.', '다시 기동한 뒤 “과부하 발생”을 켜고, 팬이 멈추는지 확인합니다.', '과부하를 해제해도 저절로 기동하지 않는지 봅니다.'], why: '정상 동작만 보면 시험의 절반만 한 것입니다. 고장이 났을 때와 고장이 풀렸을 때의 동작을 꼭 함께 확인합니다.', done: (_p, s) => did(s, 'MF1.y', true) && did(s, 'PB2.x', false) && did(s, 'MF1.ol', false) && did(s, 'MF1.y', false) },
    ],
    answer: () => build(E2, W2, B2, base2), cases: cases2,
  },
  solo: { eq: E2, seq: seq2, hints: ['정지버튼과 과부하는 b접점으로 결선해야 단선 시험을 통과합니다.', '켜진 상태를 기억하고 끄기를 우선하는 블록은 RS입니다.', 'b접점 입력은 NOT으로 뒤집은 뒤 OR로 모아 RS의 R1에 연결합니다.'], cases: cases2, answer: () => build(E2, W2, B2, base2) },
  review: {
    seq: seq2, intro: '업체가 제출한 항온항습기 팬 로직입니다. 결함이 하나 이상 있습니다. 정상 동작만 보지 말고 함께 누르기, 고장과 해제까지 시험하세요.',
    vendor: () => build(E2, W2, B2, [
      ['s', 'DI', 0, 0, [], { sig: 'PB1.x' }], ['p', 'DI', 0, 1.2, [], { sig: 'PB2.x' }], ['o', 'DI', 0, 2.4, [], { sig: 'MF1.ol' }],
      ['np', 'NOT', 1, 1.2, ['p'], { note: '정지 누름' }], ['m', 'SR', 2, .4, ['s', 'np'], { note: '운전 기억' }], ['g', 'AND', 3, 1.2, ['m', 'o'], { note: '과부하 정상' }],
      ['f', 'DO', 4, .7, ['g'], { sig: 'MF1.y' }], ['l', 'DO', 4, 1.8, ['g'], { sig: 'RL1.y' }]]),
    cases: cases2,
    defects: [
      { title: '기동과 정지를 함께 누르면 팬이 기동함', cause: '켜기가 우선인 SR 블록을 사용했습니다.', fix: '운전 기억 블록을 RS로 바꾸어 정지가 우선하게 하도록 요청합니다.' },
      { title: '과부하가 해제되면 팬이 저절로 재기동함', cause: '과부하가 출력만 막고 운전 기억은 지우지 않습니다.', fix: '과부하를 운전 기억 블록의 끄기 조건에 넣어, 해제 후 기동버튼을 다시 눌러야 기동하게 하도록 요청합니다.' }],
  },
}

// ── 과정 3 ───────────────────────────────────────────────────
const LK1 = eq('LK1', 'leak', '누수감지기'), PB3 = eq('PB3', 'button', '경보 해제버튼'), BZ1 = eq('BZ1', 'buzzer', '경보 부저')
const E3 = [PB1, PB2, MF1, LK1, PB3, BZ1], W3 = [['PB1.x', 'PB2.x', 'MF1.ol', 'MF1.fb', 'LK1.x', 'PB3.x'], ['MF1.y', 'BZ1.y']]
const seq3 = ['기동버튼으로 팬을 기동하고, 정지버튼이나 과부하로 정지한다. 정지가 우선한다.', '팬 기동 명령이 켜진 상태에서 운전확인 신호가 15초 동안 없으면 기동 실패(Fail to Start)로 보고 경보를 낸다.', '기동 실패가 되면 팬을 정지하고, 기동버튼을 다시 누를 때까지 기동하지 않는다.', '누수가 감지되면 경보를 낸다. 서버실 냉방을 위해 팬은 계속 운전한다.', '경보는 원인이 사라져도 유지하고, 경보 해제버튼을 눌러야 꺼진다.']
const rows3: Row[] = [
  ['s', 'DI', 0, 0, [], { sig: 'PB1.x' }], ['p', 'DI', 0, 1, [], { sig: 'PB2.x' }], ['o', 'DI', 0, 2, [], { sig: 'MF1.ol' }], ['fb', 'DI', 0, 3, [], { sig: 'MF1.fb' }], ['lk', 'DI', 0, 4, [], { sig: 'LK1.x' }], ['rs', 'DI', 0, 5, [], { sig: 'PB3.x' }],
  ['np', 'NOT', 1, 1, ['p'], { note: '정지 누름' }], ['no', 'NOT', 1, 2, ['o'], { note: '과부하' }], ['nf', 'NOT', 1, 3, ['fb'], { note: '확인 없음' }],
  ['r', 'OR', 2, 1.3, ['np', 'no', 't'], { note: '정지 조건' }], ['m', 'RS', 3, .3, ['s', 'r'], { note: '운전 기억' }], ['f', 'DO', 5.2, .3, ['m'], { sig: 'MF1.y' }],
  ['w', 'AND', 4.1, 2.4, ['m', 'nf'], { note: '명령 불일치' }], ['t', 'TON', 5.2, 2.4, ['w'], { pt: 15000, note: '기동 실패' }],
  ['c', 'OR', 6.3, 3.5, ['t', 'lk'], { note: '경보 원인' }], ['a', 'RS', 7.4, 3.8, ['c', 'rs'], { note: '경보 기억' }], ['b', 'DO', 8.5, 3.8, ['a'], { sig: 'BZ1.y' }]]
const cases3: Case[] = [
  { name: '정상 기동', make: '기동버튼을 누르고 20초 기다림', expect: '팬 운전, 경보 없음', acts: press(1, 'PB1'), checks: [[21, 'MF1.y', true], [21, 'BZ1.y', false]] },
  { name: '기동 실패 경보', make: '운전확인이 안 되는 상태에서 기동', expect: '15초 후 경보, 그 전에는 경보 없음', acts: [[.5, 'MF1.nofb', true], ...press(1, 'PB1')], checks: [[14, 'BZ1.y', false], [14, 'MF1.y', true], [18, 'BZ1.y', true]] },
  { name: '기동 실패 정지', make: '기동 실패 후 5초 기다림', expect: '팬 정지 유지', acts: [[.5, 'MF1.nofb', true], ...press(1, 'PB1')], checks: [[18, 'MF1.y', false], [22, 'MF1.y', false]] },
  { name: '누수 경보', make: '팬 운전 중 누수 발생', expect: '경보, 팬은 계속 운전', acts: [...press(1, 'PB1'), [8, 'LK1.on', true]], checks: [[7, 'BZ1.y', false], [9, 'BZ1.y', true], [9, 'MF1.y', true]] },
  { name: '경보 유지', make: '누수 발생 후 물기 제거', expect: '해제버튼을 누르기 전까지 경보 유지', acts: [[1, 'LK1.on', true], [3, 'LK1.on', false]], checks: [[2, 'BZ1.y', true], [6, 'BZ1.y', true]] },
  { name: '경보 해제', make: '원인 제거 후 경보 해제버튼 누름', expect: '경보 OFF', acts: [[1, 'LK1.on', true], [3, 'LK1.on', false], ...press(5, 'PB3')], checks: [[2, 'BZ1.y', true], [7, 'BZ1.y', false]] },
]
const l3: Lesson = {
  id: 'L3', no: 3, title: '운전 확인과 이상', goal: '명령을 냈는데 실제로 움직였는지 확인하고, 이상을 경보로 알리는 방법을 익힙니다.', eq: E3,
  follow: {
    intro: '기동 출력이 켜졌다고 팬이 도는 것은 아닙니다. 현장에서 돌아온 운전확인 신호와 명령을 비교해 기동 실패를 찾아냅니다.',
    steps: [
      { title: '입력 포인트 배치', screen: 'wiring', todo: ['DI 00에 “기동버튼”을 고릅니다.', 'DI 01에 “정지버튼”, DI 02에 “항온항습기 팬 과부하”를 고릅니다.', 'DI 03에 “항온항습기 팬 운전확인”을 고릅니다.', 'DI 04에 “누수감지기”, DI 05에 “경보 해제버튼”을 고릅니다.'], why: '운전확인(Run Status)은 전자접촉기의 보조접점이나 차압 스위치처럼 팬이 실제로 도는지 알려 주는 신호입니다. 채널 번호가 달라도 동작은 같지만, 순서를 맞춰 두면 찾기 쉽습니다.', done: p => W3[0].every(s => wired(p, s)) },
      { title: '출력 포인트와 공통선', screen: 'wiring', todo: ['DO 00에 “항온항습기 팬 기동”을 고릅니다.', 'DO 01에 “경보 부저”를 고릅니다.', '입력 모듈의 COM을 “0V”로 고릅니다.', '출력 모듈의 COM을 “+24V”로 고릅니다.'], why: '입력은 현장에서 +24V가 들어오므로 COM이 0V이고, 출력은 모듈이 +24V를 내보내므로 COM이 +24V입니다.', help: 'g:com', done: p => W3[1].every(s => wired(p, s)) && p.com.DI === 'N24' && p.com.DO === 'P24' },
      { title: '정지와 과부하를 b접점으로', screen: 'wiring', todo: ['정지버튼 줄의 접점을 b로 바꿉니다.', '항온항습기 팬 과부하 줄의 접점을 b로 바꿉니다.', '나머지 입력은 a로 둡니다.'], why: 'b접점은 평상시에 켜져 있다가 동작하면 꺼집니다. 신호선이 끊어져도 “정지”와 같은 상태가 되어 팬이 멈춥니다.', done: p => isB(p, 'PB2.x') && isB(p, 'MF1.ol') && !isB(p, 'PB1.x') && !isB(p, 'MF1.fb') && !isB(p, 'LK1.x') && !isB(p, 'PB3.x') },
      { title: '정지버튼과 과부하 신호 뒤집기', screen: 'logic', todo: ['입력 포인트에서 “정지버튼”을 놓고, NOT을 하나 놓아 연결합니다.', '입력 포인트에서 “항온항습기 팬 과부하”를 놓고, NOT을 하나 더 놓아 연결합니다.', 'NOT을 선택하면 오른쪽에서 이름을 적을 수 있습니다. 예: “정지 누름”, “과부하”'], why: 'b접점 입력은 정상일 때 ON입니다. NOT을 거치면 “정지를 눌렀을 때 ON”, “과부하일 때 ON”으로 뜻이 분명해집니다.', done: p => link(p, 'PB2.x', 'NOT') && link(p, 'MF1.ol', 'NOT') },
      { title: '정지 조건 모으기', screen: 'logic', todo: ['OR 블록을 놓습니다.', 'OR를 선택하고 오른쪽의 입력 수를 3개로 늘립니다.', '정지버튼 쪽 NOT을 OR의 1번에 연결합니다.', '과부하 쪽 NOT을 OR의 2번에 연결합니다.', '3번은 비워 둡니다. 뒤에서 기동 실패를 연결합니다.'], why: '정지할 이유가 하나라도 생기면 팬을 멈춰야 하므로 OR로 모읍니다. 3번이 비어 있는 동안 점검 결과에 오류가 보이는 것은 정상입니다.', done: p => match(p, 'OR').some(o => (o.n ?? 2) >= 3 && path(p, 'PB2.x', n => n.id === o.id) && path(p, 'MF1.ol', n => n.id === o.id)) },
      { title: '운전 상태 기억하기', screen: 'logic', todo: ['RS 블록을 놓습니다.', '입력 포인트에서 “기동버튼”을 놓고 RS의 S에 연결합니다.', 'OR의 결과를 RS의 R1에 연결합니다.', '출력 포인트에서 “항온항습기 팬 기동”을 놓고 RS의 결과를 연결합니다.'], why: 'S에 신호가 한 번 들어오면 RS가 켜진 상태를 기억하므로, 버튼에서 손을 떼도 팬이 계속 돕니다. R1은 끄기이며 켜기보다 우선합니다.', done: p => path(p, 'PB1.x', 'RS', 'S') && match(p, 'OR').some(o => path(p, 'PB2.x', n => n.id === o.id) && link(p, n => n.id === o.id, 'RS', 'R1')) && path(p, 'RS', 'MF1.y') },
      { title: '명령과 상태의 불일치 찾기', screen: 'logic', todo: ['입력 포인트에서 “항온항습기 팬 운전확인”을 놓습니다.', 'NOT을 놓고 운전확인을 연결합니다. “운전확인이 없음”이라는 뜻이 됩니다.', 'AND를 놓습니다.', 'RS의 결과를 AND의 1번에, NOT의 결과를 AND의 2번에 연결합니다.'], why: '“켜라고 했는데(명령) 돌지 않는다(확인 없음)”를 그대로 옮긴 것입니다. 두 조건이 모두 맞아야 하므로 AND를 씁니다. RS의 결과는 팬 출력과 AND 두 곳에 연결해도 됩니다.', done: p => match(p, 'AND').some(a => link(p, 'RS', n => n.id === a.id) && link(p, 'MF1.fb', 'NOT') && path(p, 'MF1.fb', n => n.id === a.id)) },
      { title: '15초 기다리는 타이머', screen: 'logic', todo: ['TON을 놓고 AND의 결과를 IN에 연결합니다.', 'TON을 선택하고 오른쪽의 설정 시간을 15로 바꿉니다.'], why: '팬이 돌기까지 몇 초가 걸리므로 바로 고장으로 보면 안 됩니다. 불일치가 15초 동안 이어질 때만 TON이 켜집니다. ASHRAE Guideline 36의 팬 고장 판정도 기동 후 15초를 기다립니다.', done: p => match(p, 'TON').some(t => t.pt === 15000 && link(p, 'AND', n => n.id === t.id)) },
      { title: '기동 실패면 팬 정지', screen: 'logic', todo: ['TON의 결과를 비워 두었던 정지 조건 OR의 3번에 연결합니다.', '선이 왼쪽으로 되돌아가도 괜찮습니다.'], why: '돌지 않는 팬에 기동 명령을 계속 주면 전동기가 상할 수 있고, 갑자기 돌기 시작하면 위험합니다. 기동 실패도 정지할 이유에 넣습니다.', done: p => match(p, 'OR').some(o => link(p, 'TON', n => n.id === o.id) && path(p, 'PB2.x', n => n.id === o.id) && link(p, n => n.id === o.id, 'RS', 'R1')) },
      { title: '경보 원인 모으기', screen: 'logic', todo: ['OR를 하나 더 놓습니다.', 'TON의 결과를 새 OR의 1번에 연결합니다.', '입력 포인트에서 “누수감지기”를 놓고 새 OR의 2번에 연결합니다.'], why: '기동 실패와 누수 중 하나라도 생기면 경보를 내야 합니다. 누수는 정지 조건 OR에 연결하지 않습니다. 물이 조금 샜다고 서버실 냉방을 멈추면 더 큰 문제가 되기 때문입니다.', done: p => match(p, 'OR').some(o => link(p, 'TON', n => n.id === o.id) && link(p, 'LK1.x', n => n.id === o.id)) },
      { title: '경보를 기억하고 해제하기', screen: 'logic', todo: ['RS를 하나 더 놓습니다.', '경보 원인 OR의 결과를 새 RS의 S에 연결합니다.', '입력 포인트에서 “경보 해제버튼”을 놓고 새 RS의 R1에 연결합니다.', '출력 포인트에서 “경보 부저”를 놓고 새 RS의 결과를 연결합니다.'], why: '경보가 저절로 사라지면 무슨 일이 있었는지 알 수 없습니다. 사람이 확인하고 해제할 때까지 유지하는 것을 래치(Latch)라고 합니다.', done: p => match(p, 'RS').some(r => link(p, n => n.id === r.id, 'BZ1.y') && path(p, 'LK1.x', n => n.id === r.id, 'S') && path(p, 'TON', n => n.id === r.id, 'S') && path(p, 'PB3.x', n => n.id === r.id, 'R1')) },
      { title: '정상 기동 시험', screen: 'result', todo: ['“운전”을 누릅니다.', '기동버튼의 “누르기”를 눌렀다 놓습니다.', '약 3초 뒤 운전확인 입력이 ON이 되는지 봅니다. 경보는 울리지 않아야 합니다.'], why: '고장 시험을 하기 전에 정상 동작부터 확인합니다. 그래야 뒤에서 나온 문제가 고장 때문인지 로직 때문인지 구분할 수 있습니다.', done: (_p, s) => did(s, 'MF1.y', true) && did(s, 'MF1.fb', true) },
      { title: '기동 실패 시험', screen: 'result', todo: ['정지버튼을 눌러 팬을 멈춥니다.', '항온항습기 팬의 “운전확인 안 됨”을 누릅니다.', '기동버튼을 누르고 15초를 기다립니다. 속도를 10배로 높여도 됩니다.', '경보가 울리고 팬 기동 출력이 꺼지는지 봅니다.', '“운전확인 안 됨 해제”를 누르고, 경보 해제버튼을 누릅니다.'], why: '고장은 기다린다고 생기지 않습니다. 커미셔닝에서는 신호를 일부러 끊어 경보가 나는지 확인합니다.', done: (_p, s) => s.events.some((e, i) => e.sig === 'BZ1.y' && e.v && e.cause.includes('경과') && s.events.slice(i).some(x => x.sig === 'BZ1.y' && !x.v)) },
      { title: '누수 시험', screen: 'result', todo: ['기동버튼을 눌러 팬을 다시 돌립니다.', '누수감지기의 “누수 발생”을 누릅니다. 경보가 울리고 팬은 계속 도는지 봅니다.', '“누수 발생 해제”를 누릅니다. 경보가 그대로 유지되는지 봅니다.', '경보 해제버튼을 눌러 경보를 끕니다.'], why: '원인이 생겼을 때, 원인이 사라졌을 때, 해제했을 때를 모두 봐야 경보 시험이 끝납니다.', done: (_p, s) => s.events.some((e, i) => e.sig === 'LK1.x' && e.v && s.events.slice(i).some((x, j, r) => x.sig === 'BZ1.y' && x.v && r.slice(j).some(y => y.sig === 'BZ1.y' && !y.v))) },
    ],
    answer: () => build(E3, W3, B2, rows3), cases: cases3,
  },
  solo: { eq: E3, seq: seq3, hints: ['팬은 RS로 기억합니다. 기동버튼은 S에, 정지 조건을 모은 OR(입력 3개)는 R1에 연결합니다. OR에는 정지버튼과 과부하를 NOT으로 뒤집어 넣고, 남은 하나는 기동 실패용입니다.', '기동 명령과 “운전확인 없음”을 AND로 묶고 TON 15초를 거칩니다. TON의 결과는 정지 조건과 경보 두 곳에 씁니다.', '경보는 RS를 하나 더 써서 기억하고, 해제버튼을 R1에 연결합니다. 누수는 경보에만 연결합니다.'], cases: cases3, answer: () => build(E3, W3, B2, rows3) },
  review: {
    seq: seq3, intro: '업체가 제출한 기동 실패와 누수 경보 로직입니다. 시퀀스의 문장을 하나씩 짚어 가며 고장을 일부러 만들어 시험하세요.',
    vendor: () => build(E3, W3, B2, [
      ...rows3.filter(r => !['r', 'c', 'a', 'b'].includes(r[0])), ['r', 'OR', 2, 1.3, ['np', 'no'], { note: '정지 조건' }],
      ['a', 'RS', 6.3, 2.6, ['t', 'rs'], { note: '실패 기억' }], ['c', 'OR', 7.4, 3.5, ['a', 'lk'], { note: '경보' }], ['b', 'DO', 8.5, 3.5, ['c'], { sig: 'BZ1.y' }]] as Row[]),
    cases: cases3,
    defects: [
      { title: '기동에 실패해도 팬 기동 출력이 계속 켜져 있음', cause: '기동 실패 타이머가 경보에만 연결되고 정지 조건에는 빠져 있습니다.', fix: '기동 실패를 운전 기억의 끄기 조건에 추가하도록 요청합니다.' },
      { title: '누수 경보가 물기가 마르면 저절로 꺼짐', cause: '누수 신호가 경보 기억 블록을 거치지 않고 부저에 바로 연결되었습니다.', fix: '누수 신호도 경보 기억의 켜기 조건으로 옮겨, 해제버튼을 눌러야 꺼지게 하도록 요청합니다.' }],
  },
}
export const LESSONS: Lesson[] = [l1, l2, l3]
