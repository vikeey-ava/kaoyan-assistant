import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ClipboardCheck, Timer } from 'lucide-react';
import { lazy, Suspense } from 'react';
import Review from './Review';
import { ListChecks, ShieldCheck, Mail, Search } from 'lucide-react';
import Exams from './Exams';
import {
    House,
    MessageSquare,
    CalendarDays,
    NotebookPen,
    Layers,
    Settings2,
    Menu,
    X,
    ChevronRight,
} from 'lucide-react';
import Personal, { Avatar, type Person } from './Personal';
import { BrandMark } from './components/ui/brand-mark';
import ChatBot from './components/chat/ChatBot';
import AuthGate from './components/auth/AuthGate';
import StudyPlanner from './components/study/StudyPlanner';
import MistakeNotebook from './components/mistakes/MistakeNotebook';
import Dashboard from './components/dashboard/Dashboard';
import UsagePanel from './components/dashboard/UsagePanel';
import ResourceLibrary from './components/library/ResourceLibrary';
import { useAuthSession } from './lib/auth-session';
import {
    navigationGroups,
    type NavigationPage,
    isWorkspacePage,
    readWorkspacePage,
    writeWorkspaceSearch,
} from './lib/workspace-navigation';

const Focus = lazy(() => import('./Focus'));
const Knowledge = lazy(() => import('./Knowledge'));
const Reports = lazy(() => import('./Reports'));
const Management = lazy(() => import('./Management'));
const pages = {
    admin: { title: '管理后台', icon: ShieldCheck },
    home: { title: '学习首页', icon: House },
    knowledge: { title: '搜索与知识库', icon: Search },
    chat: { title: 'AI 答疑', icon: MessageSquare },
    study: { title: '学习计划', icon: CalendarDays },
    exams: { title: '刷题与考试', icon: ClipboardCheck },
    reports: { title: '学习报告', icon: Mail },
    focus: { title: '专注自习', icon: Timer },
    review: { title: '今日复习', icon: ListChecks },
    mistakes: { title: '错题本', icon: NotebookPen },
    library: { title: '考研资料库', icon: Layers },
} satisfies Record<NavigationPage, { title: string; icon: typeof House }>;

