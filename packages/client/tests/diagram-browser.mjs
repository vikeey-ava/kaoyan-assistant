import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'geometry-test-'));
process.env.IMAGE_STORAGE_PATH = dir;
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

    const sharp = createRequire(
        new URL('../../server/package.json', import.meta.url)
    )('sharp');
    const buffer = await sharp(
        Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="240"><path d="M25 20V210H275Z M25 190H45V210" stroke="black" stroke-width="3" fill="none"/></svg>'
        )
    )
        .png()
        .toBuffer();
    const student = await browser.newPage();
    for (const [p, username] of [
        [page, 'teacher_demo'],
        [student, 'student_demo'],
    ]) {
        assert.equal(
            (
                await p.request.post(root + '/api/auth/register', {
                    data: { username, password: 'browser-test-123' },
                })
            ).status(),
            201
        );
    }
    db.run(
        "INSERT INTO bank_admins SELECT id FROM users WHERE username='teacher_demo'"
    );
    await page.goto(root + '/?page=exams');
    await page.getByText('打开管理').click();
    await page.getByText('＋ 新增题目').click();
    await page.getByPlaceholder('知识点', { exact: true }).fill('直角三角形');
    await page
        .getByPlaceholder('题干', { exact: true })
        .fill('如图，两直角边长为 3 和 4，求斜边长。');
    const file = { name: 'geometry.png', mimeType: 'image/png', buffer };
    await page.getByLabel('插入题图').setInputFiles(file);
    await page.getByText('更换题图').waitFor();
    for (let i = 0; i < 4; i++)
        await page
            .getByPlaceholder('选项内容')
            .nth(i)
            .fill(String(i + 5));
    await page.getByPlaceholder('答案解析').fill('由勾股定理得 5。');
    await page.getByText('保存题目').click();
    await page.getByText(/保存成功，新试卷/).waitFor();
    const q = (
        await (await page.request.get(root + '/api/catalog/admin')).json()
    ).questions.at(-1);
    assert(q.diagram);
    const post = async (path, data) =>
        student.request.post(root + '/api/' + path, { data });
    const { exam } = await (
        await post('exams', {
            subject: '数学',
            questionId: q.id,
            count: 1,
            timed: false,
        })
    ).json();
    assert.equal(exam.paper[0].diagram, q.diagram);
    await student.goto(root + '/?page=exams');
    const check = async (p) => {
        await p
            .getByAltText('题目配图')
            .first()
            .evaluate((img) => img.decode());
    };
    await check(student);
    await student.getByLabel('放大题图').click();
    await student.getByLabel('关闭题图').click();
    await post('exams/' + exam.id, { index: 0, choice: 1 });
    await post('exams/' + exam.id, { submit: true });
    await student.goto(root + '/?page=mistakes');
    await check(student);
    const { html } = await (
        await post('mistakes/export', {
            images: true,
            answers: true,
            notes: true,
            preview: true,
        })
    ).json();
    assert(html.includes('data:image/webp;base64,'));
    await student.goto(root + '/?page=review');
    await check(student);
    await student.goto(root + '/?page=mistakes');
    await student.getByText('添加错题').click();
    await student.getByLabel('插入题图').setInputFiles(file);
    await check(student);
    const url = await student
        .getByAltText('题目配图')
        .first()
        .getAttribute('src');
    assert.equal((await page.request.get(root + url)).status(), 404);
    await student.getByText('移除题图').click();
    await student.getByLabel('插入题图').setInputFiles(file);
    await check(student);
    await student.getByLabel('标题', { exact: true }).fill('私人几何错题');
    await student.getByLabel('题目源码').fill('看图求斜边');
    await student.getByText('保存错题').click();
    await student.getByText('移除题图').waitFor({ state: 'hidden' });
    const own = (
        await (await student.request.get(root + '/api/mistakes')).json()
    ).mistakes.find((m) => m.title === '私人几何错题');
    assert(own.diagram);
    db.run('UPDATE question_images SET expires_at=0');
    for (const id of [own.diagram, q.diagram]) {
        assert.equal(
            (
                await student.request.get(root + '/api/images/diagram/' + id)
            ).status(),
            200
        );
    }
    assert.equal(
        (
            await page.request.get(root + '/api/images/diagram/' + own.diagram)
        ).status(),
        404
    );
    console.log(
        'Diagram: bank, student exam, zoom, review, mistake, export and privacy OK'
    );
} finally {
    await browser?.close();
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
}
