import { SQL, RedisClient } from 'bun';
import type { Database } from 'bun:sqlite';
import { extra } from './extra-questions';
import { bank, type Question } from './questions';
import { AppError } from '../errors/app-error';

function expand(payload: string): Question[] {
    const saved = JSON.parse(payload) as
        Question[] | { version: 2; questions: Question[] };
    if (!Array.isArray(saved)) return saved.questions;
    const additions = extra.filter(
        (q) =>
            !saved.some(
                (old) =>
                    old.id === q.id ||
                    (old.title === q.title && old.subject === q.subject)
            )
    );
    return [...saved, ...additions.slice(0, Math.max(0, 2000 - saved.length))];
}
type Snapshot = { revision: string; payload: string };
export function catalog(db: Database, url?: string, redisUrl?: string) {
    const sql = url
        ? new SQL(
              url,
              new URL(url).hostname === '127.0.0.1'
                  ? { tls: { rejectUnauthorized: false } }
                  : { tls: true }
          )
        : null;
    const cache =
        redisUrl && sql
            ? new RedisClient(redisUrl, {
                  connectionTimeout: 500,
                  autoReconnect: false,
              })
            : null;
    const seed = JSON.stringify(bank);
    const initial = crypto.randomUUID();
    async function initialize() {
        if (sql) {
            await sql`CREATE TABLE IF NOT EXISTS question_bank (id INT PRIMARY KEY, revision VARCHAR(36) NOT NULL, payload LONGTEXT NOT NULL) CHARACTER SET utf8mb4`;
            await sql`INSERT IGNORE INTO question_bank VALUES(1,${initial},${seed})`;
        } else {
            db.exec(
                'CREATE TABLE IF NOT EXISTS question_bank(id INTEGER PRIMARY KEY,revision TEXT NOT NULL,payload TEXT NOT NULL)'
            );
            db.run('INSERT OR IGNORE INTO question_bank VALUES(1,?,?)', [
                initial,
                seed,
            ]);
        }
    }
    let ready: Promise<void> | undefined;
    async function read() {
        await (ready ??= initialize().catch((e) => {
            ready = undefined;
            throw e;
        }));
        let row: Snapshot;
        if (sql) {
            const [{ revision }] =
                await sql`SELECT revision FROM question_bank WHERE id=1`;
            const hit = await cache?.get('bank:' + revision).catch(() => null);
            if (hit) row = { revision, payload: hit };
            else {
                row = (
                    await sql`SELECT revision,payload FROM question_bank WHERE id=1`
                )[0];
                await cache
                    ?.set('bank:' + row.revision, row.payload, 'EX', 300)
                    .catch(() => {});
            }
        } else
            row = db
                .query<Snapshot, []>(
                    'SELECT revision,payload FROM question_bank WHERE id=1'
                )
                .get()!;
        return {
            revision: row.revision,
            questions: expand(row.payload),
        };
    }
    async function write(previous: string, questions: Question[]) {
        const next = crypto.randomUUID(),
            payload = JSON.stringify({ version: 2, questions });
        const changed = sql
            ? (
                  await sql`UPDATE question_bank SET revision=${next},payload=${payload} WHERE id=1 AND revision=${previous}`
              ).count
            : db.run(
                  'UPDATE question_bank SET revision=?,payload=? WHERE id=1 AND revision=?',
                  [next, payload, previous]
              ).changes;
        if (!changed)
            throw new AppError(
                409,
                'STALE',
                '题库已更新，请重新加载后再编辑。'
            );
        return { revision: next, questions };
    }
    return {
        read,
        write,
        storage: sql ? 'MySQL' : 'SQLite',
        close: async () => {
            cache?.close();
            await sql?.close();
        },
    };
}