function Workspace() {
    const { user } = useAuthSession();
    const [person, updatePerson] = useState<Person>();
    const [personalError, personalWarn] = useState(false);
    const [tab, setTab] = useState(() =>
        readWorkspacePage(window.location.search)
    );
    const [access, setAccess] = useState({ system: false, bank: false });
    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/management/access', { signal: controller.signal })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (d && !controller.signal.aborted) setAccess(d);
            })
            .catch(() => {});
        return () => controller.abort();
    }, [user.id, tab]);
    const [unread, setUnread] = useState(0);
    useEffect(() => {
        const ctrl = new AbortController();
        const sync = () =>
            fetch('/api/reports/unread', { signal: ctrl.signal })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                    if (!ctrl.signal.aborted) setUnread(d?.unread ?? 0);
                })
                .catch(() => {});
        void sync();
        const t = setInterval(sync, 15000);
        window.addEventListener('report-read', sync);
        return () => {
            ctrl.abort();
            clearInterval(t);
            window.removeEventListener('report-read', sync);
        };
    }, [user.id, tab]);
    const [drawer, setDrawer] = useState(false);
    useEffect(() => {
        const ctrl = new AbortController();
        personalWarn(false);
        fetch('/api/personal', { signal: ctrl.signal })
            .then((r) => {
                if (!r.ok) throw Error();
                return r.json();
            })
            .then((p) => {
                if (!ctrl.signal.aborted) updatePerson(p);
            })
            .catch(() => {
                if (!ctrl.signal.aborted) personalWarn(true);
            });
        return () => ctrl.abort();
    }, [user.id, tab === 'personal']);
    useEffect(() => {
        const restore = () => {
            setTab(readWorkspacePage(window.location.search));
            setDrawer(false);
        };
        window.addEventListener('popstate', restore);
        return () => window.removeEventListener('popstate', restore);
    }, []);
    function navigate(next: string) {
        if (!isWorkspacePage(next)) return;
        const url = `${window.location.pathname}${writeWorkspaceSearch(window.location.search, next)}${window.location.hash}`;
        if (
            `${window.location.pathname}${window.location.search}${window.location.hash}` !==
            url
        )
            window.history.pushState(null, '', url);
        setTab(next);
        setDrawer(false);
    }
    const current = tab === 'personal' ? { title: '个人中心' } : pages[tab];
    const navigation = (
        <>
            <div className="studio-brand">
                <BrandMark className="studio-brand-mark" />
                <div>
                    <p>考研备考助手</p>
                    <small>STUDY WORKSPACE</small>
                </div>
            </div>
            <nav aria-label="学习功能" className="space-y-2">
                {navigationGroups.map((group) => (
                    <div className="nav-group" key={group.label}>
                        <p>{group.label}</p>
                        {group.ids
                            .filter(
                                (id) =>
                                    id !== 'admin' ||
                                    access.system ||
                                    access.bank
                            )
                            .map((id) => ({ id, ...pages[id] }))
                            .map(({ id, title, icon: Icon }) => (
                                <button
                                    key={id}
                                    aria-current={
                                        tab === id ? 'page' : undefined
                                    }
                                    aria-pressed={tab === id}
                                    onClick={() => navigate(id)}
                                    className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm ${tab === id ? 'bg-accent font-semibold text-primary' : 'text-slate-600 hover:bg-slate-100'}`}
                                >
                                    <Icon
                                        className="size-5 shrink-0"
                                        strokeWidth={1.7}
                                        aria-hidden="true"
                                    />
                                    {title}
                                    {id === 'reports' && unread > 0 && (
                                        <span
                                            className="ml-auto rounded-full bg-rose-600 px-2 text-xs text-white"
                                            aria-label={unread + ' 份未读报告'}
                                        >
                                            {unread}
                                        </span>
                                    )}
                                </button>
                            ))}
                    </div>
                ))}
            </nav>
            <div className="studio-account">
                <button
                    aria-label="个人中心"
                    aria-current={tab === 'personal' ? 'page' : undefined}
                    className="flex w-full items-center gap-3 text-left"
                    onClick={() => navigate('personal')}
                >
                    <div className="size-10 shrink-0">
                        <Avatar person={person} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <b className="block truncate">
                            {person?.nickname || user.username}
                        </b>
                        <small>个人中心</small>
                    </div>
                    <Settings2 size={17} />
                </button>
            </div>
        </>
    );
    return (
        <div
            className={`workspace-shell studio-workspace slate-workspace flex h-full min-h-0 overflow-hidden ${tab === 'study' || tab === 'mistakes' ? 'reference-workspace' : ''}`}
        >
            <aside className="workspace-navigation overflow-y-auto hidden w-56 shrink-0 flex-col border-r bg-white px-3 py-6 lg:flex">
                {navigation}
            </aside>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="workspace-topbar flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Dialog.Root open={drawer} onOpenChange={setDrawer}>
                            <Dialog.Trigger asChild>
                                <button
                                    aria-label="打开导航"
                                    className="rounded-lg p-2 text-slate-600 hover:bg-white lg:hidden"
                                >
                                    <Menu
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </button>
                            </Dialog.Trigger>
                            <Dialog.Portal>
                                <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/20" />
                                <Dialog.Content className="studio-navigation-drawer fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white px-4 py-6 shadow-lg">
                                    <Dialog.Title className="sr-only">
                                        学习导航
                                    </Dialog.Title>
                                    <Dialog.Description className="sr-only">
                                        选择学习功能，或打开账户设置。
                                    </Dialog.Description>
                                    <Dialog.Close asChild>
                                        <button
                                            aria-label="关闭导航"
                                            className="absolute top-3 right-3 rounded-lg p-1.5 text-muted-foreground"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </Dialog.Close>
                                    {navigation}
                                </Dialog.Content>
                            </Dialog.Portal>
                        </Dialog.Root>
                        <div className="flex min-w-0 items-center gap-2 text-sm">
                            <span className="hidden text-muted-foreground sm:inline">
                                学习工作台
                            </span>
                            <ChevronRight
                                className="hidden size-4 text-muted-foreground sm:block"
                                aria-hidden="true"
                            />
                            <span className="truncate font-medium text-primary">
                                {current.title}
                            </span>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                        <UsagePanel />
                        <button
                            aria-label="打开个人中心"
                            title={user.username}
                            onClick={() => navigate('personal')}
                            className="flex size-8 items-center justify-center rounded-full bg-accent text-primary"
                        >
                            <Avatar person={person} />
                        </button>
                    </div>
                </header>
                <div className="workspace-content min-h-0 flex-1 overflow-hidden px-3 pb-3 sm:px-6 sm:pb-6">
                    <div
                        className={`h-full min-h-0 ${tab === 'home' ? '' : 'hidden'}`}
                    >
                        <Dashboard
                            active={tab === 'home'}
                            navigate={navigate}
                        />
                    </div>
                    <div
                        className={`h-full min-h-0 ${tab === 'chat' ? '' : 'hidden'}`}
                    >
                        <ChatBot active={tab === 'chat'} />
                    </div>
                    <div
                        className={`h-full min-h-0 ${tab === 'study' ? '' : 'hidden'}`}
                    >
                        <StudyPlanner
                            onShowMistakes={() => navigate('mistakes')}
                        />
                    </div>
                    <div
                        className={`h-full min-h-0 ${tab === 'mistakes' ? '' : 'hidden'}`}
                    >
                        <MistakeNotebook active={tab === 'mistakes'} />
                    </div>
                    {tab === 'admin' && (
                        <Suspense fallback={<p>正在加载管理后台…</p>}>
                            <Management
                                key={
                                    String(access.system) + String(access.bank)
                                }
                                {...access}
                            />
                        </Suspense>
                    )}
                    {tab === 'knowledge' && (
                        <Suspense fallback={<p>正在打开知识库…</p>}>
                            <Knowledge practice={() => navigate('exams')} />
                        </Suspense>
                    )}
                    {tab === 'personal' &&
                        (person ? (
                            <Personal
                                person={person}
                                update={updatePerson}
                                access={access}
                                navigate={navigate}
                            />
                        ) : (
                            <p>
                                {personalError
                                    ? '加载个人资料失败，请刷新重试。'
                                    : '正在加载个人资料…'}
                            </p>
                        ))}
                    {tab === 'reports' && (
                        <Suspense fallback={<p>正在读取报告…</p>}>
                            <Reports />
                        </Suspense>
                    )}
                    {tab === 'review' && <Review />}
                    {tab === 'exams' && <Exams />}
                    {tab === 'focus' && (
                        <Suspense fallback={<p>正在加载自习室…</p>}>
                            <Focus />
                        </Suspense>
                    )}
                    <div
                        className={`h-full min-h-0 ${tab === 'library' ? '' : 'hidden'}`}
                    >
                        <ResourceLibrary active={tab === 'library'} />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function App() {
    return (
        <AuthGate>
            <Workspace />
        </AuthGate>
    );
}
