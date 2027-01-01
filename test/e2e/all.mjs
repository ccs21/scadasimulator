// 모든 따라 만들기 과정을 화면에 보이는 것만으로 처음부터 만들어 본다. 결선, 통신 표, 로직 단계가 모두 끝나야 통과.
// 확인 단계는 건너뛰고(강사 모드) test/paths.test.ts가 대신 확인한다. 과정 1~3의 전체 따라 만들기는 lesson1.mjs와 lesson3.mjs가 본다. NO=4이면 과정 4만.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
const SHOTS = process.env.SHOTS ?? 'shots', JOBS = +(process.env.JOBS ?? 4); mkdirSync(SHOTS, { recursive: true })
const v = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
const { SMALL, LESSONS } = await v.ssrLoadModule('/src/lessons.ts'), { chName, signals } = await v.ssrLoadModule('/src/model.ts'), { BLOCKS, countOf, inPorts, outPorts, constOf } = await v.ssrLoadModule('/src/blocks.ts')
const todo = [...LESSONS, ...SMALL].filter(l => l.follow?.steps.every(s => s.screen !== 'logic' || s.put) && (!process.env.NO || l.no === +process.env.NO) && (!process.env.ID || l.id === process.env.ID)).sort((a, b) => b.follow.answer().nodes.length - a.follow.answer().nodes.length), bad = [], total = todo.length
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] })
async function worker() {
  const pg = await b.newPage({ viewport: { width: 1440, height: 860 } }); pg.setDefaultTimeout(6000); const errs = []; pg.on('pageerror', e => errs.push(e.message))
  const B = n => pg.getByRole('button', { name: n, exact: true }), L = n => pg.getByLabel(n, { exact: true }), put = async (loc, v) => { if (await loc.inputValue() !== String(v)) { await loc.fill(String(v)); await loc.press('Tab') } }
  await pg.goto(new URL('../../dist/index.html', import.meta.url).href); await B('강사용').click(); await B('강사 모드 켜기').click(); await pg.locator('aside.help').getByRole('button', { name: '닫기' }).first().click()
  const ids = () => pg.locator('.react-flow__node').evaluateAll(l => l.map(x => x.dataset.id))
  const pick = async id => { const n = pg.locator(`.react-flow__node[data-id="${id}"]`); if (!await n.evaluate(x => x.classList.contains('selected'))) { await n.focus(); await pg.keyboard.press('Enter') } }
  const start = async l => {
    if (l.sub) { const c = pg.locator('details.multi').nth(l.no - 2); if (!await c.evaluate(d => d.open)) await c.locator('summary').first().click(); await c.locator('.small li').nth(l.sub - 1).getByRole('button').click(); return }
    await pg.evaluate(() => document.querySelectorAll('.home details').forEach(d => { d.open = true })); await pg.locator('.home .phases').nth(l.no - 1).getByRole('button', { name: '따라 만들기' }).click()
  }
  for (let l; (l = todo.shift());) try {
    await start(l); await pg.waitForTimeout(150)
    const f = l.follow, A = f.answer(), S = f.start?.(), name = new Map(signals(A).map(s => [s.id, s.name])), chOf = s => Object.keys(A.wiring).find(k => A.wiring[k] === s), map = new Map((S?.nodes ?? []).map(n => [n.id, n.id])), at = new Map(A.nodes.map(n => [n.id, n]))
    const have = new Set((S?.edges ?? []).map(e => `${e.from}>${e.to}.${e.port}`)); const where = new Map((S?.nodes ?? []).map(n => [n.id, n.page ?? 0])); let page = 0
    for (const [i, st] of f.steps.entries()) {
      const next = B(i + 1 < f.steps.length ? '다음' : '마치기')
      if (st.screen === 'result') { await (await next.isEnabled() ? next : B('건너뛰기')).click(); continue }
      if (st.screen === 'wiring' && !await next.isEnabled()) {
        for (const [c, sig] of Object.entries(A.wiring)) await L(chName(c)).selectOption(sig)
        for (const [sig, x] of Object.entries(A.contacts)) { const c = chOf(sig); if (c?.startsWith('DI')) await L(chName(c) + ' 접점').getByText(x, { exact: true }).click() }
        for (const c of Object.keys(A.wiring)) if (c[0] === 'A') { const t = A.sigt?.[A.wiring[c]] ?? signals(A).find(s => s.id === A.wiring[c]).spec.sigt; await L(chName(c) + ' 신호').selectOption(t) }
        for (const [d, x] of [['DI', 'N24'], ['DO', 'P24']]) if (await L(d + ' 공통선').count()) await L(d + ' 공통선').selectOption(x)
        for (const [s, r] of Object.entries(A.comm ?? {})) {
          const n = name.get(s); if (!await L(n + ' 주소').count()) await pg.locator('.cbar button', { hasText: A.equipment.find(e => e.id === s.split('.')[0]).label }).first().click()
          await L(n + ' 주소').fill(String(r.addr)); await L(n + ' 형식').selectOption(r.fmt); await L(n + ' 배율').selectOption(String(r.scale)); await L(n + ' 방향').selectOption(r.rw)
        }
      }
      if (st.screen === 'logic') {
        page = st.page ?? 0; const tab = async k => { if (k !== page) { await pg.getByRole('tab').nth(k).click(); page = k } }
        for (const n of st.put ?? []) if (!map.has(n.id)) {
          const old = await ids(), t = n.sig ? pg.locator('.palette button', { hasText: new RegExp(name.get(n.sig).replace(/[()]/g, '\\$&') + '$') }) : pg.locator('.palette button', { hasText: new RegExp(`^${n.type}(?![A-Z0-9_])`) })
          await t.first().click(); let id; for (let k = 0; k < 40 && !id; k++) { await pg.waitForTimeout(25); id = (await ids()).find(x => !old.includes(x)) } if (!id) throw new Error(`${n.id}을(를) 놓지 못함`); map.set(n.id, id); where.set(n.id, page)
          const I = pg.locator('.insp'), d = BLOCKS[n.type], F = t => I.locator('label').filter({ hasText: t })
          if (n.name) await put(I.getByLabel('변수 이름'), n.name)
          if (d.vary) for (let k = d.vary[2]; k !== countOf(n); k += Math.sign(countOf(n) - k)) await B(countOf(n) > k ? '입력 늘리기' : '입력 줄이기').click()
          let num = 0; const nums = I.locator('label > input[type=number]')
          if (d.time) await put(nums.nth(num++), (n.pt ?? 0) / 1000)
          for (const q of d.par) { const want = n.c?.[q.k] ?? q.d; if (q.opts) await F(q.label).locator('select').selectOption(String(want)); else await put(nums.nth(num++), want) }
          for (const q of inPorts(n)) if (q.t === 'N' && n.c?.[q.k] !== undefined && !n.sig) { const vis = inPorts(n).filter(x => x.t === 'N'); await put(nums.nth(num + vis.findIndex(x => x.k === q.k)), constOf(n, q)) }
        }
        // 선은 목록에서 골라 잇는다(끌어서 잇기는 steps.mjs가 확인)
        for (const e of A.edges) { const k = `${e.from}>${e.to}.${e.port}`, to = at.get(e.to), from = map.get(e.from), t = map.get(e.to); if (!from || !t || have.has(k) ) continue
          await tab(where.get(e.to)); await pick(t); const c = pg.locator('.insp details.cross'); if (!await c.evaluate(d => d.open)) await c.locator('summary').click()
          const a = at.get(e.from), op = outPorts(a); await c.locator('select').nth(inPorts(to).findIndex(q => q.k === e.port)).selectOption(`${from}|${e.out ?? op[0].k}`); have.add(k) }
      }
      if (!await next.isEnabled()) { await pg.screenshot({ path: `${SHOTS}/fail-${l.id}-${i}.png` }); throw new Error(`${i + 1}단계 “${st.title}”이(가) 끝나지 않음: ` + (await pg.locator('.todo li:not(.fin)').allInnerTexts()).join(' / ')) }
      await next.click()
    }
    if (errs.length) throw new Error(errs.splice(0).join(' ')); await B('과정 목록').click()
  } catch (e) { bad.push(`${l.id} ${l.title}: ${e.message.slice(0, 500)}`); await pg.reload(); await B('강사용').click(); await B('강사 모드 켜기').click(); await pg.locator('aside.help').getByRole('button', { name: '닫기' }).first().click() }
}
await Promise.all(Array.from({ length: JOBS }, worker)); console.log(`과정 ${total}개 중 ${total - bad.length}개 완료`); if (bad.length) console.log(bad.join('\n')); await b.close(); await v.close(); process.exit(bad.length ? 1 : 0)
