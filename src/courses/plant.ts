// 과정 8~16. 냉열원: 기동과 정지, 펌프, 냉각탑, 냉동기 대수, 스케줄, 프리쿨링, 정전, 종합
import { Case } from '../engine'
import { ChDir, Contact, Eq, Project, signals } from '../model'
import { build, commAll, did, edit, eq, Lesson, logicSteps, onlyWiring, press, Row, sigtAll, sp, tryStep, unlink } from './kit'
import { ROOM } from './room'

const part = '냉열원', N = [1, 2, 3]
const SC = (hi: number) => ({ c: { OMIN: 0, OMAX: hi } }), near = (v: number, d: number): [number, number] => [v - d, v + d]
const pg = (page: number, rows: Row[]): Row[] => rows.map(([a, b, x, y, f, e]) => [a, b, x, y, f, { ...e, page }])
/** 채널을 포인트 순서대로 자동 배치한다 */
function auto(eqs: Eq[], rows: Row[], pages: string[], skip: string[] = [], more: Partial<Project> = {}): Project {
  const w: Record<ChDir, string[]> = { DI: [], DO: [], AI: [], AO: [] }, b: Record<string, Contact> = {}
  for (const s of signals({ equipment: eqs } as Project)) { if (skip.some(k => s.id.endsWith(k))) continue; if (s.spec.dir in w) w[s.spec.dir as ChDir].push(s.id); if (s.spec.safe) b[s.id] = 'b' }
  const size = { DI: w.DI.length > 16 ? 32 : 16, DO: w.DO.length > 16 ? 32 : 16, AI: w.AI.length > 8 ? 16 : 8, AO: w.AO.length > 8 ? 16 : 8 }
  return build(eqs, [w.DI, w.DO, w.AI, w.AO], b, rows, { size, comm: commAll(eqs), sigt: sigtAll(eqs), pages, ...more })
}
const vr = (id: string, name: string, x: number, y: number): Row => [id, 'VR', x, y, [], { name }], vw = (id: string, name: string, x: number, y: number, f: string): Row => [id, 'VW', x, y, [f], { name }]
const di = (id: string, sig: string, x: number, y: number): Row => [id, 'DI', x, y, [], { sig }], ci = (id: string, sig: string, x: number, y: number): Row => [id, 'CI', x, y, [], { sig }]
const SS = eq('SS1', 'switch', '냉열원 운전 스위치'), RS = eq('PB3', 'button', 'Reset 버튼'), AL = eq('AL1', 'lamp', '냉열원 경보등')
const seqGiven = '결선과 통신 주소는 미리 되어 있습니다. 결선 화면에서 포인트가 어디에 놓였는지 먼저 훑어보세요.'
const lookWiring = (why: string) => ({ title: '결선 살펴보기', screen: 'wiring' as const, todo: ['결선 화면에서 입력, 출력, 통신 포인트를 확인합니다.', '“통전 시험 시작”을 누르고 설비가 신호에 반응하는지 하나 이상 눌러 봅니다.', '시험을 끝내고 다음으로 넘어갑니다.'], why, done: () => true })

// ── 과정 8 ───────────────────────────────────────────────────
const E8 = [eq('PB1', 'button', '기동버튼'), eq('PB2', 'stop', '정지버튼'), RS, eq('LV1', 'loadv', '부하측 냉수밸브 개도'), eq('V1', 'isov', '차단밸브'), eq('P1', 'chp', '냉수펌프'), eq('W1', 'cwp', '냉각수펌프'), eq('T1', 'tower', '냉각탑'), eq('C1', 'chiller', '냉동기'), AL]
const R8: Row[] = [
  ...pg(0, [di('pb1', 'PB1.x', 0, 0), ['lv', 'AI', 0, 1.2, [], { sig: 'LV1.v' }], ['lvs', 'SCALE', 1.1, 1.2, ['lv'], { ...SC(100), note: '밸브 개도' }], ['hot', 'GE', 2.2, 1, ['lvs', 70], { note: '70% 이상', c: { 2: 70 } }], ['tho', 'TON', 3.3, 1, ['hot'], { pt: 300000, note: '5분 유지' }], ['ed', 'R_TRIG', 4.4, 1, ['tho'], { note: '자동 기동' }], ['on', 'OR', 5.5, .2, ['pb1', 'ed'], { note: '기동 조건' }],
    ['cl', 'LE', 2.2, 2.5, ['lvs', 1], { note: '밸브 닫힘', c: { 2: 1 } }], ['tcl', 'TON', 3.3, 2.5, ['cl'], { pt: 600000, note: '10분 닫힘' }], di('pb2', 'PB2.x', 2.2, 3.8), ['np', 'NOT', 3.3, 3.8, ['pb2'], { note: '정지 누름' }], vr('vf', '고장', 3.3, 5), ['off', 'OR', 4.6, 3.2, ['np', 'tcl', 'vf'], { note: '정지 조건' }],
    ['run', 'RS', 6.6, 1.2, ['on', 'off'], { note: '운전 기억' }], vw('wr', '운전', 7.7, 1.2, 'run')]),
  ...pg(1, [vr('r1', '운전', 0, 0), di('lso', 'V1.lso', 0, 1), ['a1', 'AND', 1.1, .3, ['r1', 'lso'], { note: '밸브 열림' }], ['t30', 'TON', 2.2, .3, ['a1'], { pt: 30000, note: '개방 대기 30초' }], vr('per', '펌프 정지 허가', 2.2, 1.6), ['pl', 'RS', 3.3, .5, ['t30', 'per'], { note: '펌프 운전' }],
    di('pfb', 'P1.fb', 2.2, 3), di('pol', 'P1.ol', 2.2, 4), ['pok', 'AND', 3.3, 3.2, ['pfb', 'pol'], { note: '냉수펌프 정상' }], vr('rs1', 'Reset', 3.3, 5.4), ['pp', 'PROOF', 4.6, 2.4, ['pl', 'pok', '_', 'rs1'], { note: '냉수펌프 확인' }], ['npf', 'NOT', 5.8, 2.6, ['pp:FAIL'], { note: '냉수펌프 고장 아님' }], ['pg', 'AND', 6.9, .7, ['pl', 'npf'], { note: '냉수펌프 명령' }], ['py', 'DO', 8, .8, ['pg'], { sig: 'P1.y' }],
    ['wa', 'AND', 5.8, 5, ['pl', 'pok'], { note: '냉수펌프 확인됨' }], di('wfb', 'W1.fb', 4.6, 6.4), di('wol', 'W1.ol', 4.6, 7.4), ['wok', 'AND', 5.8, 6.6, ['wfb', 'wol'], { note: '냉각수펌프 정상' }], ['wp', 'PROOF', 6.9, 5.4, ['wa', 'wok', '_', 'rs1'], { note: '냉각수펌프 확인' }], ['nwf', 'NOT', 8, 5.6, ['wp:FAIL'], { note: '냉각수펌프 고장 아님' }], ['wg', 'AND', 9.1, 5, ['wa', 'nwf'], { note: '냉각수펌프 명령' }], ['wy', 'DO', 10.2, 5, ['wg'], { sig: 'W1.y' }],
    ['vo', 'OR', 8, 2.6, ['r1', 'pl', 'pfb', 'wfb'], { note: '밸브 개방 유지' }], ['vy', 'DO', 9.1, 2.8, ['vo'], { sig: 'V1.y' }]]),
  ...pg(2, [vr('r2', '운전', 0, 0), di('wf2', 'W1.fb', 0, 1), ['ts', 'AND', 1.2, .3, ['r2', 'wf2'], { note: '냉각수 순환' }], ci('crun', 'C1.run', 0, 3.4), ['ncr', 'NOT', 1.2, 3.4, ['crun'], { note: '냉동기 정지' }], ['nr', 'NOT', 1.2, 2.2, ['r2'], { note: '운전 아님' }], ['toff', 'AND', 2.4, 2, ['nr', 'ncr'], { note: '냉각탑 정지 조건' }], ['tl', 'RS', 3.6, .6, ['ts', 'toff'], { note: '냉각탑 운전' }], ['tc', 'CO', 4.8, .3, ['tl'], { sig: 'T1.cmd' }],
    ci('trun', 'T1.run', 3.6, 4.6), vr('rs2', 'Reset', 3.6, 5.6), ['tp', 'PROOF', 4.8, 3.6, ['tl', 'trun', '_', 'rs2'], { note: '냉각탑 확인' }],
    ['t60', 'TON', 4.8, 1.8, ['trun'], { pt: 60000, note: '1분 지연' }], di('pf2', 'P1.fb', 4.8, 2.7), ['cc', 'AND', 6.1, 1.2, ['r2', 't60', 'wf2', 'pf2'], { note: '냉동기 기동 조건' }], ['cy', 'CO', 7.3, 1, ['cc'], { sig: 'C1.cmd' }], ['cp', 'PROOF', 7.3, 3, ['cc', 'crun', '_', 'rs2'], { note: '냉동기 확인', c: { START: 300, STOP: 60 } }],
    ['ntr', 'NOT', 4.8, 6.6, ['trun'], { note: '냉각탑 정지' }], ['sd', 'AND', 6.1, 6, ['nr', 'ncr', 'ntr'], { note: '정지 확인됨' }], ['t120', 'TON', 7.3, 6, ['sd'], { pt: 120000, note: '후운전 2분' }], vw('wper', '펌프 정지 허가', 8.4, 6, 't120'),
    ['fo', 'OR', 8.6, 3, ['tp:FAIL', 'cp:FAIL'], { note: '냉각탑·냉동기 고장' }], vw('wf', '열원 고장', 9.7, 3, 'fo'), ['so', 'OR', 8.6, 4.4, ['tp:SFAIL', 'cp:SFAIL'], { note: '열원 정지 실패' }], vw('wso', '열원 정지 실패', 9.7, 4.4, 'so')]),
  ...pg(3, [di('rb', 'PB3.x', 0, 0), vw('wrs', 'Reset', 1.2, 0, 'rb'), ['pf', 'OR', 1.2, 1.4, ['pp:FAIL', 'wp:FAIL', 'vfo'], { note: '고장 모음' }], vr('vfo', '열원 고장', 0, 2), vw('wfl', '고장', 2.4, 1.4, 'pf'), vr('vso', '열원 정지 실패', 0, 3.6), ['as', 'OR', 2.4, 3, ['pf', 'pp:SFAIL', 'wp:SFAIL', 'vso'], { note: '경보' }], ['ay', 'DO', 3.6, 3.2, ['as'], { sig: 'AL1.y' }]]),
]
const P8 = ['기동과 정지', '밸브와 펌프', '냉각탑과 냉동기', '경보']
const a8 = () => auto(E8, R8, P8, ['.hz'], { cond: { 'cond.load': 45 } })
const s8 = ['기동버튼을 누르거나 부하측 냉수밸브가 70% 이상으로 5분 유지되면 기동한다. 정지버튼, 밸브 전체 닫힘 10분, 고장이면 정지한다.', '정지한 뒤 밸브가 계속 70% 이상이어도 저절로 다시 기동하지 않는다.', '기동 순서: 차단밸브 개방, 열림 확인 후 30초, 냉수펌프, 냉각수펌프, 냉각탑, 1분 지연, 냉동기. 앞 장비의 운전확인이 있어야 다음 장비를 기동한다.', '정지 순서: 냉동기, 냉각탑 정지를 확인하고 2분 더 펌프를 돌린 뒤 펌프를 정지하고, 펌프 정지를 확인한 뒤 차단밸브를 닫는다.', '펌프와 냉각탑은 15초, 냉동기는 5분 안에 운전확인이 없으면 기동 실패로 보고 경보를 내며 정지 순서로 들어간다.', '정지 명령 뒤에도 운전확인이 남아 있으면 경보를 내고, 다음 정지 단계로 넘어가지 않는다.']
const on8 = press(1, 'PB1')
const c8: Case[] = [
  { name: '기동 순서', make: '기동버튼을 누름', expect: '밸브, 펌프, 냉각탑, 1분 뒤 냉동기 순서', acts: on8, checks: [[3, 'V1.y', true], [40, 'P1.y', false], [60, 'P1.y', true], [60, 'W1.y', true], [70, 'T1.cmd', true], [100, 'C1.cmd', false], [130, 'C1.cmd', true]] },
  { name: '자동 기동', make: '부하를 올려 냉수밸브를 70% 이상으로 5분 유지', expect: '5분 뒤 기동', acts: [[1, 'cond.load', 80]], checks: [[280, 'V1.y', false], [340, 'V1.y', true]] },
  { name: '정지 순서', make: '운전 중 정지버튼을 누름', expect: '냉동기 즉시, 펌프는 2분 뒤, 밸브는 마지막', acts: [...on8, ...press(300, 'PB2')], checks: [[298, 'C1.cmd', true], [303, 'C1.cmd', false], [410, 'P1.y', true], [410, 'V1.y', true], [430, 'P1.y', false], [440, 'V1.y', false]] },
  { name: '정지 후 재기동 방지', make: '밸브 70% 이상인 채로 자동 기동 후 정지버튼을 누름', expect: '다시 기동하지 않음', acts: [[1, 'cond.load', 80], ...press(600, 'PB2')], checks: [[590, 'C1.cmd', true], [610, 'C1.cmd', false], [800, 'C1.cmd', false], [1300, 'C1.cmd', false]] },
  { name: '펌프 기동 실패', make: '냉수펌프 운전확인이 안 되는 상태에서 기동', expect: '경보, 냉동기는 기동하지 않음', acts: [[.5, 'P1.nofb', true], ...on8], checks: [[80, 'AL1.y', true], [80, 'P1.y', false], [200, 'C1.cmd', false]] },
  { name: '펌프 정지 실패', make: '냉수펌프가 정지하지 않는 상태에서 정지', expect: '경보, 차단밸브를 닫지 않음', acts: [...on8, [200, 'P1.nostop', true], ...press(300, 'PB2')], checks: [[450, 'AL1.y', true], [500, 'V1.y', true]] },
]
const l8: Lesson = {
  id: 'L8', no: 8, part, title: '냉동기 기동과 정지', goal: '밸브, 펌프, 냉각탑, 냉동기를 정해진 순서로 켜고 끕니다.', eq: E8,
  follow: {
    intro: `냉동기는 물이 흐르지 않을 때 켜면 망가집니다. 그래서 물길을 열고, 물을 돌리고, 열을 버릴 준비를 한 뒤에 켭니다. 끌 때는 반대 순서입니다. 로직이 커서 네 페이지로 나눕니다. ${seqGiven}`,
    start: () => onlyWiring(a8()),
    steps: [lookWiring('펌프와 밸브는 전선으로, 냉각탑과 냉동기는 제어반과 통신으로 연결되어 있습니다. 냉각탑과 냉동기의 내부 제어는 장비가 스스로 합니다.'),
      ...logicSteps(a8, [
        { title: '기동 조건', ids: 'pb1 lv lvs hot tho ed on', why: '서버실의 냉수밸브가 많이 열려 있다는 것은 찬물이 모자란다는 뜻입니다. R_TRIG는 5분이 된 순간에만 한 번 켜지므로, 사람이 정지한 뒤 저절로 다시 기동하는 일을 막습니다.' },
        { title: '정지 조건과 운전 기억', ids: 'cl tcl pb2 np vf off run wr', why: '“운전” 변수는 다른 페이지에서 읽어 씁니다. 변수를 쓰면 페이지 사이에 긴 선을 긋지 않아도 됩니다. “고장” 변수는 마지막 페이지에서 만들 것이므로, 그때까지 점검 결과에 오류가 보이는 것이 정상입니다.', help: 'g:pages' },
        { title: '밸브를 열고 30초', ids: 'r1 lso a1 t30 per pl', why: '열림 확인 뒤 30초를 더 기다려 배관의 흐름이 자리 잡게 합니다. 펌프 운전은 “펌프 정지 허가”가 올 때까지 기억해야 하므로 RS를 씁니다.' },
        { title: '냉수펌프', ids: 'pfb pol pok rs1 pp npf pg py', why: 'PROOF는 명령과 운전확인을 비교합니다. 15초 안에 확인이 없으면 FAIL, 정지 명령 뒤 10초가 지나도 돌고 있으면 SFAIL입니다. 과부하 신호는 b접점이라 정상일 때 ON이므로 운전확인과 AND로 묶습니다.', help: 'b:PROOF' },
        { title: '냉각수펌프', ids: 'wa wfb wol wok wp nwf wg wy', why: '냉수펌프의 운전확인을 받은 다음에 켭니다. 앞 장비의 “명령”이 아니라 “운전확인”을 조건으로 쓰는 것이 핵심입니다.' },
        { title: '차단밸브', ids: 'vo vy', why: '밸브는 가장 먼저 열고 가장 나중에 닫습니다. 펌프가 도는 동안 밸브를 닫으면 펌프와 배관에 무리가 갑니다. 그래서 펌프 운전확인이 하나라도 남아 있으면 열어 둡니다.' },
        { title: '냉각탑', ids: 'r2 wf2 ts crun ncr nr toff tl tc trun rs2 tp', why: '냉각수가 돌기 시작하면 켜고, 냉동기가 멈춘 것을 확인한 뒤 끕니다.' },
        { title: '냉동기', ids: 't60 pf2 cc cy cp', why: '냉각탑이 돈 뒤 1분을 기다리고, 두 펌프의 운전확인까지 모두 있을 때만 켭니다. 냉동기는 기동에 시간이 걸리므로 확인 제한을 5분으로 둡니다.' },
        { title: '후운전 2분', ids: 'ntr sd t120 wper', why: '냉동기를 끈 뒤에도 안에는 차가운 냉매가 남아 있습니다. 바로 물을 멈추면 남은 물이 얼 수 있어 펌프를 2분 더 돌립니다.' },
        { title: '고장과 경보', ids: 'fo wf so wso rb wrs vfo pf wfl vso as ay', why: '기동 실패는 운전을 멈추고, 정지 실패는 경보만 냅니다. 정지 실패 때는 운전확인이 남아 있어 다음 정지 단계로 넘어가지 않습니다.' }]),
      tryStep('기동 순서 보기', ['“운전”을 누르고 기동버튼을 누릅니다. 속도는 10배가 보기 좋습니다.', '동작 순서 표에서 차단밸브, 냉수펌프, 냉각수펌프, 냉각탑, 냉동기 순서를 확인합니다.'], '각 줄의 “원인”을 보면 앞 장비의 확인 신호가 다음 장비를 켰다는 것을 알 수 있습니다.', (_p, s) => did(s, 'C1.cmd', true) && did(s, 'C1.run', true)),
      tryStep('정지 순서 보기', ['정지버튼을 누릅니다.', '냉동기, 냉각탑, 펌프, 밸브 순서로 멈추는지, 펌프가 2분 더 도는지 확인합니다.'], '현장에서도 정지 시험은 끝까지 지켜봅니다. 후운전이 빠진 로직은 정지 버튼만 눌러 보고 돌아서면 놓칩니다.', (_p, s) => did(s, 'C1.cmd', true) && s.events.some(e => e.sig === 'V1.y' && !e.v && e.t > 60000)),
    ], answer: a8, cases: c8,
  },
  solo: { eq: E8, start: () => onlyWiring(a8()), seq: s8, hints: ['운전 상태를 RS로 기억하고 변수로 만들어 모든 페이지에서 씁니다.', '자동 기동은 TON 5분 뒤에 R_TRIG를 두어 한 번만 신호를 냅니다.', '펌프와 냉각탑은 RS로 기억합니다. 끄는 조건이 “운전이 아님”만이 아니라 “뒤 장비가 멈춘 것을 확인함”이기 때문입니다.', '펌프 정지 허가는 운전 아님, 냉동기 정지, 냉각탑 정지의 AND에 TON 2분입니다.'], cases: c8, answer: a8 },
  review: {
    seq: s8, intro: '업체가 제출한 냉동기 기동과 정지 로직입니다. 켜지는 순서뿐 아니라 꺼지는 순서와 정지한 뒤까지 시험하세요.', cases: c8,
    vendor: () => edit(a8(), (n, p) => { n.t120.pt = 5000; n.t120.note = '후운전'; unlink(p, 'ed', 'on'); p.edges.push({ id: 'tho-on-2', from: 'tho', to: 'on', port: '2', out: 'Q' }) }),
    defects: [{ title: '냉동기가 멈추자마자 펌프도 멈춤', cause: '후운전 시간이 2분이 아니라 5초입니다.', fix: '후운전을 120초로 고치고, 정지 시험을 밸브가 닫힐 때까지 진행하도록 요청합니다.' }, { title: '정지버튼을 눌러도 다시 기동함', cause: '5분 유지 타이머가 계속 켜진 채로 기동 조건에 바로 연결되어 있습니다.', fix: '자동 기동 신호를 켜지는 순간에만 한 번 나가게(R_TRIG) 바꾸도록 요청합니다.' }],
  },
}

