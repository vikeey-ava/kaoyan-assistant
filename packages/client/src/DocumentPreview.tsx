import { useEffect, useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { Doc } from './Knowledge';
import axios from 'axios';

const btn =
    'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 hover:bg-teal-50 disabled:opacity-40';
export default function DocumentPreview({
    doc,
    page,
    close,
}: {
    doc: Doc;
    page: number;
    close: () => void;
}) {
    const [number, go] = useState(page),
        [zoom, scale] = useState(100),
        [original, mode] = useState(!!doc.original);
    const [pdf, loaded] = useState<PDFDocumentProxy>(),
        [error, warn] = useState('');
    const base = '/api/knowledge/documents/' + doc.id;
    useEffect(() => {
        if (!original) return;
        let disposed = false,
            destroy: (() => void) | undefined;
        async function load() {
            await import('./pdfText');
            const { getDocument } = await import('pdfjs-dist');
            if (disposed) return;
            const task = getDocument({
                url: base + '/file',
                disableRange: true,
            });
            destroy = () => {
                void task.destroy();
            };
            const result = await task.promise;
            if (!disposed) loaded(result);
        }
        void load().catch(() => {
            if (!disposed) warn('无法读取原件，请切换文字版或下载原件。');
        });
        return () => {
            disposed = true;
            destroy?.();
        };
    }, [base, original]);
    const total = pdf?.numPages ?? doc.pages;
    return (
        <Dialog.Root
            open
            onOpenChange={(v) => {
                if (!v) close();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm" />
                <Dialog.Content className="fixed inset-0 z-50 m-auto flex h-dvh w-full max-w-6xl flex-col overflow-hidden bg-white text-sm text-slate-800 shadow-xl sm:h-[92dvh] sm:w-[94vw] sm:rounded-2xl">
                    <div className="flex items-center gap-3 border-b px-4 py-3">
                        <div className="min-w-0 flex-1">
                            <Dialog.Title
                                className="truncate text-base font-semibold"
                                title={doc.name}
                            >
                                {doc.name}
                            </Dialog.Title>
                            <Dialog.Description className="text-xs text-slate-500">
                                {original
                                    ? '原件预览'
                                    : doc.original
                                      ? '提取文字'
                                      : '仅保存了文字，无法还原原版排版'}
                            </Dialog.Description>
                        </div>
                        {!!doc.original && (
                            <>
                                <button
                                    className={btn}
                                    onClick={() => {
                                        loaded(undefined);
                                        warn('');
                                        mode(!original);
                                    }}
                                >
                                    {original ? '文字版' : '原件'}
                                </button>
                                <a
                                    href={base + '/file'}
                                    download={doc.name}
                                    className="text-teal-700"
                                >
                                    下载
                                </a>
                            </>
                        )}
                        <Dialog.Close aria-label="关闭预览" className={btn}>
                            <X size={18} />
                        </Dialog.Close>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 p-2">
                        <div className="flex items-center gap-2">
                            <button
                                aria-label="上一页"
                                disabled={number <= 1}
                                className={btn}
                                onClick={() => go(number - 1)}
                            >
                                <ChevronLeft size={17} />
                            </button>
                            <select
                                aria-label="预览页码"
                                className={btn}
                                value={number}
                                onChange={(e) => go(Number(e.target.value))}
                            >
                                {Array.from({ length: total }, (_, i) => (
                                    <option key={i} value={i + 1}>
                                        {i + 1} / {total}
                                    </option>
                                ))}
                            </select>
                            <button
                                aria-label="下一页"
                                disabled={number >= total}
                                className={btn}
                                onClick={() => go(number + 1)}
                            >
                                <ChevronRight size={17} />
                            </button>
                        </div>
                        <div className="flex items-center gap-1">
                            <button
                                className={btn}
                                disabled={zoom <= 50}
                                aria-label="缩小"
                                onClick={() => scale(zoom - 25)}
                            >
                                <Minus size={16} />
                            </button>
                            <button
                                className="w-14 tabular-nums"
                                title="重置缩放"
                                onClick={() => scale(100)}
                            >
                                {zoom}%
                            </button>
                            <button
                                className={btn}
                                disabled={zoom >= 250}
                                aria-label="放大"
                                onClick={() => scale(zoom + 25)}
                            >
                                <Plus size={16} />
                            </button>
                        </div>
                    </div>
                    <div
                        key={number + '-' + original}
                        className="min-h-0 flex-1 overflow-auto bg-slate-100 p-3 sm:p-6"
                    >
                        {original ? (
                            pdf ? (
                                <Sheet pdf={pdf} number={number} zoom={zoom} />
                            ) : (
                                <p role="status">{error || '正在加载原件…'}</p>
                            )
                        ) : (
                            <TextPage
                                url={base + '/pages/' + number}
                                zoom={zoom}
                            />
                        )}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
function TextPage({ url, zoom }: { url: string; zoom: number }) {
    const [text, show] = useState('正在读取文字…');
    useEffect(() => {
        const ctrl = new AbortController();
        axios
            .get(url, { signal: ctrl.signal })
            .then((r) => show(r.data.text || '此页没有提取到文字。'))
            .catch(() => {
                if (!ctrl.signal.aborted) show('读取失败，请刷新文档列表。');
            });
        return () => ctrl.abort();
    }, [url]);
    return (
        <article
            style={{ fontSize: (16 * zoom) / 100 }}
            className="mx-auto max-w-3xl whitespace-pre-wrap break-words bg-white p-5 leading-loose shadow-sm sm:p-10"
        >
            {text}
        </article>
    );
}
function Sheet({
    pdf,
    number,
    zoom,
}: {
    pdf: PDFDocumentProxy;
    number: number;
    zoom: number;
}) {
    const box = useRef<HTMLDivElement>(null),
        [width, resize] = useState(0),
        [hint, status] = useState('正在绘制…');
    useEffect(() => {
        const obs = new ResizeObserver(([entry]) =>
            resize(Math.floor(entry.contentRect.width))
        );
        obs.observe(box.current!);
        return () => obs.disconnect();
    }, []);
    useEffect(() => {
        if (!width) return;
        let disposed = false,
            task: RenderTask | undefined;
        const canvas = document.createElement('canvas');
        async function draw() {
            const page = await pdf.getPage(number);
            if (disposed) return;
            const base = page.getViewport({ scale: 1 });
            const display = (width * zoom) / 100;
            const ratio = Math.min(
                (display * devicePixelRatio) / base.width,
                Math.sqrt(12000000 / (base.width * base.height)),
                8192 / Math.max(base.width, base.height)
            );
            const viewport = page.getViewport({ scale: ratio });
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            canvas.style.width = display + 'px';
            canvas.style.maxWidth = 'none';
            canvas.className = 'mx-auto bg-white shadow-md';
            canvas.setAttribute('aria-label', 'PDF 第 ' + number + ' 页');
            task = page.render({
                canvas,
                canvasContext: canvas.getContext('2d')!,
                viewport,
            });
            await task.promise;
            if (!disposed) {
                box.current!.replaceChildren(canvas);
                status('');
            }
        }
        void draw().catch(() => {
            if (!disposed) status('页面渲染失败，请下载原件查看。');
        });
        return () => {
            disposed = true;
            task?.cancel();
            canvas.remove();
            canvas.width = canvas.height = 0;
        };
    }, [pdf, number, zoom, width]);
    return (
        <>
            {hint && <p role="status">{hint}</p>}
            <div ref={box} className="mx-auto w-full max-w-4xl" />
        </>
    );
}
