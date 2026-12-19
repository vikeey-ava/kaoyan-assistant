import { test, expect } from 'bun:test';
import { createApp } from './app';
import { openDatabase } from './database/database';
import { extra } from './services/extra-questions';
import { bank } from './services/questions';
import { catalog } from './services/catalog';
import { once } from 'node:events';

test('mixed answers, outcome consistency, invalid answers and old catalog upgrade', async () => {
    const db = openDatabase(':memory:');
    const storage = catalog(db);
    const initial = await storage.read();
    expect(initial.questions.length).toBe(30);
    await storage.write(
        initial.revision,
        initial.questions.filter((q) => q.id !== 30)
    );
    expect((await storage.read()).questions.length).toBe(29);
    const origin = 'http://study.local';
    const app = createApp(db, { origin, localCatalog: true });
    const server = app.listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const addr = server.address();
        if (!addr || typeof addr === 'string') throw Error();
        const port = addr.port;
        let cookie = '';
        async function send(
            path: string,
            body?: object,
            expected = 200
        ): Promise<any> {
            const r = await fetch('http://127.0.0.1:' + port + '/api/' + path, {
                headers: {
                    Origin: origin,
                    Cookie: cookie,
                    'Content-Type': 'application/json',
                },
                method: body ? 'POST' : 'GET',
                body: JSON.stringify(body),
            });
            cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
            expect(r.status).toBe(expected);
            return r.json();
        }
        await send(
            'auth/register',
            { username: 'mixed_check', password: 'password-123' },
            201
        );
        await send('catalog/draft', {}, 403);
        const { exam } = await send('exams', {
            subject: '数学',
            count: 10,
            timed: false,
        });
        const path = 'exams/' + exam.id;
        for (const [index, q] of exam.paper.entries()) {
            expect(q.key).toBeUndefined();
            const original = [...bank, ...extra].find(
                (s) => s.title === q.title
            )!;
            if (q.kind === 'multi')
                await send(path, { index, choice: 'AA' }, 400);
            if (q.kind === 'judge') await send(path, { index, choice: 2 }, 400);
            if (q.kind === 'blank')
                await send(path, { index, choice: 48 }, 400);
            const choice =
                original.id === 16
                    ? 'CA'
                    : original.id === 17
                      ? 'AB'
                      : q.kind === 'blank'
                        ? ' ４８ '
                        : original.key;
            await send(path, { index, choice });
        }
        const finished = await send(path, { submit: true });
        expect(finished.exam.correct).toBe(9);
        expect((await send('dashboard')).practice).toMatchObject({
            answered: 10,
            correct: 9,
        });
        const m = await send('mistakes');
        expect(m.mistakes).toHaveLength(1);
        expect(m.mistakes[0].answer).toContain('D ·');
        await send('reports', { ai: false }, 202);
        expect((await send('reports')).items[0].snapshot).toMatchObject({
            total: 10,
            correct: 9,
        });
        const next = await send('exams', {
            subject: '数学',
            count: 1,
            timed: false,
            adaptive: true,
        });
        expect(next.exam.paper[0].id).toBe(17);
    } finally {
        server.close();
        db.close();
    }
});
