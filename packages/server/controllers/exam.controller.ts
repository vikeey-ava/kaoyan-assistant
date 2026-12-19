import { normalize, label, type Answer } from '../../shared/answers';
import { Router } from 'express';
import type { Database } from 'bun:sqlite';
import type { Question } from '../services/questions';
import type { catalog } from '../services/catalog';
import { AppError } from '../errors/app-error';

type Row = {
    id: string;
    subject: string;
    paper: string;
    answers: string;
    started: number;
    deadline: number | null;
    finished: number | null;
    correct: number | null;
};
export function examRouter(db: Database, store: ReturnType<typeof catalog>) {
    const router = Router();
    const active = db.query<Row, [string]>(
        'SELECT * FROM exams WHERE owner=? AND finished IS NULL'
    );
    const fail = (message: string): never => {
        throw new AppError(400, 'EXAM', message);
    };
    function finish(owner: string, row: Row, now: number) {
        const answers: Answer[] = JSON.parse(row.answers);
        const paper: Question[] = JSON.parse(row.paper);
        let correct = 0;
        paper.forEach((q, i) => {
            if (answers[i] === q.key) {
                correct++;
                return;
            }
            if (answers[i] === -1) return;
            const data = {
                title: (q.topic + ' · ' + q.title).slice(0, 120),
                diagram: q.diagram,
                subject: q.subject,
                question: [
                    q.title,
                    ...q.options.map((s, j) => 'ABCD'[j] + '. ' + s),
                ].join('\n\n'),
                answer: label(q.key, q.options) + '。' + q.why,
                notes: '首次作答：' + label(answers[i]!, q.options),
                status: '未掌握',
            };
            db.run(
                'INSERT INTO mistakes(id,user_id,source_key,data,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,source_key) DO NOTHING',
                [
                    crypto.randomUUID(),
                    owner,
                    'exam:' + q.id,
                    JSON.stringify(data),
                    now,
                ]
            );
        });
        db.run('UPDATE exams SET finished=?, correct=? WHERE id=?', [
            Math.min(now, row.deadline ?? now),
            correct,
            row.id,
        ]);
    }
    router.use((_req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const owner = res.locals.user.id;
        db.transaction(() => {
            const row = active.get(owner);
            if (row?.deadline && row.deadline <= Date.now())
                finish(owner, row, Date.now());
        }).immediate();
        next();
    });
    function state(owner: string, id?: string) {
        const row = id
            ? db
                  .query<Row, [string, string]>(
                      'SELECT * FROM exams WHERE owner=? AND id=?'
                  )
                  .get(owner, id)
            : active.get(owner);
        if (id && !row) fail('试卷不存在');
        const history = db
            .query(
                'SELECT id,subject,finished,correct,json_array_length(paper) AS total FROM exams WHERE owner=? AND finished IS NOT NULL ORDER BY finished DESC LIMIT 30'
            )
            .all(owner);
        const paper: Question[] = row ? JSON.parse(row.paper) : [];
        return {
            history,
            now: Date.now(),
            exam: row
                ? {
                      ...row,
                      answers: JSON.parse(row.answers),
                      paper: row.finished
                          ? paper
                          : paper.map(({ key, why, ...rest }) => rest),
                  }
                : null,
        };
    }
    router.get('/', (_, res) => res.json(state(res.locals.user.id)));
    router.get('/stats/topics', async (_, res) => {
        const rows = db
            .query<Row, [string]>(
                'SELECT * FROM exams WHERE owner=? AND finished IS NOT NULL ORDER BY finished DESC LIMIT 30'
            )
            .all(res.locals.user.id);
        const attempts = rows.flatMap((row) => {
            const answers: Answer[] = JSON.parse(row.answers);
            return (JSON.parse(row.paper) as Question[]).flatMap((q, i) =>
                answers[i] === -1
                    ? []
                    : [{ topic: q.topic, correct: q.key === answers[i] }]
            );
        });
        if (process.env.ANALYTICS_URL && attempts.length) {
            try {
                const result = await fetch(
                    process.env.ANALYTICS_URL + '/topics',
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(attempts),
                        signal: AbortSignal.timeout(2000),
                    }
                );
                if (result.ok) {
                    res.json(await result.json());
                    return;
                }
            } catch {
                /* Local mode also works when the Java service is offline. */
            }
        }
        const topics = [...new Set(attempts.map((a) => a.topic))];
        res.json(
            topics
                .map((topic) => {
                    const group = attempts.filter((a) => a.topic === topic);
                    return {
                        topic,
                        count: group.length,
                        accuracy: Math.round(
                            (group.filter((a) => a.correct).length * 100) /
                                group.length
                        ),
                    };
                })
                .sort((a, b) => a.accuracy - b.accuracy)
        );
    });
    router.get('/:id', (req, res) =>
        res.json(state(res.locals.user.id, req.params.id))
    );
    router.post('/', async (req, res) => {
        const owner = res.locals.user.id;
        const { subject, timed, count, questionId, kind } = req.body ?? {};
        const pool = (await store.read()).questions.filter(
            (q) =>
                (subject === '综合' || q.subject === subject) &&
                (questionId === undefined || q.id === questionId) &&
                (!kind || (q.kind ?? 'single') === kind)
        );
        if (
            typeof timed !== 'boolean' ||
            ![1, 2, 3, 5, 10, 15, 30].includes(count) ||
            count > pool.length
        )
            fail('请选择有效科目和题量');
        if (questionId !== undefined && active.get(owner))
            fail('有尚未交卷的练习，请先在刷题与考试完成交卷。');
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j]!, pool[i]!];
        }
        if (req.body.adaptive === true) {
            const last = new Map<number, boolean>();
            const recent = db
                .query<Row, [string]>(
                    'SELECT paper,answers FROM exams WHERE owner=? AND finished IS NOT NULL ORDER BY finished DESC, rowid DESC LIMIT 30'
                )
                .all(owner);
            for (const row of recent) {
                const answers: Answer[] = JSON.parse(row.answers);
                const questions: Question[] = JSON.parse(row.paper);
                questions.forEach((q, i) => {
                    if (answers[i] !== -1 && !last.has(q.id))
                        last.set(q.id, q.key === answers[i]);
                });
            }
            const rank = (q: Question) =>
                last.has(q.id) ? (last.get(q.id) ? 2 : 0) : 1;
            pool.sort((a, b) => rank(a) - rank(b));
        }
        const paper = pool.slice(0, count);
        const now = Date.now();
        db.run(
            'INSERT OR IGNORE INTO exams(id,owner,subject,paper,answers,started,deadline) VALUES(?,?,?,?,?,?,?)',
            [
                crypto.randomUUID(),
                owner,
                subject,
                JSON.stringify(paper),
                JSON.stringify(Array(count).fill(-1)),
                now,
                timed ? now + count * 60000 : null,
            ]
        );
        res.json(state(owner));
    });
    router.post('/:id', (req, res) => {
        const owner = res.locals.user.id;
        db.transaction(() => {
            const row = active.get(owner);
            if (!row || row.id !== req.params.id) return;
            const now = Date.now();
            if (
                req.body?.submit === true ||
                (row.deadline && now >= row.deadline)
            )
                return finish(owner, row, now);
            const { index, choice } = req.body ?? {};
            const answers: Answer[] = JSON.parse(row.answers);
            if (
                !Number.isInteger(index) ||
                index < 0 ||
                index >= answers.length
            )
                fail('选项无效');
            const question = (JSON.parse(row.paper) as Question[])[index]!;
            const answer = normalize(choice, question.kind);
            if (answer === null)
                throw new AppError(400, 'INVALID', '答案格式与题型不符。');
            answers[index] = answer;
            db.run('UPDATE exams SET answers=? WHERE id=?', [
                JSON.stringify(answers),
                row.id,
            ]);
        }).immediate();
        res.json(state(owner, req.params.id));
    });
    return router;
}
