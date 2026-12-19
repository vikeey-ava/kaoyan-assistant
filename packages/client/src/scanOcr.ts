import { createWorker, OEM } from 'tesseract.js';
const workerPath = '/ocr/worker.min.js',
    corePath = '/ocr/core.wasm.js';
export function start() {
    return createWorker('chi_sim+eng', OEM.LSTM_ONLY, {
        workerPath,
        corePath,
        langPath: location.origin + '/ocr',
        cacheMethod: 'none',
        errorHandler: () => {},
    });
}
