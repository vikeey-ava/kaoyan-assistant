import { expect, test } from 'bun:test';
import { openDatabase } from './database/database';
import { createApp } from './app';
test('management separates privileges, protects system accounts, revokes sessions and withdraws notices', async () => {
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
        const sign = async (username: string) => {
            const r = await send('auth/register', '', {
                username,
                password: 'testing-123',
            });
            const data = (await r.json()) as { user: { id: string } };
            return {
                id: data.user.id,
                cookie: r.headers.get('set-cookie')!.split(';')[0]!,
            };
        };
        const a = await sign('manager_one'),
            b = await sign('student_two');
        db.run('INSERT INTO system_admins VALUES(?)', [a.id]);
        const action = (action: string, id = b.id) =>
            send('management', a.cookie, { action, id });
        expect((await send('management')).status).toBe(401);
        expect((await send('management', b.cookie)).status).toBe(403);
        expect((await action('禁用账号', a.id)).status).toBe(403);
        expect((await action('授予题库权限')).status).toBe(200);
        expect((await send('catalog/admin', b.cookie)).status).toBe(200);
        expect(
            (
                await send('management', b.cookie, {
                    action: '禁用账号',
                    id: a.id,
                })
            ).status
        ).toBe(403);
        expect((await action('撤销题库权限')).status).toBe(200);
        expect((await send('catalog/admin', b.cookie)).status).toBe(403);
        expect(
            (
                await send('management', a.cookie, {
                    action: '发布公告',
                    title: '测试',
                    body: '临时通知',
                })
            ).status
        ).toBe(200);
        const home = (await (await send('dashboard', b.cookie)).json()) as {
            notices: { id: string; body: string }[];
        };
        expect(home.notices[0]?.body).toBe('临时通知');
        expect((await action('撤回公告', home.notices[0]!.id)).status).toBe(
            200
        );
        expect(await (await send('dashboard', b.cookie)).text()).not.toContain(
            '临时通知'
        );
        expect((await action('禁用账号')).status).toBe(200);
        const login = () =>
            send('auth/login', '', {
                username: 'student_two',
                password: 'testing-123',
            });
        expect((await login()).status).toBe(403);
        expect((await action('恢复账号')).status).toBe(200);
        expect((await send('auth/me', b.cookie)).status).toBe(401);
        expect((await login()).status).toBe(200);
        const report = (await (
            await send('management?search=two', a.cookie)
        ).json()) as { users: unknown[]; log: unknown[] };
        expect(report.log.length).toBe(6);
        expect(report.users.length).toBe(1);
        expect((report as any).trend).toHaveLength(14);
        expect((report as any).trend.at(-1).registrations).toBe(2);
        expect(JSON.stringify(report)).not.toContain('password_hash');
    } finally {
        server.close();
        db.close();
    }
});