// ── 과정 9 ───────────────────────────────────────────────────
const pumps = N.map(i => eq(`P${i}`, 'chp', `냉수펌프 ${i}호기`))
const E9 = [SS, RS, eq('DP1', 'dps', '냉수 차압'), ...pumps, sp('SP1', '차압 설정', 100, 50, 200, 'kPa'), sp('SP2', '감소 차압', 110, 50, 250, 'kPa'), AL]
const speedPage = (page: number, run: string): Row[] => pg(page, [
  vr('sr', run, 0, 0), ['dp', 'AI', 0, 1.2, [], { sig: 'DP1.p' }], ['dps', 'SCALE', 1.2, 1.2, ['dp'], { ...SC(250), note: '차압' }], ['sp1', 'HMI', 1.2, 2.4, [], { sig: 'SP1.v' }], ['pid', 'PID', 2.4, .6, ['sr', 'dps', 'sp1'], { note: '차압 제어', c: { DIR: 0, KP: .1, TI: 5, MN: 30, MX: 60 } }],
  ['br', 'LT', 1.2, 3.8, ['dp', -100], { note: '차압선 끊김', c: { 2: -100 } }], ['nb', 'NOT', 2.4, 3.8, ['br'], { note: '센서 정상' }], ['mv', 'MOVE', 3.7, .9, ['nb', 'pid'], { note: '마지막 정상 속도' }], vw('wsp', '펌프 속도', 4.9, .4, 'mv'), vw('wbr', '차압 이상', 3.7, 3.8, 'br'),
  ...N.map((i): Row => di(`gr${i}`, `P${i}.fb`, 3.7, 4.4 + i)), ['grp', 'PGRP', 5, 3.2, ['mv', 'gr1', 'gr2', 'gr3'], { note: '속도 맞추기' }],
  ...N.flatMap((i): Row[] => [[`os${i}`, 'SCALE', 6.3, 2 + i * 1.1, [`grp:S${i}`], { note: `${i}호기 속도 출력`, c: { IMAX: 60, OMAX: 16000 } }], [`oz${i}`, 'AO', 7.5, 2 + i * 1.1, [`os${i}`], { sig: `P${i}.hz` }]])])
const R9: Row[] = [
  ...pg(0, [di('ss', 'SS1.x', 0, 0), vw('wr', '운전', 1.2, 0, 'ss'), di('rb', 'PB3.x', 0, 1.2), vw('wrs', 'Reset', 1.2, 1.2, 'rb')]), ...speedPage(0, '운전').map(([a, b, x, y, f, e]): Row => [a, b, x, y + 2.6, f, e]),
  ...pg(1, [vr('v1', '운전', 0, 0), vr('vs', '펌프 속도', 0, 1.2), ['hi', 'GE', 1.2, .9, ['vs', 54], { note: '속도 90% 이상', c: { 2: 54 } }], ['lo', 'LE', 1.2, 2.2, ['vs', 30.5], { note: '최소 속도', c: { 2: 30.5 } }], ['d2', 'AI', 0, 3.4, [], { sig: 'DP1.p' }], ['ds2', 'SCALE', 1.2, 3.4, ['d2'], { ...SC(250), note: '차압(대수)' }], ['sp2', 'HMI', 1.2, 4.6, [], { sig: 'SP2.v' }], ['ov', 'GE', 2.4, 3.6, ['ds2', 'sp2'], { note: '차압 충분' }], ['sub', 'AND', 3.6, 2.4, ['lo', 'ov'], { note: '감소 조건' }], vr('vb', '차압 이상', 2.4, 5),
    ['stg', 'STAGE', 4.8, .6, ['v1', 'hi', 'sub', 'vb', 'sb:AV'], { note: '펌프 대수', c: { LK: 0 } }], ['sb', 'STBY', 6.1, .4, ['v1', '_', 'stg:N', 'f1:FAIL', 'f2:FAIL', 'f3:FAIL', 'h1', 'h2', 'h3'], { note: '예비기 절체' }],
    ...N.map((i): Row => [`h${i}`, 'HOURS', 4.8, 3.6 + i, [`ok${i}`], { note: `${i}호기 운전 시간` }])]),
  ...pg(2, [vr('vr', 'Reset', 0, 10), ...N.flatMap((i): Row[] => { const y = (i - 1) * 3.2; return [di(`fb${i}`, `P${i}.fb`, 0, y), di(`ol${i}`, `P${i}.ol`, 0, y + 1), [`ok${i}`, 'AND', 1.2, y + .2, [`fb${i}`, `ol${i}`], { note: `${i}호기 정상` }], [`f${i}`, 'PROOF', 2.6, y, [`sb:Q${i}`, `ok${i}`, '_', 'vr'], { note: `${i}호기 확인` }], [`y${i}`, 'DO', 4, y, [`sb:Q${i}`], { sig: `P${i}.y` }]] })]),
  ...pg(3, [['fa', 'OR', 1.4, 0, ['f1:FAIL', 'f2:FAIL', 'f3:FAIL'], { note: '펌프 고장' }], ['fs', 'OR', 1.4, 1.5, ['f1:SFAIL', 'f2:SFAIL', 'f3:SFAIL'], { note: '펌프 정지 실패' }], vr('cs', '펌프 속도', 0, 3), ['c1', 'GE', 1.4, 3, ['cs', 54], { note: '모두 90% 이상', c: { 2: 54 } }], ['c2', 'GE', 1.4, 4.2, ['stg:N', 'sb:AV'], { note: '더 켤 펌프 없음' }], ['c3', 'LT', 1.4, 5.4, ['ds2', 'sp1'], { note: '차압 부족' }], vr('cr', '운전', 1.4, 6.6), ['ca', 'AND', 2.8, 3.8, ['c1', 'c2', 'c3', 'cr'], { note: '용량 부족 조건' }], ['ct', 'TON', 4, 4, ['ca'], { pt: 300000, note: '5분 유지' }], vr('cb', '차압 이상', 2.8, 2.4), ['al', 'OR', 5.2, 1.2, ['fa', 'fs', 'cb', 'ct'], { note: '경보' }], ['az', 'DO', 6.4, 1.5, ['al'], { sig: 'AL1.y' }]]),
]
const a9 = () => auto(E9, R9, ['차압과 속도', '대수와 절체', '펌프 3대', '경보'], [], { cond: { 'cond.load': 45, 'cond.chw': 19.5 } })
const s9 = ['운전 스위치를 켜면 냉수펌프 1대를 기동하고, 차압이 설정값(100 kPa)이 되도록 30~60 Hz로 조절한다.', '속도 90%(54 Hz) 이상이 5분 유지되면 1대를 추가한다. 최소 속도에서 차압이 110 kPa 이상으로 5분 유지되면 1대를 정지한다. 1대는 항상 남긴다.', '새 펌프는 30 Hz에서 시작하고 기존 펌프는 속도를 낮추어 같은 속도로 맞춘다.', '기동 후 15초 안에 운전확인이 없거나 운전 중 3초 끊기면 고장으로 보고, 운전 시간이 적은 예비 펌프로 바꾼다.', '차압 센서가 끊어지면 마지막 정상 속도를 유지하고 대수를 바꾸지 않으며 경보를 낸다.', '모든 펌프가 90% 이상인데 차압이 5분 동안 부족하면 용량 부족 경보를 낸다.']
const on9: Case['acts'] = [[1, 'SS1.on', true]]
const c9: Case[] = [
  { name: '차압 제어', make: '운전하고 2분 기다림', expect: '1대 운전, 차압 100 kPa ±5', acts: on9, checks: [[120, 'dp', near(100, 5), 150], [120, 'P1.y', true], [120, 'P2.y', false]] },
  { name: '펌프 추가', make: '부하를 80%로 올림', expect: '5분 뒤 1대 추가', acts: [...on9, [60, 'cond.load', 80]], checks: [[340, 'P2.y', false], [420, 'P2.y', true], [600, 'dp', near(100, 6)]] },
  { name: '같은 속도로 맞추기', make: '추가 1분 뒤 두 펌프의 속도 비교', expect: '새 펌프와 기존 펌프가 같은 속도', acts: [...on9, [60, 'cond.load', 80]], checks: [[600, 'P1.hz', [36, 48]], [600, 'P2.hz', [36, 48]]] },
  { name: '펌프 감소', make: '2대 운전 중 부하를 30%로 내림', expect: '5분 뒤 1대 정지, 1대는 유지', acts: [...on9, [60, 'cond.load', 80], [700, 'cond.load', 30]], checks: [[690, 'P2.y', true], [900, 'P1.y', true], [900, 'P2.y', true], [1100, 'P1.y', false], [1100, 'P2.y', true]] },
  { name: '고장 때 절체', make: '운전 중 1호기 운전확인이 끊김', expect: '예비기 기동, 경보', acts: [...on9, [60, 'P1.nofb', true]], checks: [[70, 'P1.y', false], [70, 'P2.y', true], [70, 'AL1.y', true]] },
  { name: '차압 센서 단선', make: '운전 중 차압 신호선을 끊음', expect: '속도 유지, 경보', acts: [...on9, [120, 'cut:DP1.p', true]], checks: [[115, 'P1.hz', [35, 52]], [300, 'P1.hz', [35, 52]], [130, 'AL1.y', true]] },
  { name: '예비 펌프도 고장', make: '펌프 2대가 고장 난 상태에서 부하를 100%로 올림', expect: '추가하려다 실패해 경보, 1호기는 계속 운전', acts: [[0, 'P2.olf', true], [0, 'P3.olf', true], ...on9, [30, 'cond.load', 100]], checks: [[200, 'AL1.y', false], [400, 'AL1.y', true], [400, 'P1.y', true]] },
]
const l9: Lesson = {
  id: 'L9', no: 9, part, title: '펌프 제어와 페일세이프', goal: '차압으로 속도와 대수를 조절하고, 고장 나면 예비 펌프로 바꿉니다.', eq: E9,
  follow: {
    intro: `서버실의 냉수밸브가 많이 열리면 물이 더 필요하고, 공급관과 환수관의 압력 차이(차압)가 떨어집니다. 차압을 일정하게 지키면 필요한 만큼만 물을 보낼 수 있습니다. ${seqGiven}`,
    start: () => onlyWiring(a9()),
    steps: [lookWiring('펌프마다 기동, 운전확인, 과부하, 속도의 네 가지 신호가 있습니다.'),
      ...logicSteps(a9, [
        { title: '운전과 Reset 변수', ids: 'ss wr rb wrs', why: '여러 페이지에서 쓸 신호를 변수로 만들어 둡니다.', help: 'g:pages' },
        { title: '차압으로 속도 정하기', ids: 'sr dp dps sp1 pid', why: '차압이 설정보다 낮으면 빨리 돌려야 하므로 동작 방향은 “측정값이 낮으면 출력 증가”입니다. 최소 30 Hz보다 느리면 펌프가 열을 식히지 못하고 물도 제대로 밀지 못합니다.', help: 'g:pid' },
        { title: '센서가 끊어졌을 때', ids: 'br nb mv wsp wbr', why: '차압선이 끊어지면 값이 0으로 떨어져 펌프가 최고 속도로 올라갑니다. MOVE의 EN이 꺼지면 마지막 값을 그대로 붙들고 있으므로 정상일 때의 속도를 유지합니다. 고장 나도 안전한 쪽으로 가는 페일세이프입니다.' },
        { title: '속도 맞추기', ids: 'gr1 gr2 gr3 grp os1 oz1 os2 oz2 os3 oz3', why: '속도가 다른 펌프를 나란히 돌리면 약한 펌프는 물을 밀지 못하고 헛돕니다. PGRP는 새 펌프를 올리고 기존 펌프를 내려 같은 속도에서 만나게 합니다. 0~60 Hz를 0~16000으로 바꿔 내보냅니다.', help: 'b:PGRP' },
        { title: '증가와 감소 조건', ids: 'v1 vs hi lo d2 ds2 sp2 ov sub vb stg', why: 'STAGE가 조건이 5분 동안 이어졌는지 재고 대수를 하나씩 바꿉니다. 차압 이상일 때는 HOLD로 대수를 고정합니다. MX에는 다음 단계에서 쓸 수 있는 펌프 수를 연결합니다.', help: 'b:STAGE' },
        { title: '누가 돌지 정하기', ids: 'sb', why: 'STBY는 고장 나지 않은 펌프 가운데 운전 시간이 적은 것부터 고릅니다. AV는 쓸 수 있는 대수입니다.', help: 'b:STBY' },
        ...N.map(i => ({ title: `${i}호기 확인과 출력`, ids: `${i === 1 ? 'vr ' : ''}fb${i} ol${i} ok${i} f${i} y${i} h${i}`, why: i === 1 ? 'FAIL을 STBY의 F1에 연결하면 고장 난 펌프가 빠지고 예비기가 들어갑니다. HOURS로 운전 시간을 쌓아 H1에 연결합니다.' : `앞 단계와 같은 묶음을 ${i}호기에 만듭니다. 묶음을 여러 번 쓰게 되면 사용자 블록으로 만들어 두면 편합니다.`, help: i === 2 ? 'g:pages' : undefined })),
        { title: '경보', ids: 'fa fs cs c1 c2 c3 cr ca ct cb al az', why: '용량 부족은 고장이 아닙니다. 모두 최대로 도는데도 모자란다는 뜻이라 사람이 부하나 밸브를 확인해야 합니다.' }]),
      tryStep('펌프 추가와 절체', ['운전 스위치를 켜고 2분 동안 차압이 100 kPa 근처로 오는지 봅니다.', '냉열원 부하를 80%로 올리고, 60배속으로 펌프가 추가되는지 봅니다.', '추가되는 순간 두 펌프의 속도가 한곳에서 만나는지 추세 그래프로 봅니다.', '운전 중인 펌프 하나에 “운전확인 안 됨”을 넣어 예비기가 들어오는지 봅니다.'], '대수가 바뀌는 순간에 차압이 크게 흔들리지 않아야 좋은 제어입니다.', (_p, s) => N.filter(i => did(s, `P${i}.y`, true)).length >= 3 || (did(s, 'P2.y', true) && did(s, 'AL1.y', true)), 'g:trend'),
      tryStep('설정값 실험', ['“지금부터 비교”를 누르고 차압 설정을 120 kPa로 올립니다.', '펌프 속도가 얼마나 올라가는지 봅니다.', '추천값으로 되돌립니다.'], '차압 설정을 필요 이상으로 높이면 전기를 계속 낭비합니다. 커미셔닝에서 설정값을 따져 보는 이유입니다.', (_p, s) => s.events.some(e => e.sig === 'SP1.v'), 'g:trend'),
    ], answer: a9, cases: c9,
  },
  solo: { eq: E9, start: () => onlyWiring(a9()), seq: s9, hints: ['속도는 PID, 대수는 STAGE, 누가 돌지는 STBY, 속도 맞추기는 PGRP가 맡습니다.', 'PID의 동작 방향은 “측정값이 낮으면 출력 증가”, 비례값 0.1, 적분 시간 5초에서 시작합니다.', 'STBY의 AV를 STAGE의 MX로 되돌리면 고장 난 펌프만큼 최대 대수가 줄어듭니다.', '펌프마다 운전확인과 과부하를 AND로 묶어 PROOF에 넣고, FAIL을 STBY의 F 단자에 연결합니다.', '센서 단선 때 속도를 붙드는 데는 MOVE를 씁니다.'], cases: c9, answer: a9 },
  review: {
    seq: s9, intro: '업체가 제출한 냉수펌프 로직입니다. 대수가 늘 때와 줄 때, 센서가 끊어졌을 때를 모두 시험하세요.', cases: c9,
    vendor: () => edit(a9(), (n, p) => { p.edges = p.edges.map(e => e.to === 'mv' && e.port === 'EN' ? { ...e, from: 'sr', out: undefined } : e); n.stg.c = { ...n.stg.c, TS: 30 } }),
    defects: [{ title: '차압선이 끊어지면 펌프가 최고 속도로 올라감', cause: '마지막 속도를 붙드는 블록이 센서 정상 신호가 아니라 운전 신호에 연결되어 있어 단선 때도 계산값을 그대로 내보냅니다.', fix: '속도 유지 조건에 센서 정상 신호를 연결하고, 단선 시험을 다시 진행하도록 요청합니다.' }, { title: '부하가 잠깐 줄어도 펌프가 바로 정지함', cause: '감소 유지 시간이 5분이 아니라 30초입니다.', fix: '감소 유지 시간을 300초로 고치도록 요청합니다.' }],
  },
}

