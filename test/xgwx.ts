// 시험용 LS 프로젝트를 만든다. 실제 업체 백업이 아니라 공개 문서의 구조대로 만든 가상 파일이다.
import { gzipSync } from 'node:zlib'
const u = (n: number, v: number) => { const b = Buffer.alloc(n); b.writeUIntLE(v, 0, n); return b }, u8 = (v: number) => u(1, v), u16 = (v: number) => u(2, v), u32 = (v: number) => u(4, v)
const str = (s: string) => Buffer.concat([Buffer.from([0xff, 0xfe, 0xff]), u8(s.length), Buffer.from(s, 'utf16le')]), at = (r: number, c: number) => u32(r * 1024 + c), cat = Buffer.concat
export const contact = (r: number, cell: number, name: string, kind = 6) => cat([u8(0xff), u32(kind), at(r, 1 + 3 * cell), u16(1), u32(0), str(name)])
export const wire = (r: number, a: number, b = 30) => cat([u8(0xff), u32(2), at(r, 1 + 3 * a), u16(0), u32(0), at(r, 1 + 3 * b)])
export const down = (r: number, cell: number) => cat([u8(0), u32(0), u16(2), at(r, 3 * cell), u16(0), u32(0), at(r + 1, 3 * cell - 1), u16(0), u32(0)])
export const coil = (r: number, name: string, kind = 0xe) => cat([u8(0xff), u32(kind), at(r, 94), u16(1), u32(32), str(name)])
export const note = (r: number, s: string) => cat([u8(0xff), u32(0x3f), at(r, 1), u16(0), u32(32), str(s), u32(13), u32(13)])
const pin = (n: string) => cat([str(''), u32(1), str(n), u32(1), u8(0)])
export const ton = (r: number, cell: number, name: string) => cat([u8(0), u32(0x67), at(r, 1 + 3 * cell), u16(1), u32(512), u32(0x5121), u32(512), u8(0), u16(3), at(r, 0), u16(1), u32(0), u16(2), pin('IN'), pin('Q'), str('TON'), str(name), at(r + 1, 0), u16(0), u32(0), u16(2), pin('PT'), pin('ET'), at(r + 2, 0), u16(0), u32(0), u16(0)])
export const preset = (r: number, cell: number, t: string) => cat([u8(0xff), u32(0x46), at(r, 3 * cell - 2), u16(0), u32(0), str(t)])
export const ladder = (nets: Buffer[][][]) => { let row = 0; const body = nets.map((rows, i) => cat([u32(i), u32(0), u16(rows.length), ...rows.map(l => cat([u32(row++), u8(0xff), u32(0x43), ...Array(6).fill(u32(0)), u16(l.length), ...l]))])); return cat([u32(0), u32(nets.length * 65536 + row), ...body]) }
const sym = ([name, addr]: [string, string]) => cat([str('PB50'), str(name), u32(1), u32(1), u32(0), str(addr.startsWith('%') ? '' : addr), str(addr.startsWith('%') ? addr : ''), str(''), u32(0)])
export function xgwx(pd: Buffer, vars: [string, string][]) {
  const xml = `<?xml version="1.0"?><Project><Module Base="0" Slot="0" Name="XGI-D24A"/><Module Base="0" Slot="1" Name="XGQ-TR4A"/><Program Kind="0">팬 제어<LocalVar><Symbols Count="${vars.length}">${cat(vars.map(sym)).toString('base64')}</Symbols></LocalVar><Body><LDRoutine><ProgramData>${pd.toString('base64')}</ProgramData></LDRoutine></Body></Program></Project>`
  let z = gzipSync(xml); while (z.length % 4) z = cat([z, u8(0)]); return new Uint8Array(cat([Buffer.from('XG5000 WORKSPACE FILE'.padEnd(60, '\0')), u32(z.length), z, Buffer.from('꼬리 정보')]))
}
export const fan = () => xgwx(ladder([
  [[note(0, '정지가 우선인 자기유지')]],
  [[contact(1, 0, '기동버튼'), down(1, 1), contact(1, 1, '정지버튼'), contact(1, 2, '과부하'), wire(1, 3), coil(1, '운전중')], [contact(2, 0, '운전중')]],
  [[contact(3, 0, '운전중'), wire(3, 1), coil(3, '팬기동')]],
  [[contact(4, 0, '팬기동'), contact(4, 1, '팬운전확인', 7), ton(4, 2, 'T1')], [preset(5, 2, 't#15s')], []],
  [[contact(7, 0, 'T1.Q'), down(7, 1), wire(7, 1), coil(7, '이상경보')], [contact(8, 0, '과부하', 7)]],
]), [['기동버튼', '%IX0.0.0'], ['정지버튼', '%IX0.0.1'], ['과부하', '%IX0.0.2'], ['팬운전확인', '%IX0.0.3'], ['팬기동', '%QX0.1.0'], ['이상경보', '%QX0.1.1'], ['운전중', '%MX0'], ['T1', 'TON']])
