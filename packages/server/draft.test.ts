import { test, expect } from 'bun:test';
import express from 'express';
import { once } from 'node:events';
import { openDatabase } from './database/database';
import { catalog } from './services/catalog';
import { catalogRouter } from './controllers/catalog';
import { AppError } from './errors/app-error';

test('model drafts require admin review and reject ambiguous answer keys', async () => {
    const db = openDatabase(':memory:');
    const store = catalog(db);
    db.run("INSERT INTO users VALUES('a','editor','unused',0)");
    db.run("INSERT INTO bank_admins VALUES('a')");
    const initial = await store.read();
    let key = 'CA';
    const app = express();
    app.use(express.json());
    app.use((_, res, next) => {
        res.locals.user = { id: 'a' };
        next();
    });
    app.use(
        catalogRouter(
            db,
            store,
            () => ({
                async chat() {
                    return {
                        model: 'fake',
                        content: JSON.stringify({
                            title: '以下哪些数是偶数？',
                            options: ['2', '3', '4', '5'],
                            key,
                            why: '2 和 4 都可被 2 整除。',
                        }),
                    };
                },
                async *stream() {
                    yield { type: 'done' };
                },
            }),
            true
        )
    );
    app.use(((e: AppError, _req, res, _next) =>
        res.sendStatus(e.status)) as express.ErrorRequestHandler);
    const server = app.listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const addr = server.address();
        if (!addr || typeof addr === 'string') throw Error();
        const draft = () =>
            fetch('http://127.0.0.1:' + addr.port + '/draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subject: '数学',
                    topic: '偶数',
                    kind: 'multi',
                }),
            });
        expect(await (await draft()).json()).toMatchObject({
            draft: { key: 'AC', kind: 'multi' },
        });
        key = 'AA';
        expect((await draft()).status).toBe(502);
        expect((await store.read()).revision).toBe(initial.revision);
    } finally {
        server.close();
        db.close();
    }
});