// ── 과정 10 ──────────────────────────────────────────────────
const towers = N.map(i => eq(`T${i}`, 'tower', `냉각탑 ${i}호기`))
const E10 = [SS, RS, eq('TC1', 'tcw', '냉각수 출구온도'), ...towers, sp('SP1', '냉각수 온도 설정', 25, 18, 32, '℃'), AL]
const towerPages = (p1: number, p2: number, run: string, sp1 = 'SP1.v', t = 'T'): Row[] => [
  ...pg(p1, [vr('tr', run, 0, 0), ['cw', 'AI', 0, 1.2, [], { sig: 'TC1.t' }], ['cws', 'SCALE', 1.2, 1.2, ['cw'], { ...SC(50), note: '냉각수 온도' }], ['tsp', 'HMI', 1.2, 2.6, [], { sig: sp1 }], ['tpid', 'PID', 2.5, .6, ['tr', 'cws', 'tsp'], { note: '팬 속도 제어', c: { KP: 10, TI: 120, MN: 30 } }], ...N.map((i): Row => [`ts${i}`, 'CO', 3.9, (i - 1) * 1, ['tpid'], { sig: `${t}${i}.spd` }]),
    ['thi', 'GE', 3.9, 3.2, ['tpid', 90], { note: '팬 90% 이상', c: { 2: 90 } }], ['thot', 'GT', 3.9, 4.4, ['cws', 'tsp'], { note: '냉각수 더움' }], ['tadd', 'AND', 5.1, 3.6, ['thi', 'thot'], { note: '냉각탑 증가' }], ['tlo', 'LE', 3.9, 5.8, ['tpid', 30.5], { note: '팬 최소 속도', c: { 2: 30.5 } }], ['tcold', 'LT', 3.9, 7, ['cws', 'tsp'], { note: '냉각수 차가움' }], ['tsub', 'AND', 5.1, 6.2, ['tlo', 'tcold'], { note: '냉각탑 감소' }], vr('tch', '냉각탑 통신 이상', 5.1, 7.6),
    ['tstg', 'STAGE', 6.4, 3.6, ['tr', 'tadd', 'tsub', 'tch', 'tsb:AV'], { note: '냉각탑 대수', c: { LK: 0 } }], ['tsb', 'STBY', 7.7, 3.2, ['tr', '_', 'tstg:N', 'tf1:FAIL', 'tf2:FAIL', 'tf3:FAIL', 'th1', 'th2', 'th3'], { note: '냉각탑 절체' }]]),
  ...pg(p2, [vr('trs', 'Reset', 0, 8.4), ...N.flatMap((i): Row[] => { const y = (i - 1) * 2.7; return [ci(`tu${i}`, `${t}${i}.run`, 0, y), [`tf${i}`, 'PROOF', 1.4, y, [`tsb:Q${i}`, `tu${i}`, `tn${i}`, 'trs'], { note: `냉각탑 ${i} 확인`, c: { STOP: 30 } }], [`tc${i}`, 'CO', 2.8, y - .2, [`tsb:Q${i}`], { sig: `${t}${i}.cmd` }], [`th${i}`, 'HOURS', 2.8, y + .9, [`tu${i}`], { note: `냉각탑 ${i} 운전 시간` }], ci(`tk${i}`, `${t}${i}.ok`, 4.2, y), [`tn${i}`, 'NOT', 5.4, y, [`tk${i}`], { note: `냉각탑 ${i} 응답 없음` }]] }),
    ['tno', 'OR', 6.6, 2.4, ['tn1', 'tn2', 'tn3'], { note: '냉각탑 응답 없음' }], vw('wtno', '냉각탑 통신 이상', 7.8, 1.6, 'tno'), ['tnt', 'TON', 7.8, 2.9, ['tno'], { pt: 10000, note: '10초 확인' }], ['tal', 'OR', 9, 3.4, ['tnt', 'tf1:FAIL', 'tf2:FAIL', 'tf3:FAIL', 'tf1:SFAIL', 'tf2:SFAIL', 'tf3:SFAIL'], { note: '냉각탑 경보' }]])]
const R10: Row[] = [...pg(0, [di('ss', 'SS1.x', 0, 9), vw('wr', '운전', 1.2, 9, 'ss'), di('rb', 'PB3.x', 0, 10.2), vw('wrs', 'Reset', 1.2, 10.2, 'rb')]), ...towerPages(0, 1, '운전'), ...pg(1, [['az', 'DO', 10.2, 3.8, ['tal'], { sig: 'AL1.y' }]])]
const a10 = () => auto(E10, R10, ['온도와 대수', '냉각탑 3대'], [], { cond: { 'cond.load': 40 } })
const s10 = ['운전 스위치를 켜면 냉각탑 1대를 기동하고, 냉각수 출구온도가 25℃가 되도록 팬 속도를 30~100%로 조절한다.', '냉각수가 25℃보다 높고 팬이 90% 이상인 상태가 5분 유지되면 1대를 추가한다.', '냉각수가 25℃보다 낮고 팬이 최소 속도인 상태가 5분 유지되면 1대를 정지한다. 1대는 항상 남긴다.', '기동 후 15초 안에 운전 상태가 오지 않으면 경보를 내고 예비 냉각탑으로 바꾼다.', '통신이 10초 동안 끊기면 경보를 낸다. 끊긴 동안에는 대수를 바꾸지 않고 현재 운전을 유지한다.']
const c10: Case[] = [
  { name: '온도 제어', make: '부하 40%로 30분 운전', expect: '1대로 25℃ ±1', acts: on9, checks: [[1800, 'cw', near(25, 1), 1900], [1800, 'T1.cmd', true], [1800, 'T2.cmd', false]] },
  { name: '냉각탑 추가', make: '부하를 100%로 올림', expect: '한 대로 모자라 5분 뒤 추가', acts: [...on9, [600, 'cond.load', 100]], checks: [[590, 'T2.cmd', false], [1700, 'T2.cmd', true], [3300, 'cw', near(25, 1.5)]] },
  { name: '냉각탑 감소', make: '2대 운전 중 부하를 20%로 내림', expect: '한 대로 줄고 한 대는 유지', acts: [...on9, [60, 'cond.load', 100], [1800, 'cond.load', 20]], checks: [[1790, 'T2.cmd', true], [3600, 'T1.cmd', false], [3600, 'T2.cmd', true]] },
  { name: '기동 실패 절체', make: '1호기가 기동하지 않는 상태에서 운전', expect: '15초 뒤 2호기 기동, 경보', acts: [[0, 'T1.nostart', true], ...on9], checks: [[12, 'T2.cmd', false], [20, 'T2.cmd', true], [20, 'T1.cmd', false], [20, 'AL1.y', true]] },
  { name: '통신 끊김', make: '운전 중 1호기 통신선을 분리', expect: '10초 뒤 경보, 다른 냉각탑으로 넘기지 않음', acts: [...on9, [60, 'T1.nocom', true]], checks: [[67, 'AL1.y', false], [75, 'AL1.y', true], [300, 'T2.cmd', false], [300, 'T1.cmd', true]] },
]
const l10: Lesson = {
  id: 'L10', no: 10, part, title: '냉각탑 대수제어', goal: '냉각수 온도를 지키면서 팬 속도와 냉각탑 대수를 함께 조절합니다.', eq: E10,
  follow: {
    intro: `냉각탑은 냉동기가 버린 열을 외기로 내보냅니다. 팬을 빠르게 돌리는 것과 대수를 늘리는 것 중 무엇이 먼저인지가 이 과정의 핵심입니다. ${seqGiven}`,
    start: () => onlyWiring(a10()),
    steps: [lookWiring('냉각탑은 통신으로 연결됩니다. 운전 명령과 팬 속도를 보내고, 운전 상태와 경보를 읽습니다.'),
      ...logicSteps(a10, [
        { title: '운전과 Reset 변수', ids: 'ss wr rb wrs', why: '두 번째 페이지에서도 쓸 신호입니다.' },
        { title: '팬 속도 제어', ids: 'tr cw cws tsp tpid ts1 ts2 ts3', why: '세 냉각탑에 같은 속도를 보냅니다. 멈춘 냉각탑은 속도를 받아도 돌지 않습니다. 물 온도는 천천히 변하므로 적분 시간을 120초로 길게 둡니다.', help: 'g:pid' },
        { title: '증가와 감소 조건', ids: 'thi thot tadd tlo tcold tsub', why: '팬 속도로 먼저 맞추고, 팬이 한계에 닿았을 때만 대수를 바꿉니다. 온도 조건을 함께 보는 것은 팬이 90%라도 온도가 이미 맞으면 더 켤 필요가 없기 때문입니다.' },
        { title: '대수와 절체', ids: 'tch tstg tsb', why: '통신이 끊긴 동안에는 오래된 값으로 판단하게 되므로 HOLD로 대수를 고정합니다.', help: 'b:STAGE' },
        ...N.map(i => ({ title: `냉각탑 ${i}호기`, ids: `${i === 1 ? 'trs ' : ''}tu${i} tk${i} tn${i} tf${i} tc${i} th${i}`, why: i === 1 ? 'PROOF의 INH에 “응답 없음”을 연결합니다. 통신이 끊겨 상태를 모르는 것을 냉각탑 고장으로 잘못 판단하지 않게 합니다.' : `같은 묶음을 ${i}호기에 만듭니다.` })),
        { title: '통신 이상과 경보', ids: 'tno wtno tnt tal az', why: '대수 고정은 바로 시작하고, 경보는 10초를 기다립니다. 응답을 한두 번 놓치는 일은 흔하기 때문입니다.' }]),
      tryStep('부하를 올려 보기', ['운전 스위치를 켭니다.', '냉열원 부하를 100%로 올리고 60배속으로 봅니다.', '팬 속도가 먼저 오르고, 90%를 넘긴 뒤 냉각탑이 추가되는지 추세 그래프로 확인합니다.'], '추가되면 팬 속도가 내려가고 온도가 안정됩니다. 전력은 팬 하나를 100%로 돌리는 것보다 둘을 천천히 돌릴 때 적게 듭니다.', (_p, s) => N.filter(i => s.field(`T${i}.cmd`)).length >= 2, 'g:trend'),
      tryStep('설정 온도 실험', ['“지금부터 비교”를 누르고 냉각수 온도 설정을 23℃로 내립니다.', '팬 속도와 대수가 어떻게 달라지는지 봅니다.', '추천값으로 되돌립니다.'], '설정을 외기 온도 가까이 내리면 팬을 아무리 돌려도 닿을 수 없습니다.', (_p, s) => s.events.some(e => e.sig === 'SP1.v'), 'g:trend'),
    ], answer: a10, cases: c10,
  },
  solo: { eq: E10, start: () => onlyWiring(a10()), seq: s10, hints: ['PID는 냉방 방향, 비례값 10, 적분 시간 120초, 최소 출력 30에서 시작합니다.', '증가 조건은 “팬 90% 이상”과 “설정보다 더움”의 AND, 감소 조건은 “팬 최소”와 “설정보다 차가움”의 AND입니다.', '통신 정상(ok)을 뒤집어 PROOF의 INH, STAGE의 HOLD, 10초 타이머에 씁니다.'], cases: c10, answer: a10 },
  review: {
    seq: s10, intro: '업체가 제출한 냉각탑 로직입니다. 늘어나는 조건과 줄어드는 조건, 통신이 끊겼을 때를 확인하세요.', cases: c10,
    vendor: () => edit(a10(), (n, p) => { n.tcold.type = 'GT'; for (const i of N) unlink(p, `tn${i}`, `tf${i}`); n.tnt.pt = 10000; p.edges = p.edges.filter(e => !(e.from === 'tk1' && e.to === 'tn1')); p.edges.push({ id: 'tk2-tn1', from: 'tk2', to: 'tn1', port: 'IN', out: 'Q' }) }),
    defects: [{ title: '부하가 줄어도 냉각탑이 줄지 않음', cause: '감소 조건의 비교 방향이 거꾸로(GT)입니다. 최소 속도이면서 설정보다 더운 상태는 거의 생기지 않습니다.', fix: '감소 조건을 “설정보다 낮음”(LT)으로 고치도록 요청합니다.' }, { title: '1호기 통신이 끊겨도 경보가 없음', cause: '1호기 응답 감시에 2호기의 통신 상태가 연결되어 있습니다.', fix: '호기별로 통신선을 하나씩 분리해 각각 경보가 나는지 다시 시험하도록 요청합니다.' }],
  },
}

