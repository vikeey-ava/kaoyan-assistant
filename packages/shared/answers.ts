export type Kind = 'single' | 'multi' | 'judge' | 'blank';
export type Answer = number | string;
export const kinds = {
    single: '单选题',
    multi: '多选题',
    judge: '判断题',
    blank: '填空题',
};
export const selected = (answer: Answer | undefined, i: number) =>
    typeof answer === 'string'
        ? answer.includes('ABCD'.charAt(i))
        : answer === i;
export function toggle(answer: Answer, i: number) {
    const next = Array.from('ABCD')
        .filter((_, n) => selected(answer, n) !== (i === n))
        .join('');
    return next || -1;
}
export function label(answer: Answer, options: string[]) {
    if (answer === -1) return '未作答';
    if (typeof answer === 'number')
        return 'ABCD'.charAt(answer) + ' · ' + options[answer];
    if (!options.length) return answer;
    return Array.from(answer)
        .map((c) => c + ' · ' + options['ABCD'.indexOf(c)])
        .join('；');
}
export function normalize(
    value: unknown,
    kind: Kind = 'single'
): Answer | null {
    if (kind === 'blank') {
        if (typeof value !== 'string' || value.length > 120) return null;
        const trimmed = value
            .trim()
            .replace(/[！-～]/g, (c) =>
                String.fromCharCode(c.charCodeAt(0) - 65248)
            )
            .replace(/　/g, ' ');
        return trimmed || -1;
    }
    if (kind === 'multi') {
        if (value === -1) return -1;
        if (
            typeof value !== 'string' ||
            !/^[A-D]{1,4}$/.test(value) ||
            new Set(value).size !== value.length
        )
            return null;
        return Array.from(value).sort().join('');
    }
    return typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 0 &&
        value < (kind === 'judge' ? 2 : 4)
        ? value
        : null;
}
