import { expect, test } from 'bun:test';
import { createApp } from './app';
import { openDatabase } from './database/database';
import { resourceSearch } from './services/search';
test('private document and mistake search, targeted practice, deletion and answer protection', async () => {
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
        const send = (
            path: string,
            cookie = '',
            body?: object,
            method = body ? 'POST' : 'GET'
        ) =>
            fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
                headers: {
                    Origin: origin,
                    Cookie: cookie,
                    'Content-Type': 'application/json',
                },
                method,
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
        const a = await signup('docs_one'),
            b = await signup('docs_two');
        const path = 'knowledge/documents';
        const original = Buffer.from('%PDF-1.4\n%%EOF');
        const archived = await send(path, a, {
            name: '空白页.pdf',
            pages: [''],
            original: original.toString('base64'),
        });
        expect(archived.status).toBe(201);
        const archivePath =
            path + '/' + ((await archived.json()) as { id: string }).id;
        expect((await send(archivePath + '/file', b)).status).toBe(404);
        expect(
            Buffer.from(
                await (await send(archivePath + '/file', a)).arrayBuffer()
            )
        ).toEqual(original);
        await send(archivePath, a, undefined, 'DELETE');
        expect((await send(archivePath + '/file', a)).status).toBe(404);
        expect((await send(path)).status).toBe(401);
        expect(
            (await send(path, a, { name: 'scan', pages: [''] })).status
        ).toBe(400);
        const { id } = (await (
            await send(path, a, {
                name: '微积分',
                pages: ['', '极限的唯一定理'],
            })
        ).json()) as { id: string };
        const pages = path + '/' + id + '/pages/';
        expect((await send(pages + '2', b)).status).toBe(404);
        expect((await send(pages + '3', a)).status).toBe(404);
        expect(await (await send(pages + '1', a)).json()).toEqual({ text: '' });
        expect(await (await send(pages + '2', a)).json()).toEqual({
            text: '极限的唯一定理',
        });
        await send('mistakes', a, {
            requestId: crypto.randomUUID(),
            mistake: {
                subject: '数学',
                title: '极限',
                question: '极限例题',
                answer: '私人解答',
                notes: '',
                status: '未掌握',
            },
        });
        const search = async (
            cookie: string,
            document?: string
        ): Promise<any> =>
            (
                await send('knowledge/search', cookie, { q: '极限', document })
            ).json();
        const other = await search(b);
        expect(other.mistakes).toHaveLength(0);
        expect(other.parts).toHaveLength(0);
        expect((await search(b, id)).parts).toHaveLength(0);
        await send(path + '/' + id, b, undefined, 'DELETE');
        const results = await search(a);
        expect(results.parts[0].page).toBe(2);
        expect(results.mistakes[0].answer).toBe('私人解答');
        const question = results.questions[0];
        expect(question.key).toBeUndefined();
        expect(question.why).toBeUndefined();
        const body = {
            count: 1,
            subject: question.subject,
            timed: false,
            questionId: question.id,
        };
        const r: any = await (await send('exams', a, body)).json();
        expect(r.exam.paper[0].title).toBe(question.title);
        expect(r.exam.paper[0].key).toBeUndefined();
        expect((await send('exams', a, body)).status).toBe(400);
        await send(path + '/' + id, a, undefined, 'DELETE');
        expect(db.query('SELECT * FROM study_passages').all()).toHaveLength(0);
    } finally {
        server.close();
        db.close();
    }
});
test.skipIf(!process.env.TEST_SEARCH)(
    'Elasticsearch published catalog',
    async () => {
        const result = await resourceSearch(process.env.TEST_SEARCH)('数学');
        expect(result.engine).toBe('Elasticsearch');
        expect(result.resources.length).toBeGreaterThan(0);
    },
    20000
);
