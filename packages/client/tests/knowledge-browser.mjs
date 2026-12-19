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
    const example = await browser.newPage();
    await example.setContent(
        '<p style="break-after:page">First chapter</p><p>continuity and differentiability</p>'
    );
    const bytes = await example.pdf();
    await example.close();
    const result = await page.request.post(root + '/api/auth/register', {
        data: { username: 'temp_demo', password: 'browser-test-123' },
    });
    assert.equal(result.status(), 201);
    db.run('INSERT INTO system_admins SELECT id FROM users');
    await page.goto(root + '/?page=knowledge');
    await page.locator('input[type=file][accept*="pdf"]').last().setInputFiles({
        name: 'demo.pdf',
        mimeType: 'application/pdf',
        buffer: bytes,
    });
    await page.getByText(/已导入 2 页/).waitFor();
    await page.getByPlaceholder('输入资料关键词或问题').fill('continuity');
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    await page.getByText(/demo.pdf · 第 2 页/).waitFor();
    await page.getByText('预览第 2 页').click();
    const preview = page.getByRole('dialog');
    await preview.getByText(/continuity and differentiability/).waitFor();
    await preview.getByLabel('上一页').click();
    await preview.getByText('First chapter').waitFor();
    await page.keyboard.press('Escape');
    page.once('dialog', (d) => d.accept());
    await page
        .getByRole('button', { name: '删除', exact: true })
        .last()
        .click();
    await page.getByText(/我的 PDF · 0/).waitFor();
    const scan = await browser.newPage();
    await scan.setContent('<canvas width="700" height="250"></canvas>');
    await scan.evaluate(() => {
        const ctx = document.querySelector('canvas').getContext('2d');
        ctx.font = '38px Microsoft YaHei';
        ctx.fillText('考研数学 函数极限', 50, 80);
        ctx.fillText('Calculus textbook', 50, 160);
    });
    const scanned = await scan.pdf();
    await scan.close();
    await page.getByLabel('保存 PDF 原件到服务器').check();
    await page.locator('input[type=file][accept*="pdf"]').last().setInputFiles({
        name: 'scan.pdf',
        mimeType: 'application/pdf',
        buffer: scanned,
    });
    await page.getByText(/已导入 1 页/).waitFor({ timeout: 45000 });
    const link = await page.getByText('下载原件').getAttribute('href');
    assert.deepEqual(
        await (await page.request.get(root + link)).body(),
        scanned
    );
    const text = db
        .query('SELECT content FROM study_passages')
        .all()
        .map((p) => p.content)
        .join('');
    console.log('OCR', text);
    assert.match(text, /极限/);
    assert.match(text, /textbook/i);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: '预览', exact: true }).click();
    const canvas = preview.locator('canvas');
    await canvas.waitFor();
    const width = await canvas.evaluate((c) => c.offsetWidth);
    await preview.getByLabel('放大').click();
    await page.waitForFunction(
        (w) => document.querySelector('[role=dialog] canvas')?.offsetWidth > w,
        width
    );
    await preview.getByText('文字版', { exact: true }).click();
    await preview.getByText(/Calculus textbook/).waitFor();
    await preview.getByLabel('关闭预览').click();
    await page.setViewportSize({ width: 1280, height: 720 });
    page.once('dialog', (d) => d.accept());
    await page
        .getByRole('button', { name: '删除', exact: true })
        .last()
        .click();
    await page.getByText(/我的 PDF · 0/).waitFor();
    assert.equal((await page.request.get(root + link)).status(), 404);
    await page.getByPlaceholder('搜索资料、题库、错题、个人 PDF').fill('极限');
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    await page
        .getByText(/题库 · 极限/)
        .first()
        .click();
    await page.getByRole('button', { name: '练习此题' }).first().click();
    await page.getByRole('button', { name: '交卷', exact: true }).waitFor();
    async function submit() {
        page.once('dialog', (d) => d.accept());
        await page.getByRole('button', { name: '交卷', exact: true }).click();
        await page.getByRole('button', { name: '返回题库' }).click();
    }
    await submit();
    await page.getByRole('button', { name: '数学', exact: true }).click();
    await page.getByRole('combobox', { name: '题型' }).selectOption('blank');
    await page.getByRole('button', { name: '开始自由练习' }).click();
    await page.getByPlaceholder('输入答案，按回车保存').fill('４８');
    await page.getByRole('button', { name: '保存答案' }).click();
    await page.getByText('已保存', { exact: true }).waitFor();
    await page.reload();
    await page.getByPlaceholder('输入答案，按回车保存').waitFor();
    assert.equal(
        await page.getByPlaceholder('输入答案，按回车保存').inputValue(),
        '48'
    );
    await submit();
    await page.goto(root + '/?page=home');
    await page.getByText('今日答对 1 / 1 题').waitFor();
    console.log('Blank answer normalization, reload and dashboard OK');
    await page.goto(root + '/?page=admin');
    await page.getByRole('button', { name: '数据趋势' }).click();
    const plot = page.locator('article svg').first();
    await plot.waitFor();
    assert.ok((await plot.boundingBox()).width > 200);
    assert.ok((await plot.locator('path').count()) > 10);
    await page.getByText('每日明细').click();
    assert.equal(await page.locator('article tbody tr').count(), 14);
    console.log('PDF page 2, deletion, search, practice and admin chart OK');
} finally {
    await browser?.close();
    server.close();
    db.close();
}
