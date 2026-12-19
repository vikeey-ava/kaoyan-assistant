import { useState, useEffect, useCallback } from 'react';
import { Diagram } from './Diagram';
import {
    kinds,
    selected,
    toggle,
    label,
    type Answer,
    type Kind,
} from '../../shared/answers';
type Result = {
    id: string;
    subject: string;
    finished: number;
    correct: number;
    total: number;
};
type State = {
    now: number;
    history: Result[];
    exam:
        | null
        | (Result & {
              deadline: number | null;
              answers: Answer[];
              paper: {
                  title: string;
                  diagram?: string;
                  topic: string;
                  options: string[];
                  key?: Answer;
                  kind?: Kind;
                  why?: string;
              }[];
          });
};
import BankAdmin from './BankAdmin';
export default function Exams() {
    const [adaptive, preferMistakes] = useState(false);
    const [draft, typeAnswer] = useState<string | null>(null);
    const [kind, filter] = useState('');
    const [meta, update] = useState<{
        admin: boolean;
        byKind: Record<string, Record<string, number>>;
        counts: Record<string, number>;
    }>();
    const refresh = useCallback(() => {
        fetch('/api/catalog')
            .then((r) => (r.ok ? r.json() : undefined))
            .then(update)
            .catch(() => update(undefined));
    }, []);
    useEffect(refresh, [refresh]);
    const [data, set] = useState<State>(),
        [busy, lock] = useState(false),
        [error, warn] = useState(''),
        [index, go] = useState(0),
        [subject, pick] = useState('综合'),
        [count, size] = useState(5),
        [now, tick] = useState(Date.now()),
        [offset, sync] = useState(0);
    const [stats, report] = useState<
        { topic: string; count: number; accuracy: number }[]
    >([]);
    useEffect(() => {
        if (!data || data.exam) return;
        const controller = new AbortController();
        fetch('/api/exams/stats/topics', { signal: controller.signal })
            .then((r) => r.json())
            .then((d) => {
                if (Array.isArray(d)) report(d);
            })
            .catch(() => {});
        return () => controller.abort();
    }, [data]);
    const load = useCallback(async (id = '', body?: object) => {
        lock(true);
        warn('');
        try {
            const r = await fetch(
                '/api/exams' + (id ? '/' + id : ''),
                body
                    ? {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(body),
                      }
                    : {}
            );
            const d = await r.json();
            if (!r.ok) throw Error(d.error?.message || '请求失败');
            sync(d.now - Date.now());
            tick(d.now);
            set(d);
            typeAnswer(null);
            if (!body || 'subject' in body) go(0);
        } catch (e) {
            warn(e instanceof Error ? e.message : '连接失败');
        } finally {
            lock(false);
        }
    }, []);
    useEffect(() => {
        void load();
    }, [load]);
    const exam = data?.exam,
        q = exam?.paper[index],
        done = exam?.finished,
        seconds = Math.max(0, Math.ceil(((exam?.deadline ?? 0) - now) / 1000));
    useEffect(() => {
        if (!exam?.deadline || done) return;
        const timer = setInterval(() => tick(Date.now() + offset), 500);
        return () => clearInterval(timer);
    }, [exam, offset, done]);
    useEffect(() => {
        if (exam?.deadline && !done && !seconds && !busy && !error)
            void load(exam.id, { submit: true });
    }, [exam, done, seconds, busy, error, load]);
    const btn =
        'rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium hover:border-blue-500 disabled:opacity-50 cursor-pointer';
    const blue = btn + ' bg-blue-600 text-white';
    const card =
        'rounded-2xl bg-white border border-slate-200 p-5 sm:p-7 shadow-sm';
    const available = kind
        ? (meta?.byKind?.[subject]?.[kind] ?? 0)
        : (meta?.counts[subject] ?? 0);
    useEffect(() => {
        if (meta && count > available) size(available >= 5 ? 5 : 1);
    }, [available, count, meta]);
    const attempted = exam?.answers.filter((a) => a !== -1).length ?? 0;
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <fieldset
                disabled={busy}
                className="mx-auto max-w-4xl space-y-5 p-3 sm:p-7"
            >
                <h1 className="text-2xl font-bold">刷题与考试</h1>
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}{' '}
                        <button className={btn} onClick={() => load()}>
                            重新载入
                        </button>
                    </p>
                )}
                {data && !exam && (
                    <>
                        {meta?.admin && <BankAdmin refresh={refresh} />}
                        <article className={card}>
                            <h2 className="mb-1 text-xl font-semibold">
                                今日练习
                            </h2>
                            <p className="mb-6 text-sm text-slate-500">
                                {meta &&
                                    subject + ' · ' + available + ' 道可选 · '}
                                交卷后查看解析
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {['综合', '数学', '英语', '政治'].map((s) => (
                                    <button
                                        className={s === subject ? blue : btn}
                                        key={s}
                                        onClick={() => {
                                            pick(s);
                                            size(
                                                (meta?.counts[s] ?? 5) >= 5
                                                    ? 5
                                                    : 1
                                            );
                                        }}
                                    >
                                        {s}
                                    </button>
                                ))}
                            </div>
                            <div className="my-5 flex flex-wrap gap-2">
                                <label className="flex items-center gap-2 text-sm">
                                    题型
                                    <select
                                        className={btn}
                                        value={kind}
                                        onChange={(e) => filter(e.target.value)}
                                    >
                                        <option value="">全部题型</option>
                                        {Object.entries(kinds).map(
                                            ([value, name]) => (
                                                <option
                                                    key={value}
                                                    value={value}
                                                >
                                                    {name}
                                                </option>
                                            )
                                        )}
                                    </select>
                                </label>
                                {[1, 2, 3, 5, 10, 15, 30]
                                    .filter((n) => n <= available)
                                    .map((n) => (
                                        <button
                                            key={n}
                                            className={n === count ? blue : btn}
                                            onClick={() => size(n)}
                                        >
                                            {n} 题
                                        </button>
                                    ))}
                            </div>
                            <label className="mb-4 flex items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    checked={adaptive}
                                    onChange={(e) =>
                                        preferMistakes(e.target.checked)
                                    }
                                />
                                错题优先组卷
                            </label>
                            <p className="mb-4 text-xs text-slate-500">
                                {adaptive
                                    ? '按最近 30 份试卷中每题最后一次作答，优先抽取答错的题，其次是没做过的题。'
                                    : '从所选范围随机抽题，同一份试卷内不重复。'}
                            </p>
                            <div className="flex flex-wrap gap-3">
                                {[false, true].map((timed) => (
                                    <button
                                        key={String(timed)}
                                        disabled={count > available}
                                        className={timed ? btn : blue}
                                        onClick={() =>
                                            load('', {
                                                subject,
                                                count,
                                                timed,
                                                adaptive,
                                                kind,
                                            })
                                        }
                                    >
                                        {timed
                                            ? '限时考试 · ' + count + ' 分钟'
                                            : '开始自由练习'}
                                    </button>
                                ))}
                            </div>
                        </article>
                        {stats.length > 0 && (
                            <article className={card}>
                                <h2 className="mb-4 font-semibold">
                                    知识点正确率 · 最近 30 次，未答不计
                                </h2>
                                {stats.map((s) => (
                                    <div
                                        key={s.topic}
                                        className="mb-3 flex items-center gap-3 text-sm"
                                    >
                                        <span className="w-24">{s.topic}</span>
                                        <div className="h-2 flex-1 rounded bg-slate-100">
                                            <div
                                                className="h-full rounded bg-blue-500"
                                                style={{
                                                    width: s.accuracy + '%',
                                                }}
                                            />
                                        </div>
                                        <span>
                                            {s.accuracy}% · {s.count} 题
                                        </span>
                                    </div>
                                ))}
                            </article>
                        )}
                        <article className={card}>
                            <h2 className="mb-4 font-semibold">
                                近期成绩 · 点击查看解析
                            </h2>
                            {!data.history.length && (
                                <p className="text-slate-500">
                                    完成第一份练习后，这里会显示你的成绩。
                                </p>
                            )}
                            {data.history.map((r) => (
                                <button
                                    key={r.id}
                                    className="flex w-full items-center gap-3 border-t py-4 text-left text-sm hover:text-blue-600"
                                    onClick={() => load(r.id)}
                                >
                                    {r.subject}
                                    <span className="flex-1 text-slate-500">
                                        {new Date(r.finished).toLocaleString()}
                                    </span>
                                    <b>
                                        {r.correct} / {r.total} 题正确 ›
                                    </b>
                                </button>
                            ))}
                        </article>
                    </>
                )}
                {exam && q && (
                    <>
                        <article className={card}>
                            <div className="flex items-center justify-between font-semibold">
                                <span>
                                    {exam.subject} ·{' '}
                                    {done
                                        ? '成绩复盘'
                                        : exam.deadline
                                          ? '模拟考试'
                                          : '自由练习'}
                                </span>
                                {done ? (
                                    <button
                                        className={btn}
                                        onClick={() => load()}
                                    >
                                        返回题库
                                    </button>
                                ) : exam.deadline ? (
                                    <strong className="text-blue-700 tabular-nums">
                                        剩余 {Math.floor(seconds / 60)}:
                                        {String(seconds % 60).padStart(2, '0')}
                                    </strong>
                                ) : (
                                    <span>
                                        已答 {attempted}/{exam.paper.length}
                                    </span>
                                )}
                            </div>
                            {done && (
                                <p className="mt-4 text-sm">
                                    答对 {exam.correct} 题 · 答错{' '}
                                    {attempted - exam.correct} 题 · 未答{' '}
                                    {exam.paper.length - attempted}{' '}
                                    题。答错的题已收录到错题本。
                                </p>
                            )}
                            <div className="mt-4 flex flex-wrap gap-2">
                                {exam.paper.map((p, i) => (
                                    <button
                                        key={i}
                                        className={
                                            'size-9 rounded-lg text-sm ' +
                                            (i === index
                                                ? 'ring-2 ring-blue-600 ring-offset-2 '
                                                : '') +
                                            (exam.answers[i] === -1
                                                ? 'bg-slate-100'
                                                : !done
                                                  ? 'bg-blue-100'
                                                  : exam.answers[i] === p.key
                                                    ? 'bg-emerald-100'
                                                    : 'bg-red-100')
                                        }
                                        disabled={draft !== null}
                                        onClick={() => go(i)}
                                    >
                                        {i + 1}
                                    </button>
                                ))}
                            </div>
                        </article>
                        <article className={card}>
                            <p className="text-sm text-blue-700">
                                第 {index + 1} 题 · {q.topic} ·{' '}
                                {kinds[q.kind ?? 'single']}
                                {q.kind === 'multi' ? '（全部选对得分）' : ''}
                            </p>
                            <h2 className="my-5 text-lg font-semibold">
                                {q.title}
                            </h2>
                            <Diagram id={q.diagram} />
                            {q.kind === 'blank' && (
                                <form
                                    className="my-4 space-y-3"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (!done && draft !== null)
                                            void load(exam.id, {
                                                index,
                                                choice: draft,
                                            });
                                    }}
                                >
                                    <label className="block text-sm">
                                        你的答案
                                        <input
                                            className="mt-2 block w-full rounded-xl border p-3"
                                            placeholder="输入答案，按回车保存"
                                            maxLength={120}
                                            disabled={!!done}
                                            value={
                                                draft ??
                                                (exam.answers[index] === -1
                                                    ? ''
                                                    : String(
                                                          exam.answers[index]
                                                      ))
                                            }
                                            onChange={(e) =>
                                                typeAnswer(e.target.value)
                                            }
                                        />
                                    </label>
                                    {!done && (
                                        <>
                                            <button
                                                className={blue}
                                                disabled={draft === null}
                                            >
                                                保存答案
                                            </button>
                                            <span className="ml-3 text-sm text-slate-600">
                                                {draft !== null
                                                    ? '请先保存，再切题或交卷。计时结束只统计已保存答案。'
                                                    : exam.answers[index] === -1
                                                      ? '区分大小写，请按题目要求填写。'
                                                      : '已保存'}
                                            </span>
                                        </>
                                    )}
                                </form>
                            )}
                            {q.options.map((s, i) => (
                                <button
                                    disabled={!!done}
                                    key={i}
                                    aria-pressed={selected(
                                        exam.answers[index],
                                        i
                                    )}
                                    className={
                                        'mb-3 block w-full rounded-xl border p-4 text-left ' +
                                        (selected(q.key, i)
                                            ? 'border-emerald-500 bg-emerald-50'
                                            : selected(exam.answers[index], i)
                                              ? done
                                                  ? 'border-red-400 bg-red-50'
                                                  : 'border-blue-600 bg-blue-50'
                                              : 'border-slate-200 enabled:hover:border-blue-400')
                                    }
                                    onClick={() =>
                                        load(exam.id, {
                                            index,
                                            choice:
                                                q.kind === 'multi'
                                                    ? toggle(
                                                          exam.answers[index],
                                                          i
                                                      )
                                                    : i,
                                        })
                                    }
                                >
                                    {'ABCD'[i]}　{s}
                                    {selected(exam.answers[index], i)
                                        ? '　✓ 已选'
                                        : ''}
                                </button>
                            ))}
                            {q.key !== undefined && (
                                <p className="rounded-xl bg-slate-50 p-4 leading-7">
                                    正确答案 {label(q.key, q.options)} · {q.why}
                                </p>
                            )}
                            <div className="mt-6 flex flex-wrap gap-2">
                                <button
                                    disabled={!index || draft !== null}
                                    className={btn}
                                    onClick={() => go(index - 1)}
                                >
                                    上一题
                                </button>
                                {index + 1 < exam.paper.length && (
                                    <button
                                        className={btn}
                                        disabled={draft !== null}
                                        onClick={() => go(index + 1)}
                                    >
                                        下一题
                                    </button>
                                )}
                                {!done && (
                                    <button
                                        disabled={draft !== null}
                                        className={blue + ' ml-auto'}
                                        onClick={() => {
                                            if (
                                                confirm(
                                                    '已答 ' +
                                                        attempted +
                                                        ' / ' +
                                                        exam.paper.length +
                                                        ' 题，确认交卷？'
                                                )
                                            )
                                                void load(exam.id, {
                                                    submit: true,
                                                });
                                        }}
                                    >
                                        交卷
                                    </button>
                                )}
                            </div>
                        </article>
                    </>
                )}
            </fieldset>
        </section>
    );
}
