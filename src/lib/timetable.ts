export const DAYS_OF_WEEK = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
] as const;

export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export const TIMETABLE_CSV_TEMPLATE = [
    'day,subject,class,division,startTime,endTime,room,subjectCode',
    'Monday,Web Design,TY,A,09:00,10:00,Room 101,WD101',
    'Monday,C Programming,TY,B,10:00,11:00,Room 102,CP102',
    'Tuesday,Mathematics,TY,A,09:00,10:00,Room 103,MTH101',
].join('\n');

export interface TimetableCsvRowInput {
    day: string;
    subject: string;
    className: string;
    division: string;
    startTime: string;
    endTime: string;
    room: string;
    subjectCode: string;
}

export interface ValidatedTimetableRow extends TimetableCsvRowInput {
    rowNumber: number;
    day: DayOfWeek;
    startTime: string;
    endTime: string;
    errors: string[];
    isDuplicate: boolean;
    isOverlap: boolean;
    valid: boolean;
}

export interface TimetableEntryLike {
    id?: string;
    day_of_week: string;
    subject_id?: string | null;
    subject: string;
    subject_code?: string;
    class_name: string;
    division: string;
    start_time: string;
    end_time: string;
    room?: string;
}

export interface TimetableOverrideLike {
    id: string;
    teacher_id: string;
    timetable_entry_id?: string | null;
    override_date: string;
    action: 'extra' | 'cancel' | 'reschedule';
    subject_id?: string | null;
    subject?: string;
    subject_code?: string;
    class_name?: string;
    division?: string;
    start_time?: string;
    end_time?: string;
    room?: string;
    notes?: string;
}

export interface SessionSummaryLike {
    id: string;
    status: string;
    expires_at?: string | null;
    subject_id?: string | null;
    subject?: string;
    subject_code?: string;
    timetable_entry_id?: string | null;
    timetable_override_id?: string | null;
    lecture_date?: string | null;
    opened_at?: string | null;
    closed_at?: string | null;
    attendee_count?: number;
}

export type LectureLifecycleStatus = 'upcoming' | 'in_progress' | 'completed' | 'cancelled';
export type LectureAttendanceWindow = 'before_start' | 'active_window' | 'ended' | 'cancelled';

export interface ResolvedLecture {
    occurrenceKey: string;
    date: string;
    dayOfWeek: DayOfWeek;
    timetableEntryId: string | null;
    timetableOverrideId: string | null;
    subjectId: string | null;
    subject: string;
    subjectCode: string;
    className: string;
    division: string;
    startTime: string;
    endTime: string;
    room: string;
    isExtra: boolean;
    isRescheduled: boolean;
    isCancelled: boolean;
    notes: string;
    lectureStatus: LectureLifecycleStatus;
    attendanceWindow: LectureAttendanceWindow;
    attendanceStatus: 'not_started' | 'active' | 'closed' | 'expired';
    sessionId: string | null;
    attendeeCount: number;
}

const DAY_LOOKUP = new Map<string, DayOfWeek>(
    DAYS_OF_WEEK.map((d) => [d.toLowerCase(), d])
);

export function normalizeDayName(value: string): DayOfWeek | null {
    const cleaned = value.trim().toLowerCase();
    return DAY_LOOKUP.get(cleaned) || null;
}

export function normalizeTimeHHMM(value: string): string | null {
    const trimmed = value.trim();
    const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function timeToMinutes(hhmm: string): number {
    const normalized = normalizeTimeHHMM(hhmm);
    if (!normalized) return -1;
    const [h, m] = normalized.split(':').map(Number);
    return h * 60 + m;
}

export function doTimeRangesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
    const a1 = timeToMinutes(startA);
    const a2 = timeToMinutes(endA);
    const b1 = timeToMinutes(startB);
    const b2 = timeToMinutes(endB);
    if (a1 < 0 || a2 < 0 || b1 < 0 || b2 < 0) return false;
    return a1 < b2 && b1 < a2;
}

