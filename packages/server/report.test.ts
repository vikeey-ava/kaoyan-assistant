import { test, expect } from 'bun:test';
import { openDatabase } from './database/database';
import { reports } from './services/reports';
import { startReports } from './services/report-worker';
import { connect } from 'amqplib';
function setup() {
    const db = openDatabase(':memory:');
    for (const user of ['a', 'b'])
        db.run('INSERT INTO users VALUES(?,?,?,?)', [user, user, 'test', 0]);
    db.run('INSERT INTO focus_sessions VALUES(?,?,?,?,?,NULL)', [
        '1',
        'a',
        '英语',
        25,
        Date.now(),
    ]);
    db.run('INSERT INTO focus_sessions VALUES(?,?,?,?,?,NULL)', [
        '2',
        'b',
        '数学',
        45,
        Date.now(),
    ]);
    db.run('INSERT INTO exams VALUES(?,?,?,?,?,?,?,?,?)', [
        '1',
        'a',
        '英语',
        JSON.stringify([
            { topic: '语法', key: 1 },
            { topic: '词义', key: 2 },
        ]),
        '[0,-1]',
        0,
        null,
        Date.now(),
        0,
    ]);
    return db;
}
test('report snapshot, recovery, duplicate delivery and model fallback', async () => {
    const db = setup();
    let calls = 0;
    const provider = () => ({
        async chat() {
            calls++;
            throw Error();
        },
        async *stream() {},
    });
    try {
        const local = reports(db, provider, false);
        expect(() => local.create('a', true)).toThrow();
        const id = local.create('a', false);
        expect(local.create('a', false)).toBe(id);
        db.run("UPDATE reports SET state='running',lease=1");
        const jobs = reports(db, provider, true);
        expect(jobs.pending()).toBe(id);
        await jobs.processJob(id, 'local');
        const row = db
            .query<{ snapshot: string; state: string }, []>(
                'SELECT * FROM reports'
            )
            .get()!;
        expect(row.state).toBe('local');
        expect(JSON.parse(row.snapshot)).toMatchObject({
            minutes: 25,
            total: 1,
            correct: 0,
            topics: [{ topic: '语法', total: 1, correct: 0 }],
        });
        const ai = jobs.create('a', true);
        await Promise.all([
            jobs.processJob(ai, 'one'),
            jobs.processJob(ai, 'two'),
        ]);
        expect(calls).toBe(1);
        expect(
            db.query('SELECT state,unread FROM reports WHERE id=?').get(ai)
        ).toEqual({ state: 'fallback', unread: 1 });
        expect(jobs.pending()).toBeUndefined();
    } finally {
        db.close();
    }
});
test.skipIf(!process.env.TEST_AMQP)(
    'real queue delivery to isolated database',
    async () => {
        const db = setup();
        const queue = 'study.test.' + crypto.randomUUID();
        const jobs = reports(
            db,
            () => {
                throw Error();
            },
            false
        );
        const id = jobs.create('a', false);
        const stop = startReports(jobs, process.env.TEST_AMQP, queue);
        try {
            for (let i = 0; i < 80 && jobs.pending(); i++) await Bun.sleep(100);
            expect(
                db
                    .query('SELECT state,transport FROM reports WHERE id=?')
                    .get(id)
            ).toEqual({ state: 'local', transport: 'RabbitMQ' });
        } finally {
            await stop();
            db.close();
            const conn = await connect(process.env.TEST_AMQP!);
            try {
                const channel = await conn.createChannel();
                await channel.deleteQueue(queue);
            } finally {
                await conn.close();
            }
        }
    },
    15000
);
