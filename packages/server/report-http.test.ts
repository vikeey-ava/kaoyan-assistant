import { test, expect } from 'bun:test';
import { openDatabase } from './database/database';
import { createApp } from './app';
test('report inbox, unread badge and read receipts belong to the authenticated user', async () => {
    const db = openDatabase(':memory:');
    const origin = 'http://study.local';
    const app = createApp(db, { origin, localCatalog: true });
    const server = app.listen(0, '127.0.0.1');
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
                    password: 'testing-123',
                })
            ).headers
                .get('set-cookie')!
                .split(';')[0]!;
        const a = await signup('report_one'),
            b = await signup('report_two');
        expect((await send('reports')).status).toBe(401);
        const { id } = (await (
            await send('reports', a, { ai: false })
        ).json()) as { id: string };
        await app.locals.reports.processJob(id, 'test');
        expect(await (await send('reports', b)).text()).not.toContain(id);
        await send('reports/' + id + '/read', b, {});
        expect(await (await send('reports/unread', a)).json()).toEqual({
            unread: 1,
        });
        await send('reports/' + id + '/read', a, {});
        expect(await (await send('reports/unread', a)).json()).toEqual({
            unread: 0,
        });
    } finally {
        server.close();
        db.close();
    }
});
