// 빌드한 HTML을 크롬으로 열어 확인한다. CHROME, SHOTS 환경변수로 크롬 경로와 화면 저장 폴더를 바꿀 수 있다.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const SHOTS = process.env.SHOTS ?? 'shots'; mkdirSync(SHOTS, { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const pg = await b.newPage({ viewport: { width: 1440, height: 860 } }); pg.setDefaultTimeout(5000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text())); pg.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errs.push('외부 요청 ' + r.url()) })
await pg.goto(new URL('../../dist/index.html', import.meta.url).href); const shot = n => pg.screenshot({ path: `${SHOTS}/${n}.png` }), B = (n, exact = true) => pg.getByRole('button', { name: n, exact })
const lesson = async (n, t) => { if (await B('과정 목록').count()) await B('과정 목록').click(); const c = pg.locator('.course').nth(n - 1); if (await c.evaluate(d => d.tagName === 'DETAILS' && !d.open)) await c.locator('summary').first().click(); await c.getByRole('button', { name: t, exact: false }).last().click() }, ok = (c, m) => { console.log(c ? '통과' : '실패', m); if (!c) errs.push(m) }
// 과정 5: 설정값을 바꾸면 비교 선과 함께 인버터 출력이 달라진다
await lesson(5, '따라 만들기'); await pg.getByText('막혔을 때').click(); await B('완성된 예제 보기').click(); await B('3 결과').click(); await B('운전').click(); await B('켜기').first().click(); await B('60배').click(); await B('추세 그래프').click(); await pg.waitForTimeout(3000)
await B('지금부터 비교').click(); await pg.getByRole('spinbutton', { name: '서버실 온도 설정' }).fill('22'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500); ok(await pg.getByText(/바꾸지 않았다면/).count() > 1, '추세 비교'); await shot('15trend')
ok(await pg.locator('.sch .nd[data-phase=run]').count() > 0, '추세 그래프와 함께 계통도에 운전 표시'); await shot('16map')
// 과정 7: 통신 주소표
await lesson(7, '검토'); ok(await pg.getByText('장비 업체가 준 포인트 표').isVisible(), '통신 포인트 표'); ok(await pg.getByText(/제출한 뒤에 나옵니다/).isVisible(), '제출 전에는 점검 결과를 숨김')
// 과정 15: 여러 페이지와 냉열원 계통도
await lesson(15, '검토'); await B('2 로직').click(); ok(await pg.getByRole('tab').count() > 8, '로직 페이지'); await B('3 결과').click(); await B('운전').click(); await B('60배').click(); await B('누르기').first().click(); await pg.waitForTimeout(4000)
ok(await pg.locator('.sch .nd[data-phase=run]').count() >= 3, '냉열원이 기동됨'); ok(await pg.locator('.pp[data-flow=true]').count() > 5 && await pg.locator('.rk').count() >= 3, '배관 흐름과 기동 순서 번호'); await shot('17plant'); await B('크게').click(); ok(await pg.locator('.ev').count() === 0 && await pg.locator('.dia').isVisible(), '계통도 크게 보기'); await B('함께 보기').click()
await B('정전').click(); await pg.waitForTimeout(600); ok(await pg.locator('.nd[data-phase=bad]').count() > 0, '정전 표시')
// 결함 문제
await lesson(3, '결함 문제'); await B('문제 만들기').click(); await pg.getByRole('heading', { name: '시험 항목' }).waitFor({ timeout: 30000 }); ok(await pg.getByText(/결함 문제 \d+번/).count() > 0, '결함 문제 만들기'); await shot('18quiz')
// 기동 중에서 운전으로 바뀌는 과정
await lesson(3, '따라 만들기'); await pg.getByText('막혔을 때').click(); await B('완성된 예제 보기').click(); await B('3 결과').click(); const fan = () => pg.locator('.nd', { hasText: '항온항습기 팬' }).getAttribute('data-phase'); ok(await fan() === 'off', '운전 전에는 정지'); await B('1배').click(); await B('운전').click(); await B('누르기').first().click(); await pg.waitForTimeout(700); ok(await fan() === 'start', '기동 중 표시'); await shot('19start'); await pg.waitForTimeout(3200); ok(await fan() === 'run', '운전 표시'); await shot('20run')
await B('과부하 발생').click(); await pg.waitForTimeout(300); ok(await fan() === 'bad', '과부하 표시'); await shot('21bad'); await pg.locator('.nd', { hasText: '경보 부저' }).click(); ok((await pg.getByLabel('출력 고르기').locator('option:checked').textContent()).includes('경보 부저'), '설비를 누르면 원인 표시')
await B('과정 목록').click(); ok(await pg.getByText('업체 백업').count() === 0, '백업 보기 없음')
console.log('오류', errs); await b.close(); if (errs.length) process.exit(1)