// ── 과정 11 ──────────────────────────────────────────────────
const chs = N.map(i => eq(`C${i}`, 'chiller', `냉동기 ${i}호기`)), cwps = N.map(i => eq(`W${i}`, 'cwp', `냉각수펌프 ${i}호기`))
const E11 = [SS, RS, eq('TS1', 'tchw', '냉수 공급온도'), ...N.flatMap(i => [chs[i - 1], pumps[i - 1], cwps[i - 1]]), AL]
const stagePage = (page: number, run: string): Row[] => pg(page, [
  vr('cr', run, 0, 0), ['tw', 'AI', 0, 1.2, [], { sig: 'TS1.t' }], ['tws', 'SCALE', 1.2, 1.2, ['tw'], { ...SC(50), note: '냉수 온도' }], ['cup', 'GE', 2.4, .8, ['tws', 21], { note: '21℃ 이상', c: { 2: 21 } }], ['cdn', 'LE', 2.4, 2, ['tws', 19], { note: '19℃ 이하', c: { 2: 19 } }], vr('chd', '냉동기 통신 이상', 2.4, 3.2),
  ['stg', 'STAGE', 3.7, .4, ['cr', 'cup', 'cdn', 'chd', 'sb:AV'], { note: '냉동기 대수' }], ['sb', 'STBY', 5, .2, ['cr', '_', 'stg:N', 'sf1', 'sf2', 'sf3', 'h1', 'h2', 'h3'], { note: '세트 절체' }], ...N.flatMap((i): Row[] => [[`h${i}`, 'HOURS', 3.7, 3 + i, [`cu${i}`], { note: `냉동기 ${i} 운전 시간` }], vw(`ws${i}`, `세트 ${i}`, 6.4, i - 1, `sb:Q${i}`)]),
  ['ta', 'ALM', 2.4, 5.2, ['tws', 25, 15], { note: '냉수 온도 경보', c: { HI: 25, LO: 15, DB: .5, DLY: 60 } }]])
/** 한 세트: 펌프 두 대를 돌리고, 확인되면 1분 뒤 냉동기. 정지하면 펌프는 2분 더 돈다. */
const setPage = (page: number, i: number, permit?: string): Row[] => pg(page, [
  vr(`q${i}`, `세트 ${i}`, 0, 0), [`po${i}`, 'TOF', 1.2, 0, [`q${i}`], { pt: 120000, note: `펌프 ${i} 후운전` }], [`ps${i}`, 'DO', 2.6, -.5, [`po${i}`], { sig: `P${i}.y` }], [`wsy${i}`, 'DO', 2.6, .5, [`po${i}`], { sig: `W${i}.y` }],
  di(`xa${i}`, `P${i}.fb`, 0, 1.6), di(`xb${i}`, `P${i}.ol`, 0, 2.6), di(`xc${i}`, `W${i}.fb`, 0, 3.6), di(`xd${i}`, `W${i}.ol`, 0, 4.6), [`pk${i}`, 'AND', 1.2, 2.4, [`xa${i}`, `xb${i}`, `xc${i}`, `xd${i}`], { note: `펌프 ${i} 정상` }], [`pt${i}`, 'TON', 2.6, 2.2, [`pk${i}`], { pt: 60000, note: `1분 지연 ${i}` }],
  ...(permit ? [vr(`pm${i}`, permit, 2.6, 3.4)] : []), [`cc${i}`, 'AND', 3.9, 1.6, [`q${i}`, `pt${i}`, `pk${i}`, ...(permit ? [`pm${i}`] : [])], { note: `냉동기 ${i} 조건` }], [`cy${i}`, 'CO', 5.2, 1.2, [`cc${i}`], { sig: `C${i}.cmd` }],
  ci(`cu${i}`, `C${i}.run`, 3.9, 3.6), vr(`rr${i}`, 'Reset', 3.9, 4.6), ci(`ck${i}`, `C${i}.ok`, 1.2, 6), [`cn${i}`, 'NOT', 2.6, 6, [`ck${i}`], { note: `냉동기 ${i} 응답 없음` }],
  [`pp${i}`, 'PROOF', 5.2, 4.6, [`po${i}`, `pk${i}`, '_', `rr${i}`], { note: `펌프 ${i} 확인` }], [`cp${i}`, 'PROOF', 5.2, 2.4, [`cc${i}`, `cu${i}`, `cn${i}`, `rr${i}`], { note: `냉동기 ${i} 확인`, c: { START: 300, STOP: 60 } }], [`sf${i}`, 'OR', 6.6, 3.2, [`cp${i}:FAIL`, `pp${i}:FAIL`], { note: `세트 ${i} 고장` }]])
const chAlarm = (page: number): Row[] => pg(page, [['cno', 'OR', 0, 0, ['cn1', 'cn2', 'cn3'], { note: '냉동기 응답 없음' }], vw('wcn', '냉동기 통신 이상', 1.3, -.4, 'cno'), ['cnt', 'TON', 1.3, .8, ['cno'], { pt: 10000, note: '10초 확인(냉동기)' }], ['cal', 'OR', 2.6, .6, ['cnt', 'sf1', 'sf2', 'sf3', 'ta:H', 'ta:L'], { note: '냉동기 경보' }], ['csf', 'OR', 2.6, 3, ['cp1:SFAIL', 'cp2:SFAIL', 'cp3:SFAIL', 'pp1:SFAIL', 'pp2:SFAIL', 'pp3:SFAIL'], { note: '정지 실패' }]])
const R11: Row[] = [...pg(0, [di('ss', 'SS1.x', 0, 7.6), vw('wr', '운전', 1.2, 7.6, 'ss'), di('rb', 'PB3.x', 0, 8.8), vw('wrs', 'Reset', 1.2, 8.8, 'rb')]), ...stagePage(0, '운전'), ...N.flatMap(i => setPage(i, i)), ...chAlarm(4), ...pg(4, [['al', 'OR', 4, 1.4, ['cal', 'csf'], { note: '경보' }], ['az', 'DO', 5.2, 1.4, ['al'], { sig: 'AL1.y' }]])]
const a11 = () => auto(E11, R11, ['대수제어', '세트 1', '세트 2', '세트 3', '경보'], ['.hz'], { cond: { 'cond.load': 35 } })
const s11 = ['냉동기, 냉수펌프, 냉각수펌프 한 대씩을 한 세트로 본다. 운전 스위치를 켜면 1세트를 기동한다.', '냉수 온도 21℃ 이상이 5분 유지되면 1세트를 추가하고, 추가 후 15분 동안은 정지를 막는다.', '냉수 온도 19℃ 이하가 5분 유지되고 정지 억제가 끝났으면 1세트를 정지한다. 1세트는 항상 남긴다.', '세트 안에서는 두 펌프를 먼저 기동하고, 운전확인 1분 뒤 냉동기를 기동한다. 정지할 때 펌프는 2분 더 돈다.', '펌프 15초, 냉동기 5분 안에 운전확인이 없거나 운전 중 끊기면 그 세트를 빼고 예비 세트를 기동한다. Reset 후 예비로 돌아온다.', '냉수 온도가 25℃를 넘거나 15℃보다 낮으면 경보를 낸다. 통신이 끊기면 대수를 바꾸지 않고 10초 뒤 경보를 낸다.']
const c11: Case[] = [
  { name: '1세트 기동', make: '운전 스위치를 켬', expect: '펌프 먼저, 1분 뒤 냉동기', acts: on9, checks: [[5, 'P1.y', true], [5, 'W1.y', true], [40, 'C1.cmd', false], [75, 'C1.cmd', true], [75, 'C2.cmd', false]] },
  { name: '세트 추가', make: '부하를 80%로 올림', expect: '21℃ 이상 5분 뒤 2세트', acts: [...on9, [120, 'cond.load', 80]], checks: [[300, 'P2.y', false], [900, 'C2.cmd', true]] },
  { name: '정지 억제', make: '추가된 직후 부하를 20%로 내림', expect: '19℃ 이하 5분이 지나도 15분 동안은 2세트 유지', acts: [...on9, [120, 'cond.load', 80], [700, 'cond.load', 20]], checks: [[1250, 'C1.cmd', true], [1250, 'C2.cmd', true]] },
  { name: '세트 감소', make: '정지 억제가 끝난 뒤까지 기다림', expect: '1세트로 줄고 1세트는 유지', acts: [...on9, [120, 'cond.load', 80], [700, 'cond.load', 20]], checks: [[2400, 'C1.cmd', false], [2400, 'C2.cmd', true], [2400, 'P1.y', false]] },
  { name: '펌프 후운전', make: '운전 중 스위치를 끔', expect: '냉동기는 바로, 펌프는 2분 뒤 정지', acts: [...on9, [300, 'SS1.on', false]], checks: [[303, 'C1.cmd', false], [410, 'P1.y', true], [430, 'P1.y', false]] },
  { name: '냉동기 고장', make: '운전 중 1호기 이상 발생', expect: '1세트를 빼고 예비 세트 기동, 경보', acts: [...on9, [200, 'C1.olf', true]], checks: [[210, 'C1.cmd', false], [210, 'P2.y', true], [280, 'C2.cmd', true], [210, 'AL1.y', true]] },
  { name: '통신 끊김', make: '운전 중 1호기 통신선을 분리하고 부하를 올림', expect: '경보, 끊긴 동안 대수를 바꾸지 않음', acts: [...on9, [200, 'C1.nocom', true], [210, 'cond.load', 80]], checks: [[215, 'AL1.y', true], [900, 'P2.y', false]] },
]
const l11: Lesson = {
  id: 'L11', no: 11, part, title: '냉동기 대수제어', goal: '냉수 온도를 보고 냉동기와 펌프를 한 세트씩 늘리고 줄입니다.', eq: E11,
  follow: {
    intro: `냉동기는 자주 켜고 끄면 수명이 줄어듭니다. 그래서 온도가 충분히 오래 벗어났을 때만 바꾸고, 한 번 켜면 한동안 끄지 않습니다. ${seqGiven}`,
    start: () => onlyWiring(a11()),
    steps: [lookWiring('냉동기 1대에 냉수펌프와 냉각수펌프가 한 대씩 붙어 있습니다. 세 세트 가운데 한 세트는 예비입니다. 펌프 속도는 이 과정에서 다루지 않으므로 인버터 자체 설정(45 Hz)으로 돕니다.'),
      ...logicSteps(a11, [
        { title: '운전과 Reset 변수', ids: 'ss wr rb wrs', why: '세트마다 페이지를 나누므로 변수로 전달합니다.' },
        { title: '온도로 대수 정하기', ids: 'cr tw tws cup cdn chd stg', why: '21℃와 19℃ 사이는 아무것도 하지 않는 구간입니다. STAGE의 정지 억제 900초는 새 냉동기가 자리 잡기도 전에 다시 끄는 일을 막습니다.', help: 'b:STAGE' },
        { title: '세트 고르기', ids: 'sb ws1 ws2 ws3', why: 'STBY가 고른 세트를 변수로 만들어 세트 페이지로 보냅니다. 고장 신호와 운전 시간은 세트를 만들면서 연결합니다.', help: 'b:STBY' },
        ...N.flatMap(i => [{ title: `세트 ${i}: 펌프와 냉동기`, ids: `q${i} po${i} ps${i} wsy${i} xa${i} xb${i} xc${i} xd${i} pk${i} pt${i} cc${i} cy${i}`, why: i === 1 ? 'TOF 하나로 펌프의 “먼저 켜고 나중에 끄기”가 됩니다. 켜질 때는 바로, 꺼질 때는 2분 늦게 반응하기 때문입니다.' : `세트 1과 같은 모양입니다. 세트 1의 블록을 모두 골라 복사하면 빠릅니다. 붙인 뒤 포인트와 변수 이름을 ${i}호기로 바꾸세요.`, help: i === 2 ? 'g:pages' : undefined },
          { title: `세트 ${i}: 고장 판정`, ids: `cu${i} rr${i} ck${i} cn${i} pp${i} cp${i} sf${i} h${i}`, why: i === 1 ? '펌프나 냉동기 하나라도 고장이면 세트 전체를 뺍니다. 냉동기만 돌거나 펌프만 도는 세트는 쓸모가 없기 때문입니다.' : `고장 신호는 STBY의 F${i}, 운전 시간은 H${i}로 돌아갑니다.` }]),
        { title: '경보', ids: 'ta cno wcn cnt cal csf al az', why: '냉수 온도 경보는 60초를 기다립니다. 대수가 바뀔 때 잠깐 흔들리는 것은 정상입니다.' }]),
      tryStep('세트 추가 보기', ['운전 스위치를 켜고, 냉열원 부하를 80%로 올립니다.', '60배속으로 냉수 온도가 21℃를 넘고 5분 뒤 세트가 추가되는지 봅니다.', '바로 부하를 20%로 내리고, 15분이 지나기 전에는 줄지 않는지 봅니다.'], '정지 억제가 없는 로직은 부하가 흔들릴 때마다 냉동기를 켰다 끕니다.', (_p, s) => N.filter(i => did(s, `C${i}.cmd`, true)).length >= 2 && s.events.some(e => /C\d\.cmd/.test(e.sig) && !e.v)),
    ], answer: a11, cases: c11,
  },
  solo: { eq: E11, start: () => onlyWiring(a11()), seq: s11, hints: ['STAGE의 기본값이 증가 5분, 감소 5분, 정지 억제 15분입니다.', '펌프는 TOF 2분으로, 냉동기는 펌프 정상 TON 1분으로 순서를 만듭니다.', '세트 하나를 완성한 뒤 복사해 두 번 더 씁니다.', '통신 이상은 PROOF의 INH와 STAGE의 HOLD 두 곳에 필요합니다.'], cases: c11, answer: a11 },
  review: {
    seq: s11, intro: '업체가 제출한 냉동기 대수제어 로직입니다. 늘어나는 것만 보지 말고, 줄어드는 시점과 정지할 때 펌프를 끝까지 지켜보세요.', cases: c11,
    vendor: () => edit(a11(), n => { n.stg.c = { LK: 0 }; for (const i of N) n[`po${i}`].pt = 1000 }),
    defects: [{ title: '추가한 냉동기를 바로 다시 정지함', cause: '정지 억제 시간이 0으로 되어 있습니다.', fix: '세트 추가 후 15분 동안 정지를 막도록 정지 억제 900초를 적용해 달라고 요청합니다.' }, { title: '냉동기와 펌프가 거의 함께 멈춤', cause: '펌프 후운전이 2분이 아니라 1초입니다.', fix: '펌프 후운전 120초를 적용하고, 세 세트 모두 다시 시험하도록 요청합니다.' }],
  },
}

