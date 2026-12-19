import { test, expect } from 'bun:test';
import { createApp } from './app';
import { openDatabase } from './database/database';
import { bank } from './services/questions';
test('exam ownership, resume, scoring, expiry, statistics and deduplication', async () => {
    const db = openDatabase(':memory:');
    const origin = 'http://study.local';
    const server = createApp(db, { origin, localCatalog: true }).listen(
        0,
        '127.0.0.1'
    );
    try {
        await new Promise((resolve) => server.once('listening', resolve));
        const addr = server.address();
        if (!addr || typeof addr === 'string') throw Error();
        const send = (path: string, cookie = '', body?: object) =>
            fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
                headers: {
                    Origin: origin,
                    Cookie: cookie,
                    'Content-Type': 'application/json',
                },
                method: body ? 'POST' : 'GET',
                body: JSON.stringify(body),
            });
        const signup = async (username: string) =>
            (
                await send('auth/register', '', {
                    username,
                    password: 'password-123',
                })
            ).headers
                .get('set-cookie')!
                .split(';')[0]!;
        const a = await signup('exam_alice'),
            b = await signup('exam_bob');
        expect((await send('exams')).status).toBe(401);
        const read = async (path: string, body?: object): Promise<any> =>
            (await send('exams' + path, a, body)).json();
        const { exam } = await read('', {
            subject: '数学',
            kind: 'single',
            count: 5,
            timed: true,
        });
        expect(exam.paper[0].key).toBeUndefined();
        const path = '/' + exam.id;
        expect((await send('exams' + path, b)).status).toBe(400);
        for (let i = 0; i < 2; i++) {
            const key = bank.find((q) => q.title === exam.paper[i].title)!.key;
            await read(path, { index: i, choice: (key + i) % 4 });
        }
        expect((await read('')).exam.answers[0]).toBeGreaterThanOrEqual(0);
        db.run('UPDATE exams SET deadline=?', [Date.now() - 1]);
        expect((await read(path, { index: 2, choice: 1 })).exam.correct).toBe(
            1
        );
        expect((await read(path, { submit: true })).exam.answers[2]).toBe(-1);
        expect(db.query('SELECT * FROM mistakes').all()).toHaveLength(1);
        expect(
            (await read('/stats/topics')).map((s: any) => s.accuracy)
        ).toEqual([0, 100]);
    } finally {
        server.close();
        db.close();
    }
});