/**
 * RFC-4180 style CSV line parser handling quoted fields and escaped quotes.
 */
export function parseCsvMatrix(csvText: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let inQuotes = false;

    const cleanText = csvText.replace(/^\uFEFF/, '');
    for (let i = 0; i < cleanText.length; i++) {
        const ch = cleanText[i];
        const next = cleanText[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                cell += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cell += ch;
            }
            continue;
        }

        if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(cell.trim());
            cell = '';
        } else if (ch === '\r' && next === '\n') {
            row.push(cell.trim());
            if (row.some((c) => c !== '')) rows.push(row);
            row = [];
            cell = '';
            i++;
        } else if (ch === '\n' || ch === '\r') {
            row.push(cell.trim());
            if (row.some((c) => c !== '')) rows.push(row);
            row = [];
            cell = '';
        } else {
            cell += ch;
        }
    }

    row.push(cell.trim());
    if (row.some((c) => c !== '')) {
        rows.push(row);
    }

    return rows;
}

const REQUIRED_HEADERS = ['day', 'subject', 'class', 'division', 'starttime', 'endtime'] as const;

function normalizeHeaderKey(raw: string): string {
    return raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

export function parseTimetableCsv(csvText: string): {
    headerError: string | null;
    rows: Array<{ rowNumber: number; raw: TimetableCsvRowInput }>;
} {
    const matrix = parseCsvMatrix(csvText);
    if (matrix.length === 0) {
        return { headerError: 'CSV file is empty.', rows: [] };
    }

    const headerCells = matrix[0].map(normalizeHeaderKey);
    const indexMap = new Map<string, number>();
    headerCells.forEach((h, idx) => {
        if (h === 'classname') indexMap.set('class', idx);
        else if (h === 'dayofweek') indexMap.set('day', idx);
        else indexMap.set(h, idx);
    });

    const missing = REQUIRED_HEADERS.filter((req) => !indexMap.has(req));
    if (missing.length > 0) {
        const displayMap: Record<string, string> = {
            day: 'day',
            subject: 'subject',
            class: 'class',
            division: 'division',
            starttime: 'startTime',
            endtime: 'endTime',
        };
        return {
            headerError: `Missing required CSV column(s): ${missing.map((m) => displayMap[m]).join(', ')}`,
            rows: [],
        };
    }

    if (matrix.length < 2) {
        return { headerError: 'CSV contains headers but no timetable rows.', rows: [] };
    }

    const getCol = (cols: string[], key: string) => {
        const idx = indexMap.get(key);
        return idx !== undefined ? (cols[idx] || '').trim() : '';
    };

    const parsedRows = matrix.slice(1).map((cols, idx) => ({
        rowNumber: idx + 2,
        raw: {
            day: getCol(cols, 'day'),
            subject: getCol(cols, 'subject'),
            className: getCol(cols, 'class'),
            division: getCol(cols, 'division'),
            startTime: getCol(cols, 'starttime'),
            endTime: getCol(cols, 'endtime'),
            room: getCol(cols, 'room'),
            subjectCode: getCol(cols, 'subjectcode'),
        },
    }));

    return { headerError: null, rows: parsedRows };
}

export interface ValidateTimetableOptions {
    mode: 'replace' | 'append';
    existingEntries?: TimetableEntryLike[];
    validClassDivisions?: Set<string>; // normalized `${class_name.toLowerCase()}::${division.toLowerCase()}`
    assignedSubject?: {
        id: string;
        subjectName: string;
        subjectCode: string;
    } | null;
    otherTeachersEntries?: TimetableEntryLike[];
}

function makeDuplicateKey(entry: {
    day: string;
    subject: string;
    className: string;
    division: string;
    startTime: string;
    endTime: string;
}): string {
    return [
        entry.day.trim().toLowerCase(),
        entry.subject.trim().toLowerCase(),
        entry.className.trim().toLowerCase(),
        entry.division.trim().toLowerCase(),
        entry.startTime.trim(),
        entry.endTime.trim(),
    ].join('|');
}

export function validateTimetableCsv(
    csvText: string,
    options: ValidateTimetableOptions
): {
    headerError: string | null;
    rows: ValidatedTimetableRow[];
    validRows: ValidatedTimetableRow[];
    invalidCount: number;
} {
    const parsed = parseTimetableCsv(csvText);
    if (parsed.headerError) {
        return { headerError: parsed.headerError, rows: [], validRows: [], invalidCount: 0 };
    }

    const existingEntries = options.mode === 'append' ? (options.existingEntries || []) : [];
    const existingKeys = new Set(
        existingEntries.map((e) =>
            makeDuplicateKey({
                day: e.day_of_week,
                subject: e.subject,
                className: e.class_name,
                division: e.division,
                startTime: normalizeTimeHHMM(e.start_time) || e.start_time,
                endTime: normalizeTimeHHMM(e.end_time) || e.end_time,
            })
        )
    );

    const seenInFile = new Set<string>();
    const acceptedInFile: Array<{
        rowNumber: number;
        day: DayOfWeek;
        startTime: string;
        endTime: string;
    }> = [];

    const checkRegistry = options.validClassDivisions && options.validClassDivisions.size > 0;
    const validated: ValidatedTimetableRow[] = [];

    for (const item of parsed.rows) {
        const { raw, rowNumber } = item;
        const errors: string[] = [];
        let isDuplicate = false;
        let isOverlap = false;

        const normalizedDay = normalizeDayName(raw.day);
        if (!normalizedDay) {
            errors.push(`Invalid day "${raw.day}" (expected Monday–Sunday).`);
        }

        if (!raw.subject) {
            errors.push('Subject is required.');
        }
        if (!raw.className) {
            errors.push('Class is required.');
        }
        if (!raw.division) {
            errors.push('Division is required.');
        }

        const startNorm = normalizeTimeHHMM(raw.startTime);
        const endNorm = normalizeTimeHHMM(raw.endTime);
        if (!startNorm) {
            errors.push(`Invalid startTime "${raw.startTime}" (expected HH:MM).`);
        }
        if (!endNorm) {
            errors.push(`Invalid endTime "${raw.endTime}" (expected HH:MM).`);
        }
        if (startNorm && endNorm && timeToMinutes(endNorm) <= timeToMinutes(startNorm)) {
            errors.push(`endTime (${endNorm}) must be after startTime (${startNorm}).`);
        }

        if (checkRegistry && raw.className && raw.division) {
            const pairKey = `${raw.className.trim().toLowerCase()}::${raw.division.trim().toLowerCase()}`;
            if (!options.validClassDivisions!.has(pairKey)) {
                errors.push(`Class/Division "${raw.className} / ${raw.division}" not found in student registry.`);
            }
        }

        if (normalizedDay && startNorm && endNorm && raw.subject && raw.className && raw.division) {
            if (options.assignedSubject) {
                const assignedNameNorm = options.assignedSubject.subjectName.trim().toLowerCase();
                const assignedCodeNorm = options.assignedSubject.subjectCode.trim().toLowerCase();
                const rawNameNorm = raw.subject.trim().toLowerCase();
                const rawCodeNorm = raw.subjectCode.trim().toLowerCase();
                const matchesName = rawNameNorm === assignedNameNorm || rawNameNorm === assignedCodeNorm;
                const matchesCode = !rawCodeNorm || rawCodeNorm === assignedCodeNorm;
                if (!matchesName || !matchesCode) {
                    errors.push(
                        `Subject must match your assigned subject "${options.assignedSubject.subjectName} (${options.assignedSubject.subjectCode})".`
                    );
                }
            }

            const effectiveSubject = options.assignedSubject ? options.assignedSubject.subjectName : raw.subject;
            const dupKey = makeDuplicateKey({
                day: normalizedDay,
                subject: effectiveSubject,
                className: raw.className,
                division: raw.division,
                startTime: startNorm,
                endTime: endNorm,
            });

            if (seenInFile.has(dupKey)) {
                isDuplicate = true;
                errors.push('Duplicate lecture entry in CSV.');
            } else if (existingKeys.has(dupKey)) {
                isDuplicate = true;
                errors.push('Duplicate of an existing lecture in your timetable.');
            }

            if (!isDuplicate) {
                const csvOverlap = acceptedInFile.find(
                    (other) =>
                        other.day === normalizedDay &&
                        doTimeRangesOverlap(startNorm, endNorm, other.startTime, other.endTime)
                );
                if (csvOverlap) {
                    isOverlap = true;
                    errors.push(`Overlaps with row ${csvOverlap.rowNumber} (${csvOverlap.startTime}–${csvOverlap.endTime}) on ${normalizedDay}.`);
                } else {
                    const existingOverlap = existingEntries.find(
                        (other) =>
                            normalizeDayName(other.day_of_week) === normalizedDay &&
                            doTimeRangesOverlap(startNorm, endNorm, other.start_time, other.end_time)
                    );
                    if (existingOverlap) {
                        isOverlap = true;
                        errors.push(
                            `Overlaps with existing lecture "${existingOverlap.subject}" (${existingOverlap.start_time}–${existingOverlap.end_time}) on ${normalizedDay}.`
                        );
                    } else if (options.otherTeachersEntries && options.otherTeachersEntries.length > 0) {
                        const clsNorm = raw.className.trim().toLowerCase();
                        const divNorm = raw.division.trim().toLowerCase();
                        const classOverlap = options.otherTeachersEntries.find(
                            (other) =>
                                normalizeDayName(other.day_of_week) === normalizedDay &&
                                other.class_name.trim().toLowerCase() === clsNorm &&
                                other.division.trim().toLowerCase() === divNorm &&
                                doTimeRangesOverlap(startNorm, endNorm, other.start_time, other.end_time)
                        );
                        if (classOverlap) {
                            isOverlap = true;
                            errors.push(
                                `Overlaps with another teacher's lecture "${classOverlap.subject}" (${classOverlap.start_time}–${classOverlap.end_time}) for ${raw.className} / ${raw.division} on ${normalizedDay}.`
                            );
                        }
                    }
                }
            }

            if (errors.length === 0) {
                seenInFile.add(dupKey);
                acceptedInFile.push({
                    rowNumber,
                    day: normalizedDay,
                    startTime: startNorm,
                    endTime: endNorm,
                });
            }
        }

        validated.push({
            rowNumber,
            day: normalizedDay || (raw.day as DayOfWeek),
            subject: options.assignedSubject && errors.length === 0 ? options.assignedSubject.subjectName : raw.subject,
            className: raw.className,
            division: raw.division,
            startTime: startNorm || raw.startTime,
            endTime: endNorm || raw.endTime,
            room: raw.room,
            subjectCode: options.assignedSubject && errors.length === 0 ? options.assignedSubject.subjectCode : raw.subjectCode,
            errors,
            isDuplicate,
            isOverlap,
            valid: errors.length === 0,
        });
    }

    const validRows = validated.filter((r) => r.valid);
    return {
        headerError: null,
        rows: validated,
        validRows,
        invalidCount: validated.length - validRows.length,
    };
}

export function getInstitutionTimezone(): string {
    const raw =
        (typeof process !== 'undefined' && process.env?.INSTITUTION_TIMEZONE) ||
        (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_INSTITUTION_TIMEZONE) ||
        'Asia/Kolkata';
    const candidate = String(raw || '').trim() || 'Asia/Kolkata';
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: candidate });
        return candidate;
    } catch {
        return 'UTC';
    }
}

