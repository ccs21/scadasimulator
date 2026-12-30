import { expect, it } from 'vitest'
import { convert, decodeText, duration, ioOf, parseCsv, readBackup, readLadder, readVars, show, solve } from '../src/backup'
import { bunzip2 } from '../src/bunzip'
import { check } from '../src/checks'
import { Sim } from '../src/engine'
import { coil, contact, fan, ladder, wire } from './xgwx'
const u8 = (s: string) => new TextEncoder().encode(s)
it('LS 프로젝트의 모듈, 변수, 래더를 읽고 펑션블록으로 바꿈', async () => {
  const b = await readBackup(fan(), 'fan.xgwx')
  expect(b.modules.map(m => m.name)).toEqual(['XGI-D24A', 'XGQ-TR4A']); expect(b.progs[0].stop).toBeUndefined(); expect(b.progs[0].name).toBe('팬 제어')
  expect(b.vars.find(v => v.name === '팬기동')).toMatchObject({ addr: '%QX0.1.0', type: 'BOOL' }); expect(b.vars.find(v => v.name === 'T1')?.type).toBe('TON')
  expect(b.progs[0].rungs.flatMap(r => solve(r).lines).map(l => `${l.target} = ${show(l.ex!)}`)).toEqual(['운전중 = (기동버튼 OR 운전중) AND 정지버튼 AND 과부하', '팬기동 = 운전중', 'T1 = 팬기동 AND NOT 팬운전확인', '이상경보 = T1.Q OR NOT 과부하'])
  const c = convert(b); expect(c.skipped).toEqual([]); expect(c.done).toBe(4); expect(check(c.p).filter(i => i.level === '오류')).toEqual([])
  const s = new Sim(c.p), id = (n: string) => c.p.equipment.find(e => e.label === n)!.id, set = (n: string, v: boolean) => { s.op(`${id(n)}.on`, v); s.run(500) }, q = (n: string) => !!s.field(`${id(n)}.y`)
  set('정지버튼', true); set('과부하', true); expect(q('팬기동')).toBe(false); set('기동버튼', true); set('기동버튼', false); expect(q('팬기동')).toBe(true); expect(q('이상경보')).toBe(false); s.run(16000); expect(q('이상경보')).toBe(true); set('정지버튼', false); expect(q('팬기동')).toBe(false)
})
it('모르는 요소는 추측하지 않고 알려 줌', async () => {
  const g = readLadder(ladder([[[contact(0, 0, 'A'), wire(0, 1), coil(0, 'B')]], [[Buffer.from([9, 9, 0, 0, 0])]]]), 'x'); expect(g.rungs.length).toBe(1); expect(g.stop).toContain('2번째')
  const h = readLadder(ladder([[[contact(0, 0, 'A', 9), wire(0, 1), coil(0, 'B')]], [[contact(1, 0, 'A'), wire(1, 1), coil(1, 'C', 0x10)]]]), 'x'); expect(convert({ file: '', maker: '', modules: [], vars: [], notes: [], progs: [h] })).toMatchObject({ done: 0, skipped: { length: 2 } })
  await expect(readBackup(fan().slice(0, 300), 'a.xgwx')).rejects.toThrow('압축'); await expect(readBackup(u8('x'), 'a.xgwx')).rejects.toThrow('찾지'); await expect(readBackup(u8('x'), 'a.cbp')).rejects.toThrow('CICON')
})
it('변수 목록 CSV', () => {
  expect(readVars(parseCsv('변수 종류,변수,타입,메모리 할당,초기값,설명문\nVAR,"기동, 버튼",BOOL,%IX0.0.0,,"큰 ""팬"""\n'))).toEqual([{ name: '기동, 버튼', type: 'BOOL', addr: '%IX0.0.0', desc: '큰 "팬"' }])
  const c = readVars(parseCsv('No.,Device,Description,Variable,Type\r\n1,X0000,기동버튼,START,Bit\r\n2,Y0010,팬,FAN,Bit')); expect(c.map(ioOf)).toEqual(['입력', '출력']); expect(c[1]).toMatchObject({ name: 'FAN', desc: '팬' })
  expect(readVars(parseCsv('X0000,기동버튼,START,Bit\nY0010,팬,FAN,Bit'))[0]).toEqual({ addr: 'X0000', desc: '기동버튼', name: 'START', type: 'Bit' })
  expect(decodeText(new Uint8Array([0xc6, 0xd2]))).toBe('팬'); expect(duration('t#1m30s')).toBe(90000); expect(readVars(parseCsv('안녕'))).toEqual([])
})
it('bzip2 풀기', () => {
  const want = Buffer.concat([Buffer.alloc(300, 'a'), ...Array(3).fill(Buffer.from(Array.from({ length: 256 }, (_, i) => i))), Buffer.from('자동제어'.repeat(40))])
  expect(Buffer.from(bunzip2(Buffer.from('QlpoOTFBWSZTWcUaLbkAAJR/////////////////////////////////////////////sAGbEFEmAAmAAJgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAl//qqkaNDQyMjENMmmmAATRoZGEyMjJpiZGAAE0ABgQ0aGQyNDI00AaZGBDCaABhGQ0NMTQaGjRowRoZGIwbVVNRoyZBoANDRkGgBpoZGg0DTRpoNDIADIMgNAaAADQ0DJo0DTIAGQABo0GmjTQGQGTQZNG1AABo3zqYE8J6MpPifjMM5QBoGkoJQihlEGoopRijlIKSUopZTDGmOMeJZkBME0yInGSE8yYoCiKQpj0qiqKwriwLItC2LgumUF4yplhfMuZgzIwDCZozYxDGMgymcGYZzOmeGgaTPmgGoazQjYaIbRuG80Y4DiaQ0o5DmOg6jsO48DyL5eUDBYUZEsMPo/GHMQYkxQ/kAYsxhjTHGPMgQJkTJGTMoZUyxBGXMwZkzRmzOGdM8Z80BoTRGjNIaU0xBmnNQakhDVE4khawiUkLXEKQxryHNgMUkKINkbMaEkLaG1NsRaSFtxnSQooahgkhRYym4Nybo3ZvDem+N+cA4JwiMI04ZxDinGOOVDkDIAleTknKOWcw5pzjnnQI46J0iPOmdQpTwHhKYpzxHjPIVB5TzHnKk9BVFWVh6StPUes9h7SuPcS55yYPQek9R6yZJo9hNntPcThfEkJiXVJCsgCTG8JIV/Lse8+B8T5HzPofU+x9z8H5P0fsh/4RB/T/E6f8XckU4UJDFGi25A==', 'base64'))).equals(want)).toBe(true); expect(() => bunzip2(new Uint8Array(20))).toThrow('손상')
})
