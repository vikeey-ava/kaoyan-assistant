import '../config/env';
import { openDatabase } from './database';
const [mode, name] = process.argv.slice(2);
if (
    !name ||
    !['grant', 'revoke', 'grant-system', 'revoke-system'].includes(mode ?? '')
)
    throw Error(
        '可用操作为 grant、revoke、grant-system 和 revoke-system，操作后填写用户名。'
    );
const db = openDatabase();
const user = db
    .query<{ id: string }, [string]>('SELECT id FROM users WHERE username=?')
    .get(name);
if (!user) throw Error('请先注册该账号');
const system = mode === 'grant-system' || mode === 'revoke-system';
const grant = mode === 'grant' || mode === 'grant-system';
const table = system ? 'system_admins' : 'bank_admins';
if (
    system &&
    grant &&
    db.query('SELECT 1 FROM disabled_accounts WHERE user_id=?').get(user.id)
)
    throw Error('请先恢复这个账号。');
db.run(
    grant
        ? `INSERT OR IGNORE INTO ${table} VALUES(?)`
        : `DELETE FROM ${table} WHERE user_id=?`,
    [user.id]
);
db.close();
console.log(
    (grant ? '已授予' : '已撤销') + (system ? '系统管理权限' : '题库管理权限')
);
