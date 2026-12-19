import type { Database } from 'bun:sqlite';
import { AppError } from '../errors/app-error';
import { z } from 'zod';

export const grade = z.object({
    result: z.enum(['forgot', 'hard', 'remember']),
    count: z.number().int().nonnegative(),
});
export function reviewDate(now: number, days = 0) {
    return new Date(now + 8 * 3600000 + days * 86400000)
        .toISOString()
        .slice(0, 10);
}
const eligible = "user_id=? AND json_extract(data,'$.status')!='已掌握'";
export function reviewSummary(db: Database, user: string, today: string) {
    return db
        .query<{ due: number; next: string | null }, [string, string, string]>(
            `SELECT count(CASE WHEN next_review IS NULL OR next_review<=? THEN 1 END) due, min(CASE WHEN next_review>? THEN next_review END) next FROM mistakes WHERE ${eligible}`
        )
        .get(today, today, user)!;
}
export function nextCard(db: Database, user: string, today: string) {
    return db
        .query<{ id: string }, [string, string]>(
            `SELECT id FROM mistakes WHERE ${eligible} AND (next_review IS NULL OR next_review<=?) ORDER BY coalesce(next_review,date(created_at/1000,'unixepoch','+8 hours')),created_at,id LIMIT 1`
        )
        .get(user, today);
}
export function schedule(
    db: Database,
    user: string,
    id: string,
    input: z.infer<typeof grade>,
    now: number
) {
    const row = db
        .query<{ review_stage: number }, [string, string, number, string]>(
            `SELECT review_stage FROM mistakes WHERE ${eligible} AND id=? AND review_count=? AND (next_review IS NULL OR next_review<=?)`
        )
        .get(user, id, input.count, reviewDate(now));
    if (!row)
        throw new AppError(
            409,
            'REVIEW_CHANGED',
            '这道题已更新或不在今日计划中，请刷新。'
        );
    const stage =
        input.result === 'forgot'
            ? 0
            : input.result === 'hard'
              ? Math.max(0, row.review_stage - 1)
              : Math.min(4, row.review_stage + 1);
    const days = input.result === 'remember' ? [1, 3, 7, 15, 30][stage]! : 1;
    const status = input.result === 'forgot' ? '未掌握' : '复习中';
    db.run(
        "UPDATE mistakes SET review_stage=?,next_review=?,review_count=review_count+1,last_reviewed_at=?,data=json_set(data,'$.status',?) WHERE user_id=? AND id=?",
        [stage, reviewDate(now, days), now, status, user, id]
    );
}