// ── 과정 12 ──────────────────────────────────────────────────
const E12 = [SS, RS, eq('PB4', 'button', '수동 교대 버튼'), ...N.map(i => eq(`M${i}`, 'switch', `${i}호기 정비 스위치`)), ...chs, sp('SP1', '운전 대수', 2, 1, 3, '대'), AL]
const R12: Row[] = [
  ...pg(0, [di('ss', 'SS1.x', 0, 0), ['sch', 'SCHED', 0, 1.2, [], { note: '월요일 10시', c: { DAY: 1 } }], di('pb', 'PB4.x', 0, 2.4), ['nx', 'OR', 1.3, 1.5, ['sch', 'pb'], { note: '교대 신호' }], ['num', 'HMI', 1.3, 3, [], { sig: 'SP1.v' }], ['sb', 'STBY', 2.7, .3, ['ss', 'nx', 'num', 'x1', 'x2', 'x3', 'h1', 'h2', 'h3'], { note: '운전 순위', pt: 60000 }],
    ['ne', 'LT', 4.2, 4.4, ['sb:AV', 'num'], { note: '장비 부족' }]]),
  ...pg(1, [di('rb', 'PB3.x', 0, 9.2), ...N.flatMap((i): Row[] => { const y = (i - 1) * 3; return [ci(`u${i}`, `C${i}.run`, 0, y), [`c${i}`, 'CO', 1.4, y - .3, [`sb:Q${i}`], { sig: `C${i}.cmd` }], [`f${i}`, 'PROOF', 1.4, y + .7, [`sb:Q${i}`, `u${i}`, '_', 'rb'], { note: `${i}호기 확인`, c: { START: 45, STOP: 60 } }], di(`m${i}`, `M${i}.x`, 1.4, y + 2.1), [`x${i}`, 'OR', 2.8, y + .9, [`f${i}:FAIL`, `m${i}`], { note: `${i}호기 제외` }], [`h${i}`, 'HOURS', 2.8, y - .3, [`u${i}`], { note: `${i}호기 운전 시간` }]] }),
    ['al', 'OR', 4.2, 3, ['f1:FAIL', 'f2:FAIL', 'f3:FAIL', 'ne'], { note: '경보' }], ['az', 'DO', 5.4, 3.2, ['al'], { sig: 'AL1.y' }]])]
const a12 = () => auto(E12, R12, ['스케줄과 순위', '냉동기 3대'], [], { cond: { 'cond.load': 70 } })
const s12 = ['냉각은 24시간 연속이다. 운전 스위치가 켜져 있으면 설정한 대수(기본 2대)를 항상 운전한다.', '매주 월요일 10:00에 운전 시간이 가장 많은 냉동기와 가장 적은 냉동기를 교대한다. 수동 교대 버튼으로도 교대할 수 있다.', '교대할 때는 새 냉동기를 먼저 기동하고 60초 동안 함께 운전한 뒤 기존 냉동기를 정지한다.', '정비 스위치가 켜진 냉동기는 순위에서 뺀다. 운전 중이었다면 예비기로 바꾼다.', '45초 안에 운전하지 않는 냉동기는 제외하고 예비기를 기동하며 경보를 낸다. Reset 후 순위로 돌아온다.', '쓸 수 있는 냉동기가 설정 대수보다 적으면 경보를 낸다.']
const y12 = (t: number, ...v: boolean[]): Case['checks'] => v.map((x, i) => [t, `C${i + 1}.cmd`, x])
const c12: Case[] = [
  { name: '2대 연속 운전', make: '운전 스위치를 켬', expect: '1, 2호기 운전', acts: on9, checks: y12(60, true, true, false) },
  { name: '월요일 10시 교대', make: '09:55에 운전을 시작해 10:00을 지남', expect: '3호기를 먼저 켜고 60초 뒤 한 대 정지', acts: [[0, 'clock', 595], ...on9], checks: [...y12(290, true, true, false), ...y12(330, true, true, true), ...y12(370, true, false, true)] },
  { name: '화요일에는 교대 안 함', make: '화요일 09:55에 시작', expect: '교대하지 않음', acts: [[0, 'clock', 1440 + 595], ...on9], checks: y12(330, true, true, false) },
  { name: '수동 교대', make: '수동 교대 버튼을 누름', expect: '새 냉동기를 먼저 켜고 교대', acts: [...on9, ...press(200, 'PB4')], checks: [...y12(230, true, true, true), ...y12(270, true, false, true)] },
  { name: '정비 제외', make: '운전 중 1호기 정비 스위치를 켬', expect: '1호기 정지, 3호기 투입', acts: [...on9, [100, 'M1.on', true]], checks: y12(105, false, true, true) },
  { name: '정비 중 교대', make: '3호기 정비 중에 10:00이 됨', expect: '3호기를 켜지 않고 현재 운전 유지', acts: [[0, 'clock', 595], [0, 'M3.on', true], ...on9], checks: y12(330, true, true, false) },
  { name: '기동 실패', make: '3호기가 기동하지 않는 상태에서 수동 교대', expect: '3호기를 빼고 1, 2호기로 돌아옴, 경보', acts: [[0, 'C3.nostart', true], ...on9, ...press(100, 'PB4')], checks: [...y12(200, true, true, false), [200, 'AL1.y', true]] },
  { name: '장비 부족', make: '2대를 정비로 돌림', expect: '1대 운전, 경보', acts: [...on9, [60, 'M1.on', true], [60, 'M2.on', true]], checks: [[70, 'C3.cmd', true], [70, 'AL1.y', true]] },
]
const l12: Lesson = {
  id: 'L12', no: 12, part, title: '스케줄 제어', goal: '냉각을 멈추지 않으면서 정해진 시간에 운전 장비를 교대합니다.', eq: E12,
  follow: {
    intro: `사무실 건물의 스케줄은 켜고 끄는 시간이지만, 데이터센터는 24시간 돌아야 하므로 “누가 돌지”를 바꾸는 시간입니다. 장비를 고르게 쓰면 고장이 한꺼번에 오는 것을 막습니다. ${seqGiven}`,
    start: () => onlyWiring(a12()),
    steps: [lookWiring('냉동기 3대는 통신으로, 정비 스위치와 버튼은 전선으로 연결되어 있습니다.'),
      ...logicSteps(a12, [
        { title: '교대 신호', ids: 'sch pb nx', why: 'SCHED는 10:00부터 10:01까지 켜집니다. STBY는 NEXT가 켜지는 순간만 보므로 1분 동안 켜져 있어도 한 번만 교대합니다.' },
        { title: '운전 순위', ids: 'ss num sb', why: '교대할 때는 운전 시간이 많은 장비를 빼고 적은 장비를 넣습니다. 겹치는 시간 60초는 냉동기가 기동하는 데 걸리는 시간보다 길어야 합니다.', help: 'b:STBY' },
        ...N.map(i => ({ title: `냉동기 ${i}호기`, ids: `${i === 1 ? 'rb ' : ''}u${i} c${i} f${i} m${i} x${i} h${i}`, why: i === 1 ? '고장이나 정비 중 하나라도 해당하면 순위에서 뺍니다. 정비 중인 장비가 갑자기 돌면 사람이 다칠 수 있으므로, 정비 제외는 스케줄보다 우선합니다. 실제 정비 때는 이와 별도로 전원을 차단하고 잠금장치를 겁니다.' : `같은 묶음을 ${i}호기에 만듭니다.` })),
        { title: '경보', ids: 'ne al az', why: '예비가 모자라다는 것은 한 대만 더 고장 나면 냉각이 부족해진다는 뜻입니다.' }]),
      tryStep('교대 보기', ['“시각 맞추기”를 월요일 09:59로 바꾸고 운전 스위치를 켭니다.', '10:00에 예비 냉동기가 먼저 켜지고 60초 뒤 한 대가 꺼지는지 봅니다.', '운전 중인 냉동기의 정비 스위치를 켜서 예비기로 바뀌는지 봅니다.'], '교대 시험은 온도 그래프를 함께 봅니다. 교대하는 동안 냉수 온도가 튀지 않아야 합니다.', (_p, s) => s.events.some(e => e.cause.includes('겹침 시간 종료')) && N.some(i => did(s, `M${i}.x`, true))),
    ], answer: a12, cases: c12,
  },
  solo: { eq: E12, start: () => onlyWiring(a12()), seq: s12, hints: ['SCHED와 수동 버튼을 OR로 묶어 STBY의 NEXT에 연결합니다.', '고장(FAIL)과 정비 스위치를 OR로 묶어 F 단자에 연결합니다.', 'STBY의 AV가 설정 대수보다 작은지 LT로 비교하면 장비 부족을 알 수 있습니다.'], cases: c12, answer: a12 },
  review: {
    seq: s12, intro: '업체가 제출한 스케줄 교대 로직입니다. 평일과 월요일, 정비 중일 때를 나누어 시험하세요.', cases: c12,
    vendor: () => edit(a12(), (n, p) => { n.sch.c = { DAY: 0 }; unlink(p, 'm3', 'x3') }),
    defects: [{ title: '매일 10:00에 교대함', cause: '스케줄의 요일이 월요일이 아니라 매일로 되어 있습니다.', fix: '교대 요일을 월요일로 바꾸고, 다른 요일에 교대하지 않는지도 시험하도록 요청합니다.' }, { title: '3호기는 정비 중에도 기동함', cause: '3호기 정비 스위치가 제외 조건에 연결되지 않았습니다.', fix: '정비 스위치를 제외 조건에 연결하도록 요청합니다. 안전과 관련된 항목이므로 세 대 모두 다시 시험합니다.' }],
  },
}

// ── 과정 13 ──────────────────────────────────────────────────
const E13 = [SS, eq('PB1', 'button', '모드 전환 승인 버튼'), RS, eq('TC1', 'tcw', '냉각수 출구온도'), eq('V1', 'hxv', '열교환기 밸브'), eq('V2', 'chbv', '냉동기 우회밸브'), eq('P1', 'chp', '냉수펌프'), eq('W1', 'cwp', '냉각수펌프'), eq('T1', 'tower', '냉각탑'), eq('C1', 'chiller', '냉동기'), eq('AL2', 'lamp', '모드 전환 요청등'), AL, eq('D1', 'disp', '냉방 모드', { min: 0, max: 3 })]
const modePage = (page: number, done: string, ack: string, rst: string): Row[] => pg(page, [
  ['mt', 'AI', 0, 0, [], { sig: 'TC1.t' }], ['ms', 'SCALE', 1.2, 0, ['mt'], { ...SC(50), note: '냉각수 온도(모드)' }], ['md', 'MODE', 2.6, .2, ['ms', ack, done, rst], { note: '냉방 모드' }],
  ['hxo', 'OR', 4, .2, ['md:FREE', 'md:PART'], { note: '열교환기 사용' }], ['hy', 'DO', 5.2, .2, ['hxo'], { sig: 'V1.y' }], ['by', 'DO', 5.2, 1.4, ['md:FREE'], { sig: 'V2.y' }], ['mch', 'NOT', 4, 2.6, ['md:FREE'], { note: '냉동기 허가' }], ['rq', 'DO', 5.2, 3.8, ['md:REQ'], { sig: 'AL2.y' }], ['mv1', 'HMO', 4, 4.4, ['md:M'], { sig: 'D1.v' }]])
const R13: Row[] = [
  di('ack', 'PB1.x', 0, 1.2), di('rst', 'PB3.x', 0, 2.4), ...modePage(0, 'dn', 'ack', 'rst'),
  ...pg(1, [di('hop', 'V1.lso', 0, 0), di('hcl', 'V1.lsc', 0, 1), di('bop', 'V2.lso', 0, 2), di('bcl', 'V2.lsc', 0, 3), ci('cu', 'C1.run', 0, 4), ['ncu', 'NOT', 1.2, 4, ['cu'], { note: '냉동기 정지' }],
    ['d1', 'AND', 2.6, 0, ['md:FREE', 'hop', 'bop', 'ncu'], { note: '프리쿨링 확인' }], ['d2', 'AND', 2.6, 2, ['md:PART', 'hop', 'bcl', 'cu'], { note: '부분 냉방 확인' }], ['d3', 'AND', 2.6, 4, ['md:FULL', 'hcl', 'bcl', 'cu'], { note: '전체 냉방 확인' }], ['dn', 'OR', 4, 2, ['d1', 'd2', 'd3'], { note: '전환 완료' }]]),
  ...pg(2, [di('ss', 'SS1.x', 0, 0), ['pof', 'TOF', 1.2, 0, ['ss'], { pt: 120000, note: '펌프 후운전' }], ['py', 'DO', 2.6, -.4, ['pof'], { sig: 'P1.y' }], ['wy', 'DO', 2.6, .6, ['pof'], { sig: 'W1.y' }], di('pf', 'P1.fb', 0, 1.8), di('po', 'P1.ol', 0, 2.8), di('wf', 'W1.fb', 0, 3.8), di('wo', 'W1.ol', 0, 4.8), ['pk', 'AND', 1.2, 2.8, ['pf', 'po', 'wf', 'wo'], { note: '펌프 정상' }],
    ['tcc', 'AND', 2.6, 2, ['ss', 'pk', 'mch'], { note: '냉각탑 조건' }], ['tcy', 'CO', 3.9, 1.6, ['tcc'], { sig: 'T1.cmd' }], ['td', 'TON', 2.6, 3.6, ['pk'], { pt: 60000, note: '1분 지연' }], ['ccc', 'AND', 3.9, 3, ['ss', 'td', 'pk', 'mch'], { note: '냉동기 조건' }], ['ccy', 'CO', 5.2, 3, ['ccc'], { sig: 'C1.cmd' }],
    ['cp', 'PROOF', 5.2, 4.2, ['ccc', 'cu', '_', 'rst'], { note: '냉동기 확인', c: { START: 300, STOP: 60 } }], ['pp', 'PROOF', 3.9, 5.2, ['pof', 'pk', '_', 'rst'], { note: '펌프 확인' }], ['al', 'OR', 6.6, 4.4, ['md:FAIL', 'cp:FAIL', 'pp:FAIL'], { note: '경보' }], ['az', 'DO', 7.8, 4.6, ['al'], { sig: 'AL1.y' }]])]
