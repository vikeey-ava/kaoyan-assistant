import { useEffect, useState, useRef } from 'react';
import { Diagram } from './Diagram';
import axios from 'axios';
import { MathMarkdown } from './components/ui/math-markdown';
import { CalendarCheck, ChevronRight, RotateCw } from 'lucide-react';
type Queue = {
    due: number;
    next: string | null;
    scheduled?: string;
    card: null | {
        id: string;
        subject: string;
        question: string;
        answer: string;
        notes: string;
        sourceImageUrl?: string;
        diagram?: string;
        reviewCount: number;
    };
};
export default function Review() {
    const [data, set] = useState<Queue>(),
        [shown, reveal] = useState(false),
        [error, warn] = useState(''),
        [busy, lock] = useState(false);
    const pending = useRef(false);
    const card = data?.card;
    async function request(result?: string) {
        if (pending.current) return;
        pending.current = true;
        lock(true);
        warn('');
        try {
            const r =
                result && card
                    ? await axios.post<Queue>(
                          '/api/mistakes/' + card.id + '/grade',
                          { result, count: card.reviewCount }
                      )
                    : await axios.get<Queue>('/api/mistakes/due');
            set(r.data);
            reveal(false);
        } catch (e) {
            warn(
                (axios.isAxiosError(e) && e.response?.data?.error?.message) ||
                    '加载失败，请重新加载。'
            );
        } finally {
            pending.current = false;
            lock(false);
        }
    }
    useEffect(() => {
        void request();
    }, []);
    const btn =
        'rounded-xl border px-4 py-3 text-sm font-medium hover:border-blue-500 disabled:opacity-50';
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-7">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-2xl font-bold">今日复习</h1>
                    <button
                        className="flex items-center gap-2 text-sm text-slate-600"
                        disabled={busy}
                        onClick={() => request()}
                    >
                        <RotateCw size={15} />
                        重新加载
                    </button>
                </header>
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}
                    </p>
                )}
                {data?.scheduled && (
                    <p
                        role="status"
                        className="rounded-xl bg-emerald-50 p-3 text-emerald-800"
                    >
                        上一题已记录，下次复习日为 {data.scheduled}。
                    </p>
                )}
                {!data && busy && <p>正在整理今日错题…</p>}
                {data && (
                    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
                        {card ? (
                            <>
                                <div className="mb-6 flex flex-wrap justify-between gap-2 text-sm">
                                    <b className="text-blue-700">
                                        {card.subject} · 第{' '}
                                        {card.reviewCount + 1} 次复习
                                    </b>
                                    <span>今日剩余 {data.due} 道</span>
                                </div>
                                <Diagram id={card.diagram} />
                                {card.sourceImageUrl && (
                                    <img
                                        src={card.sourceImageUrl}
                                        alt="原题图片"
                                        className="mb-4 max-h-96 max-w-full rounded-xl"
                                    />
                                )}
                                <div className="break-words leading-8">
                                    <MathMarkdown text={card.question} />
                                </div>
                                {!shown ? (
                                    <button
                                        className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 font-medium text-white"
                                        onClick={() => reveal(true)}
                                    >
                                        查看答案与笔记
                                        <ChevronRight size={18} />
                                    </button>
                                ) : (
                                    <>
                                        <div className="mt-6 space-y-3 border-t pt-5">
                                            <h2 className="font-semibold">
                                                答案与解析
                                            </h2>
                                            <MathMarkdown
                                                text={
                                                    card.answer ||
                                                    '这道题还没有解析，可在错题本补充。'
                                                }
                                            />
                                            {card.notes && (
                                                <>
                                                    <h2 className="font-semibold">
                                                        我的笔记
                                                    </h2>
                                                    <MathMarkdown
                                                        text={card.notes}
                                                    />
                                                </>
                                            )}
                                        </div>
                                        <p className="mb-3 mt-7 font-semibold">
                                            这次独立回想得怎么样？
                                        </p>
                                        <fieldset
                                            disabled={busy || !!error}
                                            className="grid gap-2 sm:grid-cols-3"
                                        >
                                            <button
                                                className={
                                                    btn +
                                                    ' bg-orange-50 text-orange-800'
                                                }
                                                onClick={() =>
                                                    request('forgot')
                                                }
                                            >
                                                忘记了 · 明天重练
                                            </button>
                                            <button
                                                className={btn}
                                                onClick={() => request('hard')}
                                            >
                                                有点难 · 明天再看
                                            </button>
                                            <button
                                                className={
                                                    btn +
                                                    ' bg-blue-600 text-white'
                                                }
                                                onClick={() =>
                                                    request('remember')
                                                }
                                            >
                                                记住了 · 延长间隔
                                            </button>
                                        </fieldset>
                                    </>
                                )}
                            </>
                        ) : (
                            <div className="py-10 text-center">
                                <CalendarCheck
                                    size={42}
                                    className="mx-auto mb-4 text-emerald-600"
                                />
                                <h2 className="text-xl font-semibold">
                                    今天没有待复习的错题了
                                </h2>
                                <p className="mt-3 text-slate-600">
                                    {data.next
                                        ? '下一次复习日为 ' + data.next
                                        : '在错题本添加未掌握的题目后，就能开始复习。'}
                                </p>
                            </div>
                        )}
                    </article>
                )}
                <p className="text-sm leading-6 text-slate-500">
                    复习日按北京时间计算。连续记住后，间隔依次为 3、7、15、30
                    天。选择“有点难”退一级，“忘记了”从头开始。标记为已掌握的题目会退出计划。
                </p>
            </div>
        </section>
    );
}
