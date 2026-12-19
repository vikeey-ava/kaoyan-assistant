import { useEffect, useState, useRef } from 'react';
import { Diagram } from './Diagram';
import axios from 'axios';
import { Search, FileText, ExternalLink, BookOpen, Upload } from 'lucide-react';
import { MathMarkdown } from './components/ui/math-markdown';
import DocumentPreview from './DocumentPreview';
export type Doc = {
    id: string;
    name: string;
    pages: number;
    original: number;
    indexed: number;
};
function encode(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(Error('无法读取 PDF 原件。'));
        reader.readAsDataURL(file);
    });
}
type Results = {
    engine?: string;
    parts: { name: string; id: string; page: number; content: string }[];
    answer?: string;
    resources?: {
        id: string;
        title: string;
        subject: string;
        url: string;
        description: string;
    }[];
    questions?: {
        diagram?: string;
        id: number;
        title: string;
        topic: string;
        subject: string;
        options: string[];
    }[];
    mistakes?: {
        diagram?: string;
        id: string;
        title: string;
        question: string;
        answer: string;
        subject: string;
    }[];
};
const card =
    'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const btn =
    'inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium hover:border-blue-500 disabled:opacity-50';
export default function Knowledge({ practice }: { practice: () => void }) {
    const [preview, openPreview] = useState<{ doc: Doc; page: number }>();
    const [keep, saveFile] = useState(false),
        [ocr, recognize] = useState(true);
    const skip = useRef(false);
    const [docs, list] = useState<Doc[]>([]),
        [selected, pick] = useState(''),
        [ai, enable] = useState(false),
        [q, query] = useState(''),
        [data, set] = useState<Results>(),
        [busy, status] = useState(''),
        [error, warn] = useState(''),
        [notice, info] = useState('');
    async function load() {
        const { data } = await axios.get('/api/knowledge/documents');
        list(data.items);
        enable(data.aiReady);
    }
    useEffect(() => {
        void load().catch(() => warn('资料列表加载失败，请刷新页面。'));
    }, []);
    async function act(label: string, fn: () => Promise<void>) {
        if (busy) return;
        status(label);
        warn('');
        info('');
        try {
            await fn();
        } catch (e) {
            warn(
                axios.isAxiosError(e)
                    ? e.response?.data?.error?.message || '请求失败，请重试。'
                    : e instanceof Error
                      ? e.message
                      : '操作失败'
            );
        } finally {
            status('');
        }
    }
    function search(ask = false) {
        if (!q.trim()) return;
        set(undefined);
        void act(ask ? '正在根据资料生成回答…' : '检索中…', async () => {
            const r = await axios.post('/api/knowledge/search', {
                q,
                ask,
                document: selected || undefined,
            });
            set(r.data);
        });
    }
    const total = data
        ? data.parts.length +
          (data.resources?.length ?? 0) +
          (data.questions?.length ?? 0) +
          (data.mistakes?.length ?? 0)
        : 0;
    return (
        <section className="h-full overflow-y-auto rounded-2xl bg-slate-50 text-slate-800">
            <fieldset
                disabled={!!busy}
                className="mx-auto min-w-0 max-w-6xl space-y-5 p-3 sm:p-6"
            >
                <h1 className="flex items-center gap-2 text-2xl font-bold">
                    <BookOpen />
                    搜索与知识库
                </h1>
                <div className={card}>
                    <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            search();
                        }}
                    >
                        <select
                            className="max-w-48 rounded-xl border p-2 text-sm"
                            aria-label="搜索范围"
                            value={selected}
                            onChange={(e) => {
                                pick(e.target.value);
                                set(undefined);
                            }}
                        >
                            <option value="">全部内容</option>
                            {docs.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}
                                </option>
                            ))}
                        </select>
                        <input
                            className="min-w-36 flex-1 rounded-xl border px-3 py-2"
                            required
                            maxLength={120}
                            placeholder={
                                selected
                                    ? '输入资料关键词或问题'
                                    : '搜索资料、题库、错题、个人 PDF'
                            }
                            value={q}
                            onChange={(e) => query(e.target.value)}
                        />
                        <button
                            className={btn + ' bg-blue-600 text-white'}
                            disabled={!q.trim()}
                        >
                            <Search size={16} />
                            搜索
                        </button>
                        <button
                            type="button"
                            disabled={!ai || !docs.length || !q.trim()}
                            className={btn}
                            onClick={() => search(true)}
                        >
                            向 PDF 提问
                        </button>
                    </form>
                    <p className="mt-3 text-xs leading-6 text-slate-500">
                        {ai
                            ? '向 PDF 提问会将问题和最多 5 段匹配原文发送给模型，可能产生 API 费用。'
                            : '模型未配置，仍可搜索和阅读 PDF 原文。'}
                        普通搜索不会调用模型。
                    </p>
                </div>
                {busy && <p role="status">{busy}</p>}
                {notice && (
                    <p role="status" className="text-emerald-700">
                        {notice}
                    </p>
                )}
                {error && (
                    <p role="alert" className="text-red-700">
                        {error}
                    </p>
                )}
                <div className="grid gap-4 lg:grid-cols-[270px_1fr]">
                    <aside className={card + ' self-start space-y-4'}>
                        <h2 className="font-semibold">
                            我的 PDF · {docs.length} / 10
                        </h2>
                        <label className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                disabled={!!busy}
                                checked={keep}
                                onChange={(e) => saveFile(e.target.checked)}
                            />
                            保存 PDF 原件到服务器
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                disabled={!!busy}
                                checked={ocr}
                                onChange={(e) => recognize(e.target.checked)}
                            />
                            自动识别扫描页（本地 OCR）
                        </label>
                        {busy.startsWith('本地识别') && (
                            <button
                                className={btn}
                                onClick={() => {
                                    skip.current = true;
                                    status('正在完成当前页…');
                                }}
                            >
                                跳过剩余扫描页
                            </button>
                        )}
                        <label
                            className={
                                btn +
                                ' w-full cursor-pointer bg-blue-50 text-blue-800'
                            }
                        >
                            <Upload size={16} />
                            导入 PDF
                            <input
                                className="sr-only"
                                type="file"
                                disabled={!!busy || docs.length >= 10}
                                accept=".pdf,application/pdf"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file)
                                        void act('正在读取文件…', async () => {
                                            const { extract } =
                                                await import('./pdfText');
                                            skip.current = false;
                                            const { pages, failed } =
                                                await extract(
                                                    file,
                                                    status,
                                                    ocr,
                                                    keep,
                                                    () => skip.current
                                                );
                                            status('正在保存资料…');
                                            const r = await axios.post(
                                                '/api/knowledge/documents',
                                                {
                                                    name: file.name,
                                                    pages,
                                                    original: keep
                                                        ? await encode(file)
                                                        : undefined,
                                                }
                                            );
                                            await load();
                                            pick(r.data.id);
                                            set(undefined);
                                            info(
                                                '已导入 ' +
                                                    pages.length +
                                                    ' 页。' +
                                                    (keep
                                                        ? '已保存原件。'
                                                        : '') +
                                                    (failed
                                                        ? '本地识别失败。'
                                                        : '') +
                                                    (pages.some((p) => p.trim())
                                                        ? '可搜索已提取的文字。'
                                                        : '没有可搜索的文字，可预览或下载原件。')
                                            );
                                        });
                                }}
                            />
                        </label>
                        <p className="text-xs leading-5 text-slate-500">
                            每份最多 20 MB、300 页、50
                            万字。默认仅保存文件名和文字。扫描件建议勾选保存原件，即使识别不到文字也能下载。取消自动识别可快速存档。
                        </p>
                        {docs.map((d) => (
                            <div key={d.id} className="border-t pt-3">
                                <button
                                    className={
                                        'block w-full break-all text-left text-sm ' +
                                        (selected === d.id
                                            ? 'font-semibold text-blue-700'
                                            : '')
                                    }
                                    onClick={() => {
                                        pick(d.id);
                                        set(undefined);
                                    }}
                                >
                                    {d.name}
                                </button>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                    {d.indexed}/{d.pages} 页可搜索
                                    <button
                                        className="font-medium text-teal-700 hover:underline"
                                        onClick={() =>
                                            openPreview({ doc: d, page: 1 })
                                        }
                                    >
                                        预览
                                    </button>
                                    {!!d.original && (
                                        <a
                                            className="text-teal-700"
                                            href={
                                                '/api/knowledge/documents/' +
                                                d.id +
                                                '/file'
                                            }
                                            download={d.name}
                                        >
                                            下载原件
                                        </a>
                                    )}
                                    <button
                                        className="text-red-700"
                                        onClick={() => {
                                            if (
                                                confirm(
                                                    '删除「' +
                                                        d.name +
                                                        '」及其文字和已保存的原件？'
                                                )
                                            )
                                                void act(
                                                    '正在删除…',
                                                    async () => {
                                                        await axios.delete(
                                                            '/api/knowledge/documents/' +
                                                                d.id
                                                        );
                                                        set(undefined);
                                                        if (selected === d.id)
                                                            pick('');
                                                        await load();
                                                    }
                                                );
                                        }}
                                    >
                                        删除
                                    </button>
                                </div>
                            </div>
                        ))}
                    </aside>
                    <div className="min-w-0 space-y-4">
                        {!data && !busy && (
                            <div className={card + ' py-12 text-center'}>
                                <FileText className="mx-auto mb-4 text-blue-600" />
                                <h2 className="font-semibold">
                                    从一个知识点开始
                                </h2>
                                <p className="mt-2 text-sm text-slate-500">
                                    试试输入“极限”，或选择一份教材搜索原文。
                                </p>
                            </div>
                        )}
                        {data && (
                            <>
                                <p className="text-sm text-slate-500">
                                    显示 {total} 条结果{' '}
                                    {data.engine &&
                                        ' · 公开资料检索方式 ' + data.engine}
                                </p>
                                {!total && (
                                    <p className={card}>
                                        没有匹配内容，请缩短关键词或切换搜索范围。
                                    </p>
                                )}
                                {data.answer && (
                                    <article className={card}>
                                        <h2 className="mb-3 font-semibold">
                                            AI 解读 · 请对照下方原文核实
                                        </h2>
                                        <MathMarkdown text={data.answer} />
                                    </article>
                                )}
                                {data.parts.map((p, i) => (
                                    <details
                                        key={i}
                                        className={card}
                                        open={i === 0}
                                    >
                                        <summary className="cursor-pointer break-words text-sm font-semibold text-blue-800">
                                            [{i + 1}] {p.name} · 第 {p.page} 页
                                        </summary>
                                        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">
                                            {p.content}
                                        </p>
                                        {docs.some((d) => d.id === p.id) && (
                                            <button
                                                className="mt-2 text-sm font-medium text-teal-700"
                                                onClick={() =>
                                                    openPreview({
                                                        doc: docs.find(
                                                            (d) => d.id === p.id
                                                        )!,
                                                        page: p.page,
                                                    })
                                                }
                                            >
                                                预览第 {p.page} 页
                                            </button>
                                        )}
                                    </details>
                                ))}
                                {data.questions?.map((item) => (
                                    <details key={item.id} className={card}>
                                        <summary className="cursor-pointer break-words">
                                            题库 · {item.topic}　{item.title}
                                        </summary>
                                        <Diagram id={item.diagram} />
                                        {item.options.map((s, i) => (
                                            <p
                                                className="my-2 break-words"
                                                key={i}
                                            >
                                                {'ABCD'[i]}. {s}
                                            </p>
                                        ))}
                                        <button
                                            className={btn}
                                            onClick={() =>
                                                act(
                                                    '正在创建练习…',
                                                    async () => {
                                                        await axios.post(
                                                            '/api/exams',
                                                            {
                                                                subject:
                                                                    item.subject,
                                                                timed: false,
                                                                count: 1,
                                                                questionId:
                                                                    item.id,
                                                            }
                                                        );
                                                        practice();
                                                    }
                                                )
                                            }
                                        >
                                            练习此题
                                        </button>
                                    </details>
                                ))}
                                {data.mistakes?.map((m) => (
                                    <details className={card} key={m.id}>
                                        <summary className="cursor-pointer break-words">
                                            错题 · {m.subject}　{m.title}
                                        </summary>
                                        <Diagram id={m.diagram} />
                                        <MathMarkdown text={m.question} />
                                        <h3 className="my-3 font-semibold">
                                            答案与解析
                                        </h3>
                                        <MathMarkdown
                                            text={m.answer || '暂无解析'}
                                        />
                                    </details>
                                ))}
                                {data.resources?.map((r) => (
                                    <article key={r.id} className={card}>
                                        <a
                                            className="break-words font-semibold text-blue-700"
                                            target="_blank"
                                            rel="noreferrer"
                                            href={r.url}
                                        >
                                            资料 · {r.subject}　{r.title}{' '}
                                            <ExternalLink
                                                className="inline"
                                                size={15}
                                            />
                                        </a>
                                        <p className="mt-2 text-sm leading-6">
                                            {r.description}
                                        </p>
                                    </article>
                                ))}
                            </>
                        )}
                    </div>
                </div>
            </fieldset>
            {preview && (
                <DocumentPreview
                    {...preview}
                    close={() => openPreview(undefined)}
                />
            )}
        </section>
    );
}
