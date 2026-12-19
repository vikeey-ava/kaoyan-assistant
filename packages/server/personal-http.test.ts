import { createMistakeService } from './services/mistake.service';
import { test, expect } from 'bun:test';
import { openDatabase } from './database/database';
import { createApp } from './app';
test('personal settings and filtered notebook exports are isolated by account', async () => {
    const db = openDatabase(':memory:');
    const origin = 'http://study.local';
    const app = createApp(db, { origin, localCatalog: true });
    const server = app.listen(0, '127.0.0.1');
    try {
        await new Promise((resolve) => server.once('listening', resolve));
        const addr = server.address();
        if (!addr || typeof addr === 'string') throw Error();
        const send = (
            path: string,
            cookie = '',
            body?: object,
            method = 'POST'
        ) =>
            fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
                headers: {
                    Origin: origin,
                    Cookie: cookie,
                    'Content-Type': 'application/json',
                },
                method: body ? method : 'GET',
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

        const a = await signup('profile_a'),
            b = await signup('profile_b');
        const profile = {
            nickname: '小研',
            bio: '每天进步',
            accent: 'jade',
            avatar: null,
        };
        expect((await send('personal')).status).toBe(401);
        expect((await send('personal', a, profile, 'PUT')).status).toBe(200);
        expect(
            (
                await send(
                    'personal',
                    a,
                    { ...profile, avatar: 'data:image/png;base64,AABB' },
                    'PUT'
                )
            ).status
        ).toBe(400);
        expect(await send('personal', a).then((r) => r.json())).toMatchObject(
            profile
        );
        expect(await send('personal', b).then((r) => r.json())).toMatchObject({
            nickname: '',
            avatar: null,
        });
        const svc = createMistakeService(db);
        const owner = db
            .query<{ id: string }, []>(
                "select id from users where username='profile_a'"
            )
            .get()!.id;
        const data = {
            title: '练习',
            subject: '数学一',
            question: '求极限 <script>alert(1)</script>',
            answer: '隐藏解析',
            notes: '隐藏笔记',
            status: '未掌握' as const,
        };
        let id = '';
        for (let i = 0; i < 22; i++)
            id = svc.create(
                owner,
                { ...data, title: i ? '目标' : '排除' },
                crypto.randomUUID()
            ).id;
        const options = {
            answers: false,
            notes: false,
            images: false,
            preview: true,
            q: '目标',
        };
        const response = await send('mistakes/export', a, options);
        expect(response.status).toBe(200);
        const { html } = (await response.json()) as { html: string };
        expect(html.split('<article>')).toHaveLength(22);
        expect(html).toContain('&lt;script&gt;');
        expect(html).not.toMatch(/隐藏解析|隐藏笔记|排除|<script>/);
        expect(
            (await send('mistakes/export', b, { ...options, id })).status
        ).toBe(404);
    } finally {
        server.close();
        db.close();
    }
});