export interface InstitutionDateParts {
    year: number;
    month: number;
    day: number;
    hours: number;
    minutes: number;
    seconds: number;
    totalMinutes: number;
    dateStr: string;
    timeHHMM: string;
    dayOfWeek: DayOfWeek;
}

export function getInstitutionNowParts(
    date = new Date(),
    timeZone = getInstitutionTimezone()
): InstitutionDateParts {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    });

    const parts = formatter.formatToParts(date);
    const getNum = (type: Intl.DateTimeFormatPartTypes) => {
        const val = parts.find((p) => p.type === type)?.value || '0';
        return Number(val);
    };

    const year = getNum('year');
    const month = getNum('month');
    const day = getNum('day');
    const hours = getNum('hour') % 24;
    const minutes = getNum('minute');
    const seconds = getNum('second');

    const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const timeHHMM = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

    return {
        year,
        month,
        day,
        hours,
        minutes,
        seconds,
        totalMinutes: hours * 60 + minutes,
        dateStr,
        timeHHMM,
        dayOfWeek: getDayOfWeekFromDateStr(dateStr),
    };
}

export function institutionDateTimeToUtcDate(
    dateStr: string,
    timeHHMM: string,
    timeZone = getInstitutionTimezone()
): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const normalizedTime = normalizeTimeHHMM(timeHHMM);
    if (!normalizedTime) return null;

    const [year, month, day] = dateStr.split('-').map(Number);
    const [hour, minute] = normalizedTime.split(':').map(Number);

    const targetUtcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const firstParts = getInstitutionNowParts(new Date(targetUtcGuess), timeZone);
    const firstAsUtc = Date.UTC(
        firstParts.year,
        firstParts.month - 1,
        firstParts.day,
        firstParts.hours,
        firstParts.minutes,
        firstParts.seconds,
        0
    );
    const offset1 = firstAsUtc - targetUtcGuess;
    const refined = new Date(targetUtcGuess - offset1);

    const secondParts = getInstitutionNowParts(refined, timeZone);
    const secondAsUtc = Date.UTC(
        secondParts.year,
        secondParts.month - 1,
        secondParts.day,
        secondParts.hours,
        secondParts.minutes,
        secondParts.seconds,
        0
    );
    const offset2 = secondAsUtc - refined.getTime();
    return new Date(targetUtcGuess - offset2);
}

