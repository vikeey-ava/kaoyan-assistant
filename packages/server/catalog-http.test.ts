import { test, expect } from 'bun:test';
import { openDatabase } from './database/database';
import { createApp } from './app';
import { bank } from './services/questions';

test('admin authorization, atomic imports, live questions and immutable papers', async () => {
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
        let cookie = '';
        const send = (path: string, body?: object) =>
            fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
                headers: {
                    Origin: origin,
                    Cookie: cookie,
                    'Content-Type': 'application/json',
                },
                method: body ? 'POST' : 'GET',
                body: JSON.stringify(body),
            });
        cookie = (
            await send('auth/register', {
                username: 'admin_test',
                password: 'password-123',
            })
        ).headers
            .get('set-cookie')!
            .split(';')[0]!;
        const admin = 'catalog/admin';
        expect((await send(admin)).status).toBe(403);
        expect((await send(admin, {})).status).toBe(403);
        expect(await (await send('catalog')).text()).not.toContain('why');
        db.run('INSERT INTO bank_admins SELECT id FROM users');
        const read = async (body?: object): Promise<any> =>
            (await send(admin, body)).json();
        const { revision } = await read();
        const item = { ...bank[0], title: '新增题目' };
        expect(
            (await send(admin, { revision, action: 'add', items: [item, {}] }))
                .status
        ).toBe(400);
        expect((await read()).questions.length).toBe(30);
        const added = await read({ revision, action: 'add', items: [item] });
        expect(added.questions.length).toBe(31);
        const id = added.questions[30].id;
        expect(
            (await send(admin, { revision, action: 'delete', id })).status
        ).toBe(409);
        const updated = await read({
            revision: added.revision,
            action: 'edit',
            id,
            item: { ...item, title: '更新题目' },
        });
        expect(updated.questions[30].title).toBe('更新题目');
        const deleted = await read({
            revision: updated.revision,
            action: 'delete',
            id,
        });
        expect(deleted.questions.length).toBe(30);
        const exam = await (
            await send('exams', {
                subject: '数学',
                count: 5,
                timed: false,
                kind: 'single',
            })
        ).text();
        const first = deleted.questions[0];
        await read({
            revision: deleted.revision,
            action: 'edit',
            id: first.id,
            item: { ...first, title: '替换旧题' },
        });
        expect(exam).toContain(first.title);
        expect(await (await send('exams')).text()).toContain(first.title);
        db.run('DELETE FROM bank_admins');
        expect((await send(admin)).status).toBe(403);
    } finally {
        server.close();
        db.close();
    }
});
