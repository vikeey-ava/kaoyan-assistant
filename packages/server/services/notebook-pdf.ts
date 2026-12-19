import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import katex from 'katex';
import type { Database } from 'bun:sqlite';
import { createMistakeService } from './mistake.service';
import { createImageService } from './image.service';
import { AppError } from '../errors/app-error';
export const exportOptions = z.object({
    id: z.uuid().optional(),
    subject: z.string().max(80).default(''),
    status: z.enum(['', '未掌握', '复习中', '已掌握']).default(''),
    q: z.string().trim().max(160).default(''),
    answers: z.boolean(),
    notes: z.boolean(),
    images: z.boolean(),
    preview: z.boolean().default(false),
});
const esc = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function markup(text: string) {
    return text
        .split(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|\$[^$\n]+\$)/g)
        .map((part, i) => {
            if (i % 2 === 0)
                return esc(part)
                    .replace(/^\s*#{1,5} +(.+)$/gm, '<b>$1</b>')
                    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
            const displayMode = part.startsWith('$$') || part.startsWith('\\[');
            const n = displayMode || part.startsWith('\\') ? 2 : 1;
            try {
                return katex.renderToString(part.slice(n, -n), {
                    trust: false,
                    displayMode,
                    output: 'html',
                    maxSize: 8,
                    maxExpand: 500,
                });
            } catch {
                return esc(part);
            }
        })
        .join('');
}
let fonts = '';
function fontStyles() {
    const path = require.resolve('katex/dist/katex.min.css');
    return (fonts ||= readFileSync(path, 'utf8').replace(
        /url\(fonts\/([\w-]+\.woff2)\)[^;}]+/g,
        (_, name) =>
            'url(data:font/woff2;base64,' +
            readFileSync(join(dirname(path), 'fonts', name)).toString(
                'base64'
            ) +
            ') format("woff2")'
    ));
}
const css =
    '@page{size:A4;margin:17mm 16mm 19mm}*{box-sizing:border-box}html{background:white;color:#23364a}body{font:11pt/1.75 "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;margin:0;overflow-wrap:anywhere}header{border-bottom:2px solid #167368;padding-bottom:14px;margin-bottom:24px;break-after:avoid}header small{color:#167368;letter-spacing:3px}h1{font-size:24px;margin:6px 0}header div{font-size:12px;color:#536476}article{break-inside:avoid;margin:0 0 24px;padding-bottom:20px;border-bottom:1px solid #dbe5e5}h2{font-size:16px;margin:0 0 6px;break-after:avoid}h2 em{font-style:normal;color:#117367;margin-right:12px}aside{color:#617486;font-size:12px;break-after:avoid}h3{font-size:13px;color:#126c61;margin:12px 0 4px;break-after:avoid}section{white-space:pre-wrap;orphans:3;widows:3}img{max-width:100%;max-height:85mm;display:block;margin:10px 0}.lines{height:65px;background:repeating-linear-gradient(transparent 0 30px,#d5dedc 30px 31px);print-color-adjust:exact}.katex-display{break-inside:avoid;white-space:normal}@media screen{body{padding:24px;max-width:800px;margin:auto}}';
export async function notebookHtml(
    db: Database,
    owner: string,
    opts: z.infer<typeof exportOptions>
) {
    const service = createMistakeService(db),
        images = createImageService(db);
    const entries = opts.id ? [service.get(owner, opts.id)] : [];
    if (!opts.id)
        for (;;) {
            const page = service.list(
                owner,
                opts.subject,
                opts.status,
                entries.length,
                opts.q
            );
            entries.push(...page.mistakes);
            if (!page.hasMore) break;
            if (entries.length >= 300)
                throw new AppError(
                    413,
                    'LIMIT',
                    '每次最多导出 300 道，请先按科目或状态筛选。'
                );
        }
    if (!entries.length)
        throw new AppError(400, 'EMPTY', '没有符合条件的错题。');
    let content = '',
        size = 0;
    for (const [i, e] of entries.entries()) {
        let photo = '';
        for (const id of opts.images
            ? [e.diagram, e.sourceImageUrl?.split('/').pop()]
            : []) {
            if (!id) continue;
            const bytes = await images.readDiagram(owner, id);
            size += bytes.length;
            photo +=
                '<img alt="原题" src="data:image/webp;base64,' +
                Buffer.from(bytes).toString('base64') +
                '"/>';
        }
        size +=
            e.question.length +
            (opts.answers ? e.answer.length : 0) +
            (opts.notes ? e.notes.length : 0);
        if (size > 24000000 || content.length > 32000000)
            throw new AppError(
                413,
                'LIMIT',
                '内容过大，请减少题目数量或取消原图。'
            );
        content +=
            '<article><h2><em>' +
            String(i + 1).padStart(2, '0') +
            '</em>' +
            esc(e.title) +
            '</h2><aside>' +
            esc(e.subject) +
            ' · ' +
            e.status +
            ' · 已复习 ' +
            e.reviewCount +
            ' 次</aside>' +
            photo +
            '<h3>题目</h3><section>' +
            markup(e.question) +
            '</section>';
        if (opts.answers)
            content +=
                '<h3>参考答案</h3><section>' +
                markup(e.answer || '暂无解析') +
                '</section>';
        else content += '<div class="lines"></div>';
        if (opts.notes && e.notes)
            content +=
                '<h3>我的笔记</h3><section>' + markup(e.notes) + '</section>';
        content += '</article>';
    }
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>考研错题本</title><style>${fontStyles()}${css}</style><body><header><small>考研备考助手　 /　 学习档案</small><h1>错题本 · ${opts.answers ? '解析版' : '练习版'}</h1><div>共 ${entries.length} 道　 ·　 ${new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}</div></header>${content}</body></html>`;
}
let running = 0;
export async function renderNotebook(html: string) {
    if (running >= 2)
        throw new AppError(429, 'BUSY', '正在导出其他文件，请稍后重试。');
    running++;
    try {
        const { chromium } = await import('playwright-core');
        const browser = await chromium
            .launch({ channel: 'chrome', headless: true })
            .catch(() => chromium.launch({ channel: 'msedge', headless: true }))
            .catch(() => {
                throw new AppError(
                    503,
                    'NO_BROWSER',
                    '服务器未找到可用浏览器，请使用预览中的打印功能保存 PDF。'
                );
            });
        try {
            const page = await browser.newPage({
                javaScriptEnabled: false,
                offline: true,
            });
            await page.setViewportSize({ width: 670, height: 984 });
            await page.emulateMedia({ media: 'print' });
            await page.setContent(html);
            await page.evaluate(
                `(async()=>{await document.fonts.ready;for(const el of document.querySelectorAll('.katex-display'))if(el.scrollWidth>el.clientWidth)el.style.fontSize=el.clientWidth/el.scrollWidth*95+'%'})()`
            );
            return await page.pdf({
                format: 'A4',
                preferCSSPageSize: true,
                printBackground: true,
                displayHeaderFooter: true,
                headerTemplate: '<span></span>',
                footerTemplate:
                    '<div style="width:100%;text-align:center;font-size:10px;color:#657587"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
            });
        } finally {
            await browser.close();
        }
    } finally {
        running--;
    }
}
