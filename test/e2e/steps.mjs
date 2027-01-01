// 작은 과정을 화면에서 실제로 만들어 본다: 단품 두 개를 만들고, 합치기에서 이어받고, 진도를 저장했다가 불러온다.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
const SHOTS = process.env.SHOTS ?? 'shots'; mkdirSync(SHOTS, { recursive: true })
const v = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), { SMALL } = await v.ssrLoadModule('/src/lessons.ts'), { signals } = await v.ssrLoadModule('/src/model.ts')
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const pg = await b.newPage({ viewport: { width: 1440, height: 860 } }); pg.setDefaultTimeout(5000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text())); pg.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errs.push('외부 요청 ' + r.url()) })
await pg.addInitScript(() => { delete window.showSaveFilePicker })
await pg.goto(new URL('../../dist/index.html', import.meta.url).href); const shot = n => pg.screenshot({ path: `${SHOTS}/${n}.png` }), B = (n, exact = true) => pg.getByRole('button', { name: n, exact })
const ids = () => pg.locator('.react-flow__node').evaluateAll(l => l.map(x => x.dataset.id))
const at = async (id, k, side) => { const r = await pg.locator(`.react-flow__handle.${side}[data-nodeid="${id}"][data-handleid="${k}"]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
/** 안내를 따라 블록을 놓고 선을 잇는다. */
async function build(l, own) {
  const A = l.follow.answer(), name = new Map(signals(A).map(s => [s.id, s.name])), map = new Map(own ?? [])
  for (const [i, st] of l.follow.steps.entries()) {
    if (st.screen === 'result') break
    if (st.screen === 'wiring' && !await B('다음').isEnabled()) {
      for (const [c, sig] of Object.entries(A.wiring)) await pg.getByLabel(`${c.slice(0, 2)} ${c.slice(2).padStart(2, '0')}`, { exact: true }).selectOption(sig)
      for (const [sig, v] of Object.entries(A.contacts)) { const c = Object.keys(A.wiring).find(k => A.wiring[k] === sig); if (c?.startsWith('DI')) await pg.getByLabel(`${c.slice(0, 2)} ${c.slice(2).padStart(2, '0')} 접점`).getByText(v, { exact: true }).click() }
      await pg.getByLabel('DI 공통선').selectOption('N24'); await pg.getByLabel('DO 공통선').selectOption('P24')
    }
    if (st.screen === 'logic') {
      for (const n of st.put ?? []) if (!map.has(n.id)) {
        const old = await ids(), t = n.sig ? pg.locator('.palette button', { hasText: new RegExp(name.get(n.sig) + '$') }) : pg.locator('.palette button', { hasText: new RegExp(`^${n.type}(?![A-Z_])`) })
        await t.first().click(); await pg.waitForTimeout(150); const id = (await ids()).find(x => !old.includes(x)); if (!id) throw new Error(`${n.id}을(를) 놓지 못함`); map.set(n.id, id)
        const more = n.n - 2; for (let k = 0; k < more; k++) { const plus = B('입력 늘리기'); if (await plus.count() && await pg.locator(`.react-flow__node[data-id="${id}"] .react-flow__handle.target`).count() < n.n) await plus.click() }
        if (n.pt) { const t = pg.locator('.insp label', { hasText: '초)' }).locator('input').first(); await t.fill(String(n.pt / 1000)); await t.press('Tab') }
      }
      for (const e of A.edges) { const f = map.get(e.from), t = map.get(e.to); if (!f || !t || (await pg.locator(`.react-flow__handle.target[data-nodeid="${t}"][data-handleid="${e.port}"].connected`).count())) continue
        const src = pg.locator(`.react-flow__handle.source[data-nodeid="${f}"]`), k = e.out ?? await src.first().getAttribute('data-handleid'), [x1, y1] = await at(f, k, 'source'), [x2, y2] = await at(t, e.port, 'target')
        await pg.mouse.move(x1, y1); await pg.mouse.down(); await pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 }); await pg.mouse.move(x2, y2, { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(60) }
    }
    if (!await B('다음').isEnabled()) { await shot(`fail-${l.id}-${i}`); throw new Error(`${l.id} ${i + 1}단계 “${st.title}”이(가) 끝나지 않음: ${await pg.locator('.guide').innerText()}`) }
    await B('다음').click(); await pg.waitForTimeout(500)
  }
  return map
}
const L = id => SMALL.find(l => l.id === id), start = async l => { const c = pg.locator('details.multi').nth(l.no - 2); if (!await c.evaluate(d => d.open)) await c.locator('summary').click(); await c.locator('.small li').nth(l.sub - 1).getByRole('button').click(); await pg.waitForTimeout(500) }
await pg.locator('details.multi').nth(6).locator('summary').click(); await shot('s1home')
try {
  const log = async (l, acts) => { await start(l); await build(l); await shot(`s-${l.id}-built`); await B('10배').click(); await B('운전').click(); await acts(); await pg.waitForTimeout(300); if (!await B('마치기').isEnabled()) { await shot(`fail-${l.id}-end`); throw new Error(l.id + ' 확인 단계가 끝나지 않음: ' + await pg.locator('.guide').innerText()) } await B('마치기').click(); await pg.waitForTimeout(200); await shot(`s-${l.id}-end`); await B('자동 시험').click(); await pg.waitForTimeout(300); if (await pg.locator('.guide .poor').count()) errs.push(l.id + ' 자동 시험 불합격'); console.log(l.id, '완료') }
  await log(L('S8-1'), async () => { await B('켜기').first().click(); await pg.waitForTimeout(4500); await B('끄기').first().click(); await pg.waitForTimeout(4500) }); await B('과정 목록').click()
  await log(L('S8-2'), async () => { await B('켜기').first().click(); await pg.waitForTimeout(1000); await B('끄기').first().click(); await pg.waitForTimeout(300); await B('다음').click(); await B('운전확인 안 됨').click(); await B('켜기').first().click(); await pg.waitForTimeout(2500); await B('운전확인 안 됨 해제').click(); await B('끄기').first().click(); await B('누르기').first().click(); await pg.waitForTimeout(500) }); await B('과정 목록').click()
  await start(L('S8-3')); await shot('s-join'); const n = await pg.locator('.blk').count(), auto = await ids(); console.log('이어받은 블록', n); if (!auto.some(i => i.startsWith('S8-1_')) || !auto.some(i => i.startsWith('S8-2_'))) errs.push('본인이 만든 로직을 이어받지 못함')
  await B('과정 목록').click()
  const [d] = await Promise.all([pg.waitForEvent('download'), B('진도 저장').click()]), file = `${SHOTS}/progress.json`; await d.saveAs(file)
  await pg.reload(); if (await pg.locator('.cnt').nth(6).innerText() !== '0 / 14') errs.push('새로 열었는데 진도가 남아 있음')
  await pg.locator('input[type=file]').setInputFiles(file); await pg.waitForTimeout(300); const c = await pg.locator('.cnt').nth(6).innerText(); console.log('불러온 진도', c); if (c !== '2 / 14') errs.push('진도를 불러오지 못함')
  await start(L('S8-3')); if (await pg.locator('.blk').count() !== n) errs.push('불러온 뒤 블록 수가 다름'); await B('과정 목록').click()
  // 페이지가 여럿인 종합 과정과 다른 페이지에서 잇기
  await start(L('S15-4')); await pg.waitForTimeout(600); await shot('s-15'); await pg.locator('.palette button', { hasText: /^NOR/ }).first().click(); await pg.waitForTimeout(300); if (!await pg.getByText('목록에서 골라 잇기').last().isVisible()) errs.push('목록에서 골라 잇기가 보이지 않음'); await shot('s-15b')
} catch (e) { errs.push(e.message) }
console.log('오류', errs); await b.close(); await v.close(); process.exit(errs.length ? 1 : 0)
