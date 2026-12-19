import { Router } from 'express';
import type { Database } from 'bun:sqlite';
import { AppError } from '../errors/app-error';
import { z } from 'zod';

const command = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('start'),
        minutes: z.number().int().min(1).max(120),
        subject: z.enum(['数学', '英语', '政治', '专业课', '其他']),
    }),
    z.object({ action: z.enum(['pause', 'resume', 'cancel']), id: z.uuid() }),
    z.object({ action: z.literal('publish'), enabled: z.boolean() }),
]);
const day = 86400000,
    offset = 8 * 3600000;
type Session = {
    id: string;
    minutes: number;
    subject: string;
    deadline: number | null;
    remaining: number | null;
};

export function focusRouter(db: Database) {
    const router = Router();
    const active = db.query<Session, [string, number]>(
        'SELECT id,subject,minutes,deadline,remaining FROM focus_sessions WHERE owner=? AND (deadline IS NULL OR deadline>?)'
    );
    function summary(owner: string, now: number) {
        const today = Math.floor((now + offset) / day) * day - offset;
        const since = today - 6 * day;
        const monday =
            today - ((new Date(today + offset).getUTCDay() + 6) % 7) * day;
        const rows = db
            .query<
                { deadline: number; minutes: number; subject: string },
                [string, number, number]
            >(
                'SELECT deadline,minutes,subject FROM focus_sessions WHERE owner=? AND deadline BETWEEN ? AND ? ORDER BY deadline DESC'
            )
            .all(owner, since, now);
        const days = Array.from({ length: 7 }, (_, i) => ({
            date: new Date(since + offset + i * day).toISOString().slice(5, 10),
            minutes: 0,
        }));
        const subjects: Record<string, number> = {};
        for (const r of rows) {
            days[Math.floor((r.deadline - since) / day)]!.minutes += r.minutes;
            subjects[r.subject] = (subjects[r.subject] ?? 0) + r.minutes;
        }
        const leaders = db
            .query(
                `SELECT u.username,SUM(f.minutes) AS minutes FROM focus_sessions f
 JOIN focus_public p ON p.owner=f.owner JOIN users u ON u.id=f.owner
 WHERE f.deadline BETWEEN ? AND ? GROUP BY u.id ORDER BY minutes DESC,u.username LIMIT 10`
            )
            .all(monday, now);
        return {
            now,
            active: active.get(owner, now),
            days,
            subjects,
            rounds: rows.length,
            leaders,
            public: !!db
                .query('SELECT 1 FROM focus_public WHERE owner=?')
                .get(owner),
        };
    }
    router.use((_, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    router.get('/', (_, res) =>
        res.json(summary(res.locals.user.id, Date.now()))
    );
    router.post('/', (req, res) => {
        const parsed = command.safeParse(req.body);
        if (!parsed.success)
            throw new AppError(
                400,
                'INVALID',
                '请选择科目和 1 至 120 分钟的整数时长。'
            );
        const op = parsed.data,
            owner = res.locals.user.id;
        const conflict = () =>
            new AppError(409, 'STALE', '计时状态已变化，请刷新后重试。');
        db.transaction(() => {
            const now = Date.now(),
                current = active.get(owner, now);
            if (op.action === 'publish') {
                db.run(
                    op.enabled
                        ? 'INSERT OR IGNORE INTO focus_public VALUES(?)'
                        : 'DELETE FROM focus_public WHERE owner=?',
                    [owner]
                );
            } else if (op.action === 'start') {
                if (current) throw conflict();
                db.run('INSERT INTO focus_sessions VALUES(?,?,?,?,?,NULL)', [
                    crypto.randomUUID(),
                    owner,
                    op.subject,
                    op.minutes,
                    now + op.minutes * 60000,
                ]);
            } else {
                if (!current || current.id !== op.id) throw conflict();
                if (op.action === 'cancel')
                    db.run('DELETE FROM focus_sessions WHERE id=?', [op.id]);
                else if (op.action === 'pause' && current.deadline)
                    db.run(
                        'UPDATE focus_sessions SET deadline=NULL, remaining=? WHERE id=?',
                        [current.deadline - now, op.id]
                    );
                else if (op.action === 'resume' && current.remaining)
                    db.run(
                        'UPDATE focus_sessions SET deadline=?,remaining=NULL WHERE id=?',
                        [now + current.remaining, op.id]
                    );
                else throw conflict();
            }
        }).immediate();
        res.json(summary(owner, Date.now()));
    });
    return router;
}