export function getDayOfWeekFromDateStr(dateStr: string): DayOfWeek {
    const [year, month, day] = dateStr.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
    const jsDay = utcDate.getUTCDay(); // 0=Sun..6=Sat
    const map: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return map[jsDay];
}

export function formatLocalDateYYYYMMDD(
    date = new Date(),
    timeZone = getInstitutionTimezone()
): string {
    return getInstitutionNowParts(date, timeZone).dateStr;
}

export function getDateForDayInCurrentWeek(
    dayOfWeek: DayOfWeek,
    referenceDate = new Date(),
    timeZone = getInstitutionTimezone()
): string {
    const refParts = getInstitutionNowParts(referenceDate, timeZone);
    const refUtcMidnight = new Date(Date.UTC(refParts.year, refParts.month - 1, refParts.day));
    const targetIdx = DAYS_OF_WEEK.indexOf(dayOfWeek); // 0=Mon..6=Sun
    const jsDay = refUtcMidnight.getUTCDay(); // 0=Sun..6=Sat
    const currentMonIdx = jsDay === 0 ? 6 : jsDay - 1;
    const diff = targetIdx - currentMonIdx;
    refUtcMidnight.setUTCDate(refUtcMidnight.getUTCDate() + diff);
    const yr = refUtcMidnight.getUTCFullYear();
    const mo = String(refUtcMidnight.getUTCMonth() + 1).padStart(2, '0');
    const da = String(refUtcMidnight.getUTCDate()).padStart(2, '0');
    return `${yr}-${mo}-${da}`;
}