const a13 = () => auto(E13, R13, ['모드 선택', '전환 확인', '펌프와 냉동기'], ['.hz', '.spd'], { cond: { 'cond.load': 30 } })
const s13 = ['냉방 모드는 프리쿨링, 부분 기계 냉방, 전체 기계 냉방의 세 가지다. 처음에는 부분 기계 냉방으로 시작한다.', '냉각수 온도가 20℃ 미만이면 프리쿨링, 20~26.5℃면 부분, 28℃ 이상이면 전체 기계 냉방이 알맞다. 26.5~28℃에서는 현재 모드를 유지한다.', '알맞은 모드가 5분 동안 지금 모드와 다르면 전환 요청등을 켠다. 운영자가 승인 버튼을 눌러야 전환한다.', '프리쿨링: 열교환기 밸브와 냉동기 우회밸브를 열고 냉동기와 냉각탑 팬을 세운다. 냉수펌프와 냉각수펌프는 계속 돈다.', '부분: 열교환기 밸브를 열고 냉동기를 운전한다. 전체: 열교환기 밸브를 닫고 냉동기를 운전한다. 두 모드에서 우회밸브는 닫는다.', '승인 뒤 60초 안에 밸브와 냉동기 상태가 모드와 맞지 않으면 경보를 낸다.']
const c13: Case[] = [
  { name: '부분 냉방으로 시작', make: '외기 20℃에서 운전', expect: '열교환기 밸브 열림, 냉동기 운전', acts: on9, checks: [[90, 'V1.y', true], [90, 'V2.y', false], [90, 'C1.cmd', true], [90, 'T1.cmd', true]] },
  { name: '승인 전에는 유지', make: '외기를 5℃로 내리고 승인하지 않음', expect: '요청등만 켜지고 모드 유지', acts: [...on9, [100, 'cond.oa', 5]], checks: [[1500, 'AL2.y', true], [1500, 'D1.v', [2, 2]], [1500, 'C1.cmd', true]] },
  { name: '프리쿨링 전환', make: '요청이 켜진 뒤 승인', expect: '냉동기와 냉각탑 팬 정지, 펌프는 계속', acts: [...on9, [100, 'cond.oa', 5], ...press(1500, 'PB1')], checks: [[1505, 'D1.v', [1, 1]], [1510, 'C1.cmd', false], [1510, 'T1.cmd', false], [1510, 'V2.y', true], [1700, 'W1.y', true], [1700, 'P1.y', true], [1700, 'AL1.y', false]] },
  { name: '프리쿨링 냉각', make: '프리쿨링으로 1시간 운전', expect: '냉동기 없이 냉수 22℃ 이하', acts: [...on9, [100, 'cond.oa', 2], ...press(1500, 'PB1')], checks: [[5000, 'chw', [5, 22]], [5000, 'C1.cmd', false]] },
  { name: '전체 냉방 전환', make: '외기를 32℃로 올리고 승인', expect: '열교환기 밸브 닫힘, 냉동기 운전', acts: [...on9, [100, 'cond.oa', 32], ...press(1800, 'PB1')], checks: [[1830, 'V1.y', false], [1830, 'C1.cmd', true], [1830, 'D1.v', [3, 3]]] },
  { name: '전환 확인 실패', make: '우회밸브가 고착된 상태에서 프리쿨링 승인', expect: '60초 뒤 경보', acts: [...on9, [50, 'V2.stuck', true], [100, 'cond.oa', 5], ...press(1500, 'PB1')], checks: [[1550, 'AL1.y', false], [1570, 'AL1.y', true]] },
]
const l13: Lesson = {
  id: 'L13', no: 13, part, title: '프리쿨링', goal: '외기가 차가울 때 냉동기 없이 식히고, 안전하게 모드를 바꿉니다.', eq: E13,
  follow: {
    intro: `겨울에는 외기로 식은 냉각수만으로도 냉수를 식힐 수 있습니다. 냉각수 순환펌프만 돌리고, 밸브로 냉각수를 열교환기에 보내 냉수의 열을 가져갑니다. 냉동기를 쉬게 하니 전기를 크게 아낍니다. ${seqGiven}`,
    start: () => onlyWiring(a13()),
    steps: [lookWiring('열교환기 밸브를 열면 냉각수와 냉수가 열교환기에서 만납니다. 냉동기 우회밸브를 열면 냉수가 쉬고 있는 냉동기를 지나지 않고 바로 갑니다.'),
      ...logicSteps(a13, [
        { title: '모드 고르기', ids: 'mt ms ack rst md', why: 'MODE는 온도로 알맞은 모드를 찾고, 5분 동안 이어지면 REQ로 알립니다. ACK가 들어와야 실제로 바꿉니다. 자동으로 바꾸지 않는 것은 밸브와 냉동기가 한꺼번에 움직여 사람이 지켜봐야 하기 때문입니다.', help: 'b:MODE' },
        { title: '모드에 맞는 밸브', ids: 'hxo hy by mch rq mv1', why: '프리쿨링은 열교환기만, 부분은 열교환기와 냉동기, 전체는 냉동기만 씁니다. 그래서 열교환기 밸브는 “프리쿨링이거나 부분”일 때 엽니다.', help: 'g:modes' },
        { title: '전환되었는지 확인', ids: 'hop hcl bop bcl cu ncu d1 d2 d3 dn', why: '명령만 내고 끝내지 않고, 밸브의 위치 신호와 냉동기 상태가 모드와 맞는지 모드마다 따로 확인합니다. 60초 안에 맞지 않으면 MODE가 FAIL을 냅니다.' },
        { title: '펌프', ids: 'ss pof py wy pf po wf wo pk', why: '모든 모드에서 두 펌프는 계속 돕니다. 프리쿨링에서는 냉각수펌프가 가장 중요한 장비입니다.' },
        { title: '냉각탑과 냉동기', ids: 'tcc tcy td ccc ccy', why: '“냉동기 허가”가 꺼지는 프리쿨링에서는 냉각탑 팬과 냉동기가 함께 멈춥니다. 팬이 없어도 물이 냉각탑을 흐르며 식습니다.' },
        { title: '확인과 경보', ids: 'cp pp al az', why: '모드 전환 실패, 냉동기 고장, 펌프 고장을 모아 경보를 냅니다.' }]),
      tryStep('겨울 만들기', ['운전 스위치를 켜고 냉동기가 돌 때까지 기다립니다.', '외기 온도를 5℃로 내립니다. 60배속으로 전환 요청등이 켜질 때까지 봅니다.', '모드 전환 승인 버튼을 누릅니다.', '냉동기와 냉각탑이 멈추고, 냉수 온도가 계속 유지되는지 봅니다.'], '전환 순간에 냉수 온도가 얼마나 오르는지가 커미셔닝의 확인 항목입니다.', (_p, s) => s.field('D1.v') === 1 && did(s, 'V2.y', true), 'g:modes'),
    ], answer: a13, cases: c13,
  },
  solo: { eq: E13, start: () => onlyWiring(a13()), seq: s13, hints: ['MODE 블록의 기본값이 이 시퀀스와 같습니다.', '열교환기 밸브는 FREE와 PART의 OR, 우회밸브는 FREE, 냉동기 허가는 FREE의 NOT입니다.', '모드마다 있어야 할 상태를 AND로 만들고, 세 개를 OR로 모아 DONE에 연결합니다.'], cases: c13, answer: a13 },
  review: {
    seq: s13, intro: '업체가 제출한 프리쿨링 로직입니다. 모드가 바뀐 뒤 어떤 장비가 돌고 어떤 장비가 멈춰야 하는지 표로 적어 놓고 비교하세요.', cases: c13,
    vendor: () => edit(a13(), (n, p) => { unlink(p, 'mch', 'tcc'); n.tcc.n = 2; p.edges = p.edges.filter(e => !(e.from === 'bop' && e.to === 'd1')); n.d1.n = 4; p.edges.push({ id: 'hop-d1-3', from: 'hop', to: 'd1', port: '3', out: 'Q' }) }),
    defects: [{ title: '프리쿨링에서 냉각탑 팬이 계속 돎', cause: '냉각탑 조건에 냉동기 허가(프리쿨링 아님)가 빠져 있습니다.', fix: '프리쿨링에서는 냉각탑 팬을 정지하도록 조건을 추가해 달라고 요청합니다.' }, { title: '우회밸브가 열리지 않아도 전환 완료로 봄', cause: '프리쿨링 확인 조건에 우회밸브 열림 대신 열교환기 밸브 열림이 두 번 들어가 있습니다.', fix: '우회밸브 열림 신호를 확인 조건에 넣고, 밸브를 고착시켜 경보가 나는지 다시 시험하도록 요청합니다.' }],
  },
}

// ── 과정 14 ──────────────────────────────────────────────────
const E14 = [SS, RS, eq('PW1', 'power', '전원'), eq('P1', 'chp', '냉수펌프'), eq('C1', 'chiller', '냉동기 1호기'), eq('C2', 'chiller', '냉동기 2호기'), eq('TK1', 'tank', '버퍼탱크 1 온도'), eq('TK2', 'tank', '버퍼탱크 2 온도'), eq('BV1', 'byv', '바이패스밸브 1'), eq('BV2', 'byv', '바이패스밸브 2'), eq('AL2', 'lamp', '완전정전 표시등'), AL]
const outagePage = (page: number, run: string, off: string[]): Row[] => pg(page, [
  di('mn', 'PW1.main', 0, 0), di('gn', 'PW1.gen', 0, 1), di('ct', 'PW1.ctl', 0, 2), ['nm', 'NOT', 2.4, 0, ['pw'], { note: '전원 없음' }], ['nc', 'NOT', 1.2, 2, ['ct'], { note: '제어전원 이상' }], ['t10', 'TON', 3.5, 0, ['nm'], { pt: 10000, note: '10초 이상 정전' }], ['big', 'OR', 4.7, .6, ['t10', 'nc'], { note: '완전정전 판정' }], ['pw', 'OR', 1.2, .4, ['mn', 'gn'], { note: '전원 있음' }],
  ['fo', 'RS', 6.2, .4, ['big', 'rt'], { note: '완전정전 기억' }], vw('wfo', '완전정전', 7.4, .4, 'fo'), ['foy', 'DO', 7.4, 1.6, ['fo'], { sig: 'AL2.y' }],
  ['back', 'AND', 3.6, 3, ['fo', 'pw', 'ct', ...off], { note: '복전, 냉동기 정지' }], ['rt', 'TON', 4.9, 3, ['back'], { pt: 110000, note: '복전 110초 지연' }], vr('or', run, 6.2, 4), ['nfo', 'NOT', 7.4, 3, ['fo'], { note: '정전 아님' }], ['go', 'AND', 8.6, 3.2, ['or', 'nfo'], { note: '냉동기 운전 허가' }], vw('wgo', '냉동기 운전', 9.8, 3.2, 'go'),
  ['inh', 'OR', 7.4, 4.4, ['fo', 'nm'], { note: '감시 멈춤' }], vw('winh', '감시 멈춤', 8.6, 4.4, 'inh')])
const R14: Row[] = [
  ...outagePage(0, '운전', ['n1', 'n2']), di('ss', 'SS1.x', 0, 5.6), vw('wr', '운전', 1.2, 5.6, 'ss'), di('rb', 'PB3.x', 0, 6.8), vw('wrs', 'Reset', 1.2, 6.8, 'rb'),
  ...pg(1, [vr('g', '냉동기 운전', 0, 0), vr('rs', 'Reset', 0, 1.2), vr('fv', '감시 멈춤', 0, 2.4), ['c1', 'CO', 2.6, -.4, ['g'], { sig: 'C1.cmd' }], ci('u1', 'C1.run', 0, 3.6), ['n1', 'NOT', 1.3, 4.6, ['u1'], { note: '1호기 정지' }], ['p1', 'PROOF', 2.6, .8, ['g', 'u1', 'fv', 'rs'], { note: '1호기 확인', c: { START: 60, STOP: 60 } }],
    ['d30', 'TON', 4, .8, ['p1:OK'], { pt: 30000, note: '30초 간격' }], ['nx', 'OR', 5.2, 1.2, ['d30', 'p1:FAIL'], { note: '다음 냉동기 차례' }], ['ng', 'NOT', 4, 2.4, ['g'], { note: '운전 끝남' }], ['lt', 'RS', 6.4, 1.6, ['nx', 'ng'], { note: '차례 기억' }], ['q2', 'AND', 7.6, .4, ['g', 'lt'], { note: '2호기 조건' }], ['c2', 'CO', 8.8, .4, ['q2'], { sig: 'C2.cmd' }], ci('u2', 'C2.run', 6.4, 3.4), ['n2', 'NOT', 7.6, 4.2, ['u2'], { note: '2호기 정지' }], ['p2', 'PROOF', 8.8, 2, ['q2', 'u2', 'fv', 'rs'], { note: '2호기 확인', c: { START: 60, STOP: 60 } }]]),
  ...pg(2, [vr('r3', '운전', 0, 0), ['py', 'DO', 1.3, 0, ['r3'], { sig: 'P1.y' }], di('pf', 'P1.fb', 0, 1.2), di('po', 'P1.ol', 0, 2.2), ['pk', 'AND', 1.3, 1.4, ['pf', 'po'], { note: '냉수펌프 정상' }], ['pp', 'PROOF', 2.6, .6, ['r3', 'pk', '_', 'r3s'], { note: '냉수펌프 확인' }], vr('r3s', 'Reset', 1.3, 2.8),
    ...[1, 2].flatMap((i): Row[] => [[`k${i}`, 'AI', 0, 2.4 + i * 1.6, [], { sig: `TK${i}.t` }], [`ks${i}`, 'SCALE', 1.3, 2.4 + i * 1.6, [`k${i}`], { ...SC(50), note: `탱크 ${i} 온도` }], [`kh${i}`, 'HYST', 2.6, 2.4 + i * 1.6, [`ks${i}`, 21, 18], { note: `탱크 ${i} 소진`, c: { ON: 21, OFF: 18 } }]]),
    ['rdy', 'AND', 2.6, 7.4, ['p1:OK', 'p2:OK'], { note: '냉동기 2대 운전' }], ['re1', 'AND', 4, 4, ['kh1', 'rdy'], { note: '탱크 1 식히기' }], ['ne1', 'NOT', 5.2, 4.6, ['re1'], { note: '탱크 1 끝남' }], ['re2', 'AND', 6.4, 5.2, ['kh2', 'rdy', 'ne1'], { note: '탱크 2 식히기' }], ['b2', 'DO', 5.2, 3.4, ['re1'], { sig: 'BV2.y' }], ['b1', 'DO', 7.6, 5.4, ['re2'], { sig: 'BV1.y' }],
    ['al', 'OR', 4, .6, ['p1:FAIL', 'p2:FAIL', 'pp:FAIL', 'fv3'], { note: '경보' }], vr('fv3', '완전정전', 2.6, 2.2), ['az', 'DO', 5.2, .8, ['al'], { sig: 'AL1.y' }]])]
