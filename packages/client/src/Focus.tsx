import { useCallback, useEffect, useRef, useState } from 'react';
import { init, use } from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { Timer, Trophy } from 'lucide-react';
use([BarChart, GridComponent, TooltipComponent, SVGRenderer]);
type Stats = {
    now: number;
    active: null | {
        id: string;
        subject: string;
        minutes: number;
        deadline: number | null;
        remaining: number | null;
    };
    days: { date: string; minutes: number }[];
    subjects: Record<string, number>;
    rounds: number;
    public: boolean;
    leaders: { username: string; minutes: number }[];
};
function Trend({ days }: { days: Stats['days'] }) {
    const el = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const chart = init(el.current!, undefined, { renderer: 'svg' });
        chart.setOption({
            tooltip: { trigger: 'axis' },
            grid: { left: 38, right: 10, top: 24, bottom: 32 },
            xAxis: {
                type: 'category',
                data: days.map((d) => d.date),
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: { fontSize: 11 },
            },
            yAxis: {
                type: 'value',
                minInterval: 1,
                splitNumber: 3,
                splitLine: { lineStyle: { color: '#e7edf6' } },
            },
            series: [
                {
                    type: 'bar',
                    name: '分钟',
                    data: days.map((d) => d.minutes),
                    barMaxWidth: 28,
                    itemStyle: { color: '#426be2', borderRadius: [6, 6, 0, 0] },
                },
            ],
        });
        const observer = new ResizeObserver(() => chart.resize());
        observer.observe(el.current!);
        return () => {
            observer.disconnect();
            chart.dispose();
        };
    }, [days]);
    return (
        <div
            ref={el}
            className="h-48 w-full"
            role="img"
            aria-label={days
                .map((d) => d.date + ' ' + d.minutes + '分钟')
                .join('，')}
        />
    );
}
const panel =
    'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const btn =
    'rounded-xl border px-4 py-2 text-sm hover:border-blue-500 disabled:opacity-50';
