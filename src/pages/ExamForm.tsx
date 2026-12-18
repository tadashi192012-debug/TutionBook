import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ClipboardList,
  Pencil,
  Plus,
  Users,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { inputClass } from '../components/ui/Field';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import {
  addSubject,
  createExam,
  ensureExamDefaults,
  getExam,
  listExamMarks,
  listFolders,
  listSubjects,
  renameSubject,
  updateExam,
  type ExamDraftInput,
} from '../lib/examRepo';
import { isValidISODate, todayISO } from '../lib/date';
import type {
  ExamStudentSnapshot,
  ExamSubjectConfig,
  Subject,
} from '../lib/examTypes';

interface SubjectConfigDraft {
  subjectId: string;
  name: string;
  maxMarks: string;
  passMarks: string;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function cleanDecimal(value: string): string {
  const cleaned = value.replace(/,/g, '.').replace(/[^\d.]/g, '');
  const [first, ...rest] = cleaned.split('.');
  return rest.length ? `${first}.${rest.join('')}` : first;
}

function FieldLabel({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-brand">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint ? <span className="mt-1 block text-[11px] leading-snug text-muted">{hint}</span> : null}
    </label>
  );
}

export default function ExamForm() {
  const { examId } = useParams();
  const isEdit = Boolean(examId);
  const [searchParams] = useSearchParams();
  const folderParam = searchParams.get('folder') ?? '';
  const navigate = useNavigate();
  const { toast } = useApp();

  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISO());
  const [folderId, setFolderId] = useState('');
  const [classId, setClassId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [semester, setSemester] = useState('');
  const [roster, setRoster] = useState<ExamStudentSnapshot[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [configs, setConfigs] = useState<SubjectConfigDraft[]>([]);
  const [newSubject, setNewSubject] = useState('');
  const [subjectError, setSubjectError] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    initialized.current = false;
    setError('');
    setSubjectError('');
    setRenamingId(null);
  }, [examId]);

  useEffect(() => {
    // Writes never run inside useLiveQuery; prepare default folders here.
    ensureExamDefaults().catch(() => {});
  }, []);

  const base = useLiveQuery(async () => {
    const [folders, classes, batches, students, subjects] = await Promise.all([
      listFolders(),
      db.classes.toArray(),
      db.batches.toArray(),
      db.students.toArray(),
      listSubjects(),
    ]);
    const exam = examId ? await getExam(examId) : null;
    const marks = examId ? await listExamMarks(examId) : [];
    return { folders, classes, batches, students, subjects, exam, marks };
  }, [examId]);

  const exam = base?.exam ?? null;

  useEffect(() => {
    if (!base || initialized.current) return;
    initialized.current = true;
    if (examId) {
      if (!base.exam) return;
      const e = base.exam;
      setName(e.name);
      setDate(e.date || todayISO());
      setFolderId(e.folderId);
      setClassId(e.classId ?? '');
      setBatchId(e.batchId ?? '');
      setSemester(e.semester);
      setRoster(e.students.map((student) => ({ ...student })));
      setSelectedIds(new Set(e.students.map((student) => student.studentId)));
      setConfigs(
        e.subjects.map((subject) => ({
          subjectId: subject.subjectId,
          name: subject.name,
          maxMarks: String(subject.maxMarks),
          passMarks: subject.passMarks === null ? '' : String(subject.passMarks),
        })),
      );
    } else {
      const initialFolder = base.folders.some((folder) => folder.id === folderParam)
        ? folderParam
        : (base.folders.find((folder) => folder.id === 'fx_default_daily')?.id ??
          base.folders[0]?.id ??
          '');
      setName('');
      setDate(todayISO());
      setFolderId(initialFolder);
      setClassId('');
      setBatchId('');
      setSemester('');
      setRoster([]);
      setSelectedIds(new Set());
      const common = ['bangla', 'english', 'science', 'maths', 'math', 'mathematics'];
      const auto = (base?.subjects ?? []).filter((subject) =>
        common.some((name) => subject.name.trim().toLowerCase().includes(name)),
      );
      setConfigs(
        auto.map((subject) => ({
          subjectId: subject.id,
          name: subject.name,
          maxMarks: '100',
          passMarks: '',
        })),
      );
    }
  }, [base, examId, folderParam]);

