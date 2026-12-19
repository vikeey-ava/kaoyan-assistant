import { useRef, useState } from 'react';
import axios from 'axios';
import { Dialog } from 'radix-ui';
import { ImagePlus, X } from 'lucide-react';

export function Diagram({ id }: { id?: string }) {
    const [failed, fail] = useState('');
    if (!id) return null;
    if (failed === id)
        return (
            <p className="text-sm text-red-700">
                题图加载失败，请刷新或重新上传。
            </p>
        );
    const src = '/api/images/diagram/' + id;
    return (
        <Dialog.Root>
            <Dialog.Trigger
                type="button"
                className="my-3 block max-w-full rounded-xl border bg-white p-2"
                aria-label="放大题图"
            >
                <img
                    loading="lazy"
                    alt="题目配图"
                    className="max-h-72 max-w-full object-contain"
                    src={src}
                    onError={() => fail(id)}
                />
                <span className="block pt-1 text-xs text-teal-700">
                    点击放大
                </span>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/65" />
                <Dialog.Content
                    aria-describedby={undefined}
                    className="fixed inset-0 z-[81] m-auto h-fit max-h-[95dvh] w-fit max-w-[96vw] overflow-auto rounded-xl bg-white p-3"
                >
                    <div className="sticky top-0 flex justify-between gap-8 bg-white pb-2">
                        <Dialog.Title>题目配图</Dialog.Title>
                        <Dialog.Close aria-label="关闭题图">
                            <X size={20} />
                        </Dialog.Close>
                    </div>
                    <img alt="题图原图" src={src} className="max-w-none" />
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

export function DiagramEditor({
    id,
    change,
    lock,
    bank = false,
}: {
    id?: string;
    change: (id?: string) => void;
    lock: (busy: boolean) => void;
    bank?: boolean;
}) {
    const [error, warn] = useState(''),
        [loading, busy] = useState(false);
    const pending = useRef<string | undefined>(undefined);
    function replace(next?: string) {
        if (id && pending.current === id)
            void axios.delete('/api/images/' + id).catch(() => {
                /* Temporary uploads also expire automatically. */
            });
        pending.current = next;
        change(next);
    }
    async function upload(file: File) {
        if (loading) return;
        warn('');
        busy(true);
        lock(true);
        try {
            if (
                !['image/png', 'image/jpeg', 'image/webp'].includes(
                    file.type
                ) ||
                file.size > 8388608
            )
                throw Error('请选择 8 MB 以内的 PNG、JPEG 或 WebP 图片。');
            const base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () =>
                    resolve(String(reader.result).split(',')[1]);
                reader.onerror = () => reject(Error('图片读取失败'));
                reader.readAsDataURL(file);
            });
            const { data } = await axios.post('/api/images', {
                mime: file.type,
                base64,
            });
            replace(data.image.id);
        } catch (e) {
            warn(
                axios.isAxiosError(e)
                    ? e.response?.data?.error?.message || '上传失败，请重试。'
                    : e instanceof Error
                      ? e.message
                      : '图片读取失败'
            );
        } finally {
            busy(false);
            lock(false);
        }
    }
    return (
        <div
            tabIndex={0}
            className="my-2 rounded-xl border border-dashed bg-slate-50 p-3 text-sm focus:outline-teal-600"
            onPaste={(e) => {
                const f = e.clipboardData.files[0];
                if (f) {
                    e.preventDefault();
                    void upload(f);
                }
            }}
        >
            <div className="flex flex-wrap items-center gap-3">
                <label className="person-upload">
                    <ImagePlus size={16} />
                    {loading ? '正在上传…' : id ? '更换题图' : '插入题图'}
                    <input
                        className="sr-only"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void upload(f);
                        }}
                    />
                </label>
                {id && (
                    <button
                        type="button"
                        className="text-red-700"
                        onClick={() => {
                            warn('');
                            replace();
                        }}
                    >
                        移除题图
                    </button>
                )}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">
                可在此处粘贴截图。每题一张 PNG、JPEG 或 WebP，最大 8 MB。
                {bank ? '保存后，使用此题的同学也能看到配图。' : '仅自己可见。'}
            </p>
            {error && (
                <p role="alert" className="text-red-700">
                    {error}
                </p>
            )}
            <Diagram id={id} />
        </div>
    );
}
