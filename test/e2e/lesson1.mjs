// 빌드한 HTML을 크롬으로 열어 확인한다. CHROME, SHOTS 환경변수로 크롬 경로와 화면 저장 폴더를 바꿀 수 있다.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const SHOTS = process.env.SHOTS ?? 'shots'; mkdirSync(SHOTS, { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const pg = await b.newPage({ viewport: { width: 1440, height: 860 } }); pg.setDefaultTimeout(5000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text())); pg.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errs.push('외부 요청 ' + r.url()) })
await pg.goto(new URL('../../dist/index.html', import.meta.url).href); const shot = n => pg.screenshot({ path: `${SHOTS}/${n}.png` }), B = (n, exact = true) => pg.getByRole('button', { name: n, exact })
await shot('1home'); await B('따라 만들기').first().click()
await pg.getByLabel('DI 00', { exact: true }).selectOption('SS1.x'); await B('다음').click()
await pg.getByLabel('DO 00', { exact: true }).selectOption('PL1.y'); await B('다음').click()
await pg.getByLabel('DI 공통선').selectOption('N24'); await pg.getByLabel('DO 공통선').selectOption('P24'); await shot('2wiring')
await B('통전 시험 시작').click(); await B('켜기').first().click(); await pg.waitForTimeout(400); await shot('3test'); await B('통전 시험 끝내기').click(); await B('다음').click()
await pg.locator('.palette button', { hasText: '점검 스위치' }).click(); await pg.locator('.palette button', { hasText: '제어반 표시등' }).click(); await B('다음').click(); await pg.waitForTimeout(500)
const h = async (sel) => { const r = await pg.locator(sel).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
const [x1, y1] = await h('.react-flow__handle.source'), [x2, y2] = await h('.react-flow__handle.target'); await pg.mouse.move(x1, y1); await pg.mouse.down(); await pg.mouse.move((x1 + x2) / 2, y1 + 5, { steps: 5 }); await pg.mouse.move(x2, y2, { steps: 5 }); await pg.mouse.up(); await pg.waitForTimeout(300); await shot('4logic')
if (!await B('다음').isEnabled()) errs.push('선 연결 실패'); console.log('연결 확인', await B('다음').isEnabled()); await B('다음').click(); await B('운전').click(); await B('켜기').click(); await pg.waitForTimeout(700); await B('끄기').click(); await pg.waitForTimeout(700); await shot('5result'); await B('마치기').click()
await B('혼자 만들기 시작').click(); await pg.getByLabel('DI 00', { exact: true }).selectOption('SS2.x'); await B('왜?').first().click(); await pg.waitForTimeout(200); await shot('13com'); await B('2 로직').click(); await B('과정 목록').click(); await shot('14back'); await B('← 돌아가기').click()
if (await B('2 로직').getAttribute('aria-pressed') !== 'true' || !await pg.locator('.palette', { hasText: '원격 스위치' }).count()) errs.push('돌아가기 후 작업이 유지되지 않음'); await B('따라 만들기').click()
console.log('따라 완료', await pg.getByText('따라 만들기를 마쳤습니다').count())
console.log('오류', errs); await b.close(); if (errs.length) process.exit(1)
