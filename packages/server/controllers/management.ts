import { Router } from 'express';
import type { Database } from 'bun:sqlite';
import { z } from 'zod';
import { AppError } from '../errors/app-error';
const mutation = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('发布公告'),
        title: z.string().trim().min(1).max(60),
        body: z.string().trim().min(1).max(1500),
    }),
    z.object({ action: z.literal('撤回公告'), id: z.uuid() }),
    z.object({
        action: z.enum([
            '授予题库权限',
            '撤销题库权限',
            '禁用账号',
            '恢复账号',
        ]),
        id: z.uuid(),
    }),
]);
export function managementRouter(db: Database) {
    const router = Router();
    const isSystem = (id: string) =>
        !!db.query('SELECT 1 FROM system_admins WHERE user_id=?').get(id);
    router.use((_, res, next) => {
        res.set('Cache-Control', 'no-store');
        res.locals.system = isSystem(res.locals.user.id);
        next();
    });
    router.get('/access', (_, res) =>
        res.json({
            system: res.locals.system,
            bank: !!db
                .query('SELECT 1 FROM bank_admins WHERE user_id=?')
                .get(res.locals.user.id),
        })
    );
    router.use((_, res, next) => {
        if (!res.locals.system)
            throw new AppError(403, 'FORBIDDEN', '需要系统管理员权限。');
        next();
    });
    router.get('/', (req, res) => {
        const search = String(req.query.search ?? '')
            .trim()
            .slice(0, 24);
        const offset = Math.max(
            0,
            Math.min(1000000, parseInt(String(req.query.offset), 10) || 0)
        );
        const users = db
            .query(
                `SELECT u.id,u.username,u.created_at, s.user_id IS NOT NULL AS system,
 b.user_id IS NOT NULL AS bank,d.user_id IS NOT NULL AS disabled FROM users u
 LEFT JOIN system_admins s ON s.user_id=u.id LEFT JOIN bank_admins b ON b.user_id=u.id
 LEFT JOIN disabled_accounts d ON d.user_id=u.id WHERE instr(lower(u.username),lower(?))>0
 ORDER BY u.created_at DESC,u.id LIMIT 21 OFFSET ?`
            )
            .all(search, offset);
        const totals = db
            .query(
                `SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM disabled_accounts) disabled,
 (SELECT count(*) FROM exams WHERE finished IS NOT NULL) exams,
 (SELECT count(*) FROM mistakes) mistakes`
            )
            .get();
        const notices = db
            .query(
                'SELECT id,title,body,created FROM notices WHERE withdrawn IS NULL ORDER BY created DESC'
            )
            .all();
        const log = db
            .query('SELECT * FROM management_log ORDER BY id DESC LIMIT 30')
            .all();
        res.json({
            trend: db
                .query(
                    `WITH RECURSIVE days(day) AS (SELECT date('now','+8 hours','-13 days') UNION ALL SELECT date(day,'+1 day') FROM days WHERE day<date('now','+8 hours'))
            SELECT day,(SELECT count(*) FROM users WHERE date(created_at/1000,'unixepoch','+8 hours')=day) registrations,
            (SELECT count(*) FROM exams WHERE date(finished/1000,'unixepoch','+8 hours')=day) submissions FROM days ORDER BY day`
                )
                .all(),
            users: users.slice(0, 20),
            more: users.length > 20,
            totals,
            notices,
            log,
        });
    });
    router.post('/', (req, res) => {
        const parsed = mutation.safeParse(req.body);
        if (!parsed.success)
            throw new AppError(400, 'INVALID', '请检查操作、账号或公告内容。');
        const op = parsed.data;
        db.transaction(() => {
            const actor = res.locals.user;
            if (!isSystem(actor.id))
                throw new AppError(403, 'FORBIDDEN', '权限已变更。');
            let target: string;
            const now = Date.now();
            if (op.action === '发布公告') {
                if (
                    db
                        .query(
                            'SELECT 1 FROM notices WHERE withdrawn IS NULL LIMIT 1 OFFSET 9'
                        )
                        .get()
                )
                    throw new AppError(
                        409,
                        'LIMIT',
                        '最多同时展示 10 条公告，请先撤回旧公告。'
                    );
                db.run('INSERT INTO notices VALUES(?,?,?,?,NULL)', [
                    crypto.randomUUID(),
                    op.title,
                    op.body,
                    now,
                ]);
                target = op.title;
            } else if (op.action === '撤回公告') {
                const notice = db
                    .query<{ title: string }, [string]>(
                        'SELECT title FROM notices WHERE id=? AND withdrawn IS NULL'
                    )
                    .get(op.id);
                if (!notice)
                    throw new AppError(404, 'MISSING', '公告已撤回或不存在。');
                db.run('UPDATE notices SET withdrawn=? WHERE id=?', [
                    now,
                    op.id,
                ]);
                target = notice.title;
            } else {
                const user = db
                    .query<{ username: string }, [string]>(
                        'SELECT username FROM users WHERE id=?'
                    )
                    .get(op.id);
                if (!user) throw new AppError(404, 'MISSING', '用户不存在。');
                if (isSystem(op.id) || op.id === actor.id)
                    throw new AppError(
                        403,
                        'PROTECTED',
                        '系统管理员账号受保护。'
                    );
                target = user.username;
                switch (op.action) {
                    case '禁用账号':
                        db.run(
                            'INSERT OR IGNORE INTO disabled_accounts VALUES(?)',
                            [op.id]
                        );
                        db.run('DELETE FROM sessions WHERE user_id=?', [op.id]);
                        break;
                    case '恢复账号':
                        db.run(
                            'DELETE FROM disabled_accounts WHERE user_id=?',
                            [op.id]
                        );
                        break;
                    case '授予题库权限':
                        db.run('INSERT OR IGNORE INTO bank_admins VALUES(?)', [
                            op.id,
                        ]);
                        break;
                    case '撤销题库权限':
                        db.run('DELETE FROM bank_admins WHERE user_id=?', [
                            op.id,
                        ]);
                        break;
                }
            }
            db.run(
                'INSERT INTO management_log(actor,action,target,created) VALUES(?,?,?,?)',
                [actor.username, op.action, target, now]
            );
        }).immediate();
        res.json({ ok: true });
    });
    return router;
}
