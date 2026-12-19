import { Router, json } from 'express';
import type { Database } from 'bun:sqlite';
import { z } from 'zod';
import sharp from 'sharp';
import { AppError } from '../errors/app-error';
const settings = z.object({
    nickname: z.string().trim().max(24),
    bio: z.string().trim().max(120),
    accent: z.enum(['jade', 'indigo', 'berry', 'amber', 'sky']),
    avatar: z.string().max(7000000).nullable(),
});
async function compress(input: string) {
    if (
        !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(input)
    )
        throw Error();
    const image = sharp(Buffer.from(input.split(',')[1]!, 'base64'), {
        limitInputPixels: 25000000,
    });
    const meta = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(meta.format)) throw Error();
    const encoded = await image
        .rotate()
        .resize(320, 320, { fit: 'cover' })
        .webp({ quality: 86 })
        .toBuffer();
    return 'data:image/webp;base64,' + encoded.toString('base64');
}
export function personalRouter(db: Database) {
    const router = Router();
    function get(owner: string) {
        return db
            .query(
                `SELECT u.username,u.created_at joined,coalesce(s.nickname,'') nickname,coalesce(s.bio,'') bio,coalesce(s.accent,'jade') accent,s.avatar,
 (SELECT count(*) FROM exams WHERE owner=u.id AND finished IS NOT NULL) exams,
 (SELECT count(*) FROM mistakes WHERE user_id=u.id AND json_extract(data,'$.status')='已掌握') mastered,
 (SELECT coalesce(sum(minutes),0) FROM focus_sessions WHERE owner=u.id AND deadline<=?) minutes
 FROM users u LEFT JOIN personal_settings s ON u.id=s.owner WHERE u.id=?`
            )
            .get(Date.now(), owner);
    }
    router.use((_, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    router.get('/', (_, res) => res.json(get(res.locals.user.id)));
    router.put('/', json({ limit: '7mb' }), async (req, res) => {
        const parsed = settings.safeParse(req.body);
        if (!parsed.success)
            throw new AppError(400, 'INVALID', '请检查昵称、签名和头像格式。');
        const owner = res.locals.user.id;
        const { nickname, bio, accent, avatar } = parsed.data;
        let image = null;
        if (avatar) {
            const current = db
                .query<{ avatar: string | null }, [string]>(
                    'SELECT avatar FROM personal_settings WHERE owner=?'
                )
                .get(owner);
            image =
                current?.avatar === avatar
                    ? avatar
                    : await compress(avatar).catch(() => {
                          throw new AppError(
                              400,
                              'IMAGE',
                              '图片无效或尺寸过大，请使用 PNG、JPEG 或 WebP。'
                          );
                      });
        }
        db.run(
            'INSERT INTO personal_settings VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET nickname=excluded.nickname,bio=excluded.bio,accent=excluded.accent,avatar=excluded.avatar',
            [owner, nickname, bio, accent, image]
        );
        res.json(get(owner));
    });
    return router;
}
