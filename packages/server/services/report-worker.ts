import { connect, type ChannelModel, type ConfirmChannel } from 'amqplib';
import type { Reports } from './reports';
export function startReports(
    jobs: Reports,
    url?: string,
    queue = 'kaoyan.reports.v1'
) {
    let connection: ChannelModel | undefined,
        channel: ConfirmChannel | undefined;
    let stopped = false,
        busy = false,
        retry = 0,
        last = '',
        sent = 0;
    async function open() {
        const c = await connect(url!, { timeout: 3000 });
        connection = c;
        const reset = () => {
            if (connection === c) {
                connection = undefined;
                channel = undefined;
                last = '';
            }
        };
        c.on('error', reset);
        c.on('close', reset);
        const ch = await c.createConfirmChannel();
        ch.on('error', reset);
        ch.on('close', reset);
        await ch.assertQueue(queue, { durable: true });
        await ch.prefetch(1);
        await ch.consume(queue, (msg) => {
            if (!msg) return;
            void jobs
                .processJob(msg.content.toString(), 'RabbitMQ')
                .then(
                    () => ch.ack(msg),
                    () => ch.nack(msg, false, false)
                )
                .catch(() => {});
        });
        channel = ch;
        return ch;
    }
    async function poll() {
        if (busy || stopped) return;
        busy = true;
        try {
            const id = jobs.pending();
            if (!id) return;
            if (url && Date.now() >= retry) {
                try {
                    const ch = channel ?? (await open());
                    if (id !== last || Date.now() - sent > 15000) {
                        ch.sendToQueue(queue, Buffer.from(id), {
                            persistent: true,
                        });
                        await ch.waitForConfirms();
                        sent = Date.now();
                        last = id;
                    }
                    return;
                } catch {
                    retry = Date.now() + 30000;
                    await connection?.close().catch(() => {});
                    console.warn('RabbitMQ 暂不可用，已切换本地报告处理。');
                }
            }
            await jobs.processJob(id, '本地');
        } catch {
            console.warn('报告处理暂时中断，稍后重试。');
        } finally {
            busy = false;
        }
    }
    const timer = setInterval(poll, 1000);
    timer.unref();
    void poll();
    return async () => {
        stopped = true;
        clearInterval(timer);
        await connection?.close().catch(() => {});
    };
}
