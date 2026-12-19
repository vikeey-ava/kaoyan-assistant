import { useState } from 'react';
import { Camera, Check, LogOut, Save, UserRound } from 'lucide-react';
import { useAuthSession } from './lib/auth-session';
import UsagePanel from './components/dashboard/UsagePanel';
import axios from 'axios';
export type Person = {
    username: string;
    nickname: string;
    bio: string;
    accent: string;
    avatar: string | null;
    joined: number;
    exams: number;
    mastered: number;
    minutes: number;
};
const colors: Record<string, [string, string]> = {
    jade: ['松青', '#177768'],
    indigo: ['靛蓝', '#4f59af'],
    berry: ['莓红', '#ad4263'],
    amber: ['琥珀', '#ae601e'],
    sky: ['湖蓝', '#226da5'],
};
export function Avatar({ person }: { person?: Person }) {
    const name = person?.nickname.trim() || person?.username || '';
    return (
        <span
            className="person-avatar"
            style={{ background: colors[person?.accent || 'jade']?.[1] }}
        >
            {person?.avatar ? (
                <img src={person.avatar} alt="我的头像" />
            ) : name ? (
                Array.from(name)[0]?.toUpperCase()
            ) : (
                <UserRound size={18} />
            )}
        </span>
    );
}
export default function Personal({
    person,
    update,
    access,
    navigate,
}: {
    person: Person;
    update: (p: Person) => void;
    access: { system: boolean; bank: boolean };
    navigate: (page: string) => void;
}) {
    const { logout, busy } = useAuthSession();
    const [draft, set] = useState(person),
        [working, lock] = useState(false),
        [message, msg] = useState(''),
        [error, warn] = useState('');
    const dirty = ['bio', 'accent', 'avatar', 'nickname'].some(
        (k) => draft[k as keyof Person] !== person[k as keyof Person]
    );
    function change(p: Partial<Person>) {
        set((old) => ({ ...old, ...p }));
        warn('');
        msg('');
    }
    async function file(f: File) {
        lock(true);
        warn('');
        msg('');
        try {
            if (
                f.size > 5 * 1024 * 1024 ||
                !['image/png', 'image/jpeg', 'image/webp'].includes(f.type)
            )
                throw Error('请选择 5 MB 以内的 PNG、JPEG 或 WebP 图片。');
            const img = await createImageBitmap(f);
            try {
                const c = document.createElement('canvas');
                c.width = c.height = 480;
                const side = Math.min(img.width, img.height);
                c.getContext('2d')!.drawImage(
                    img,
                    (img.width - side) / 2,
                    (img.height - side) / 2,
                    side,
                    side,
                    0,
                    0,
                    480,
                    480
                );
                change({ avatar: c.toDataURL('image/webp', 0.92) });
            } finally {
                img.close();
            }
        } catch (e) {
            warn(
                e instanceof Error && e.message.startsWith('请选择')
                    ? e.message
                    : '无法读取图片，请更换文件。'
            );
        } finally {
            lock(false);
        }
    }
    async function save() {
        lock(true);
        warn('');
        try {
            const { nickname, bio, accent, avatar } = draft;
            const { data } = await axios.put<Person>('/api/personal', {
                nickname,
                bio,
                accent,
                avatar,
            });
            update(data);
            set(data);
            msg('个人资料已保存');
        } catch (e) {
            warn(
                (axios.isAxiosError(e) && e.response?.data?.error?.message) ||
                    '保存失败，请稍后重试。'
            );
        } finally {
            lock(false);
        }
    }
    return (
        <section className="personal-page h-full overflow-y-auto">
            <div className="mx-auto max-w-5xl space-y-5">
                <header>
                    <h1>个人中心</h1>
                    <p>管理你的学习身份，查看累计进度。</p>
                </header>
                <div className="person-hero">
                    <div className="flex min-w-0 items-center gap-4">
                        <div className="hero-avatar">
                            <Avatar person={person} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="truncate">
                                {person.nickname || person.username}
                            </h2>
                            <p className="break-words">
                                {person.bio ||
                                    '记录今天的努力，留给明天的自己。'}
                            </p>
                        </div>
                    </div>
                    <div className="person-numbers">
                        {[
                            [person.minutes, '专注分钟', 'focus'],
                            [person.exams, '累计交卷', 'exams'],
                            [person.mastered, '已掌握错题', 'mistakes'],
                        ].map(([n, label, path]) => (
                            <button
                                key={path}
                                onClick={() => navigate(String(path))}
                            >
                                <strong>{n}</strong>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
                    <form
                        className="person-card"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void save();
                        }}
                    >
                        <fieldset
                            disabled={working}
                            className="min-w-0 space-y-5"
                        >
                            <h2>编辑个人资料</h2>
                            <div className="flex flex-wrap items-center gap-4">
                                <div className="edit-avatar">
                                    <Avatar person={draft} />
                                </div>
                                <div>
                                    <label className="person-upload">
                                        <Camera size={16} />
                                        上传头像
                                        <input
                                            type="file"
                                            className="sr-only"
                                            accept="image/png,image/jpeg,image/webp"
                                            onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                e.target.value = '';
                                                if (f) void file(f);
                                            }}
                                        />
                                    </label>
                                    {draft.avatar && (
                                        <button
                                            className="ml-3 text-sm text-slate-600"
                                            type="button"
                                            onClick={() =>
                                                change({ avatar: null })
                                            }
                                        >
                                            移除头像
                                        </button>
                                    )}
                                    <p className="mt-2 text-xs text-slate-500">
                                        PNG、JPEG 或 WebP，最大 5 MB，居中裁切。
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <span className="text-sm">默认头像</span>
                                {Object.entries(colors).map(
                                    ([key, [name, color]]) => (
                                        <button
                                            type="button"
                                            aria-label={name}
                                            aria-pressed={
                                                draft.accent === key &&
                                                !draft.avatar
                                            }
                                            key={key}
                                            className="grid size-7 place-items-center rounded-full text-white"
                                            style={{ background: color }}
                                            onClick={() =>
                                                change({
                                                    avatar: null,
                                                    accent: key,
                                                })
                                            }
                                        >
                                            {draft.accent === key &&
                                                !draft.avatar && (
                                                    <Check size={15} />
                                                )}
                                        </button>
                                    )
                                )}
                            </div>
                            <label className="block text-sm">
                                昵称
                                <input
                                    className="person-field"
                                    maxLength={24}
                                    placeholder={person.username}
                                    value={draft.nickname}
                                    onChange={(e) =>
                                        change({ nickname: e.target.value })
                                    }
                                />
                            </label>
                            <label className="block text-sm">
                                个人签名
                                <textarea
                                    className="person-field"
                                    rows={3}
                                    maxLength={120}
                                    placeholder="写下你的学习目标…"
                                    value={draft.bio}
                                    onChange={(e) =>
                                        change({ bio: e.target.value })
                                    }
                                />
                            </label>
                            {error && (
                                <p
                                    role="alert"
                                    className="text-sm text-red-700"
                                >
                                    {error}
                                </p>
                            )}
                            {message && (
                                <p
                                    role="status"
                                    className="text-sm text-emerald-700"
                                >
                                    {message}
                                </p>
                            )}
                            <div className="flex items-center gap-5">
                                <button
                                    className="person-save"
                                    disabled={!dirty}
                                >
                                    <Save size={16} />
                                    保存资料
                                </button>
                                <button
                                    type="button"
                                    disabled={!dirty}
                                    onClick={() => change(person)}
                                >
                                    撤销修改
                                </button>
                            </div>
                        </fieldset>
                    </form>
                    <aside className="space-y-5">
                        <div className="person-card space-y-4">
                            <h2>账号信息</h2>
                            <dl className="space-y-4 text-sm">
                                {[
                                    ['登录账号', person.username],
                                    [
                                        '账号角色',
                                        access.system
                                            ? '系统管理员'
                                            : access.bank
                                              ? '题库管理员'
                                              : '学生',
                                    ],
                                    [
                                        '加入日期',
                                        new Date(
                                            person.joined
                                        ).toLocaleDateString('zh-CN'),
                                    ],
                                ].map(([k, v]) => (
                                    <div
                                        className="flex justify-between gap-4"
                                        key={k}
                                    >
                                        <dt className="shrink-0 text-slate-500">
                                            {k}
                                        </dt>
                                        <dd className="break-all">{v}</dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="text-xs leading-6 text-slate-500">
                                昵称与头像仅自己可见。登录和公开排行榜仍使用原用户名。
                            </p>
                            <button
                                className="person-upload w-full justify-center"
                                onClick={() => navigate('study')}
                            >
                                管理备考档案
                            </button>
                        </div>
                        <div className="person-card space-y-4">
                            <h2>模型使用情况</h2>
                            <UsagePanel />
                        </div>
                        <button
                            className="flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-sm text-red-700"
                            disabled={busy}
                            onClick={() => void logout()}
                        >
                            <LogOut size={16} />
                            退出登录
                        </button>
                    </aside>
                </div>
            </div>
        </section>
    );
}
