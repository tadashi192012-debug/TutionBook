import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, BarChart3, ClipboardList, Pencil } from 'lucide-react';
import clsx from 'clsx';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useApp } from '../state/AppContext';
import {
  clearExamDraft,
  getExam,
  listExamMarks,
  listFolders,
  loadExamDraft,
  saveAllMarks,
  saveExamDraft,
  type MarkCellInput,
} from '../lib/examRepo';
import { examMarkId, type ExamMark } from '../lib/examTypes';

interface CellValue {
  raw: string;
  absent: boolean;
}

const EMPTY_CELL: CellValue = { raw: '', absent: false };

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function cleanDecimal(value: string): string {
  // Keep digits, decimal point and plus so quick-add expressions like 90+6 work.
  const cleaned = value.replace(/,/g, '.').replace(/[^\d.+]/g, '');
  return cleaned.slice(0, 12);
}

function evalMarks(raw: string): number {
  const parts = raw.split('+');
  let total = 0;
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed === '') return NaN;
    const number = Number(trimmed);
    if (!Number.isFinite(number)) return NaN;
    total += number;
  }
  return Math.round(total * 100) / 100;
}

function statusInfo(cell: CellValue): { label: string; tone: 'entered' | 'absent' | 'blank' } {
  if (cell.absent) return { label: 'Absent', tone: 'absent' };
  if (cell.raw.trim() !== '') return { label: 'Entered', tone: 'entered' };
  return { label: 'Not entered', tone: 'blank' };
}

function savedCellMap(examId: string, marks: ExamMark[]): Record<string, CellValue> {
  const map: Record<string, CellValue> = {};
  for (const mark of marks) {
    if (mark.examId !== examId) continue;
    map[examMarkId(examId, mark.studentId, mark.subjectId)] = {
      raw:
        mark.status === 'entered' && typeof mark.marks === 'number' ? String(mark.marks) : '',
      absent: mark.status === 'absent',
    };
  }
  return map;
}

