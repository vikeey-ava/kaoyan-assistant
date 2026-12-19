import { Router } from 'express';
import { z } from 'zod';
import { normalize, kinds } from '../../shared/answers';
import type { Database } from 'bun:sqlite';
import type { catalog } from '../services/catalog';
import { AppError } from '../errors/app-error';
import { randomInt } from 'node:crypto';
import { createImageService } from '../services/image.service';

const field = (max: number) => z.string().trim().min(1).max(max);
const question = z
    .object({
        subject: z.enum(['数学', '英语', '政治']),
        topic: field(40),
        title: field(500),
        diagram: z.uuid().optional(),
        kind: z.enum(['single', 'multi', 'blank', 'judge']).default('single'),
        options: z.array(field(300)).max(4),
        key: z.union([z.string(), z.number()]),
        why: field(2000),
    })
    .transform((q, ctx) => {
        const key = normalize(q.key, q.kind);
        const length = q.kind === 'blank' ? 0 : q.kind === 'judge' ? 2 : 4;
        if (
            key === null ||
            key === -1 ||
            (q.kind === 'multi' && String(key).length < 2) ||
            q.options.length !== length ||
            new Set(q.options).size !== length ||
            (q.kind === 'judge' && q.options.join('|') !== '正确|错误')
        ) {
            ctx.addIssue({ code: 'custom', message: '题目格式不符' });
            return z.NEVER;
        }
        return { ...q, key };
    });
const change = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('add'),
        items: z.array(question).min(1).max(100),
    }),
    z.object({
        action: z.literal('edit'),
        id: z.number().int(),
        item: question,
    }),
    z.object({ action: z.literal('delete'), id: z.number().int() }),
]);
export function catalogRouter(
    db: Database,
    store: ReturnType<typeof catalog>,
    provider: (id: string) => import('../providers/llm.types').LlmProvider,
    aiReady: boolean
) {
    const router = Router();
    router.use((_, res, next) => {
        res.set('Cache-Control', 'no-store');
        res.locals.admin = !!db
            .query('SELECT 1 FROM bank_admins WHERE user_id=?')
            .get(res.locals.user.id);
        next();
    });
    router.get('/', async (_, res) => {
        const { questions } = await store.read();
        const counts = Object.fromEntries(
            ['综合', '数学', '英语', '政治'].map((s) => [
                s,
                questions.filter((q) => s === '综合' || q.subject === s).length,
            ])
        );
        const byKind = Object.fromEntries(
            Object.keys(counts).map((s) => [
                s,
                Object.fromEntries(
                    Object.keys(kinds).map((kind) => [
                        kind,
                        questions.filter(
                            (q) =>
                                (s === '综合' || q.subject === s) &&
                                (q.kind ?? 'single') === kind
                        ).length,
                    ])
                ),
            ])
        );
        res.json({ counts, byKind, admin: res.locals.admin });
    });
    router.use((_, res, next) => {
        if (!res.locals.admin)
            throw new AppError(403, 'FORBIDDEN', '仅题库管理员可访问');
        next();
    });
    router.post('/draft', async (req, res) => {
        if (!aiReady) throw new AppError(409, 'NO_MODEL', '请先配置真实模型。');
        const config = z
            .object({
                subject: z.enum(['数学', '英语', '政治']),
                topic: field(40),
                kind: z.enum(['single', 'multi', 'judge', 'blank']),
            })
            .safeParse(req.body);
        if (!config.success)
            throw new AppError(
                400,
                'INVALID',
                '请选择科目、题型，并填写知识点。'
            );
        const fields = config.data;
        const format = {
            single: '四个不同选项，key 是从 0 开始的正确选项数字',
            multi: '四个不同选项，key 是按顺序排列的至少两个不同大写字母，例如 AC',
            judge: 'options 固定为 ["正确","错误"]，key 为数字 0 或 1',
            blank: 'options 为空数组，key 为一个精确、唯一、易于输入的字符串答案，题干注明填写格式',
        }[fields.kind];
        const answer = await provider(res.locals.user.id).chat(
            [
                {
                    role: 'system',
                    content:
                        '你是考研命题老师。依据用户提供的科目与知识点出一道原创' +
                        kinds[fields.kind] +
                        '。只返回 JSON 对象，包含 title 题干、options 选项数组、key 正确答案和 why 解析。' +
                        format +
                        '。请自行验算，不在题干泄露答案。',
                },
                { role: 'user', content: JSON.stringify(fields) },
            ],
            { maxTokens: 1300 }
        );
        let raw;
        try {
            raw = JSON.parse(
                answer.content
                    .trim()
                    .replace(/^\x60{3}(?:json)?/i, '')
                    .replace(/\x60{3}$/, '')
            );
        } catch {}
        const result = question.safeParse({ ...raw, ...fields });
        if (!result.success)
            throw new AppError(
                502,
                'BAD_DRAFT',
                '模型返回的题目格式不完整，请重试或手动录入。'
            );
        res.json({ draft: result.data });
    });
    router.get('/admin', async (_, res) =>
        res.json({ ...(await store.read()), aiReady, storage: store.storage })
    );
    router.post('/admin', async (req, res) => {
        const parsed = change.safeParse(req.body);
        if (!parsed.success)
            throw new AppError(
                400,
                'INVALID',
                '请核对题型、选项和正确答案。多选题至少设两个正确选项，填空题填写文本答案，每批最多 100 题。'
            );
        const op = parsed.data;
        const figures =
            op.action === 'delete'
                ? []
                : (op.action === 'add' ? op.items : [op.item]).flatMap((q) =>
                      q.diagram ? [q.diagram] : []
                  );
        const images = createImageService(db);
        for (const id of figures) {
            if (!db.query('SELECT 1 FROM bank_diagrams WHERE id=?').get(id))
                images.own(res.locals.user.id, id);
        }
        const { revision, questions } = await store.read();
        if (req.body.revision !== revision)
            throw new AppError(409, 'STALE', '题库已更新，请重新加载。');
        if (op.action === 'add') {
            for (const item of op.items)
                questions.push({ ...item, id: randomInt(1000, 2 ** 47) });
        } else {
            const i = questions.findIndex((q) => q.id === op.id);
            if (i < 0) throw new AppError(404, 'MISSING', '题目不存在');
            if (op.action === 'delete') questions.splice(i, 1);
            else questions[i] = { ...op.item, id: op.id };
        }
        if (
            questions.length > 2000 ||
            new Set(questions.map((q) => q.subject + '|' + q.title)).size !==
                questions.length
        )
            throw new AppError(
                400,
                'DUPLICATE',
                '同一科目题干不能重复，题库上限 2000 题。'
            );
        const saved = await store.write(revision, questions);
        for (const id of figures)
            db.run('INSERT OR IGNORE INTO bank_diagrams VALUES(?)', [id]);
        res.json({
            ...saved,
            aiReady,
            storage: store.storage,
        });
    });
    return router;
}
