import { useRef, useState } from 'react';
import { Dialog } from 'radix-ui';
import { Download, Printer, X } from 'lucide-react';
import axios from 'axios';
export default function ExportNotebook({
    current,
    filters,
    dirty,
}: {
    current?: string;
    filters: { q: string; status: string; subject: string };
    dirty: boolean;
}) {
    const [scope, pick] = useState('filtered'),
        [answers, show] = useState(true),
        [notes, include] = useState(true),
        [images, photos] = useState(true),
        [busy, lock] = useState(false),
        [html, preview] = useState(''),
        [error, warn] = useState('');
    const frame = useRef<HTMLIFrameElement>(null);
    async function run(view: boolean) {
        lock(true);
        warn('');
        try {
            const params = {
                ...(scope === 'one'
                    ? { id: current }
                    : scope === 'filtered'
                      ? filters
                      : {}),
                answers,
                notes,
                images,
                preview: view,
            };
            const response = await axios.post('/api/mistakes/export', params, {
                responseType: view ? 'json' : 'blob',
            });
            if (view) {
                preview(response.data.html);
                return;
            }
            const link = document.createElement('a');
            link.href = URL.createObjectURL(response.data);
            link.download =
                '考研错题本-' + (answers ? '解析版' : '练习版') + '.pdf';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        } catch (e) {
            let data = axios.isAxiosError(e) ? e.response?.data : null;
            if (data instanceof Blob) {
                try {
                    data = JSON.parse(await data.text());
                } catch {
                    data = null;
                }
            }
            warn(
                data?.error?.message || '导出失败，请预览后使用浏览器打印保存。'
            );
        } finally {
            lock(false);
        }
    }
    return (
        <Dialog.Root
            onOpenChange={(open) => {
                if (!open) {
                    preview('');
                    warn('');
                    pick('filtered');
                }
            }}
        >
            <Dialog.Trigger className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
                <Download size={16} />
                导出 PDF
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm" />
                <Dialog.Content className="export-dialog fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[94vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl bg-white p-6 shadow-xl">
                    <Dialog.Title className="text-xl font-semibold">
                        导出错题本
                    </Dialog.Title>
                    <Dialog.Description className="mt-2 text-sm text-slate-600">
                        A4 纵向排版，每份最多 300 道。
                        {dirty
                            ? '当前编辑尚未保存，将导出上次保存的内容。'
                            : '筛选结果包含尚未加载的页面。'}
                    </Dialog.Description>
                    <Dialog.Close
                        aria-label="关闭导出"
                        className="absolute right-5 top-5"
                    >
                        <X size={19} />
                    </Dialog.Close>
                    <fieldset
                        disabled={busy}
                        className="my-5 space-y-4 text-sm"
                        onChange={() => {
                            preview('');
                            warn('');
                        }}
                    >
                        <div className="flex flex-wrap gap-4">
                            {[
                                ['filtered', '当前筛选结果'],
                                ['one', '当前题目'],
                                ['all', '全部错题'],
                            ].map(([id, name]) => (
                                <label key={id}>
                                    <input
                                        type="radio"
                                        checked={scope === id}
                                        disabled={id === 'one' && !current}
                                        onChange={() => pick(id)}
                                    />{' '}
                                    {name}
                                </label>
                            ))}
                        </div>
                        <div className="flex flex-wrap gap-4">
                            <label>
                                <input
                                    type="checkbox"
                                    checked={answers}
                                    onChange={(e) => {
                                        show(e.target.checked);
                                        if (!e.target.checked) include(false);
                                    }}
                                />{' '}
                                参考答案
                            </label>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={notes}
                                    onChange={(e) => include(e.target.checked)}
                                />{' '}
                                我的笔记
                            </label>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={images}
                                    onChange={(e) => photos(e.target.checked)}
                                />{' '}
                                原题图片
                            </label>
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <button
                                className="person-upload"
                                onClick={() => run(true)}
                            >
                                预览排版
                            </button>
                            {html && (
                                <button
                                    className="person-upload"
                                    onClick={() =>
                                        frame.current?.contentWindow?.print()
                                    }
                                >
                                    <Printer size={16} />
                                    打印 / 另存 PDF
                                </button>
                            )}
                            <button
                                className="person-save"
                                onClick={() => run(false)}
                            >
                                <Download size={16} />
                                {busy ? '正在准备…' : '下载 PDF'}
                            </button>
                        </div>
                    </fieldset>
                    {error && (
                        <p role="alert" className="text-sm text-red-700">
                            {error}
                        </p>
                    )}
                    {html && (
                        <iframe
                            title="错题本预览"
                            sandbox="allow-same-origin allow-modals"
                            ref={frame}
                            srcDoc={html}
                            className="mt-4 h-[50dvh] w-full rounded-xl border"
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
