import { clearLibrarySearch } from './library-state';

export const navigationGroups = [
    { label: '学习空间', ids: ['home', 'chat', 'knowledge', 'library'] },
    { label: '练习与复习', ids: ['exams', 'mistakes', 'review'] },
    { label: '计划与进度', ids: ['study', 'focus', 'reports', 'admin'] },
] as const;
export type NavigationPage = (typeof navigationGroups)[number]['ids'][number];
export const workspacePages = [
    ...navigationGroups.flatMap<NavigationPage>((group) => group.ids),
    'personal',
] as const;
export type WorkspacePage = (typeof workspacePages)[number];
export function isWorkspacePage(value: string | null): value is WorkspacePage {
    return workspacePages.some((page) => page === value);
}
export function readWorkspacePage(search: string): WorkspacePage {
    const params = new URLSearchParams(search);
    const page = params.get('page');
    if (params.has('page')) return isWorkspacePage(page) ? page : 'home';
    // Preserve previously shared library URLs, but explicit page always wins.
    return params.has('libSubject') ? 'library' : 'home';
}
export function writeWorkspaceSearch(search: string, page: WorkspacePage) {
    const params = new URLSearchParams(
        page === 'library' ? search : clearLibrarySearch(search)
    );
    params.set('page', page);
    return `?${params.toString()}`;
}
