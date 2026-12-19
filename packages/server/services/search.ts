import { resources } from '../catalog';
import { createHash } from 'node:crypto';
const labels = { math: '数学', english: '英语', politics: '政治' };
const docs = resources
    .filter((r) => r.published)
    .map((r) => ({
        id: r.id,
        title: r.title,
        url: r.url,
        description: r.description,
        subject: labels[r.subject],
        terms: [
            labels[r.subject],
            r.module,
            r.teacher,
            ...r.tags,
            r.source,
        ].join(' '),
    }));
const index =
    'study-public-' +
    createHash('sha256')
        .update(JSON.stringify(docs))
        .digest('hex')
        .slice(0, 16);
export function resourceSearch(url?: string) {
    let ready: Promise<void> | undefined;
    async function call(path: string, method: string, body?: string) {
        const response = await fetch(url + '/' + index + path, {
            method,
            body,
            headers: {
                'content-type': path.startsWith('/_bulk')
                    ? 'application/x-ndjson'
                    : 'application/json',
            },
            signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) throw Error('search unavailable');
        return (await response.json()) as any;
    }
    async function init() {
        try {
            const stats = await call('/_count', 'GET');
            if (stats.count === docs.length) return;
        } catch {
            await call(
                '',
                'PUT',
                JSON.stringify({ settings: { number_of_replicas: 0 } })
            );
        }
        const result = await call(
            '/_bulk?refresh=true',
            'POST',
            docs
                .flatMap((d) => [
                    JSON.stringify({ index: { _id: d.id } }),
                    JSON.stringify(d),
                ])
                .join('\n') + '\n'
        );
        if (result.errors) throw Error('index failed');
    }
    return async (q: string) => {
        if (url)
            try {
                await (ready ??= init());
                const hits = await call(
                    '/_search',
                    'POST',
                    JSON.stringify({
                        size: 20,
                        _source: false,
                        query: {
                            multi_match: {
                                query: q,
                                fields: ['title^3', 'terms^2', 'description'],
                                operator: 'and',
                            },
                        },
                    })
                );
                const ids: string[] = hits.hits.hits.map(
                    (h: { _id: string }) => h._id
                );
                return {
                    engine: 'Elasticsearch',
                    resources: ids.flatMap((id) =>
                        docs.filter((d) => d.id === id)
                    ),
                };
            } catch {
                ready = undefined;
            }
        return {
            engine: '本地',
            resources: docs
                .filter((d) =>
                    q
                        .toLowerCase()
                        .split(/\s+/)
                        .every((word) =>
                            [d.title, d.description, d.terms]
                                .join(' ')
                                .toLowerCase()
                                .includes(word)
                        )
                )
                .slice(0, 20),
        };
    };
}