const primary = btn + ' bg-blue-600 text-white';
export default function Focus() {
    const [stats, set] = useState<Stats>(),
        [minutes, duration] = useState('25'),
        [subject, choose] = useState('数学'),
        [now, tick] = useState(Date.now()),
        [error, warn] = useState(''),
        [busy, lock] = useState(false),
        [notice, notify] = useState('');
    const offset = useRef(0),
        pending = useRef(false);
    const load = useCallback(async (body?: object) => {
        if (pending.current) return;
        pending.current = true;
        lock(true);
        warn('');
        try {
            const r = await fetch(
                '/api/focus',
                body
                    ? {
                          method: 'POST',
                          body: JSON.stringify(body),
                          headers: { 'Content-Type': 'application/json' },
                      }
                    : {}
            );
            const d = await r.json();
            if (!r.ok) throw Error(d.error?.message || '请求失败');
            offset.current = d.now - Date.now();
            tick(d.now);
            set(d);
            if (body) notify('');
        } catch (e) {
            warn(e instanceof Error ? e.message : '连接失败');
        } finally {
            pending.current = false;
            lock(false);
        }
    }, []);
    useEffect(() => {
        const sync = () => void load();
        sync();
        window.addEventListener('focus', sync);
        const timer = setInterval(sync, 30000);
        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', sync);
        };
    }, [load]);
    const active = stats?.active;
    useEffect(() => {
        if (!active?.deadline) return;
        const id = setInterval(() => tick(Date.now() + offset.current), 500);
        return () => clearInterval(id);
    }, [active?.deadline]);
    const seconds = active
        ? Math.max(
              0,
              Math.ceil((active.remaining ?? active.deadline! - now) / 1000)
          )
        : Math.min(120, Math.max(0, Math.floor(Number(minutes) || 0))) * 60;
    useEffect(() => {
        if (active?.deadline && seconds === 0 && !busy && !error) {
            notify('本轮专注完成，休息一下吧。');
            void load();
        }
    }, [active, seconds, busy, error, load]);
    const total = stats?.days.reduce((s, d) => s + d.minutes, 0) ?? 0;
    const fraction = active ? seconds / (active.minutes * 60) : 1;
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <div className="mx-auto max-w-5xl space-y-5 p-3 sm:p-6">
                <h1 className="flex items-center gap-2 text-2xl font-bold">
                    <Timer />
                    专注自习
                </h1>
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}{' '}
                        <button className={btn} onClick={() => load()}>
                            重新加载
                        </button>
                    </p>
                )}
                {notice && (
                    <p
                        role="status"
                        className="rounded-xl bg-emerald-50 p-3 text-emerald-800"
                    >
                        {notice}
                    </p>
                )}
                {stats && (
                    <div className="grid gap-4 lg:grid-cols-2">
                        <fieldset
                            disabled={busy}
                            className={
                                panel +
                                ' flex flex-col items-center justify-center gap-5'
                            }
                        >
                            <div
                                className="rounded-full p-2"
                                style={{
                                    background:
                                        'conic-gradient(#426be2 ' +
                                        fraction * 100 +
                                        '%,#e7edf6 0)',
                                }}
                            >
                                <div className="flex size-48 flex-col items-center justify-center rounded-full bg-white">
                                    <span className="text-sm text-slate-500">
                                        {active?.subject ?? subject} ·{' '}
                                        {active
                                            ? active.remaining
                                                ? '已暂停'
                                                : '专注中'
                                            : '准备开始'}
                                    </span>
                                    <strong className="text-5xl tracking-tight tabular-nums">
                                        {String(
                                            Math.floor(seconds / 60)
                                        ).padStart(2, '0')}
                                        :{String(seconds % 60).padStart(2, '0')}
                                    </strong>
                                </div>
                            </div>
                            {active ? (
                                <div className="flex gap-3">
                                    <button
                                        className={primary}
                                        onClick={() =>
                                            load({
                                                action: active.remaining
                                                    ? 'resume'
                                                    : 'pause',
                                                id: active.id,
                                            })
                                        }
                                    >
                                        {active.remaining ? '继续专注' : '暂停'}
                                    </button>
                                    <button
                                        className={btn}
                                        onClick={() =>
                                            confirm(
                                                '放弃后本轮不计入统计，确定退出？'
                                            ) &&
                                            load({
                                                action: 'cancel',
                                                id: active.id,
                                            })
                                        }
                                    >
                                        放弃本轮
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        <select
                                            className={btn}
                                            value={subject}
                                            aria-label="科目"
                                            onChange={(e) =>
                                                choose(e.target.value)
                                            }
                                        >
                                            {[
                                                '数学',
                                                '英语',
                                                '政治',
                                                '专业课',
                                                '其他',
                                            ].map((s) => (
                                                <option key={s}>{s}</option>
                                            ))}
                                        </select>
                                        <input
                                            className={btn + ' w-24'}
                                            type="number"
                                            min={1}
                                            max={120}
                                            aria-label="专注分钟数"
                                            value={minutes}
                                            onChange={(e) =>
                                                duration(e.target.value)
                                            }
                                        />
                                        分钟
                                    </div>
                                    <button
                                        className={primary + ' w-full'}
                                        disabled={
                                            !Number.isInteger(+minutes) ||
                                            +minutes < 1 ||
                                            +minutes > 120
                                        }
                                        onClick={() =>
                                            load({
                                                action: 'start',
                                                minutes: +minutes,
                                                subject,
                                            })
                                        }
                                    >
                                        开始专注
                                    </button>
                                </>
                            )}
                            <p className="text-xs text-slate-500">
                                离开页面仍会计时，完成整轮后按结束日统计。
                            </p>
                        </fieldset>
                        <article className={panel}>
                            <h2 className="font-semibold">近七天专注趋势</h2>
                            <div className="mt-5 flex justify-between text-sm text-slate-500">
                                {[
                                    ['今日分钟', stats.days[6].minutes],
                                    ['七天分钟', total],
                                    ['完成轮数', stats.rounds],
                                ].map(([label, n]) => (
                                    <div key={label}>
                                        {label}
                                        <strong className="block text-2xl text-slate-900">
                                            {n}
                                        </strong>
                                    </div>
                                ))}
                            </div>
                            <Trend days={stats.days} />
                            {!total && (
                                <p className="text-center text-sm text-slate-500">
                                    完成第一轮后，这里会显示学习趋势。
                                </p>
                            )}
                        </article>
                        <article className={panel}>
                            <h2 className="mb-4 font-semibold">
                                近七天科目分布
                            </h2>
                            {Object.entries(stats.subjects)
                                .sort((a, b) => b[1] - a[1])
                                .map(([name, n]) => (
                                    <div key={name} className="mb-4">
                                        <div className="flex justify-between text-sm">
                                            {name}
                                            <span>{n} 分钟</span>
                                        </div>
                                        <div className="mt-2 h-2 rounded-full bg-slate-100">
                                            <div
                                                className="h-full rounded-full bg-teal-500"
                                                style={{
                                                    width:
                                                        (n / total) * 100 + '%',
                                                }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            {!total && (
                                <p className="text-sm text-slate-500">
                                    暂无已完成的专注记录。
                                </p>
                            )}
                        </article>
                        <article className={panel}>
                            <h2 className="mb-4 flex items-center gap-2 font-semibold">
                                <Trophy size={18} className="text-amber-500" />
                                本周专注榜 · 前十名
                            </h2>
                            <label className="flex items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    disabled={busy}
                                    checked={stats.public}
                                    onChange={(e) =>
                                        load({
                                            action: 'publish',
                                            enabled: e.target.checked,
                                        })
                                    }
                                />
                                公开用户名及本周时长，加入排行
                            </label>
                            <p className="my-3 text-xs text-slate-500">
                                周一零点起算，使用北京时间。取消勾选即可退出。
                            </p>
                            {stats.leaders.map((r, i) => (
                                <div
                                    key={r.username}
                                    className="flex gap-3 border-t py-2 text-sm"
                                >
                                    <b>{i + 1}</b>
                                    <span className="min-w-0 flex-1 truncate">
                                        {r.username}
                                    </span>
                                    {r.minutes} 分钟
                                </div>
                            ))}
                            {!stats.leaders.length && (
                                <p className="text-sm text-slate-500">
                                    本周暂无公开记录。
                                </p>
                            )}
                        </article>
                    </div>
                )}
            </div>
        </section>
    );
}