const a14 = () => auto(E14, R14, ['정전 판단', '냉동기 순차 기동', '펌프와 버퍼탱크'], ['.hz', '.lso', '.lsc'], { cond: { 'cond.load': 45 } })
const s14 = ['운전 스위치를 켜면 냉수펌프와 냉동기 1호기를 기동하고, 1호기 운전확인 30초 뒤 2호기를 기동한다.', '상용이나 비상발전기 전원이 10초 안에 돌아오고 제어전원이 정상이면 순간정전으로 보고 기존 운전을 그대로 유지한다.', '정전이 10초 이상이거나 제어전원에 이상이 있으면 완전정전으로 보고 냉동기 운전 명령을 끊는다. 경보를 낸다.', '완전정전 중에도 UPS 전원을 쓰는 냉수펌프는 계속 돌리고, 바이패스밸브는 닫아 버퍼탱크의 냉수를 부하에 보낸다.', '상용이나 비상발전기 전원이 들어오고 냉동기가 모두 정지한 상태가 110초 이어지면 냉동기를 차례로 다시 기동한다. 60초 안에 운전하지 않으면 경보를 내고 다음 냉동기로 넘어간다.', '탱크 온도가 21℃ 이상이면 소진으로 본다. 냉동기 2대가 운전하면 한 대는 부하, 한 대는 탱크를 맡아 18℃까지 식힌다. 탱크 1을 먼저 식히고, 식히지 않는 탱크의 바이패스밸브를 연다.']
const c14: Case[] = [
  { name: '순차 기동', make: '운전 스위치를 켬', expect: '1호기, 운전확인 30초 뒤 2호기', acts: on9, checks: [[5, 'C1.cmd', true], [50, 'C2.cmd', false], [70, 'C2.cmd', true]] },
  { name: '순간정전', make: '운전 중 6초 동안 정전', expect: '냉동기 명령 유지', acts: [...on9, [200, 'PW1.out', true], [206, 'PW1.out', false]], checks: [[204, 'C1.cmd', true], [215, 'C1.cmd', true], [204, 'C2.cmd', true], [215, 'AL2.y', false], [260, 'C2.cmd', true]] },
  { name: '완전정전', make: '정전이 계속됨', expect: '10초 뒤 냉동기 명령 정지, 냉수펌프는 계속', acts: [...on9, [200, 'PW1.out', true]], checks: [[208, 'AL2.y', false], [214, 'AL2.y', true], [214, 'C1.cmd', false], [300, 'P1.y', true], [300, 'BV1.y', false], [300, 'AL1.y', true]] },
  { name: '발전기 복전', make: '정전 60초 뒤 비상발전기 투입', expect: '110초 뒤 1호기, 이어서 2호기', acts: [...on9, [200, 'PW1.out', true], [260, 'PW1.genon', true]], checks: [[360, 'C1.cmd', false], [375, 'C1.cmd', true], [380, 'C2.cmd', false], [440, 'C2.cmd', true]] },
  { name: '복전 기동 실패', make: '복전할 때 1호기가 기동하지 않음', expect: '60초 뒤 경보, 2호기로 넘어감', acts: [...on9, [200, 'PW1.out', true], [220, 'C1.nostart', true], [260, 'PW1.genon', true]], checks: [[380, 'C2.cmd', false], [440, 'C2.cmd', true], [440, 'AL1.y', true]] },
  { name: '탱크 되살리기', make: '긴 정전으로 탱크가 21℃를 넘은 뒤 복전', expect: '탱크 1부터 식히고, 끝나면 탱크 2', acts: [...on9, [200, 'PW1.out', true], [1000, 'PW1.genon', true]], checks: [[1250, 'BV2.y', true], [1250, 'BV1.y', false], [2700, 'BV2.y', false], [2700, 'BV1.y', false], [2700, 'TK1.t', [16, 20.9]], [2700, 'TK2.t', [16, 20.9]]] },
]
const l14: Lesson = {
  id: 'L14', no: 14, part, title: '버퍼탱크와 정전', goal: '짧은 정전과 긴 정전을 구분하고, 정전 중에도 냉각을 이어 갑니다.', eq: E14,
  follow: {
    intro: `서버는 UPS로 정전을 버티지만 냉동기는 멈춥니다. 냉동기가 다시 돌 때까지 몇 분 동안은 버퍼탱크에 담아 둔 냉수로 버팁니다. ${seqGiven}`,
    start: () => onlyWiring(a14()),
    steps: [lookWiring('전원 신호 3점, 냉수펌프, 냉동기 2대, 버퍼탱크 2대와 바이패스밸브가 있습니다. 냉수펌프는 UPS 전원이라 정전에도 돕니다.'),
      ...logicSteps(a14, [
        { title: '운전과 Reset 변수', ids: 'ss wr rb wrs', why: '세 페이지에서 함께 쓸 신호입니다.' },
        { title: '정전 구분하기', ids: 'mn gn pw nm ct nc t10 big', why: '몇 초짜리 순간정전마다 냉동기를 처음부터 다시 기동하면 오히려 냉각이 오래 끊깁니다. 10초를 기준으로 나눕니다. 제어전원이 나갔다 왔다면 상태를 믿을 수 없으므로 완전정전으로 봅니다.' },
        { title: '완전정전 기억', ids: 'fo wfo foy', why: '전원이 돌아와도 정해진 순서가 끝날 때까지 정전 상태를 기억합니다. 끄는 조건은 뒤에서 연결합니다.' },
        { title: '정전 중 감시 멈춤', ids: 'inh winh', why: '정전으로 멈춘 냉동기를 운전 확인 감시가 고장으로 판정하면, 전원이 돌아와도 고장 상태로 남습니다. 그래서 전원이 없는 순간부터 복전 순서가 끝날 때까지 감시를 멈춥니다.' },
        { title: '냉동기 1호기', ids: 'g rs fv c1 u1 n1 p1', why: 'PROOF의 INH에 “감시 멈춤”을 연결해, 정전으로 멈춘 것을 고장으로 잘못 보지 않게 합니다. “냉동기 운전” 변수는 뒤에서 만듭니다.' },
        { title: '냉동기 2호기', ids: 'd30 nx ng lt q2 c2 u2 n2 p2', why: '한 번 차례가 오면 RS로 기억합니다. 순간정전 때 1호기 상태가 잠깐 사라져도 2호기 명령이 끊기지 않게 하기 위해서입니다. 냉동기는 기동할 때 전류를 많이 씁니다. 비상발전기에 한꺼번에 물리면 발전기가 버티지 못할 수 있어 한 대씩 켭니다. 1호기가 실패해도 2호기로 넘어갑니다.' },
        { title: '복전 110초', ids: 'back rt or nfo go wgo', why: '전원이 막 돌아온 직후에는 전압이 흔들리고 다른 설비도 함께 기동합니다. 냉동기가 완전히 멈춘 것을 확인하고 110초를 기다립니다.' },
        { title: '냉수펌프', ids: 'r3 py pf po pk r3s pp', why: '펌프 명령에는 정전 조건을 넣지 않습니다. 정전 중에도 돌아야 탱크의 냉수가 서버실로 갑니다.' },
        { title: '탱크 소진 판단', ids: 'k1 ks1 kh1 k2 ks2 kh2', why: '21℃에 켜지고 18℃에 꺼지는 히스테리시스로 “식혀야 하는 탱크”를 표시합니다.' },
        { title: '탱크 되살리기', ids: 'rdy re1 ne1 re2 b2 b1', why: '바이패스밸브를 닫으면 냉수가 탱크를 지나고, 열면 탱크를 건너뜁니다. 탱크 1을 식히는 동안에는 탱크 2를 건너뛰게 열어, 부하로 가는 물이 더운 탱크를 지나지 않게 합니다.' },
        { title: '경보', ids: 'fv3 al az', why: '정전은 사람이 바로 알아야 하는 사건입니다.' }]),
      tryStep('순간정전과 완전정전', ['운전 스위치를 켜고 냉동기 2대가 돌 때까지 기다립니다.', '“정전”을 눌렀다가 5초 안에 해제합니다. 냉동기 명령이 그대로인지 봅니다.', '다시 “정전”을 누르고 그대로 둡니다. 10초 뒤 완전정전 표시등이 켜지고 냉동기 명령이 꺼지는지, 냉수펌프는 도는지 봅니다.', '“비상발전기 투입”을 누르고 110초 뒤 순서대로 켜지는지 봅니다.'], '정전 시험은 데이터센터 통합 시험(L5)의 핵심입니다. 냉수 온도가 정전 중 얼마나 오르는지도 함께 기록합니다.', (_p, s) => { const i = s.events.findIndex(e => e.sig === 'AL2.y' && e.v); return i > 0 && s.events.slice(i).some(e => e.sig === 'C1.cmd' && e.v) }, 'g:outage'),
    ], answer: a14, cases: c14,
  },
  solo: { eq: E14, start: () => onlyWiring(a14()), seq: s14, hints: ['“전원 없음”에 TON 10초를 걸어 순간정전을 걸러 냅니다.', '완전정전은 RS로 기억하고, 복전 조건에 TON 110초를 걸어 끕니다.', '2호기의 조건은 “1호기 확인 30초 뒤” 또는 “1호기 실패”입니다.', '탱크 1을 식힐 때 여는 것은 바이패스밸브 2입니다.'], cases: c14, answer: a14 },
  review: {
    seq: s14, intro: '업체가 제출한 정전 대응 로직입니다. 정전을 짧게, 길게 만들고 복전할 때의 순서까지 확인하세요.', cases: c14,
    vendor: () => edit(a14(), (n, p) => { n.t10.pt = 1000; unlink(p, 'p1', 'nx') }),
    defects: [{ title: '몇 초짜리 정전에도 냉동기를 정지함', cause: '정전 구분 시간이 10초가 아니라 1초입니다.', fix: '구분 시간을 10초로 고치고, 5초 정전 시험을 추가하도록 요청합니다.' }, { title: '1호기가 실패하면 2호기도 켜지지 않음', cause: '“1호기 실패”가 2호기 조건에 연결되지 않았습니다.', fix: '1호기 실패 때 다음 냉동기로 넘어가는 조건을 추가하도록 요청합니다.' }],
  },
}

// ── 과정 15 ──────────────────────────────────────────────────
const E15 = [eq('PS1', 'button', '냉열원 기동버튼'), eq('PS2', 'stop', '냉열원 정지버튼'), eq('PA1', 'button', '모드 전환 승인 버튼'), eq('PR1', 'button', '냉열원 Reset 버튼'), eq('PW1', 'power', '전원'), eq('LV1', 'loadv', '부하측 냉수밸브 개도'), eq('TS1', 'tchw', '냉수 공급온도'), eq('TC1', 'tcw', '냉각수 출구온도'), eq('DP1', 'dps', '냉수 차압'),
  eq('V1', 'hxv', '열교환기 밸브'), eq('V2', 'chbv', '냉동기 우회밸브'), ...N.flatMap(i => [chs[i - 1], pumps[i - 1], cwps[i - 1]]), ...towers, eq('TK1', 'tank', '버퍼탱크 1 온도'), eq('TK2', 'tank', '버퍼탱크 2 온도'), sp('SP1', '차압 설정', 100, 50, 200, 'kPa'), sp('SP3', '냉각수 온도 설정', 25, 18, 32, '℃'), eq('D1', 'disp', '냉방 모드', { min: 0, max: 3 }), eq('AL2', 'lamp', '모드 전환 요청등'), eq('AL3', 'lamp', '완전정전 표시등'), eq('AL9', 'lamp', '냉열원 종합 경보등')]
const R15: Row[] = [
  ...pg(0, [di('pb1', 'PS1.x', 0, 0), ['lv', 'AI', 0, 1.2, [], { sig: 'LV1.v' }], ['lvs', 'SCALE', 1.1, 1.2, ['lv'], { ...SC(100), note: '밸브 개도' }], ['hot', 'GE', 2.2, 1, ['lvs', 70], { note: '70% 이상', c: { 2: 70 } }], ['tho', 'TON', 3.3, 1, ['hot'], { pt: 300000, note: '5분 유지' }], ['ed', 'R_TRIG', 4.4, 1, ['tho'], { note: '자동 기동' }], ['on', 'OR', 5.5, .2, ['pb1', 'ed'], { note: '기동 조건' }], di('pb2', 'PS2.x', 2.2, 2.4), ['np', 'NOT', 3.3, 2.4, ['pb2'], { note: '정지 누름' }], ['run', 'RS', 6.6, .8, ['on', 'np'], { note: '운전 기억' }], vw('wr', '운전', 7.7, .8, 'run'), di('rb', 'PR1.x', 5.5, 2.4), vw('wrs', 'Reset', 6.6, 2.4, 'rb')]),
  ...pg(1, [di('mn', 'PW1.main', 0, 0), di('gn', 'PW1.gen', 0, 1), di('ct', 'PW1.ctl', 0, 2), ['nm', 'NOT', 2.4, 0, ['pw'], { note: '전원 없음' }], ['nc', 'NOT', 1.2, 2, ['ct'], { note: '제어전원 이상' }], ['pw', 'OR', 1.2, .4, ['mn', 'gn'], { note: '전원 있음' }], ['t10', 'TON', 3.5, 0, ['nm'], { pt: 10000, note: '10초 이상 정전' }], ['big', 'OR', 4.7, .6, ['t10', 'nc'], { note: '완전정전 판정' }],
    ['anyc', 'NOR', 2.4, 3.4, ['cu1', 'cu2', 'cu3'], { note: '냉동기 모두 정지' }], ['back', 'AND', 3.6, 2.4, ['fo', 'pw', 'ct', 'anyc'], { note: '복전, 냉동기 정지' }], ['rt', 'TON', 4.9, 2.4, ['back'], { pt: 110000, note: '복전 110초 지연' }], ['fo', 'RS', 6.2, .6, ['big', 'rt'], { note: '완전정전 기억' }], vw('wfo', '완전정전', 7.4, .2, 'fo'), ['foy', 'DO', 7.4, 1.4, ['fo'], { sig: 'AL3.y' }],
    ['inh', 'OR', 7.4, 2.8, ['fo', 'nm'], { note: '감시 멈춤' }], vw('winh', '감시 멈춤', 8.6, 2.8, 'inh')]),
  ...stagePage(2, '운전').map((r): Row => r[0] === 'chd' ? vr('chd', '대수 고정', 2.4, 3.2) : r),
  ...N.flatMap(i => setPage(2 + i, i, '냉동기 허가').map((r): Row => r[0] === `ps${i}` ? r : r[0] === `cp${i}` ? [r[0], r[1], r[2], r[3], [`cc${i}`, `cu${i}`, `ih${i}`, `rr${i}`], r[5]] : r[0] === `pp${i}` ? [r[0], r[1], r[2], r[3], [`po${i}`, `pk${i}`, `iv${i}`, `rr${i}`], r[5]] : r).concat(pg(2 + i, [vr(`iv${i}`, '감시 멈춤', 2.6, 5), [`ih${i}`, 'OR', 3.9, 5.8, [`cn${i}`, `iv${i}`], { note: `세트 ${i} 감시 멈춤` }]]))),
  ...speedPage(6, '운전'),
  ...towerPages(7, 8, '냉각탑 운전', 'SP3.v').map((r): Row => r[1] === 'PROOF' ? [r[0], r[1], r[2], r[3], [r[4][0], r[4][1], `ti${r[0].slice(-1)}`, r[4][3]], r[5]] : r), ...pg(8, [vr('tiv', '감시 멈춤', 4.2, 8.4), ...N.map((i): Row => [`ti${i}`, 'OR', 6.6, 4 + i * 1.3, [`tn${i}`, 'tiv'], { note: `냉각탑 ${i} 감시 멈춤` }])]),
  ...pg(9, [di('ack', 'PA1.x', 0, 1.2), vr('mrs', 'Reset', 0, 2.4)]), ...modePage(9, 'dn', 'ack', 'mrs'),
  ...pg(9, [di('hop', 'V1.lso', 0, 5.6), di('hcl', 'V1.lsc', 0, 6.6), di('bop', 'V2.lso', 0, 7.6), di('bcl', 'V2.lsc', 0, 8.6), ['anr', 'OR', 1.4, 9.6, ['cu1', 'cu2', 'cu3'], { note: '냉동기 운전 중' }], ['d1', 'AND', 2.8, 5.8, ['md:FREE', 'hop', 'bop', 'anyc'], { note: '프리쿨링 확인' }], ['d2', 'AND', 2.8, 7.4, ['md:PART', 'hop', 'bcl', 'anr'], { note: '부분 냉방 확인' }], ['d3', 'AND', 2.8, 9, ['md:FULL', 'hcl', 'bcl', 'anr'], { note: '전체 냉방 확인' }], ['dn', 'OR', 4.2, 7.4, ['d1', 'd2', 'd3'], { note: '전환 완료' }],
    vr('mfo', '완전정전', 5.2, 2.6), ['nfo', 'NOT', 6.4, 2.6, ['mfo'], { note: '정전 아님' }], ['per', 'AND', 7.6, 2.2, ['mch', 'nfo'], { note: '냉동기 허가 조건' }], vw('wper', '냉동기 허가', 8.8, 2.2, 'per'), vr('mrn', '운전', 6.4, 3.8), ['twr', 'AND', 7.6, 3.8, ['mrn', 'mch', 'nfo'], { note: '냉각탑 허가 조건' }], vw('wtr', '냉각탑 운전', 8.8, 3.8, 'twr')]),
  ...chAlarm(10), ...pg(10, [vr('h1v', '냉동기 통신 이상', 0, 4.6), vr('h2v', '완전정전', 0, 5.6), vr('h3v', '감시 멈춤', 0, 6.6), ['hfr', 'OR', 1.3, 5, ['h1v', 'h2v', 'h3v', 'md:FREE'], { note: '대수 고정 조건' }], vw('whd', '대수 고정', 2.6, 5, 'hfr'), vr('abr', '차압 이상', 2.6, 6.4), ['al', 'OR', 4, 1.6, ['cal', 'csf', 'tal', 'abr', 'md:FAIL', 'fo'], { note: '종합 경보' }], ['az', 'DO', 5.3, 1.9, ['al'], { sig: 'AL9.y' }]]),
]
const P15 = ['운전 요구', '정전과 복전', '냉동기 대수', '세트 1', '세트 2', '세트 3', '냉수펌프 속도', '냉각탑 대수', '냉각탑 3대', '모드와 허가', '경보와 대수 고정']
const a15 = () => { const p = auto(E15, R15, P15, ['P1.x_', 'W1.hz', 'W2.hz', 'W3.hz'], { cond: { 'cond.load': 40 } }); return p }
const s15 = ['기동버튼 또는 부하측 냉수밸브 70% 이상 5분이면 기동하고, 정지버튼이면 정지한다.', '냉수 온도 21℃ 이상 5분이면 1세트 추가, 19℃ 이하 5분이면 1세트 정지한다. 추가 후 15분은 정지하지 않는다. 고장 난 세트는 예비로 바꾼다.', '냉수펌프는 차압 100 kPa, 냉각탑은 냉각수 25℃를 지키도록 속도를 조절한다. 냉각탑은 대수도 조절한다.', '냉방 모드는 운영자 승인으로 바꾼다. 프리쿨링에서는 냉동기와 냉각탑을 세우고 펌프는 계속 돌린다.', '정전 10초 이상이면 냉동기와 냉각탑 명령을 끊고 냉수펌프는 계속 돌린다. 복전 110초 뒤 다시 기동한다.', '정전, 프리쿨링, 통신 이상일 때는 대수를 바꾸지 않는다. 전원이 없어 멈춘 장비를 고장으로 판정하지 않는다.', '고장, 정전, 전환 실패, 통신 이상, 센서 이상이면 종합 경보를 낸다.']
const on15 = press(1, 'PS1')
const c15: Case[] = [
  { name: '기동', make: '기동버튼을 누름', expect: '1세트와 냉각탑 1대 운전', acts: on15, checks: [[5, 'P1.y', true], [80, 'C1.cmd', true], [80, 'T1.cmd', true], [300, 'AL9.y', false], [300, 'C2.cmd', false]] },
  { name: 'IT 부하 증가', make: '부하를 80%로 올림', expect: '세트 추가, 차압 유지, 경보 없음', acts: [...on15, [300, 'cond.load', 80]], checks: [[1300, 'C2.cmd', true], [1500, 'dp', near(100, 15)], [1500, 'AL9.y', false]] },
  { name: '장비 고장', make: '2세트 운전 중 한 대에 이상 발생', expect: '예비 세트 투입, 경보', acts: [...on15, [300, 'cond.load', 80], [1500, 'C1.olf', true]], checks: [[1490, 'C3.cmd', false], [1600, 'C1.cmd', false], [1600, 'C3.cmd', true], [1600, 'AL9.y', true]] },
  { name: '프리쿨링', make: '외기를 5℃로 내리고 승인', expect: '냉동기와 냉각탑 정지, 펌프는 계속, 고장 아님', acts: [...on15, [120, 'cond.oa', 5], ...press(1500, 'PA1')], checks: [[1510, 'C1.cmd', false], [1510, 'T1.cmd', false], [1900, 'P1.y', true], [1900, 'W1.y', true], [1900, 'AL9.y', false]] },
  { name: '순간정전', make: '6초 동안 정전', expect: '같은 세트로 다시 운전, 고장 판정 없음', acts: [...on15, [300, 'PW1.out', true], [306, 'PW1.out', false]], checks: [[330, 'P1.y', true], [400, 'C1.cmd', true], [400, 'C2.cmd', false], [400, 'AL3.y', false]] },
  { name: '완전정전과 복전', make: '정전 60초 뒤 비상발전기 투입', expect: '냉수펌프 유지, 110초 뒤 냉동기 재기동', acts: [...on15, [300, 'PW1.out', true], [360, 'PW1.genon', true]], checks: [[315, 'C1.cmd', false], [315, 'P1.y', true], [315, 'AL3.y', true], [460, 'C1.cmd', false], [480, 'AL3.y', false], [600, 'C1.cmd', true]] },
  { name: '정지', make: '정지버튼을 누름', expect: '냉동기 즉시, 펌프는 2분 뒤 정지', acts: [...on15, ...press(300, 'PS2')], checks: [[303, 'C1.cmd', false], [410, 'P1.y', true], [430, 'P1.y', false]] },
]
const l15: Lesson = {
  id: 'L15', no: 15, part, title: '냉열원 종합', goal: '따로 만든 로직을 하나로 합치고, 서로 부딪히는 곳을 해결합니다.', eq: E15,
  follow: {
    intro: '대수, 세트, 펌프 속도, 냉각탑의 일곱 페이지는 미리 만들어져 있습니다. 현장에서도 완성된 묶음을 받아 합치는 일이 많습니다. 여기서는 전체를 지휘하는 네 페이지를 만듭니다. 각 로직은 혼자서는 맞지만, 함께 돌리면 서로 방해합니다.',
    start: () => onlyWiring(a15(), [2, 3, 4, 5, 6, 7, 8]),
    steps: [lookWiring('포인트가 많아졌습니다. 결선 화면에서 세트마다 어떤 순서로 놓였는지 보고, 로직 화면의 페이지를 하나씩 넘겨 보세요.'),
      ...logicSteps(a15, [
        { title: '운전 요구', ids: 'pb1 lv lvs hot tho ed on pb2 np run wr rb wrs', why: '이미 만들어진 페이지들이 “운전”과 “Reset” 변수를 기다리고 있습니다. 이 페이지가 완성되면 L10 오류가 줄어듭니다.' },
        { title: '정전 판단', ids: 'mn gn pw nm ct nc t10 big fo wfo foy', why: '정전 여부는 냉동기, 냉각탑, 대수, 모드 페이지가 모두 알아야 합니다.' },
        { title: '복전', ids: 'anyc back rt', why: '냉동기 세 대가 모두 멈춘 것을 NOR로 확인합니다.' },
        { title: '전원이 없을 때 감시 멈춤', ids: 'inh winh', why: '첫 번째 충돌입니다. 정전으로 멈춘 장비를 운전 확인 감시가 “고장”으로 판정하면, 전원이 돌아와도 모든 장비가 제외되어 기동할 장비가 없습니다. 그래서 전원이 없는 동안 감시를 멈춥니다.' },
        { title: '냉방 모드', ids: 'mt ms ack mrs md hxo hy by mch rq mv1', why: '열교환기 밸브, 우회밸브, 냉동기 허가를 모드에 맞춥니다.', help: 'g:modes' },
        { title: '모드 전환 확인', ids: 'hop hcl bop bcl anr d1 d2 d3 dn', why: '냉동기가 여러 대이므로 “하나라도 운전 중”과 “모두 정지”로 확인합니다.' },
        { title: '냉동기와 냉각탑 허가', ids: 'mfo nfo per wper mrn twr wtr', why: '두 번째 충돌입니다. 대수제어는 켜라고 하고 정전과 프리쿨링은 끄라고 합니다. 누가 이기는지 “허가” 하나로 정리하면 세트 페이지는 허가만 보면 됩니다.' },
        { title: '대수 고정', ids: 'h1v h2v h3v hfr whd', why: '세 번째 충돌입니다. 정전 중에는 물이 더워지므로 대수제어가 세트를 계속 늘리려 합니다. 냉동기를 쓸 수 없는 동안에는 대수를 고정해 둡니다.' },
        { title: '종합 경보', ids: 'cno wcn cnt cal csf abr al az', why: '페이지마다 만든 경보를 한곳에 모읍니다.' }]),
      tryStep('합친 로직 시험', ['기동버튼을 누르고 1세트가 도는지 봅니다.', '냉열원 부하를 80%로 올려 세트가 추가되는지 봅니다.', '“정전”을 넣고 60초 뒤 비상발전기를 투입합니다.', '복전 뒤 냉동기가 다시 도는지, 고장으로 빠진 세트가 없는지 봅니다.'], '한 가지씩 시험할 때는 맞던 로직도, 부하가 바뀌는 중에 정전이 나는 것처럼 두 일이 겹치면 문제가 드러납니다.', (_p, s) => { const i = s.events.findIndex(e => e.sig === 'AL3.y' && e.v); return i > 0 && s.events.slice(i).some(e => /C\d\.cmd/.test(e.sig) && e.v) }, 'g:outage'),
    ], answer: a15, cases: c15,
  },
  solo: { eq: E15, start: () => onlyWiring(a15(), [3, 4, 5, 6, 7, 8]), seq: s15, hints: ['미리 만들어진 페이지의 VR 블록을 보고, 어떤 변수가 필요한지 목록을 먼저 만드세요.', '필요한 변수는 운전, Reset, 완전정전, 감시 멈춤, 세트 1~3, 냉동기 허가, 냉각탑 운전, 냉동기 통신 이상, 대수 고정입니다.', '냉동기 허가는 “프리쿨링이 아니고 정전이 아님”입니다.', '대수 고정은 통신 이상, 정전, 전원 없음, 프리쿨링의 OR입니다.'], cases: c15, answer: a15 },
  review: {
    seq: s15, intro: '업체가 냉열원 전체를 하나로 합쳐 제출했습니다. 각 기능을 따로 시험하면 잘 됩니다. 정전과 모드 전환이 다른 로직에 어떤 영향을 주는지 보세요.', cases: c15,
    vendor: () => edit(a15(), (n, p) => { unlink(p, 'nm', 'inh'); unlink(p, 'fo', 'inh'); p.edges.push({ id: 'big-inh-1', from: 'big', to: 'inh', port: '1', out: 'Q' }); p.edges = p.edges.map(e => e.to === 'twr' && e.port === '2' ? { ...e, from: 'mrn', out: 'Q' } : e); void n }),
    defects: [{ title: '짧은 정전 뒤 멀쩡한 장비가 고장으로 빠짐', cause: '전원이 없는 처음 10초 동안 운전 확인 감시가 멈추지 않아, 정전으로 멈춘 장비를 고장으로 판정합니다.', fix: '전원이 없으면 바로 감시를 멈추도록 조건을 고치고, 순간정전 시험에서 고장 판정이 없는지 확인하도록 요청합니다.' }, { title: '프리쿨링에서 냉각탑 팬이 멈추지 않음', cause: '냉각탑 허가 조건에 모드가 빠져 있습니다.', fix: '냉각탑 허가에 프리쿨링이 아님을 추가하도록 요청합니다.' }],
  },
}

