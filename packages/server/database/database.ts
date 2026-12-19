import { Database } from 'bun:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function openDatabase(
    filename = process.env.DATABASE_PATH || 'data/app.db'
) {
    const path =
        filename === ':memory:'
            ? filename
            : isAbsolute(filename)
              ? filename
              : resolve(root, filename);
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    const db = new Database(path, { create: true });
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
    db.exec(
        'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)'
    );
    db.transaction(() => {
        for (const [version, file] of [
            [1, '001-auth.sql'],
            [2, '002-conversations.sql'],
            [3, '003-study.sql'],
            [4, '004-mistakes.sql'],
            [5, '005-model-usage.sql'],
            [6, '006-question-images.sql'],
            [7, '007-resource-favorites.sql'],
            [8, '008-photo-recognition.sql'],
            [9, '009-exams.sql'],
            [10, '010-admin.sql'],
            [11, '011-focus.sql'],
            [12, '012-review.sql'],
            [13, '013-management.sql'],
            [14, '014-reports.sql'],
            [15, '015-knowledge.sql'],
            [16, '016-personal.sql'],
            [17, '017-originals.sql'],
            [18, '018-diagrams.sql'],
        ] as const) {
            if (
                !db
                    .query(
                        'SELECT version FROM schema_migrations WHERE version = ?'
                    )
                    .get(version)
            ) {
                db.exec(
                    readFileSync(
                        new URL(`./migrations/${file}`, import.meta.url),
                        'utf8'
                    )
                );
                db.query('INSERT INTO schema_migrations VALUES (?, ?)').run(
                    version,
                    Date.now()
                );
            }
        }
    })();
    return db;
}
