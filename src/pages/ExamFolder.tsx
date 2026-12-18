import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ClipboardList,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Field';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import {
  DeleteFolderModal,
  RenameFolderModal,
} from '../components/exams/FolderDialogs';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import {
  deleteExam,
  ensureExamDefaults,
  listExams,
  listFolders,
  moveExam,
} from '../lib/examRepo';
import { formatDate } from '../lib/date';
import type { ExamFolder as FolderRecord, ExamMark, ExamRecord } from '../lib/examTypes';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function MoveExamModal({
  exam,
  folders,
  onClose,
}: {
  exam: ExamRecord | null;
  folders: FolderRecord[];
  onClose: () => void;
}) {
  const targets = useMemo(
    () => folders.filter((folder) => folder.id !== exam?.folderId),
    [folders, exam?.folderId],
  );
  const [targetId, setTargetId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (exam) {
      setTargetId(targets[0]?.id ?? '');
      setError('');
      setBusy(false);
    }
  }, [exam, targets]);

  const submit = async () => {
    if (!exam || busy) return;
    if (!targetId) {
      setError('There is no other folder to move this exam to.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await moveExam(exam.id, targetId);
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Could not move the exam.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(exam)}
      onClose={onClose}
      title="Move exam"
      description={exam ? `Choose a new folder for "${exam.name}".` : undefined}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || !targetId}>
            {busy ? 'Moving…' : 'Move exam'}
          </Button>
        </>
      }
    >
      <div className="space-y-2.5">
        <label className="block text-[11.5px] font-bold uppercase tracking-[0.12em] text-brand" htmlFor="move-exam-folder">
          Folder
        </label>
        <Select
          id="move-exam-folder"
          value={targetId}
          disabled={!targets.length || busy}
          onChange={(event) => setTargetId(event.target.value)}
        >
          {targets.length === 0 ? <option value="">No other folder</option> : null}
          {targets.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </Select>
        {error ? (
          <p role="alert" className="text-[12.5px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export default function ExamFolder() {
  const { folderId = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useApp();
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState('');
  const [moveTarget, setMoveTarget] = useState<ExamRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamRecord | null>(null);
  const [renameFolderOpen, setRenameFolderOpen] = useState(false);
  const [deleteFolderOpen, setDeleteFolderOpen] = useState(false);

  useEffect(() => {
    ensureExamDefaults().catch(() => {});
  }, []);

  useEffect(() => {
    setSearch('');
    setFeedback('');
  }, [folderId]);

  const data = useLiveQuery(async () => {
    const [folders, exams] = await Promise.all([listFolders(), listExams(folderId)]);
    const ids = exams.map((exam) => exam.id);
    const marks: ExamMark[] = ids.length
      ? await db.examMarks.where('examId').anyOf(ids).toArray()
      : [];
    return { folders, exams, marks };
  }, [folderId]);

  const folder = data?.folders.find((row) => row.id === folderId) ?? null;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const exams = data?.exams ?? [];
    if (!query) return exams;
    return exams.filter((exam) =>
      [exam.name, exam.className, exam.batchName, exam.semester, exam.date]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [data?.exams, search]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    try {
      await deleteExam(deleteTarget.id);
      setFeedback(`"${name}" deleted.`);
    } catch (error) {
      toast(messageOf(error, 'Could not delete the exam.'), 'error');
    }
  };

  if (!data) {
    return (
      <div>
        <div className="mb-4 h-8 w-40 animate-pulse rounded-full bg-neutral-100" />
        <div className="h-16 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="mt-3 h-36 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  if (!folder) {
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
          title="Folder not found"
          description="This exam folder no longer exists. Go back to see all folders."
          action={
            <Button variant="primary" onClick={() => navigate('/exams')}>
              Back to exam folders
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <Link
          to="/exams"
          className="tap inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          All exam folders
        </Link>
        {!folder.isDefault ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRenameFolderOpen(true)}
              aria-label={`Rename ${folder.name}`}
              title="Rename folder"
              className="tap grid size-8 place-items-center rounded-lg text-muted hover:bg-brand-soft hover:text-brand"
            >
              <Pencil className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setDeleteFolderOpen(true)}
              aria-label={`Delete ${folder.name}`}
              title="Delete folder"
              className="tap grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      <PageHeader
        title={folder.name}
        description={`${data.exams.length} exam${data.exams.length === 1 ? '' : 's'} in this folder. Newest exam dates come first.`}
        actions={
          <Button variant="primary" onClick={() => navigate(`/exams/new?folder=${folder.id}`)}>
            <Plus className="size-4" aria-hidden />
            Create new exam
          </Button>
        }
      />

      <div className="relative mb-3">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          type="search"
          aria-label="Search exams"
          placeholder="Search exam name, class, batch…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-11 pl-9 pr-9"
        />
        {search ? (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Clear exam search"
            className="tap absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-neutral-100 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {feedback ? (
        <p
          role="status"
          className="mb-3 rounded-xl border border-success/30 bg-success-soft px-3 py-2 text-[12.5px] font-medium text-success"
        >
          {feedback}
        </p>
      ) : null}

      {data.exams.length === 0 ? (
        <div className="glass-tint rounded-2xl border border-line card-shadow">
          <EmptyState
            icon={ClipboardList}
            title="No exams in this folder yet"
            description="Create an exam, choose a class and batch, pick subjects, then enter marks."
            action={
              <Button variant="primary" onClick={() => navigate(`/exams/new?folder=${folder.id}`)}>
                <Plus className="size-4" aria-hidden />
                Create new exam
              </Button>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center">
          <p className="text-[13px] font-medium text-ink">No exams match your search</p>
          <button
            type="button"
            onClick={() => setSearch('')}
            className="tap mt-2 text-[12.5px] font-semibold text-brand hover:underline"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((exam) => {
            return (
              <li
                key={exam.id}
                className="edge glass-tint cursor-pointer rounded-2xl border p-2.5"
                onClick={() => navigate(`/exams/${exam.id}/marks`)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words text-[14.5px] font-semibold leading-snug text-ink">
                      {exam.name}
                    </h3>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-brand">
                      {exam.className || '—'}
                      <span className="text-muted"> · </span>
                      {exam.batchName || '—'}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                      <CalendarDays className="size-3 shrink-0" aria-hidden />
                      <span>{formatDate(exam.date)}</span>
                      {exam.semester ? (
                        <>
                          <span aria-hidden>·</span>
                          <span>{exam.semester}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Link
                    to={`/exams/${exam.id}/marks`}
                    onClick={(event) => event.stopPropagation()}
                    className="tap inline-flex h-8 items-center gap-1.5 rounded-full border border-brand/40 bg-brand px-3 text-[12px] font-semibold text-[#04231b] hover:bg-brand-dark"
                  >
                    <ClipboardList className="size-3.5" aria-hidden />
                    Enter marks
                  </Link>
                  <Link
                    to={`/exams/${exam.id}/results`}
                    onClick={(event) => event.stopPropagation()}
                    className="tap inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
                  >
                    <BarChart3 className="size-3.5" aria-hidden />
                    Results
                  </Link>
                  <div className="ml-auto flex items-center gap-0.5" onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate(`/exams/${exam.id}/edit`)}
                      aria-label={`Edit ${exam.name}`}
                      title="Edit exam details"
                      className="tap grid size-8 place-items-center rounded-lg text-muted hover:bg-brand-soft hover:text-brand"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <MoveExamModal exam={moveTarget} folders={data.folders} onClose={() => setMoveTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete exam?'}
        danger
        confirmLabel="Delete exam"
        body={
          <>
            The exam and all its saved marks and results will be removed from this browser. Student
            records, fees and attendance are not changed. This cannot be undone.
          </>
        }
      />

      <RenameFolderModal
        open={renameFolderOpen}
        folder={folder}
        onClose={() => setRenameFolderOpen(false)}
      />
      <DeleteFolderModal
        open={deleteFolderOpen}
        folder={folder}
        folders={data.folders}
        examCount={data.exams.length}
        onClose={() => setDeleteFolderOpen(false)}
        onDeleted={() => navigate('/exams')}
      />
    </div>
  );
}
