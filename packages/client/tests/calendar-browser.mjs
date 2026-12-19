// Run after bun run build, with Bun and an installed Chrome browser.
import { chromium } from 'playwright-core';
import { openDatabase } from '../../server/database/database.ts';
import { createApp } from '../../server/app.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
const db = openDatabase(':memory:');
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const express = createRequire(
    new URL('../../server/package.json', import.meta.url)
)('express');
const app = express();
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.use(createApp(db, { localCatalog: true }));
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const root = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (err) => console.error(err.message));
    page.on('response', (r) => {
        if (r.status() >= 400) console.error(r.status(), r.url());
    });

    await page.request.post(root + '/api/auth/register', {
        data: { username: 'calendar_demo', password: 'browser-test-123' },
    });
    await page.goto(root + '/?page=study');
    const date = page.getByLabel('跳至日期');
    const today = await date.inputValue();
    const choose = async (value) => {
        await date.fill(value);
        await page.waitForFunction(
            (v) =>
                document.querySelector('[aria-label="跳至日期"]').value === v &&
                !document.querySelector('[aria-label="跳至日期"]').disabled,
            value
        );
    };
    const click = async (name) =>
        page.getByRole('button', { name, exact: true }).click();
    await choose('2028-02-29');
    await click('下一周');
    await page.getByText('3月7日安排', { exact: true }).waitFor();
    await click('上一周');
    await page.getByText('2月29日安排', { exact: true }).waitFor();
    await click('＋ 添加任务');
    await click('确认保存计划');
    await page.getByText(/计划与任务完成状态已保存/).waitFor();
    await click('今天');
    await page.getByText('今日安排', { exact: true }).waitFor();
    assert.equal(await date.inputValue(), today);
    await page.reload();
    await page.setViewportSize({ width: 390, height: 844 });
    await choose('2028-02-29');
    await page.locator('.plan-task').first().waitFor();
    await click('后一天 →');
    await page.getByText('3月1日安排', { exact: true }).waitFor();
    assert(
        await page
            .locator('.plan-calendar')
            .evaluate((e) => e.scrollWidth <= e.clientWidth + 1)
    );
    const stats = await (await page.request.get(root + '/api/usage')).json();
    assert(!('limit' in stats || 'remaining' in stats));
    console.log(
        'Default calendar, leap day, week navigation, persistence, mobile and usage OK'
    );
} finally {
    await browser?.close();
    server.close();
    db.close();
}