// ── 과정 16 ──────────────────────────────────────────────────
/** 두 과제를 한 PLC로 합친다. 블록 id가 겹치지 않게 앞에 글자를 붙인다. */
function merge(a: Project, b: Project, pre: string, pages: string[]): Project {
  const q = structuredClone(a), off = (a.pages ?? []).length, K: ChDir[] = ['DI', 'DO', 'AI', 'AO']; q.equipment = [...a.equipment, ...b.equipment]
  for (const d of K) { let i = Object.keys(a.wiring).filter(c => c.startsWith(d)).length; for (const [c, s] of Object.entries(b.wiring)) if (c.startsWith(d)) q.wiring[`${d}${i++}`] = s; q.size = { ...q.size, [d]: Math.max(q.size?.[d] ?? 0, Math.ceil(i / 16) * 16) } }
  Object.assign(q.contacts, b.contacts); q.sigt = { ...a.sigt, ...b.sigt }; q.comm = { ...a.comm, ...b.comm }; q.pages = [...(a.pages ?? []), ...pages]; q.cond = { ...a.cond, ...b.cond }
  q.nodes.push(...b.nodes.map(n => ({ ...n, id: pre + n.id, page: off + (n.page ?? 0) }))); q.edges.push(...b.edges.map(e => ({ ...e, id: pre + e.id, from: pre + e.from, to: pre + e.to }))); return q
}
export const a16 = () => merge(a15(), ROOM[2].solo!.answer(), 'r_', ['항온항습기 그룹'])
const room16 = ROOM[2].solo!
const pick = (cs: Case[], ...names: string[]) => names.map(n => { const c = cs.find(c => c.name === n); if (!c) throw new Error(n); return c })
const c16: Case[] = [
  { name: '포인트 점검: 항온항습기 운전확인', make: '그룹 운전 후 2호기 운전확인 신호선을 끊음', expect: '2호기만 제외되고 3호기 투입', acts: [[1, 'SS1.on', true], [20, 'cut:U2.fb', true]], checks: [[40, 'U1.y', true], [40, 'U2.y', false], [40, 'U3.y', true]] },
  { name: '포인트 점검: 냉수펌프 과부하선', make: '운전 중 1호기 냉수펌프 과부하 신호선을 끊음', expect: '안전한 쪽으로 예비 세트 투입, 경보', acts: [...on15, [200, 'cut:P1.ol', true]], checks: [[210, 'P2.y', true], [210, 'AL9.y', true]] },
  ...pick(room16.cases, '이상 때 예비기', '월요일 10시 교대', '냉방 요구'), ...pick(c15, '기동', 'IT 부하 증가', '장비 고장', '프리쿨링', '순간정전', '완전정전과 복전', '정지'),
  { name: '자동 기동', make: '부하를 올려 냉수밸브 70% 이상을 5분 유지', expect: '5분 뒤 기동', acts: [[1, 'cond.load', 80]], checks: [[270, 'P1.y', false], [330, 'P1.y', true]] },
  { name: '냉각탑 통신 끊김', make: '운전 중 냉각탑 1호기 통신선을 분리', expect: '10초 뒤 경보, 다른 냉각탑으로 넘기지 않음', acts: [...on15, [300, 'T1.nocom', true]], checks: [[307, 'AL9.y', false], [315, 'AL9.y', true], [400, 'T2.cmd', false]] },
  { name: '차압 센서 단선', make: '운전 중 차압 신호선을 끊음', expect: '속도 유지, 경보', acts: [...on15, [300, 'cut:DP1.p', true]], checks: [[400, 'P1.hz', [30, 50]], [400, 'AL9.y', true]] },
]
const l16: Lesson = {
  id: 'L16', no: 16, part: '커미셔닝', title: '커미셔닝 종합', goal: '서버실과 냉열원 전체를 처음부터 끝까지 시험하고 보고서를 씁니다.', eq: [],
  review: {
    seq: [...s6short(), ...s15], intro: '항온항습기 그룹과 냉열원을 한 번에 인수받는 상황입니다. 결함이 여섯 개 숨어 있습니다. 포인트 점검, 시퀀스 대조, 기능 시험의 순서로 진행하고, 마지막에 지적 사항을 적어 보고서로 저장하세요.', cases: c16,
    vendor: () => edit(a16(), (n, p) => {
      const ch = (s: string) => Object.keys(p.wiring).find(c => p.wiring[c] === s)!, a = ch('U2.fb'), b = ch('U3.fb'); p.wiring[a] = 'U3.fb'; p.wiring[b] = 'U2.fb'
      p.edges = p.edges.map(e => e.from === 'r_fb2' ? { ...e, from: 'r_fb3' } : e.from === 'r_fb3' ? { ...e, from: 'r_fb2' } : e)
      p.contacts['P1.ol'] = 'a'; p.nodes.push({ id: 'olx', type: 'NOT', x: 210, y: 720, page: 3, note: '과부하 반전' }); unlink(p, 'pb1', 'on'); p.edges.push({ id: 'pb1-on-1', from: 'pb1', to: 'on', port: '1', out: 'Q' })
      const e = p.edges.find(e => e.to === 'pk1' && e.port === '2')!; e.from = 'olx'; p.edges.push({ id: 'pb1b-olx', from: 'pbx', to: 'olx', port: 'IN', out: 'Q' }); p.nodes.push({ id: 'pbx', type: 'DI', sig: 'P1.ol', x: 0, y: 720, page: 3 })
      n.r_rot.pt = 100; for (const i of N) n[`po${i}`].pt = 1000
      n.tho.pt = 60000; p.edges = p.edges.map(e => e.to === 'mv' && e.port === 'EN' ? { ...e, from: 'sr', out: undefined } : e)
    }),
    defects: [
      { title: '항온항습기 2호기와 3호기의 운전확인이 서로 바뀜', cause: '포인트 결선 또는 로직의 연결이 바뀌어 2호기를 3호기로 읽습니다.', fix: '한 점씩 동작시키는 포인트 점검을 다시 하고, 결선표와 로직을 함께 고치도록 요청합니다.' },
      { title: '냉수펌프 1호기 과부하선이 끊어져도 모름', cause: '과부하를 a접점으로 결선하고 로직에서 뒤집었습니다. 선이 끊어지면 “정상”으로 보입니다.', fix: 'b접점으로 다시 결선하고 단선 시험을 하도록 요청합니다.' },
      { title: '교대할 때 기존 항온항습기가 먼저 꺼짐', cause: '겹치는 시간이 0.1초입니다.', fix: '겹치는 시간 30초를 적용하도록 요청합니다.' },
      { title: '정지할 때 펌프 후운전이 없음', cause: '펌프 후운전이 1초입니다.', fix: '후운전 120초를 적용하도록 요청합니다.' },
      { title: '냉열원이 1분 만에 자동 기동함', cause: '냉수밸브 70% 유지 시간이 5분이 아니라 1분입니다.', fix: '유지 시간을 300초로 고치도록 요청합니다.' },
      { title: '차압선이 끊어지면 펌프가 최고 속도로 올라감', cause: '마지막 속도를 붙드는 조건에 센서 정상 신호가 연결되지 않았습니다.', fix: '센서 정상 신호를 연결하고 단선 시험을 다시 하도록 요청합니다.' }],
  },
}
function s6short() { return ['항온항습기는 3대 가운데 2대를 운전하고, 이상이 생기면 예비기를 투입한다. 매주 월요일 10:00에 새 장비를 먼저 켜고 30초 뒤 기존 장비를 끄며 교대한다.', '항온항습기가 한 대라도 운전 중이면 냉열원에 냉방 요구를 보낸다.', '과부하와 이상 신호는 선이 끊어져도 안전한 쪽으로 동작해야 한다.'] }
export const PLANT_LESSONS: Lesson[] = [l8, l9, l10, l11, l12, l13, l14, l15, l16]