export default function ExamMarks() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useApp();

  const [values, setValues] = useState<Record<string, CellValue>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [activeSubjectId, setActiveSubjectId] = useState('');
  const [error, setError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [showSubjectArrow, setShowSubjectArrow] = useState(false);
  const subjectScrollRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);

  const live = useLiveQuery(async () => {
    if (!examId) return { exam: null, marks: [] as ExamMark[], folderName: '' };
    const [exam, marks, folders] = await Promise.all([
      getExam(examId),
      listExamMarks(examId),
      listFolders(),
    ]);
    return {
      exam,
      marks,
      folderName: exam ? (folders.find((folder) => folder.id === exam.folderId)?.name ?? '') : '',
    };
  }, [examId]);

  useEffect(() => {
    initialized.current = false;
    setValues({});
    setDirty(new Set());
    setActiveSubjectId('');
    setError('');
    setStudentSearch('');
  }, [examId]);

  useEffect(() => {
    if (!live || !live.exam || initialized.current) return;
    initialized.current = true;
    const exam = live.exam;
    const next = savedCellMap(exam.id, live.marks);
    const draft = loadExamDraft(exam.id);
    const restoredKeys = new Set<string>();
    if (draft) {
      const studentIds = new Set(exam.students.map((student) => student.studentId));
      const subjectIds = new Set(exam.subjects.map((subject) => subject.subjectId));
      for (const [key, cell] of Object.entries(draft.cells)) {
        const parts = key.split('__');
        if (parts.length !== 3 || parts[0] !== exam.id) continue;
        if (!studentIds.has(parts[1]) || !subjectIds.has(parts[2])) continue;
        next[key] = { raw: cell.raw, absent: cell.absent };
        restoredKeys.add(key);
      }
    }
    setValues(next);
    setDirty(restoredKeys);
    setActiveSubjectId(exam.subjects[0]?.subjectId ?? '');
  }, [live]);

  useEffect(() => {
    if (!live?.exam || !initialized.current) return;
    if (dirty.size === 0) {
      clearExamDraft(live.exam.id);
      return;
    }
    const id = live.exam.id;
    const timer = window.setTimeout(() => {
      const cells: Record<string, { raw: string; absent: boolean }> = {};
      for (const key of dirty) {
        const cell = values[key];
        if (cell) cells[key] = cell;
      }
      saveExamDraft(id, { savedAt: Date.now(), cells });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [values, dirty, live?.exam]);

  const subjectHasInvalid = (subjectId: string): boolean => {
    if (!exam) return true;
    const subject = exam.subjects.find((row) => row.subjectId === subjectId);
    if (!subject) return true;
    for (const student of exam.students) {
      const cell = cellFor(student.studentId, subjectId);
      const raw = cell.raw.trim();
      if (cell.absent || raw === '') continue;
      if (raw.endsWith('+')) return true;
      const marks = evalMarks(raw);
      if (!Number.isFinite(marks) || marks < 0 || marks > subject.maxMarks) return true;
    }
    return false;
  };

  // Auto-save marks as they change (no manual save button).
  useEffect(() => {
    if (!live?.exam || !initialized.current || dirty.size === 0) return;
    const currentExam = live.exam;
    const timer = window.setTimeout(async () => {
      const dirtySubjects = currentExam.subjects.filter((subject) =>
        currentExam.students.some((student) =>
          dirty.has(examMarkId(currentExam.id, student.studentId, subject.subjectId)),
        ),
      );
      if (dirtySubjects.length === 0) return;
      if (dirtySubjects.some((subject) => subjectHasInvalid(subject.subjectId))) return;
      const payload: Record<string, MarkCellInput[]> = {};
      for (const subject of dirtySubjects) {
        const cells = collectSubject(subject.subjectId);
        if (!cells) return;
        payload[subject.subjectId] = cells;
      }
      if (Object.keys(payload).length === 0) return;
      try {
        await saveAllMarks(currentExam.id, payload);
        setDirty((prev) => {
          const next = new Set(prev);
          for (const subject of dirtySubjects) {
            for (const student of currentExam.students) {
              next.delete(examMarkId(currentExam.id, student.studentId, subject.subjectId));
            }
          }
          return next;
        });
        clearExamDraft(currentExam.id);
      } catch (err) {
        const message = messageOf(err, 'Could not save the marks.');
        setError(message);
        toast(message, 'error');
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [values, dirty, live?.exam]);

  const subjectProgress = useMemo(() => {
    const map = new Map<string, number>();
    if (!live?.exam) return map;
    for (const subject of live.exam.subjects) {
      const count = live.marks.filter(
        (mark) => mark.examId === live.exam!.id && mark.subjectId === subject.subjectId,
      ).length;
      map.set(subject.subjectId, count);
    }
    return map;
  }, [live?.exam, live?.marks]);

  const dirtyBySubject = useMemo(() => {
    const map = new Map<string, number>();
    if (!live?.exam) return map;
    for (const subject of live.exam.subjects) {
      let count = 0;
      for (const student of live.exam.students) {
        if (dirty.has(examMarkId(live.exam.id, student.studentId, subject.subjectId))) count += 1;
      }
      if (count) map.set(subject.subjectId, count);
    }
    return map;
  }, [live?.exam, dirty]);

  useEffect(() => {
    const el = subjectScrollRef.current;
    if (!el) return;
    const update = () => setShowSubjectArrow(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    update();
    el.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [live?.exam?.subjects.length]);

  if (!live) {
    return (
      <div>
        <div className="mb-4 h-8 w-44 animate-pulse rounded-full bg-neutral-100" />
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="mt-3 h-64 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  const exam = live.exam;
  if (!exam) {
    return (
      <div>
        <Link
          to="/exams"
          className="tap mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          All exam folders
        </Link>
        <EmptyState
          icon={ClipboardList}
          title="Exam not found"
          description="This exam no longer exists. It may have been deleted."
          action={
            <Button variant="primary" onClick={() => navigate('/exams')}>
              Back to exam folders
            </Button>
          }
        />
      </div>
    );
  }

  const activeSubject = exam.subjects.find((subject) => subject.subjectId === activeSubjectId) ?? null;
  const backTo = `/exams/folder/${exam.folderId}`;

  const query = studentSearch.trim().toLowerCase();
  const visibleStudents = query
    ? exam.students.filter((student) =>
        [student.name, student.code].join(' ').toLowerCase().includes(query),
      )
    : exam.students;

  const cellFor = (studentId: string, subjectId: string): CellValue =>
    values[examMarkId(exam.id, studentId, subjectId)] ?? EMPTY_CELL;

  const setCell = (studentId: string, subjectId: string, next: CellValue) => {
    const key = examMarkId(exam.id, studentId, subjectId);
    setValues((prev) => ({ ...prev, [key]: next }));
    setDirty((prev) => {
      const updated = new Set(prev);
      updated.add(key);
      return updated;
    });
    setError('');
  };

  const handleRawChange = (studentId: string, subjectId: string, input: string) => {
    setCell(studentId, subjectId, { raw: cleanDecimal(input).slice(0, 7), absent: false });
  };

  const handleBlur = (studentId: string, subjectId: string) => {
    const cell = cellFor(studentId, subjectId);
    if (cell.absent) return;
    const raw = cell.raw.trim();
    if (!raw || !raw.includes('+') || raw.endsWith('+')) return;
    const sum = evalMarks(raw);
    if (Number.isFinite(sum)) {
      setCell(studentId, subjectId, { raw: String(sum), absent: false });
    }
  };

  const toggleAbsent = (studentId: string, subjectId: string) => {
    const current = cellFor(studentId, subjectId);
    setCell(studentId, subjectId, { raw: current.raw, absent: !current.absent });
  };

  const collectSubject = (subjectId: string): MarkCellInput[] | null => {
    const subject = exam.subjects.find((row) => row.subjectId === subjectId);
    if (!subject) return null;
    const cells: MarkCellInput[] = [];
    for (const student of exam.students) {
      const cell = cellFor(student.studentId, subjectId);
      if (cell.absent) {
        cells.push({ studentId: student.studentId, status: 'absent' });
        continue;
      }
      const raw = cell.raw.trim();
      if (raw === '') {
        // A blank box stays blank — it is never saved as zero.
        cells.push({ studentId: student.studentId, status: 'blank' });
        continue;
      }
      if (raw.endsWith('+')) return null; // still typing an expression
      const marks = evalMarks(raw);
      if (!Number.isFinite(marks) || marks < 0 || marks > subject.maxMarks) {
        const message = `Enter marks from 0 to ${subject.maxMarks} for ${student.name} in ${subject.name}.`;
        setError(message);
        toast(message, 'error');
        return null;
      }
      cells.push({
        studentId: student.studentId,
        status: 'entered',
        marks,
      });
    }
    return cells;
  };

  const focusCell = (attr: string, subjectId: string, rowIndex: number, dir: number) => {
    for (let i = rowIndex + dir; i >= 0 && i < exam.students.length; i += dir) {
      const studentId = exam.students[i].studentId;
      const element = document.querySelector<HTMLInputElement>(
        `input[${attr}="${subjectId}:${studentId}"]`,
      );
      if (element && !element.disabled) {
        element.focus();
        element.select();
        return;
      }
    }
  };

  const onCellKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    attr: string,
    subjectId: string,
    rowIndex: number,
  ) => {
    if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const dir = event.key === 'ArrowUp' || (event.key === 'Enter' && event.shiftKey) ? -1 : 1;
      focusCell(attr, subjectId, rowIndex, dir);
    } else if (event.key === 'Escape') {
      event.currentTarget.blur();
    }
  };

  const inputTone = (cell: CellValue) =>
    cell.absent
      ? 'border-warn/35 bg-warn-soft text-warn placeholder:text-warn/70'
      : cell.raw.trim() !== ''
        ? 'border-success/35 bg-success-soft/60 text-ink'
        : 'border-line bg-white text-ink';

  const statusTone = (tone: 'entered' | 'absent' | 'blank') =>
    tone === 'entered' ? 'text-success' : tone === 'absent' ? 'text-warn' : 'text-muted';

  return (
    <div>
      <Link
        to={backTo}
        className="tap mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to folder
      </Link>

      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="min-w-0 truncate font-display text-[20px] font-semibold leading-tight tracking-[-0.01em] text-ink">
          {exam.name}
          <span className="ml-2 text-[12px] font-medium text-ink-soft">
            {exam.className || '—'} · {exam.batchName || '—'}
          </span>
        </h1>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            to={`/exams/${exam.id}/results`}
            aria-label="View results"
            className="tap grid size-9 place-items-center rounded-lg text-brand hover:bg-brand-soft"
          >
            <BarChart3 className="size-4" aria-hidden />
          </Link>
          <Link
            to={`/exams/${exam.id}/edit`}
            aria-label="Edit exam"
            className="tap grid size-9 place-items-center rounded-lg text-muted hover:bg-brand-soft hover:text-brand"
          >
            <Pencil className="size-4" aria-hidden />
          </Link>
        </div>
      </div>


      <div className="relative mb-2.5">
        <input
          type="search"
          aria-label="Search students"
          placeholder="Search students…"
          value={studentSearch}
          onChange={(event) => setStudentSearch(event.target.value)}
          className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-[13px] focus:outline-none focus:ring-2 focus:ring-brand/40"
        />
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-2.5 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium leading-relaxed text-danger"
        >
          {error}
        </div>
      ) : null}


      {/* Desktop table */}
      <div className="edge mt-2.5 hidden overflow-x-auto rounded-2xl border bg-surface/50 md:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-line bg-[#f4fbf7]">
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-[160px] bg-[#f4fbf7] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted"
              >
                Student
              </th>
              {exam.subjects.map((subject) => {
                const unsaved = dirtyBySubject.get(subject.subjectId) ?? 0;
                return (
                  <th
                    key={subject.subjectId}
                    scope="col"
                    className="min-w-[116px] border-l border-line px-2 py-2 text-center align-top"
                  >
                    <div className="text-[12px] font-semibold text-ink">{subject.name}</div>
                    <div className="mt-0.5 text-[10px] font-normal text-muted">
                      Max {subject.maxMarks}
                      {subject.passMarks !== null ? ` · Pass ${subject.passMarks}` : ''}
                    </div>
                    {unsaved > 0 ? (
                      <div className="mt-0.5 text-[9.5px] font-semibold text-warn">Unsaved</div>
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleStudents.map((student, rowIndex) => (
              <tr key={student.studentId} className="border-b border-line last:border-b-0">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-[#fbfefd] px-3 py-2 text-left font-normal"
                >
                  <div className="text-[12.5px] font-semibold text-ink">{student.name}</div>
                  <div className="text-[10px] text-muted">{student.code || '—'}</div>
                </th>
                {exam.subjects.map((subject) => {
                  const cell = cellFor(student.studentId, subject.subjectId);
                  const info = statusInfo(cell);
                  const key = examMarkId(exam.id, student.studentId, subject.subjectId);
                  return (
                    <td
                      key={subject.subjectId}
                      className="border-l border-line px-2 py-2 align-top"
                    >
                      <div className="flex flex-col items-center gap-1">
                        <input
                          data-cell={`${subject.subjectId}:${student.studentId}`}
                          value={cell.absent ? '' : cell.raw}
                          disabled={cell.absent}
                          inputMode="decimal"
                          placeholder={cell.absent ? 'Absent' : '—'}
                          aria-label={`${student.name} marks for ${subject.name}`}
                          aria-invalid={info.tone === 'entered' && Number(cell.raw) > subject.maxMarks}
                          onChange={(event) =>
                            handleRawChange(student.studentId, subject.subjectId, event.target.value)
                          }
                          onKeyDown={(event) =>
                            onCellKeyDown(event, 'data-cell', subject.subjectId, rowIndex)
                          }
                          onBlur={() => handleBlur(student.studentId, subject.subjectId)}
                          className={clsx(
                            'num h-9 w-[72px] rounded-lg border px-2 text-center text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:opacity-100',
                            inputTone(cell),
                            dirty.has(key) && 'ring-1 ring-warn/40',
                          )}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const current = cellFor(student.studentId, subject.subjectId);
                            if (current.absent) return;
                            const cur = current.raw.trim();
                            setCell(student.studentId, subject.subjectId, {
                              raw: cur === '' || cur.endsWith('+') ? cur : `${cur}+`,
                              absent: false,
                            });
                            window.setTimeout(() => {
                              const input = document.querySelector<HTMLInputElement>(
                                `input[data-cell="${subject.subjectId}:${student.studentId}"]`,
                              );
                              input?.focus();
                            }, 0);
                          }}
                          title="Add to previous mark"
                          className="tap grid size-8 place-items-center rounded-full border border-line bg-surface text-[12px] font-bold text-brand hover:border-brand/40"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAbsent(student.studentId, subject.subjectId)}
                          aria-pressed={cell.absent}
                          title={cell.absent ? 'Remove absent mark' : 'Mark this student absent'}
                          className={clsx(
                            'tap rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold leading-tight',
                            cell.absent
                              ? 'border-warn/40 bg-warn-soft text-warn'
                              : 'border-line bg-surface text-muted hover:border-warn/40 hover:text-warn',
                          )}
                        >
                          Absent
                        </button>
                        <span className={clsx('text-[9px] font-medium leading-none', statusTone(info.tone))}>
                          {info.label}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile subject tabs */}
      <div className="mt-2.5 md:hidden">
        <div className="relative">
          <div
            ref={subjectScrollRef}
            role="tablist"
            aria-label="Subjects"
            className="edge flex gap-1.5 overflow-x-auto rounded-full border bg-surface/70 p-1"
          >
          {exam.subjects.map((subject) => {
            const active = subject.subjectId === activeSubjectId;
            const savedCount = subjectProgress.get(subject.subjectId) ?? 0;
            const unsaved = dirtyBySubject.get(subject.subjectId) ?? 0;
            return (
              <button
                key={subject.subjectId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveSubjectId(subject.subjectId)}
                className={clsx(
                  'tap flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold',
                  active ? 'bg-brand text-[#04231b]' : 'text-ink-soft hover:bg-neutral-100',
                )}
              >
                {subject.name}
                <span className={clsx('num text-[10px] font-bold', active ? 'opacity-80' : 'text-muted')}>
                  {savedCount}/{exam.students.length}
                </span>
                {unsaved > 0 ? (
                  <span
                    className={clsx('size-1.5 rounded-full', active ? 'bg-[#04231b]' : 'bg-warn')}
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })}
        </div>
        {showSubjectArrow ? (
          <button
            type="button"
            onClick={() => {
              const el = subjectScrollRef.current;
              if (el) el.scrollBy({ left: 120, behavior: 'smooth' });
            }}
            aria-label="Scroll subjects"
            className="tap absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-brand shadow-sm transition-opacity"
          >
            →
          </button>
        ) : null}
        </div>

        {activeSubject ? (
          <>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 px-0.5 text-[11px] text-muted">
              <span>
                {activeSubject.name} · Max {activeSubject.maxMarks}
                {activeSubject.passMarks !== null ? ` · Pass ${activeSubject.passMarks}` : ''}
              </span>
              <span>
                {subjectProgress.get(activeSubject.subjectId) ?? 0} of {exam.students.length} saved
              </span>
            </div>

            <ul className="mt-2 space-y-2">
              {visibleStudents.map((student, rowIndex) => {
                const cell = cellFor(student.studentId, activeSubject.subjectId);
                const info = statusInfo(cell);
                const key = examMarkId(exam.id, student.studentId, activeSubject.subjectId);
                return (
                  <li
                    key={student.studentId}
                    className={clsx(
                      'edge rounded-2xl border bg-surface/75 p-2.5',
                      dirty.has(key) && 'border-warn/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold leading-snug text-ink">
                          {student.name}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-muted">
                          {student.code || '—'}
                          <span className="text-muted"> · </span>
                          <span className={clsx('font-semibold', statusTone(info.tone))}>
                            {info.label}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <input
                          data-mobile-cell={`${activeSubject.subjectId}:${student.studentId}`}
                          value={cell.absent ? '' : cell.raw}
                          disabled={cell.absent}
                          inputMode="decimal"
                          placeholder={cell.absent ? 'Absent' : '—'}
                          aria-label={`${student.name} marks for ${activeSubject.name}`}
                          onChange={(event) =>
                            handleRawChange(
                              student.studentId,
                              activeSubject.subjectId,
                              event.target.value,
                            )
                          }
                          onKeyDown={(event) =>
                            onCellKeyDown(
                              event,
                              'data-mobile-cell',
                              activeSubject.subjectId,
                              rowIndex,
                            )
                          }
                          onBlur={() => handleBlur(student.studentId, activeSubject.subjectId)}
                          className={clsx(
                            'num h-10 w-[86px] rounded-xl border px-2 text-center text-[15px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:opacity-100',
                            inputTone(cell),
                          )}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const current = cellFor(student.studentId, activeSubject.subjectId);
                            if (current.absent) return;
                            const cur = current.raw.trim();
                            setCell(student.studentId, activeSubject.subjectId, {
                              raw: cur === '' || cur.endsWith('+') ? cur : `${cur}+`,
                              absent: false,
                            });
                            window.setTimeout(() => {
                              const input = document.querySelector<HTMLInputElement>(
                                `input[data-mobile-cell="${activeSubject.subjectId}:${student.studentId}"]`,
                              );
                              input?.focus();
                            }, 0);
                          }}
                          title="Add to previous mark"
                          className="tap grid size-10 place-items-center rounded-full border border-line bg-surface text-[14px] font-bold text-brand hover:border-brand/40"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAbsent(student.studentId, activeSubject.subjectId)}
                          aria-pressed={cell.absent}
                          className={clsx(
                            'tap h-10 rounded-xl border px-2.5 text-[11.5px] font-semibold',
                            cell.absent
                              ? 'border-warn/40 bg-warn-soft text-warn'
                              : 'border-line bg-surface text-ink-soft hover:border-warn/40 hover:text-warn',
                          )}
                        >
                          Absent
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

          </>
        ) : (
          <p className="mt-3 text-center text-[12.5px] text-muted">This exam has no subjects.</p>
        )}
      </div>
    </div>
  );
}
