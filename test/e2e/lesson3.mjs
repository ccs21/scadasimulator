// 빌드한 HTML을 크롬으로 열어 확인한다. CHROME, SHOTS 환경변수로 크롬 경로와 화면 저장 폴더를 바꿀 수 있다.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const SHOTS = process.env.SHOTS ?? 'shots'; mkdirSync(SHOTS, { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const pg = await b.newPage({ viewport: { width: 1440, height: 860 } }); pg.setDefaultTimeout(5000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text())); pg.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errs.push('외부 요청 ' + r.url()) })
await pg.goto(new URL('../../dist/index.html', import.meta.url).href); const shot = n => pg.screenshot({ path: `${SHOTS}/${n}.png` }), B = (n, exact = true) => pg.getByRole('button', { name: n, exact })
await pg.locator('.course').nth(2).locator('summary').click(); await pg.locator('.course').nth(2).getByRole('button', { name: '검토' }).click(); await B('2 로직').click(); await pg.waitForTimeout(600); await shot('6vendor')
await B('10배').click(); await B('재현').nth(1).click(); await pg.waitForTimeout(3200); await B('일시정지').click(); await shot('7replay'); await B('2 로직').click(); await pg.waitForTimeout(500); await shot('8live')
const g = pg.locator('.guide'); const ans = ['합격', '합격', '불합격', '합격', '불합격', '합격']; for (let i = 0; i < 6; i++) await g.locator('.case').nth(i).getByRole('button', { name: ans[i], exact: true }).click(); await B('제출').click(); console.log(await g.getByText(/개를 맞게/).textContent()); await pg.waitForTimeout(200); await shot('9review')
// 혼자: 모범 답안 채점
await B('혼자 만들기').click(); await B('채점').click(); console.log(await g.locator('.poor').first().textContent()); for (let i = 0; i < 3; i++) await pg.getByRole('button', { name: /힌트 보기/ }).click(); await B('모범 답안 불러오기').click(); await B('채점').click(); console.log(await g.locator('.good').first().textContent())
await B('2 로직').click(); await pg.waitForTimeout(400); await pg.locator('.blk', { hasText: 'TON' }).click(); await pg.keyboard.press('F1'); await pg.waitForTimeout(300); await shot('10help')
const n0 = await pg.locator('.blk').count(); await pg.keyboard.press('Delete'); const n1 = await pg.locator('.blk').count(); await pg.keyboard.press('Control+z'); console.log('삭제/되돌리기', n0, n1, await pg.locator('.blk').count())
await B('과정 목록').click(); await pg.getByRole('button', { name: /^프리모드/ }).click(); await B('+ 펌프').click(); await B('+ 차단밸브').click(); await pg.locator('.guide').getByRole('button', { name: '운전 확인과 이상' }).click(); await B('3 결과').click(); await B('운전').click(); await B('누르기').first().click(); await pg.waitForTimeout(5000); await shot('11free')
console.log('과부하 유지', await pg.locator('.ev tbody tr').count()); await pg.setViewportSize({ width: 1180, height: 760 }); await shot('12small')
console.log('오류', errs); await b.close(); if (errs.length) process.exit(1)
