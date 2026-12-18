import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarDays,
  CalendarRange,
  Folder,
  Pencil,
  Plus,
  Sun,
  Trash2,
  Trophy,
} from 'lucide-react';
import clsx from 'clsx';
import { PageHeader } from '../components/ui/PageHeader';
import {
  AddFolderModal,
  DeleteFolderModal,
  RenameFolderModal,
} from '../components/exams/FolderDialogs';
import { useApp } from '../state/AppContext';
import { ensureExamDefaults, listExams, listFolders } from '../lib/examRepo';
import type { ExamFolder } from '../lib/examTypes';

const FOLDER_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  fx_default_daily: Sun,
  fx_default_weekly: CalendarRange,
  fx_default_monthly: CalendarDays,
  fx_default_final: Trophy,
};

function iconFor(folder: ExamFolder): ComponentType<{ className?: string }> {
  return FOLDER_ICONS[folder.id] ?? Folder;
}

export default function Exams() {
  const { toast } = useApp();
  const [addOpen, setAddOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ExamFolder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamFolder | null>(null);

  useEffect(() => {
    ensureExamDefaults().catch((error: unknown) => {
      toast(error instanceof Error ? error.message : 'Could not prepare the exam folders.', 'error');
    });
  }, [toast]);

  const data = useLiveQuery(async () => {
    const [folders, exams] = await Promise.all([listFolders(), listExams()]);
    return { folders, exams };
  }, []);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const exam of data?.exams ?? []) {
      map.set(exam.folderId, (map.get(exam.folderId) ?? 0) + 1);
    }
    return map;
  }, [data?.exams]);

  if (!data) {
    return (
      <div>
        <PageHeader title="Exam marks" description="Folders for every exam, marks entry and results." />
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-[124px] animate-pulse rounded-2xl border border-line bg-surface"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Exam marks"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {data.folders.map((folder) => {
          const Icon = iconFor(folder);
          const count = counts.get(folder.id) ?? 0;
          return (
            <div
              key={folder.id}
              className="edge glass-tint relative flex min-h-[124px] overflow-hidden rounded-2xl border"
            >
              <Link
                to={`/exams/folder/${folder.id}`}
                className={clsx(
                  'tap flex min-w-0 flex-1 flex-col justify-between gap-2.5 p-3 hover:bg-neutral-50/60',
                  !folder.isDefault && 'pr-12',
                )}
                aria-label={`Open ${folder.name} folder`}
              >
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/25 bg-brand-soft text-brand"
                  aria-hidden
                >
                  <Icon className="size-[19px]" />
                </span>
                <span className="min-w-0">
                  <span className="block break-words text-[13.5px] font-semibold leading-snug text-ink">
                    {folder.name}
                  </span>
                  <span className="num mt-1 block text-[11px] font-medium text-muted">
                    {count} exam{count === 1 ? '' : 's'}
                  </span>
                </span>
              </Link>

              {!folder.isDefault ? (
                <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setRenameTarget(folder)}
                    aria-label={`Rename ${folder.name}`}
                    title="Rename folder"
                    className="tap grid size-8 place-items-center rounded-lg text-muted hover:bg-brand-soft hover:text-brand"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(folder)}
                    aria-label={`Delete ${folder.name}`}
                    title="Delete folder"
                    className="tap grid size-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              ) : (
                <span className="pointer-events-none absolute right-2.5 top-3 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted/80">
                  Default
                </span>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="tap group flex min-h-[124px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-brand/35 bg-brand-soft/30 px-3 py-3 text-center text-brand hover:border-brand/60 hover:bg-brand-soft/60"
        >
          <span
            className="grid size-10 place-items-center rounded-xl border border-brand/30 bg-surface text-brand"
            aria-hidden
          >
            <Plus className="size-[19px]" />
          </span>
          <span className="text-[12.5px] font-semibold leading-snug">Add Exam Folder</span>
        </button>
      </div>

      <p className="mt-3 px-1 text-[11.5px] leading-relaxed text-muted">
        The four default folders are always here. You can add your own folders and rename or delete
        them. Exam folders, marks and results stay on this device in this browser.
      </p>

      <AddFolderModal open={addOpen} onClose={() => setAddOpen(false)} />
      <RenameFolderModal
        open={Boolean(renameTarget)}
        folder={renameTarget}
        onClose={() => setRenameTarget(null)}
      />
      <DeleteFolderModal
        open={Boolean(deleteTarget)}
        folder={deleteTarget}
        folders={data.folders}
        examCount={deleteTarget ? (counts.get(deleteTarget.id) ?? 0) : 0}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