export function evaluateLectureAttendanceWindow(params: {
    dateStr: string;
    startTime: string;
    endTime: string;
    isCancelled: boolean;
    now?: Date;
    timeZone?: string;
}): LectureAttendanceWindow {
    if (params.isCancelled) return 'cancelled';
    const now = params.now || new Date();
    const timeZone = params.timeZone || getInstitutionTimezone();
    const startUtc = institutionDateTimeToUtcDate(params.dateStr, params.startTime, timeZone);
    const endUtc = institutionDateTimeToUtcDate(params.dateStr, params.endTime, timeZone);
    if (!startUtc || !endUtc) {
        const nowParts = getInstitutionNowParts(now, timeZone);
        if (params.dateStr > nowParts.dateStr) return 'before_start';
        if (params.dateStr < nowParts.dateStr) return 'ended';
        return 'ended';
    }
    const nowMs = now.getTime();
    if (nowMs < startUtc.getTime()) return 'before_start';
    if (nowMs >= endUtc.getTime()) return 'ended';
    return 'active_window';
}

export function computeLectureLifecycleStatus(params: {
    dateStr: string;
    startTime: string;
    endTime: string;
    isCancelled: boolean;
    sessionStatus?: 'not_started' | 'active' | 'closed' | 'expired';
    now?: Date;
    timeZone?: string;
}): LectureLifecycleStatus {
    if (params.isCancelled) return 'cancelled';
    if (params.sessionStatus === 'closed') return 'completed';

    const win = evaluateLectureAttendanceWindow({
        dateStr: params.dateStr,
        startTime: params.startTime,
        endTime: params.endTime,
        isCancelled: false,
        now: params.now,
        timeZone: params.timeZone,
    });

    if (win === 'before_start') return 'upcoming';
    if (win === 'ended') return 'completed';
    return 'in_progress';
}

