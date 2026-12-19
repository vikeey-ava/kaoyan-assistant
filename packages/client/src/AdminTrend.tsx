import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
    GridComponent,
    TooltipComponent,
    LegendComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
use([
    BarChart,
    LineChart,
    GridComponent,
    TooltipComponent,
    LegendComponent,
    SVGRenderer,
]);
export default function AdminTrend({
    rows,
}: {
    rows: { day: string; registrations: number; submissions: number }[];
}) {
    const el = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const chart = init(el.current!, undefined, { renderer: 'svg' });
        chart.setOption({
            color: ['#4064ce', '#118879'],
            legend: { bottom: 0 },
            tooltip: { trigger: 'axis' },
            grid: { left: 38, right: 20, top: 25, bottom: 65 },
            xAxis: { type: 'category', data: rows.map((r) => r.day.slice(5)) },
            yAxis: { type: 'value', minInterval: 1 },
            series: [
                {
                    name: '新增用户',
                    type: 'bar',
                    barMaxWidth: 24,
                    data: rows.map((r) => r.registrations),
                },
                {
                    name: '交卷次数',
                    type: 'line',
                    data: rows.map((r) => r.submissions),
                },
            ],
        });
        const obs = new ResizeObserver(() => chart.resize());
        obs.observe(el.current!);
        return () => {
            obs.disconnect();
            chart.dispose();
        };
    }, [rows]);
    return (
        <article className="rounded-2xl border bg-white p-5">
            <h2 className="font-semibold">近 14 天 · 用户增长与答题活动</h2>
            <p className="mt-2 text-sm text-slate-500">
                新增 {rows.reduce((a, b) => a + b.registrations, 0)}{' '}
                名用户，交卷 {rows.reduce((a, b) => a + b.submissions, 0)}{' '}
                次，包含自由练习和限时考试。按北京时间统计。
            </p>
            <div ref={el} className="h-80 w-full" />
            <details>
                <summary className="cursor-pointer text-sm">每日明细</summary>
                <table className="w-full text-center text-sm">
                    <thead>
                        <tr>
                            <th>日期</th>
                            <th>新增用户</th>
                            <th>交卷次数</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <tr key={r.day}>
                                <td>{r.day}</td>
                                <td>{r.registrations}</td>
                                <td>{r.submissions}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </details>
        </article>
    );
}
