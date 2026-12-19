import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = worker;
export async function extract(
    file: File,
    progress: (label: string) => void,
    ocr: boolean,
    keep: boolean,
    stop: () => boolean
) {
    if (file.size > 20 * 1024 * 1024)
        throw Error('请选择不超过 20 MB 的 PDF。');
    const task = getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
    });
    let worker: import('tesseract.js').Worker | undefined;
    let failed = false;
    try {
        const pdf = await task.promise;
        if (pdf.numPages > 300) throw Error('请拆分成不超过 300 页的 PDF。');
        const pages: string[] = [];
        let length = 0;
        for (let i = 1; i <= pdf.numPages; i++) {
            progress('提取文字 ' + i + ' / ' + pdf.numPages);
            const page = await pdf.getPage(i);
            const text = await page.getTextContent();
            let value = text.items
                .map((item) =>
                    'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''
                )
                .join('')
                .trim();
            if (
                ocr &&
                !stop() &&
                !failed &&
                (!value || /^\d{1,4}$/.test(value))
            ) {
                progress(
                    '本地识别扫描页 ' +
                        i +
                        ' / ' +
                        pdf.numPages +
                        '，首次加载可能稍慢…'
                );
                const canvas = document.createElement('canvas');
                try {
                    if (!worker)
                        worker = await (await import('./scanOcr')).start();
                    const base = page.getViewport({ scale: 1 });
                    const viewport = page.getViewport({
                        scale: Math.min(
                            3,
                            2100 / Math.max(base.width, base.height)
                        ),
                    });
                    canvas.width = Math.ceil(viewport.width);
                    canvas.height = Math.ceil(viewport.height);
                    await page.render({
                        canvas,
                        canvasContext: canvas.getContext('2d')!,
                        viewport,
                    }).promise;
                    const result = await worker.recognize(canvas);
                    value =
                        result.data.text
                            .trim()
                            .replace(
                                /(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g,
                                ''
                            ) || value;
                } catch {
                    failed = true;
                } finally {
                    canvas.width = canvas.height = 0;
                }
            }
            length += value.length;
            if (length > 500000 || value.length > 50000)
                throw Error('全文不能超过 50 万字，单页不能超过 5 万字。');
            pages.push(value);
            page.cleanup();
        }
        if (!length && !keep)
            throw Error('未识别到文字，请勾选「保存 PDF 原件」后重新导入。');
        return { pages, failed };
    } finally {
        await worker?.terminate();
        await task.destroy();
    }
}