  // If the folder list arrived after the first render, fill the default folder.
  useEffect(() => {
    if (isEdit || !base || folderId) return;
    if (!base.folders.length) return;
    setFolderId(
      base.folders.some((folder) => folder.id === folderParam)
        ? folderParam
        : (base.folders.find((folder) => folder.id === 'fx_default_daily')?.id ??
          base.folders[0].id),
    );
  }, [base, folderId, folderParam, isEdit]);

  const classes = useMemo(
    () =>
      [...(base?.classes ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
    [base?.classes],
  );

  const classOptions = useMemo(() => {
    const list = classes.map((row) => ({ id: row.id, name: row.name }));
    if (exam?.classId && !list.some((row) => row.id === exam.classId)) {
      list.unshift({ id: exam.classId, name: exam.className || 'Previous class' });
    }
    return list;
  }, [classes, exam]);

  const batchOptions = useMemo(() => {
    const list = [...(base?.batches ?? [])]
      .filter((batch) => batch.classId === classId)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map((batch) => ({ id: batch.id, name: batch.name }));
    if (exam?.batchId && batchId === exam.batchId && !list.some((row) => row.id === exam.batchId)) {
      list.unshift({ id: exam.batchId, name: exam.batchName || 'Previous batch' });
    }
    return list;
  }, [base?.batches, classId, exam, batchId]);

  const handleClassChange = (value: string) => {
    setClassId(value);
    setBatchId('');
    setRoster([]);
    setSelectedIds(new Set());
    setError('');
  };

  const handleBatchChange = (value: string) => {
    setBatchId(value);
    setError('');
    if (!value) {
      setRoster([]);
      setSelectedIds(new Set());
      return;
    }
    // Load the active students of this batch from the current student records.
    const active = (base?.students ?? [])
      .filter((student) => student.batchId === value && student.status === 'active')
      .sort((a, b) => a.name.localeCompare(b.name))
      .map<ExamStudentSnapshot>((student) => ({
        studentId: student.id,
        name: student.name,
        code: student.code,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
      }));
    setRoster(active);
    setSelectedIds(new Set(active.map((student) => student.studentId)));
  };

  const toggleStudent = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const selectAllStudents = () => {
    setSelectedIds(new Set(roster.map((student) => student.studentId)));
  };

  const clearStudents = () => {
    setSelectedIds(new Set());
  };

  const toggleSubject = (subject: Subject) => {
    setSubjectError('');
    setConfigs((prev) => {
      if (prev.some((row) => row.subjectId === subject.id)) {
        return prev.filter((row) => row.subjectId !== subject.id);
      }
      return [
        ...prev,
        { subjectId: subject.id, name: subject.name, maxMarks: '100', passMarks: '' },
      ];
    });
  };

  const updateConfig = (subjectId: string, patch: Partial<SubjectConfigDraft>) => {
    setConfigs((prev) =>
      prev.map((row) => (row.subjectId === subjectId ? { ...row, ...patch } : row)),
    );
  };

  const handleAddSubject = async () => {
    if (subjectBusy) return;
    setSubjectError('');
    const trimmed = newSubject.trim();
    if (!trimmed) {
      setSubjectError('Enter a subject name.');
      return;
    }
    setSubjectBusy(true);
    try {
      const subject = await addSubject(trimmed);
      setConfigs((prev) => [
        ...prev,
        { subjectId: subject.id, name: subject.name, maxMarks: '100', passMarks: '' },
      ]);
      setNewSubject('');
    } catch (err) {
      setSubjectError(messageOf(err, 'Could not add the subject.'));
    } finally {
      setSubjectBusy(false);
    }
  };

  const startRename = (subject: Subject) => {
    setRenamingId(subject.id);
    setRenameValue(subject.name);
    setSubjectError('');
  };

  const saveRename = async () => {
    if (!renamingId) return;
    setSubjectError('');
    try {
      // Only the library name changes. Selected exam subjects keep their snapshot.
      await renameSubject(renamingId, renameValue);
      setRenamingId(null);
      setRenameValue('');
    } catch (err) {
      setSubjectError(messageOf(err, 'Could not rename the subject.'));
    }
  };

  const fail = (message: string) => {
    setError(message);
    toast(message, 'error');
  };

  const submit = async () => {
    if (!base || busy) return;
    setError('');
    if (!name.trim()) {
      fail('Enter an exam name.');
      return;
    }
    if (!isValidISODate(date)) {
      fail('Choose a valid exam date.');
      return;
    }
    if (!folderId || !base.folders.some((folder) => folder.id === folderId)) {
      fail('Choose an exam folder.');
      return;
    }
    const students = roster.filter((student) => selectedIds.has(student.studentId));
    if (!students.length) {
      fail('Select at least one student.');
      return;
    }
    if (!configs.length) {
      fail('Select at least one subject.');
      return;
    }
    const subjects: ExamSubjectConfig[] = [];
    for (const config of configs) {
      const maxText = config.maxMarks.trim();
      const max = Number(maxText);
      if (!maxText || !Number.isFinite(max) || max <= 0) {
        fail(`Enter maximum marks greater than 0 for ${config.name}.`);
        return;
      }
      let pass: number | null = null;
      const passText = config.passMarks.trim();
      if (passText) {
        const parsed = Number(passText);
        if (!Number.isFinite(parsed) || parsed < 0) {
          fail(`Pass marks for ${config.name} must be 0 or more.`);
          return;
        }
        if (parsed > max) {
          fail(`Pass marks for ${config.name} cannot be more than the maximum marks.`);
          return;
        }
        pass = parsed;
      }
      subjects.push({ subjectId: config.subjectId, name: config.name, maxMarks: max, passMarks: pass });
    }

    // Keep the class/batch names that were saved with the exam when unchanged.
    let className = classOptions.find((row) => row.id === classId)?.name ?? '';
    if (isEdit && exam && classId === exam.classId) className = exam.className || className;
    let batchName = batchOptions.find((row) => row.id === batchId)?.name ?? '';
    if (isEdit && exam && batchId === exam.batchId) batchName = exam.batchName || batchName;

    const payload: ExamDraftInput = {
      name: name.trim(),
      date,
      folderId,
      classId: classId || null,
      batchId: batchId || null,
      className,
      batchName,
      semester,
      students,
      subjects,
    };

    setBusy(true);
    try {
      if (isEdit && examId) {
        await updateExam(examId, payload);
        navigate(`/exams/folder/${folderId}`);
      } else {
        const created = await createExam(payload);
        navigate(`/exams/${created.id}/marks`);
      }
    } catch (err) {
      const message = messageOf(err, 'Could not save the exam.');
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!base) {
    return (
      <div>
        <div className="mb-4 h-8 w-44 animate-pulse rounded-full bg-neutral-100" />
        <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  if (isEdit && !base.exam) {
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

  const selectedCount = selectedIds.size;
  const excludedCount = Math.max(0, roster.length - selectedCount);
  const selectedSubjectIds = new Set(configs.map((row) => row.subjectId));
  const backTo = folderId ? `/exams/folder/${folderId}` : '/exams';

  return (
    <div>
      <Link
        to={backTo}
        className="tap mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to folder
      </Link>

      <PageHeader
        title={isEdit ? 'Edit exam' : 'Create new exam'}
        description={
          isEdit
            ? 'Update exam details, students or subjects. Saved marks stay with their own exam, student and subject.'
            : 'Add exam details, choose the class and batch, pick subjects, then enter marks.'
        }
      />

      {error ? (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12.5px] font-medium leading-relaxed text-danger"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {/* Exam information */}
        <section className="glass-tint rounded-2xl border border-line card-shadow p-3.5">
          <h2 className="mb-3 text-[13px] font-semibold text-ink">Exam information</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel label="Exam name">
                <input
                  className={clsx(inputClass, 'h-10')}
                  value={name}
                  maxLength={80}
                  aria-label="Exam name"
                  placeholder="e.g. Half-yearly Model Test"
                  onChange={(event) => setName(event.target.value)}
                />
              </FieldLabel>
            </div>
            <FieldLabel label="Exam date">
              <input
                type="date"
                aria-label="Exam date"
                className={clsx(inputClass, 'h-10')}
                value={date}
                max="2100-12-31"
                onChange={(event) => setDate(event.target.value)}
              />
            </FieldLabel>
            <FieldLabel label="Exam folder">
              <select
                aria-label="Exam folder"
                className={clsx(inputClass, 'h-10')}
                value={folderId}
                onChange={(event) => setFolderId(event.target.value)}
              >
                {base.folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <div className="sm:col-span-2">
              <FieldLabel label="Semester / Term (optional)">
                <input
                  className={clsx(inputClass, 'h-10')}
                  value={semester}
                  maxLength={60}
                  aria-label="Semester / Term (optional)"
                  placeholder="e.g. Semester 1, Annual 2026"
                  onChange={(event) => setSemester(event.target.value)}
                />
              </FieldLabel>
            </div>
          </div>
        </section>

        {/* Student group */}
        <section className="glass-tint rounded-2xl border border-line card-shadow p-3.5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Users className="size-4 text-brand" aria-hidden />
              Students
            </h2>
            <Badge tone={selectedCount > 0 ? 'green' : 'neutral'}>
              {selectedCount} selected
            </Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Class">
              <select
                aria-label="Class"
                className={clsx(inputClass, 'h-10')}
                value={classId}
                onChange={(event) => handleClassChange(event.target.value)}
              >
                <option value="">Choose a class</option>
                {classOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Batch">
              <select
                aria-label="Batch"
                className={clsx(inputClass, 'h-10')}
                value={batchId}
                disabled={!classId}
                onChange={(event) => handleBatchChange(event.target.value)}
              >
                <option value="">
                  {classId
                    ? batchOptions.length
                      ? 'Choose a batch'
                      : 'No batches in this class'
                    : 'Choose a class first'}
                </option>
                {batchOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </div>

          <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
            Selecting a batch loads its active students. Their names and codes are saved with the
            exam, so later changes to student records do not rewrite this exam.
          </p>

          {!batchId ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">
              Choose a class and batch to load students.
            </p>
          ) : roster.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">
              No active students are in this batch. Add students or choose another batch.
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11.5px] text-muted">
                  <span className="num font-semibold text-ink-soft">{selectedCount}</span> of{' '}
                  <span className="num font-semibold text-ink-soft">{roster.length}</span> active
                  students selected
                  {excludedCount > 0 ? ` · ${excludedCount} excluded` : ''}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllStudents}
                    className="tap rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={clearStudents}
                    className="tap rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
                  >
                    None
                  </button>
                </div>
              </div>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {roster.map((student) => {
                  const checked = selectedIds.has(student.studentId);
                  return (
                    <label
                      key={student.studentId}
                      className={clsx(
                        'flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-[12.5px]',
                        checked
                          ? 'border-brand/30 bg-brand-soft/40'
                          : 'border-line bg-surface/50 text-muted',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(student.studentId)}
                        className="size-4 shrink-0 accent-[#10bfa0]"
                      />
                      <span
                        className={clsx(
                          'min-w-0 flex-1 truncate font-medium',
                          checked ? 'text-ink' : 'text-ink-soft',
                        )}
                      >
                        {student.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-muted">{student.code}</span>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Subjects */}
        <section className="glass-tint rounded-2xl border border-line card-shadow p-3.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <BookOpen className="size-4 text-brand" aria-hidden />
              Subjects
            </h2>
            <Badge tone={configs.length > 0 ? 'green' : 'neutral'}>
              {configs.length} selected
            </Badge>
          </div>
          <p className="text-[11.5px] leading-relaxed text-muted">
            Pick subjects from the library. Each exam keeps its own maximum and pass marks.
          </p>

          {base.subjects.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-3 text-[12.5px] text-muted">
              No subjects saved yet. Add your first subject below.
            </p>
          ) : (
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {base.subjects.map((subject) => {
                const selected = selectedSubjectIds.has(subject.id);
                const renaming = renamingId === subject.id;
                return (
                  <li
                    key={subject.id}
                    className={clsx(
                      'flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[12.5px]',
                      selected ? 'border-brand/30 bg-brand-soft/40' : 'border-line bg-surface/50',
                    )}
                  >
                    {renaming ? (
                      <>
                        <input
                          className={clsx(inputClass, 'h-8 min-w-0 flex-1 px-2 text-[12.5px]')}
                          value={renameValue}
                          maxLength={40}
                          aria-label={`New name for ${subject.name}`}
                          onChange={(event) => setRenameValue(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              void saveRename();
                            }
                            if (event.key === 'Escape') setRenamingId(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void saveRename()}
                          aria-label="Save subject name"
                          title="Save name"
                          className="tap grid size-7 shrink-0 place-items-center rounded-lg text-success hover:bg-success-soft"
                        >
                          <Check className="size-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          title="Cancel"
                          className="tap grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-neutral-100"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </>
                    ) : (
                      <>
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleSubject(subject)}
                            className="size-4 shrink-0 accent-[#10bfa0]"
                          />
                          <span className="min-w-0 flex-1 truncate font-medium text-ink">
                            {subject.name}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => startRename(subject)}
                          aria-label={`Rename ${subject.name} in the library`}
                          title="Rename in library (past exams keep their old name)"
                          className="tap grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-brand-soft hover:text-brand"
                        >
                          <Pencil className="size-3.5" aria-hidden />
                        </button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[160px] flex-1">
              <FieldLabel label="Add new subject">
                <input
                  className={clsx(inputClass, 'h-10')}
                  value={newSubject}
                  maxLength={40}
                  aria-label="Add new subject"
                  placeholder="e.g. Mathematics"
                  onChange={(event) => {
                    setNewSubject(event.target.value);
                    setSubjectError('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void handleAddSubject();
                    }
                  }}
                />
              </FieldLabel>
            </div>
            <Button
              onClick={() => void handleAddSubject()}
              disabled={subjectBusy || !newSubject.trim()}
              className="h-10"
            >
              <Plus className="size-3.5" aria-hidden />
              {subjectBusy ? 'Adding…' : 'Add subject'}
            </Button>
          </div>
          {subjectError ? (
            <p role="alert" className="mt-2 text-[12px] font-medium text-danger">
              {subjectError}
            </p>
          ) : null}
          <p className="mt-1.5 text-[11px] text-muted">
            Renaming a subject here changes the library only. Past exams keep the subject name they
            were saved with.
          </p>

          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-[12px] font-semibold text-ink">Marks setup for this exam</h3>
            {configs.length === 0 ? (
              <p className="mt-2 text-[12.5px] text-muted">
                Select at least one subject above, or add a new subject.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {configs.map((config) => (
                  <li
                    key={config.subjectId}
                    className="rounded-xl border border-line bg-surface/60 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-[12.5px] font-semibold text-ink">
                        {config.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => toggleSubject({ id: config.subjectId, name: config.name, createdAt: 0, updatedAt: 0 })}
                        aria-label={`Remove ${config.name} from this exam`}
                        title="Remove from this exam"
                        className="tap grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">
                          Maximum marks
                        </span>
                        <input
                          className={clsx(inputClass, 'mt-1 h-9 px-2.5 text-[13px]')}
                          inputMode="decimal"
                          value={config.maxMarks}
                          placeholder="100"
                          aria-label={`Maximum marks for ${config.name}`}
                          onChange={(event) =>
                            updateConfig(config.subjectId, {
                              maxMarks: cleanDecimal(event.target.value),
                            })
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">
                          Pass marks (optional)
                        </span>
                        <input
                          className={clsx(inputClass, 'mt-1 h-9 px-2.5 text-[13px]')}
                          inputMode="decimal"
                          value={config.passMarks}
                          placeholder="Optional"
                          aria-label={`Pass marks for ${config.name}`}
                          onChange={(event) =>
                            updateConfig(config.subjectId, {
                              passMarks: cleanDecimal(event.target.value),
                            })
                          }
                        />
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isEdit ? (
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Removing a subject or a student from this exam also removes their saved marks for this
              exam. Other exams are not changed.
            </p>
          ) : null}
        </section>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
        <Button onClick={() => navigate(backTo)} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void submit()} disabled={busy}>
          <Check className="size-4" aria-hidden />
          {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create exam & enter marks'}
        </Button>
      </div>
    </div>
  );
}
