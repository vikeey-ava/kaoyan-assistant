import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MathMarkdown } from './components/ui/math-markdown';
import { Mail, RefreshCw } from 'lucide-react';
const states = {
    queued: '等待处理',
    running: '正在生成',
    ai: 'AI 解读',
    local: '本地报告',
    fallback: 'AI 暂不可用，已生成本地建议',
};
type Item = {
    id: string;
    created: number;
    state: keyof typeof states;
    result: string | null;
    unread: number;
    transport: string | null;
    snapshot: {
        start: string;
        end: string;
        minutes: number;
        total: number;
        correct: number;
        due: number;
        focus: { subject: string; minutes: number }[];
        topics: { topic: string; total: number; correct: number }[];
    };
};
type Inbox = { aiReady: boolean; items: Item[] };
const btn =
    'rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50 hover:border-blue-500';
const card =
    'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
export default function Reports() {
    const [data, set] = useState<Inbox>(),
        [selected, pick] = useState(''),
        [error, warn] = useState(''),
        [busy, lock] = useState(false);
    const loading = useRef(false);
    const load = useCallback(async (ai?: boolean) => {
        if (loading.current) return;
        loading.current = true;
        lock(true);
        warn('');
        try {
            if (ai !== undefined) {
                const r = await axios.post('/api/reports', { ai });
                pick(r.data.id);
            }
            const { data } = await axios.get<Inbox>('/api/reports');
            set(data);
        } catch (e) {
            warn(
                (axios.isAxiosError(e) && e.response?.data?.error?.message) ||
                    '加载失败，请稍后刷新。'
            );
        } finally {
            loading.current = false;
            lock(false);
        }
    }, []);
    const pending = data?.items.some((i) => !i.result);
    useEffect(() => {
        void load();
    }, [load]);
    useEffect(() => {
        if (!pending) return;
        const t = setInterval(() => load(), 2000);
        return () => clearInterval(t);
    }, [pending, load]);
    const item = data?.items.find((i) => i.id === selected) ?? data?.items[0],
        d = item?.snapshot;
    async function read(id: string) {
        try {
            await axios.post('/api/reports/' + id + '/read', {});
            set(
                (old) =>
                    old && {
                        ...old,
                        items: old.items.map((i) =>
                            i.id === id ? { ...i, unread: 0 } : i
                        ),
                    }
            );
            window.dispatchEvent(new Event('report-read'));
        } catch {
            warn('标记已读失败，请重试。');
        }
    }
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-2xl font-bold">学习报告</h1>
                    <button
                        className={btn + ' flex items-center gap-2'}
                        disabled={busy}
                        onClick={() => load()}
                    >
                        <RefreshCw size={15} />
                        刷新
                    </button>
                </header>
                <div className={card}>
                    <div className="flex flex-wrap items-center gap-3">
                        <h2 className="mr-auto font-semibold">
                            近七天学习回顾
                        </h2>
                        <button
                            disabled={!data || busy || pending}
                            className={btn}
                            onClick={() => load(false)}
                        >
                            生成本地报告
                        </button>
                        <button
                            disabled={!data?.aiReady || busy || pending}
                            className={btn + ' bg-blue-600 text-white'}
                            onClick={() => load(true)}
                        >
                            生成 AI 解读
                        </button>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-slate-500">
                        {data?.aiReady
                            ? 'AI 解读会将学习时长、知识点答题统计和到期错题数发送给已配置的模型，可能产生 API 费用。'
                            : '本地报告无需模型密钥。启用真实模型并配置密钥后可生成 AI 解读。'}
                        生成期间可离开页面，完成后会有未读提示。
                    </p>
                </div>
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}
                    </p>
                )}
                {data && !item && (
                    <div className={card + ' text-center'}>
                        还没有学习报告，点击上方按钮生成第一份。
                    </div>
                )}
                {data && item && d && (
                    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
                        <aside className={card}>
                            <h2 className="mb-3 flex items-center gap-2 font-semibold">
                                <Mail size={18} />
                                报告通知 · 最近 20 份
                            </h2>
                            <div className="max-h-56 overflow-auto lg:max-h-96">
                                {data.items.map((i) => (
                                    <button
                                        key={i.id}
                                        className={
                                            'mb-2 block w-full rounded-xl p-3 text-left text-sm ' +
                                            (i.id === item.id
                                                ? 'bg-blue-50 text-blue-800'
                                                : 'hover:bg-slate-50')
                                        }
                                        onClick={() => pick(i.id)}
                                    >
                                        <b>
                                            {i.unread ? '● 未读 · ' : ''}
                                            {states[i.state]}
                                        </b>
                                        <p className="text-xs">
                                            {new Date(
                                                i.created
                                            ).toLocaleString()}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </aside>
                        <article className={card + ' space-y-5'}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="font-semibold">
                                    {d.start} 至 {d.end}
                                </h2>
                                {!!item.unread && (
                                    <button
                                        className={btn}
                                        onClick={() => read(item.id)}
                                    >
                                        标记已读
                                    </button>
                                )}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    ['专注分钟', d.minutes],
                                    [
                                        '答对 / 已答',
                                        d.correct + ' / ' + d.total,
                                    ],
                                    ['到期错题', d.due],
                                ].map(([label, n]) => (
                                    <div
                                        key={label}
                                        className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500"
                                    >
                                        {label}
                                        <strong className="mt-1 block text-xl text-slate-900">
                                            {n}
                                        </strong>
                                    </div>
                                ))}
                            </div>
                            {d.focus.length > 0 && (
                                <p className="text-sm">
                                    {d.focus
                                        .map(
                                            (f) =>
                                                f.subject +
                                                ' ' +
                                                f.minutes +
                                                ' 分钟'
                                        )
                                        .join(' · ')}
                                </p>
                            )}
                            {d.topics.length > 0 && (
                                <div>
                                    <h3 className="mb-3 font-semibold">
                                        知识点正确率 · 由低到高取前五项
                                    </h3>
                                    {d.topics.map((t) => (
                                        <div
                                            key={t.topic}
                                            className="flex items-center gap-3 py-1 text-sm"
                                        >
                                            <span className="w-24 break-words">
                                                {t.topic}
                                            </span>
                                            <div className="h-2 flex-1 rounded bg-slate-100">
                                                <div
                                                    className="h-full rounded bg-blue-500"
                                                    style={{
                                                        width:
                                                            (100 * t.correct) /
                                                                t.total +
                                                            '%',
                                                    }}
                                                />
                                            </div>
                                            {t.correct} / {t.total}
                                        </div>
                                    ))}
                                </div>
                            )}
                            <h3
                                role="status"
                                className="border-t pt-4 font-semibold"
                            >
                                {states[item.state]}
                            </h3>
                            {item.result &&
                                (item.state === 'ai' ? (
                                    <MathMarkdown text={item.result} />
                                ) : (
                                    <p className="whitespace-pre-wrap break-words leading-7">
                                        {item.result}
                                    </p>
                                ))}
                        </article>
                    </div>
                )}
            </div>
        </section>
    );
}
