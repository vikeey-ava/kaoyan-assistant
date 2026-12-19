import { expect, test } from 'bun:test';
import { openDatabase } from './database/database';
import { createApp } from './app';
test('focus timer enforces ownership and counts completed sessions only with opt-in ranking', async () => {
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
        const send = (cookie = '', body?: object, path = 'focus') =>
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
                await send(
                    '',
                    { username, password: 'strong-pass123' },
                    'auth/register'
                )
            ).headers
                .get('set-cookie')!
                .split(';')[0]!;
        const a = await signup('focus_alice'),
            b = await signup('focus_bob');
        const read = async (cookie: string, body?: object): Promise<any> =>
            (await send(cookie, body)).json();
        expect((await send()).status).toBe(401);
        const start = { action: 'start', subject: '英语', minutes: 25 };
        expect((await send(a, { ...start, minutes: 0 })).status).toBe(400);
        const { active } = await read(a, start);
        expect((await read(a)).active.id).toBe(active.id);
        expect((await send(a, start)).status).toBe(409);
        const id = active.id;
        expect((await send(b, { action: 'cancel', id })).status).toBe(409);
        const paused = await read(a, { action: 'pause', id });
        expect(paused.active.remaining).toBeGreaterThan(0);
        expect(paused.rounds).toBe(0);
        expect(
            (await read(a, { action: 'resume', id })).active.deadline
        ).toBeGreaterThan(Date.now());
        db.run('UPDATE focus_sessions SET deadline=? WHERE id=?', [
            Date.now(),
            id,
        ]);
        const report = await read(a);
        expect(report.days[6].minutes).toBe(25);
        expect(report.subjects.英语).toBe(25);
        expect(report.active).toBeNull();
        expect((await read(b)).leaders).toEqual([]);
        await read(a, { action: 'publish', enabled: true });
        expect((await read(b)).leaders).toEqual([
            { username: 'focus_alice', minutes: 25 },
        ]);
        expect((await read(b)).rounds).toBe(0);
        await read(a, { action: 'publish', enabled: false });
        expect((await read(b)).leaders).toEqual([]);
        const next = await read(a, start);
        expect(
            (await read(a, { action: 'cancel', id: next.active.id })).rounds
        ).toBe(1);
    } finally {
        server.close();
        db.close();
    }
});
