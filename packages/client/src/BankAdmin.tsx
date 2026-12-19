import { useState } from 'react';
import { Diagram, DiagramEditor } from './Diagram';
import { kinds, toggle, selected, type Kind } from '../../shared/answers';
type Item = {
    id?: number;
    subject: string;
    topic: string;
    title: string;
    diagram?: string;
    options: string[];
    key: number | string;
    kind?: Kind;
    why: string;
};
type Bank = {
    aiReady: boolean;
    revision: string;
    storage: string;
    questions: Item[];
};
const empty: Item = {
    subject: '数学',
    topic: '',
    title: '',
    options: ['', '', '', ''],
    key: 0,
    why: '',
};
const example = [
    {
        subject: '数学',
        topic: '实数',
        kind: 'multi',
        title: '下列哪些是无理数？',
        options: ['π', '1', '√2', '0'],
        key: 'AC',
        why: 'π 和 √2 都是无理数。',
    },
    {
        subject: '数学',
        topic: '指数',
        kind: 'judge',
        title: '2 的零次方等于 1。',
        options: ['正确', '错误'],
        key: 0,
        why: '非零数的零次方为 1。',
    },
    {
        subject: '数学',
        topic: '导数',
        kind: 'blank',
        title: '常数函数的导数为多少？',
        options: [],
        key: '0',
        why: '常数函数没有变化。',
    },
    {
        subject: '数学',
        topic: '导数',
        title: '函数 f(x)=x³ 在 x=2 处的导数是多少？',
        options: ['3', '6', '9', '12'],
        key: 3,
        why: 'f′(x)=3x²，代入 2 得 12。',
    },
];
export default function BankAdmin({ refresh }: { refresh: () => void }) {
    const [bank, set] = useState<Bank>(),
        [item, edit] = useState<Item>(),
        [search, filter] = useState(''),
        [note, msg] = useState(''),
        [busy, lock] = useState(false);
    const btn = 'rounded-lg border px-3 py-2 text-sm hover:bg-slate-100';
    const field = 'w-full rounded-lg border bg-white p-2 text-sm';
    async function draft() {
        if (!item || item.id || !item.topic.trim()) return;
        if (
            (item.title ||
                item.options.some((s) => s && item.kind !== 'judge') ||
                item.why) &&
            !confirm('生成后将替换当前未保存的草稿，继续吗？')
        )
            return;
        lock(true);
        msg('正在生成题目草稿…');
        try {
            const r = await fetch('/api/catalog/draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    topic: item.topic,
                    subject: item.subject,
                    kind: item.kind ?? 'single',
                }),
            });
            const data = await r.json();
            if (!r.ok) throw Error(data.error?.message || '出题失败');
            edit({ ...data.draft, diagram: item.diagram });
            msg('草稿已生成，请核对答案与解析后再保存。');
        } catch (e) {
            msg(e instanceof Error ? e.message : '生成失败');
        } finally {
            lock(false);
        }
    }
    async function request(body?: object) {
        lock(true);
        msg('');
        try {
            const r = await fetch(
                '/api/catalog/admin',
                body
                    ? {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                              ...body,
                              revision: bank?.revision,
                          }),
                      }
                    : {}
            );
            const d = await r.json();
            if (!r.ok)
                throw Error(d.error?.message ?? '请求失败，请检查文件大小');
            set(d);
            edit(undefined);
            if (body) {
                refresh();
                msg('保存成功，新试卷将使用更新后的题库。');
            }
        } catch (e) {
            msg(e instanceof Error ? e.message : '保存失败');
        } finally {
            lock(false);
        }
    }
    return (
        <fieldset disabled={busy} className="rounded-2xl border bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
                <strong className="mr-auto">
                    题库管理 {bank && ' · ' + bank.storage}
                </strong>
                <button
                    className={btn}
                    onClick={() => (bank ? set(undefined) : request())}
                >
                    {bank ? '收起' : '打开管理'}
                </button>
            </div>
            {note && (
                <p role="status" className="my-2 text-sm text-blue-800">
                    {note}
                </p>
            )}
            {bank && (
                <>
                    <div className="my-4 flex flex-wrap gap-2">
                        <button className={btn} onClick={() => edit(empty)}>
                            ＋ 新增题目
                        </button>
                        <button className={btn} onClick={() => request()}>
                            重新加载
                        </button>
                        <a
                            className={btn}
                            download="题库示例.json"
                            href={
                                'data:application/json;charset=utf-8,' +
                                encodeURIComponent(
                                    JSON.stringify(example, null, 2)
                                )
                            }
                        >
                            下载导入模板
                        </a>
                        <label className={btn}>
                            导入 JSON
                            <input
                                type="file"
                                className="sr-only"
                                accept=".json"
                                onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!f) return;
                                    try {
                                        if (f.size > 120000) throw Error();
                                        const items = JSON.parse(
                                            await f.text()
                                        );
                                        if (!Array.isArray(items))
                                            throw Error();
                                        if (
                                            confirm(
                                                '确认导入 ' +
                                                    items.length +
                                                    ' 道题？'
                                            )
                                        )
                                            await request({
                                                action: 'add',
                                                items,
                                            });
                                    } catch {
                                        msg(
                                            '请选择 120 KB 以内的 JSON 数组文件。'
                                        );
                                    }
                                }}
                            />
                        </label>
                    </div>
                    {item && (
                        <div className="mb-4 space-y-3 rounded-xl bg-slate-50 p-4">
                            <select
                                aria-label="科目"
                                className={field}
                                value={item.subject}
                                onChange={(e) =>
                                    edit({ ...item, subject: e.target.value })
                                }
                            >
                                {['数学', '英语', '政治'].map((s) => (
                                    <option key={s}>{s}</option>
                                ))}
                            </select>
                            <input
                                className={field}
                                placeholder="知识点"
                                value={item.topic}
                                onChange={(e) =>
                                    edit({ ...item, topic: e.target.value })
                                }
                            />
                            <textarea
                                className={field}
                                placeholder="题干"
                                value={item.title}
                                onChange={(e) =>
                                    edit({ ...item, title: e.target.value })
                                }
                            />
                            <DiagramEditor
                                bank
                                id={item.diagram}
                                lock={lock}
                                change={(diagram) => edit({ ...item, diagram })}
                            />
                            <select
                                aria-label="题型"
                                className={field}
                                value={item.kind ?? 'single'}
                                onChange={(e) => {
                                    const kind = e.target.value as Kind;
                                    edit({
                                        ...item,
                                        kind,
                                        key:
                                            kind === 'blank'
                                                ? ''
                                                : kind === 'multi'
                                                  ? -1
                                                  : 0,
                                        options:
                                            kind === 'judge'
                                                ? ['正确', '错误']
                                                : kind === 'blank'
                                                  ? []
                                                  : item.options.length === 4
                                                    ? item.options
                                                    : ['', '', '', ''],
                                    });
                                }}
                            >
                                {Object.entries(kinds).map(([v, s]) => (
                                    <option key={v} value={v}>
                                        {s}
                                    </option>
                                ))}
                            </select>
                            {!item.id && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        className={btn}
                                        disabled={
                                            !bank.aiReady || !item.topic.trim()
                                        }
                                        onClick={draft}
                                    >
                                        AI 生成草稿
                                    </button>
                                    <small>
                                        {bank.aiReady
                                            ? '填写知识点并选择题型后可生成，可能产生 API 费用。'
                                            : '配置真实模型后可使用 AI 出题。'}
                                    </small>
                                </div>
                            )}
                            {item.kind === 'blank' ? (
                                <input
                                    className={field}
                                    placeholder="标准答案（区分大小写）"
                                    maxLength={120}
                                    value={item.key}
                                    onChange={(e) =>
                                        edit({ ...item, key: e.target.value })
                                    }
                                />
                            ) : (
                                <p className="text-sm">
                                    勾选正确答案
                                    {item.kind === 'multi'
                                        ? '（至少两项）'
                                        : ''}
                                </p>
                            )}
                            {item.options.map((o, i) => (
                                <div
                                    key={i}
                                    className="flex items-center gap-2"
                                >
                                    <input
                                        type={
                                            item.kind === 'multi'
                                                ? 'checkbox'
                                                : 'radio'
                                        }
                                        aria-label={'正确答案 ' + 'ABCD'[i]}
                                        checked={selected(item.key, i)}
                                        onChange={() =>
                                            edit({
                                                ...item,
                                                key:
                                                    item.kind === 'multi'
                                                        ? toggle(item.key, i)
                                                        : i,
                                            })
                                        }
                                    />
                                    {'ABCD'[i]}
                                    <input
                                        className={field}
                                        readOnly={item.kind === 'judge'}
                                        placeholder="选项内容"
                                        value={o}
                                        onChange={(e) =>
                                            edit({
                                                ...item,
                                                options: item.options.map(
                                                    (v, j) =>
                                                        j === i
                                                            ? e.target.value
                                                            : v
                                                ),
                                            })
                                        }
                                    />
                                </div>
                            ))}
                            <textarea
                                className={field}
                                placeholder="答案解析"
                                value={item.why}
                                onChange={(e) =>
                                    edit({ ...item, why: e.target.value })
                                }
                            />
                            <button
                                className="mr-2 rounded-lg bg-blue-600 px-4 py-2 text-white"
                                onClick={() =>
                                    request(
                                        item.id
                                            ? {
                                                  action: 'edit',
                                                  id: item.id,
                                                  item,
                                              }
                                            : { action: 'add', items: [item] }
                                    )
                                }
                            >
                                保存题目
                            </button>
                            <button
                                className={btn}
                                onClick={() => edit(undefined)}
                            >
                                取消
                            </button>
                        </div>
                    )}
                    <input
                        className={field}
                        placeholder="搜索科目、知识点、题干"
                        value={search}
                        onChange={(e) => filter(e.target.value)}
                    />
                    <div className="max-h-80 overflow-auto">
                        {bank.questions
                            .filter((q) =>
                                (q.subject + q.topic + q.title)
                                    .toLowerCase()
                                    .includes(search.toLowerCase())
                            )
                            .map((q) => (
                                <div
                                    key={q.id}
                                    className="flex items-center gap-2 border-b py-3 text-sm"
                                >
                                    <div className="min-w-0 flex-1 break-words">
                                        <span className="text-blue-700">
                                            {q.subject} · {q.topic} ·{' '}
                                            {kinds[q.kind ?? 'single']}
                                        </span>
                                        <p>{q.title}</p>
                                        <Diagram id={q.diagram} />
                                    </div>
                                    <button
                                        className={btn}
                                        onClick={() => edit(q)}
                                    >
                                        编辑
                                    </button>
                                    <button
                                        className={btn}
                                        onClick={() =>
                                            confirm(
                                                '确认删除「' +
                                                    q.title +
                                                    '」？历史试卷保留。'
                                            ) &&
                                            request({
                                                action: 'delete',
                                                id: q.id,
                                            })
                                        }
                                    >
                                        删除
                                    </button>
                                </div>
                            ))}
                    </div>
                </>
            )}
        </fieldset>
    );
}