export function resolveScheduleForDate(params: {
    dateStr: string;
    entries: TimetableEntryLike[];
    overrides: TimetableOverrideLike[];
    sessions: SessionSummaryLike[];
    now?: Date;
    timeZone?: string;
}): ResolvedLecture[] {
    const {
        dateStr,
        entries,
        overrides,
        sessions,
        now = new Date(),
        timeZone = getInstitutionTimezone(),
    } = params;
    const dayOfWeek = getDayOfWeekFromDateStr(dateStr);

    const dateOverrides = overrides.filter((o) => o.override_date === dateStr);
    const overrideByEntryId = new Map<string, TimetableOverrideLike>();
    const extraOverrides: TimetableOverrideLike[] = [];

    for (const ov of dateOverrides) {
        if (ov.action === 'extra') {
            extraOverrides.push(ov);
        } else if (ov.timetable_entry_id) {
            overrideByEntryId.set(ov.timetable_entry_id, ov);
        }
    }

    const sessionByEntryId = new Map<string, SessionSummaryLike>();
    const sessionByOverrideId = new Map<string, SessionSummaryLike>();
    for (const s of sessions) {
        if (s.lecture_date && s.lecture_date !== dateStr) continue;
        if (s.timetable_override_id && !sessionByOverrideId.has(s.timetable_override_id)) {
            sessionByOverrideId.set(s.timetable_override_id, s);
        }
        if (s.timetable_entry_id && !sessionByEntryId.has(s.timetable_entry_id)) {
            sessionByEntryId.set(s.timetable_entry_id, s);
        }
    }

    const resolveSessionState = (
        sess: SessionSummaryLike | undefined,
        windowState: LectureAttendanceWindow
    ): {
        attendanceStatus: 'not_started' | 'active' | 'closed' | 'expired';
        sessionId: string | null;
        attendeeCount: number;
    } => {
        if (!sess) return { attendanceStatus: 'not_started', sessionId: null, attendeeCount: 0 };
        const isPastExpiry = sess.expires_at ? now.getTime() >= new Date(sess.expires_at).getTime() : false;
        const st =
            sess.status === 'closed' || (sess.status === 'active' && (isPastExpiry || windowState === 'ended'))
                ? 'closed'
                : sess.status === 'expired'
                    ? 'expired'
                    : 'active';
        return {
            attendanceStatus: st,
            sessionId: sess.id,
            attendeeCount: sess.attendee_count || 0,
        };
    };

    const resolved: ResolvedLecture[] = [];

    for (const entry of entries) {
        if (normalizeDayName(entry.day_of_week) !== dayOfWeek) continue;
        const entryId = entry.id || '';
        const ov = entryId ? overrideByEntryId.get(entryId) : undefined;
        const isCancelled = ov?.action === 'cancel';
        const isRescheduled = ov?.action === 'reschedule';

        const subjectId = (isRescheduled && ov?.subject_id !== undefined) ? (ov.subject_id || null) : (entry.subject_id || null);
        const subject = (isRescheduled && ov?.subject) ? ov.subject : entry.subject;
        const subjectCode = (isRescheduled && ov?.subject_code !== undefined) ? ov.subject_code : (entry.subject_code || '');
        const className = (isRescheduled && ov?.class_name) ? ov.class_name : entry.class_name;
        const division = (isRescheduled && ov?.division) ? ov.division : entry.division;
        const startTime = (isRescheduled && ov?.start_time) ? ov.start_time : entry.start_time;
        const endTime = (isRescheduled && ov?.end_time) ? ov.end_time : entry.end_time;
        const room = (isRescheduled && ov?.room !== undefined) ? ov.room : (entry.room || '');

        const attendanceWindow = evaluateLectureAttendanceWindow({
            dateStr,
            startTime,
            endTime,
            isCancelled,
            now,
            timeZone,
        });
        const linkedSession = (ov && sessionByOverrideId.get(ov.id)) || (entryId ? sessionByEntryId.get(entryId) : undefined);
        const sessState = resolveSessionState(linkedSession, attendanceWindow);

        resolved.push({
            occurrenceKey: `${dateStr}::entry::${entryId}`,
            date: dateStr,
            dayOfWeek,
            timetableEntryId: entryId || null,
            timetableOverrideId: ov?.id || null,
            subjectId,
            subject,
            subjectCode,
            className,
            division,
            startTime,
            endTime,
            room,
            isExtra: false,
            isRescheduled,
            isCancelled,
            notes: ov?.notes || '',
            lectureStatus: computeLectureLifecycleStatus({
                dateStr,
                startTime,
                endTime,
                isCancelled,
                sessionStatus: sessState.attendanceStatus,
                now,
                timeZone,
            }),
            attendanceWindow,
            attendanceStatus: sessState.attendanceStatus,
            sessionId: sessState.sessionId,
            attendeeCount: sessState.attendeeCount,
        });
    }

    for (const extra of extraOverrides) {
        const startTime = extra.start_time || '09:00';
        const endTime = extra.end_time || '10:00';
        const attendanceWindow = evaluateLectureAttendanceWindow({
            dateStr,
            startTime,
            endTime,
            isCancelled: false,
            now,
            timeZone,
        });
        const linkedSession = sessionByOverrideId.get(extra.id);
        const sessState = resolveSessionState(linkedSession, attendanceWindow);

        resolved.push({
            occurrenceKey: `${dateStr}::extra::${extra.id}`,
            date: dateStr,
            dayOfWeek,
            timetableEntryId: null,
            timetableOverrideId: extra.id,
            subjectId: extra.subject_id || null,
            subject: extra.subject || 'Extra Lecture',
            subjectCode: extra.subject_code || '',
            className: extra.class_name || '',
            division: extra.division || '',
            startTime,
            endTime,
            room: extra.room || '',
            isExtra: true,
            isRescheduled: false,
            isCancelled: false,
            notes: extra.notes || '',
            lectureStatus: computeLectureLifecycleStatus({
                dateStr,
                startTime,
                endTime,
                isCancelled: false,
                sessionStatus: sessState.attendanceStatus,
                now,
                timeZone,
            }),
            attendanceWindow,
            attendanceStatus: sessState.attendanceStatus,
            sessionId: sessState.sessionId,
            attendeeCount: sessState.attendeeCount,
        });
    }

    resolved.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    return resolved;
}
