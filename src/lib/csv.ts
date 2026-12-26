// Formula injection triggers: ASCII = + - @ \t \r \n and full-width equivalents
const FORMULA_PREFIX_RE = /^[\u0009\u000a\u000d=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/;

export function neutralizeCsvFormula(raw: string): string {
    if (!raw) return '';
    const trimmedLeadingSpaces = raw.replace(/^ +/, '');
    if (FORMULA_PREFIX_RE.test(raw) || FORMULA_PREFIX_RE.test(trimmedLeadingSpaces)) {
        return `'${raw}`;
    }
    return raw;
}

export function csvCell(value: string | number | null | undefined): string {
    const raw = String(value ?? '');
    const safe = neutralizeCsvFormula(raw);
    return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsvRow(values: Array<string | number | null | undefined>): string {
    return values.map(csvCell).join(',');
}
