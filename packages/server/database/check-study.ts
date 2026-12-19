import { catalog } from '../services/catalog';
import { Database } from 'bun:sqlite';
import { RedisClient } from 'bun';
const db = new Database(':memory:');
if (!process.env.STUDY_MYSQL || !process.env.STUDY_REDIS)
    throw Error('missing environment');
const store = catalog(db, process.env.STUDY_MYSQL, process.env.STUDY_REDIS);
const redis = new RedisClient(process.env.STUDY_REDIS);
try {
    const first = await store.read();
    console.log('MySQL', first.questions.length, first.questions[0]?.subject);
    const saved = await store.write(first.revision, first.questions);
    try {
        await store.write(first.revision, first.questions);
        throw Error('missing conflict');
    } catch (e: any) {
        if (e.code !== 'STALE') throw e;
    }
    const next = await store.read();
    if (
        saved.revision !== next.revision ||
        (await redis.get('bank:' + next.revision)) !==
            JSON.stringify({ version: 2, questions: next.questions })
    )
        throw Error('cache mismatch');
    console.log('revision and Redis OK');
} catch (e: any) {
    console.error(
        e.name,
        e.code,
        e.message
            ?.replaceAll(process.env.STUDY_MYSQL, 'mysql')
            .replaceAll(process.env.STUDY_REDIS, 'redis')
    );
    process.exitCode = 1;
} finally {
    redis.close();
    await store.close();
    db.close();
}
