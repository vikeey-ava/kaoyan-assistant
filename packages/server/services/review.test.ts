import { test, expect } from 'bun:test';
import { openDatabase } from '../database/database';
import { createMistakeService } from './mistake.service';
import { createDashboardService } from './dashboard.service';
import { reviewDate, nextCard, schedule, reviewSummary } from './review';
test('Shanghai midnight, interval progression, stale grades, account boundaries and mastery', () => {
    const db = openDatabase(':memory:');
    try {
        for (const u of ['a', 'b'])
            db.run('INSERT INTO users VALUES(?,?,?,?)', [u, u, 'test', 0]);
        const service = createMistakeService(db);
        const item = service.create(
            'a',
            {
                title: '测试',
                question: '1+1',
                answer: '2',
                notes: '保留笔记',
                subject: '数学',
                status: '未掌握',
            },
            crypto.randomUUID()
        );
        let now = Date.parse('2026-12-17T15:59:59Z');
        const dashboard = createDashboardService(db, () => now);
        expect(reviewDate(now)).toBe('2026-12-17');
        expect(reviewDate(now + 1000)).toBe('2026-12-18');
        expect(dashboard.summary('a').review.due).toBe(1);
        expect(nextCard(db, 'b', reviewDate(now))).toBeNull();
        expect(() =>
            schedule(db, 'b', item.id, { result: 'remember', count: 0 }, now)
        ).toThrow();
        let count = 0;
        for (const [result, days] of [
            ['remember', 3],
            ['remember', 7],
            ['hard', 1],
            ['remember', 7],
            ['remember', 15],
            ['remember', 30],
            ['remember', 30],
            ['forgot', 1],
            ['remember', 3],
        ] as const) {
            expect(nextCard(db, 'a', reviewDate(now))?.id).toBe(item.id);
            schedule(db, 'a', item.id, { result, count }, now);
            expect(() =>
                schedule(db, 'a', item.id, { result, count }, now)
            ).toThrow();
            expect(dashboard.summary('a').review).toEqual({
                due: 0,
                next: reviewDate(now, days),
            });
            now += days * 86400000;
            count++;
        }
        const saved = service.get('a', item.id);
        expect(saved.notes).toBe('保留笔记');
        expect(saved.reviewCount).toBe(count);
        service.update('a', item.id, { ...saved, status: '已掌握' });
        expect(reviewSummary(db, 'a', reviewDate(now))).toEqual({
            due: 0,
            next: null,
        });
    } finally {
        db.close();
    }
});
