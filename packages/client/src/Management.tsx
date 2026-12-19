import { useState, useEffect } from 'react';
import axios from 'axios';
import AdminTrend from './AdminTrend';
import BankAdmin from './BankAdmin';
import {
    Users,
    BookOpen,
    ClipboardCheck,
    UserRoundX,
    RefreshCw,
} from 'lucide-react';
type Report = {
    trend: { day: string; registrations: number; submissions: number }[];
    totals: {
        users: number;
        disabled: number;
        exams: number;
        mistakes: number;
    };
    users: {
        id: string;
        username: string;
        system: number;
        bank: number;
        disabled: number;
        created_at: number;
    }[];
    more: boolean;
    notices: { id: string; title: string; body: string; created: number }[];
    log: {
        id: number;
        actor: string;
        target: string;
        action: string;
        created: number;
    }[];
};
const btn =
    'rounded-lg border px-3 py-2 text-sm hover:border-blue-500 disabled:opacity-50';
const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
function message(e: unknown) {
    return axios.isAxiosError(e)
        ? e.response?.data?.error?.message || '连接失败，请重试。'
        : '请求失败';
}
export default function Management({
    system,
    bank,
}: {
    system: boolean;
    bank: boolean;
}) {
    const [page, select] = useState(system ? '用户管理' : '题库管理'),
        [data, set] = useState<Report>(),
        [error, warn] = useState(''),
        [busy, lock] = useState(false),
        [loading, wait] = useState(false),
        [version, refresh] = useState(0),
        [search, filter] = useState(''),
        [offset, move] = useState(0),
        [title, headline] = useState(''),
        [body, write] = useState(''),
        [notice, info] = useState('');
    useEffect(() => {
        if (!system) return;
        const ctrl = new AbortController();
        wait(true);
        warn('');
        const timer = setTimeout(
            () =>
                axios
                    .get<Report>('/api/management', {
                        params: { search, offset },
                        signal: ctrl.signal,
                    })
                    .then((r) => {
                        if (!ctrl.signal.aborted) set(r.data);
                    })
                    .catch((e) => {
                        if (!ctrl.signal.aborted) {
                            set(undefined);
                            warn(message(e));
                        }
                    })
                    .finally(() => {
                        if (!ctrl.signal.aborted) wait(false);
                    }),
            150
        );
        return () => {
            clearTimeout(timer);
            ctrl.abort();
        };
    }, [system, search, offset, version]);
    async function change(action: string, target: string, id?: string) {
        if (
            !confirm(
                '确认' +
                    action +
                    '「' +
                    target +
                    '」？' +
                    (action === '禁用账号'
                        ? '该用户将立即退出登录。'
                        : action === '发布公告'
                          ? '所有登录用户都能在首页看到公告。'
                          : '')
            )
        )
            return;
        lock(true);
        warn('');
        info('');
        try {
            await axios.post(
                '/api/management',
                id ? { action, id } : { action, title, body }
            );
            if (!id) {
                headline('');
                write('');
            }
            info('已完成' + action + ' · ' + target);
            refresh((v) => v + 1);
        } catch (e) {
            warn(message(e));
        } finally {
            lock(false);
        }
    }
    if (!system && !bank) return <p className="p-6">当前账号暂无管理权限。</p>;
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
                <header className="flex items-center justify-between">
                    <h1 className="text-2xl font-bold">管理后台</h1>
                    {system && (
                        <button
                            className={btn + ' flex items-center gap-2'}
                            disabled={busy || loading}
                            onClick={() => refresh((v) => v + 1)}
                        >
                            <RefreshCw size={15} />
                            刷新概览
                        </button>
                    )}
                </header>
                {system && data && (
                    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                        {(
                            [
                                ['注册用户', data.totals.users, Users],
                                ['停用账号', data.totals.disabled, UserRoundX],
                                ['累计交卷', data.totals.exams, ClipboardCheck],
                                ['收录错题', data.totals.mistakes, BookOpen],
                            ] as const
                        ).map(([label, value, Icon]) => (
                            <div key={label} className={card}>
                                <div className="flex items-center gap-2 text-sm text-slate-500">
                                    <Icon size={17} />
                                    {label}
                                </div>
                                <strong className="mt-2 block text-3xl">
                                    {value}
                                </strong>
                            </div>
                        ))}
                    </div>
                )}
                <nav className="flex flex-wrap gap-2">
                    {[
                        ...(system
                            ? ['数据趋势', '用户管理', '站内公告', '操作日志']
                            : []),
                        ...(bank ? ['题库管理'] : []),
                    ].map((p) => (
                        <button
                            key={p}
                            disabled={busy}
                            aria-pressed={page === p}
                            className={
                                btn +
                                (page === p
                                    ? ' bg-slate-800 text-white'
                                    : ' bg-white')
                            }
                            onClick={() => {
                                select(p);
                                info('');
                            }}
                        >
                            {p}
                        </button>
                    ))}
                </nav>
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}
                    </p>
                )}
                {notice && (
                    <p role="status" className="text-emerald-700">
                        {notice}
                    </p>
                )}
                {loading && !data && <p>正在读取管理数据…</p>}
                {bank && (
                    <div hidden={page !== '题库管理'}>
                        <BankAdmin refresh={() => refresh((v) => v + 1)} />
                    </div>
                )}
                {system && data && (
                    <fieldset className="min-w-0" disabled={busy}>
                        {page === '数据趋势' && (
                            <AdminTrend rows={data.trend} />
                        )}
                        {page === '用户管理' && (
                            <article className={card}>
                                <input
                                    aria-label="搜索用户"
                                    className="mb-3 w-full rounded-lg border p-3 text-sm"
                                    value={search}
                                    onChange={(e) => {
                                        filter(e.target.value);
                                        move(0);
                                    }}
                                    placeholder="输入用户名搜索"
                                />
                                {!data.users.length && (
                                    <p>没有找到匹配的账号。</p>
                                )}
                                {data.users.map((u) => (
                                    <div
                                        key={u.id}
                                        className="flex flex-wrap items-center gap-3 border-b py-4"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <b className="break-all">
                                                {u.username}
                                            </b>
                                            <p className="text-xs text-slate-500">
                                                {u.system
                                                    ? '系统管理员'
                                                    : u.bank
                                                      ? '题库管理员'
                                                      : '学生'}{' '}
                                                ·{' '}
                                                {new Date(
                                                    u.created_at
                                                ).toLocaleDateString()}{' '}
                                                注册
                                            </p>
                                        </div>
                                        <span
                                            className={
                                                u.disabled
                                                    ? 'text-red-700'
                                                    : 'text-emerald-700'
                                            }
                                        >
                                            {u.disabled ? '已停用' : '正常'}
                                        </span>
                                        {!u.system &&
                                            [
                                                u.bank
                                                    ? '撤销题库权限'
                                                    : '授予题库权限',
                                                u.disabled
                                                    ? '恢复账号'
                                                    : '禁用账号',
                                            ].map((action) => (
                                                <button
                                                    className={btn}
                                                    disabled={loading}
                                                    key={action}
                                                    onClick={() =>
                                                        change(
                                                            action,
                                                            u.username,
                                                            u.id
                                                        )
                                                    }
                                                >
                                                    {action}
                                                </button>
                                            ))}
                                    </div>
                                ))}
                                <div className="mt-4 flex items-center justify-between text-sm">
                                    <button
                                        className={btn}
                                        disabled={!offset || loading}
                                        onClick={() => move(offset - 20)}
                                    >
                                        上一页
                                    </button>
                                    第 {offset / 20 + 1} 页
                                    <button
                                        className={btn}
                                        disabled={!data.more || loading}
                                        onClick={() => move(offset + 20)}
                                    >
                                        下一页
                                    </button>
                                </div>
                            </article>
                        )}
                        {page === '站内公告' && (
                            <article className={card + ' space-y-4'}>
                                <h2 className="font-semibold">
                                    发布到学习首页
                                </h2>
                                <input
                                    className="w-full rounded-lg border p-3"
                                    maxLength={60}
                                    placeholder="公告标题"
                                    value={title}
                                    onChange={(e) => headline(e.target.value)}
                                />
                                <textarea
                                    className="w-full rounded-lg border p-3"
                                    rows={4}
                                    maxLength={1500}
                                    placeholder="公告正文"
                                    value={body}
                                    onChange={(e) => write(e.target.value)}
                                />
                                <button
                                    className={btn + ' bg-blue-600 text-white'}
                                    disabled={!title.trim() || !body.trim()}
                                    onClick={() => change('发布公告', title)}
                                >
                                    发布公告
                                </button>
                                <h2 className="font-semibold">
                                    展示中 · {data.notices.length} / 10
                                </h2>
                                {data.notices.map((n) => (
                                    <div
                                        key={n.id}
                                        className="space-y-2 border-t pt-3"
                                    >
                                        <strong className="break-words">
                                            {n.title}
                                        </strong>
                                        <p className="whitespace-pre-wrap break-words">
                                            {n.body}
                                        </p>
                                        <p className="text-sm">
                                            {new Date(
                                                n.created
                                            ).toLocaleString()}{' '}
                                            <button
                                                className={btn}
                                                onClick={() =>
                                                    change(
                                                        '撤回公告',
                                                        n.title,
                                                        n.id
                                                    )
                                                }
                                            >
                                                撤回公告
                                            </button>
                                        </p>
                                    </div>
                                ))}
                            </article>
                        )}
                        {page === '操作日志' && (
                            <article className={card}>
                                <h2 className="mb-4 font-semibold">
                                    账号与公告操作 · 最近 30 条
                                </h2>
                                {!data.log.length && <p>暂无操作记录</p>}
                                {data.log.map((l) => (
                                    <p
                                        key={l.id}
                                        className="break-words border-t py-3 text-sm"
                                    >
                                        <span className="text-slate-500">
                                            {new Date(
                                                l.created
                                            ).toLocaleString()}
                                        </span>
                                        　{l.actor}　<b>{l.action}</b>　
                                        {l.target}
                                    </p>
                                ))}
                            </article>
                        )}
                    </fieldset>
                )}
            </div>
        </section>
    );
}
