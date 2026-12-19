import { Router } from 'express';
import type { Database } from 'bun:sqlite';
import type { Reports } from '../services/reports';
import { AppError } from '../errors/app-error';
export function reportRouter(db: Database, jobs: Reports) {
    const router = Router();
    router.use((_, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    router.get('/unread', (_, res) =>
        res.json(
            db
                .query(
                    'SELECT coalesce(sum(unread),0) unread FROM (SELECT unread FROM reports WHERE owner=? ORDER BY created DESC LIMIT 20)'
                )
                .get(res.locals.user.id)
        )
    );
    router.get('/', (_, res) => {
        const rows = db
            .query<{ snapshot: string }, [string]>(
                'SELECT id,created,state,result,snapshot,unread,transport FROM reports WHERE owner=? ORDER BY created DESC LIMIT 20'
            )
            .all(res.locals.user.id);
        res.json({
            aiReady: jobs.aiReady,
            items: rows.map((r) => ({
                ...r,
                snapshot: JSON.parse(r.snapshot),
            })),
        });
    });
    router.post('/', (req, res) => {
        if (typeof req.body?.ai !== 'boolean')
            throw new AppError(400, 'INVALID', '请选择报告类型。');
        res.status(202).json({
            id: jobs.create(res.locals.user.id, req.body.ai),
        });
    });
    router.post('/:id/read', (req, res) => {
        db.run('UPDATE reports SET unread=0 WHERE owner=? AND id=?', [
            res.locals.user.id,
            req.params.id,
        ]);
        res.json({ ok: true });
    });
    return router;
}
