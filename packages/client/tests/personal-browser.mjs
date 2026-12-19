import { createMistakeService } from '../../server/services/mistake.service';
import { mkdirSync } from 'node:fs';
const dir = 'tmp/pdfs/';
mkdirSync(dir, { recursive: true });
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
    const result = await page.request.post(root + '/api/auth/register', {
        data: { username: 'temp_demo', password: 'browser-test-123' },
    });
    assert(result.ok());
    const user = db.query('SELECT id FROM users').get().id;
    const svc = createMistakeService(db);
    for (let i = 1; i <= 6; i++)
        svc.create(
            user,
            {
                title: '极限练习 ' + i,
                subject: '数学一',
                question:
                    '计算下列极限。$$\\lim_{x \\to 0} \\frac{\\sin x}{x}$$',
                answer: '由重要极限可知，答案为 $1$。',
                notes: '先识别分子与分母的等价无穷小。',
                status: '未掌握',
            },
            crypto.randomUUID()
        );
    await page.goto(root + '/?page=home');
    await page.getByLabel('打开个人中心').click();
    await page.getByLabel('昵称').fill('小研');
    await page.screenshot({ path: dir + 'desktop.png' });
    const buffer = await page.screenshot({
        clip: { x: 0, y: 0, width: 80, height: 80 },
    });
    await page
        .locator('input[type=file]')
        .first()
        .setInputFiles({ buffer, name: 'test.png', mimeType: 'image/png' });
    await page.getByText('移除头像').waitFor();
    await page.getByText('保存资料').click();
    await page.locator('.hero-avatar img').waitFor();
    await page.reload();
    await page.locator('.hero-avatar img').waitFor();
    assert.equal(await page.locator('.person-hero h2').innerText(), '小研');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: dir + 'phone.png' });
    assert(
        await page
            .locator('.personal-page')
            .evaluate((el) => el.scrollWidth <= el.clientWidth)
    );
    await page.goto(root + '/?page=mistakes');
    await page.getByText('导出 PDF', { exact: true }).first().click();
    await page.getByText('预览排版').click();
    const articles = page.frameLocator('iframe').locator('article');
    await articles.first().waitFor();
    assert.equal(await articles.count(), 6);
    await page.screenshot({ path: dir + 'preview.png' });
    const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 25000 }),
        page.getByText('下载 PDF').click(),
    ]);
    await download.saveAs(dir + 'demo.pdf');
    console.log('profile and PDF OK');
} finally {
    await browser?.close();
    server.close();
    db.close();
}
