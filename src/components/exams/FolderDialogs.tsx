import { useEffect, useId, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Select } from '../ui/Field';
import { createFolder, deleteFolder, renameFolder } from '../../lib/examRepo';
import type { ExamFolder } from '../../lib/examTypes';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function FolderNameField({
  label,
  value,
  onChange,
  error,
  placeholder,
  onEnter,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string;
  placeholder: string;
  onEnter: () => void;
}) {
  const id = useId();
  return (
    <Field label={label} error={error} htmlFor={id}>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        maxLength={36}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onEnter();
          }
        }}
      />
    </Field>
  );
}

export function AddFolderModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (folder: ExamFolder) => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setError('');
      setBusy(false);
    }
  }, [open]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const folder = await createFolder(name);
      onCreated?.(folder);
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Could not create the folder.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add exam folder"
      description="Use a custom folder for tests such as Model Tests, Admission Tests or Class Tests."
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Saving…' : 'Add folder'}
          </Button>
        </>
      }
    >
      <FolderNameField
        label="Folder name"
        value={name}
        onChange={setName}
        error={error}
        placeholder="e.g. Model Tests"
        onEnter={() => void submit()}
      />
    </Modal>
  );
}

export function RenameFolderModal({
  open,
  onClose,
  folder,
}: {
  open: boolean;
  onClose: () => void;
  folder: ExamFolder | null;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && folder) {
      setName(folder.name);
      setError('');
      setBusy(false);
    }
  }, [open, folder]);

  const submit = async () => {
    if (busy || !folder) return;
    setBusy(true);
    setError('');
    try {
      await renameFolder(folder.id, name);
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Could not rename the folder.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rename folder"
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || !folder}>
            {busy ? 'Saving…' : 'Save name'}
          </Button>
        </>
      }
    >
      <FolderNameField
        label="Folder name"
        value={name}
        onChange={setName}
        error={error}
        placeholder="Folder name"
        onEnter={() => void submit()}
      />
    </Modal>
  );
}

export function DeleteFolderModal({
  open,
  onClose,
  folder,
  folders,
  examCount,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  folder: ExamFolder | null;
  folders: ExamFolder[];
  examCount: number;
  onDeleted?: () => void;
}) {
  const targets = folders.filter((row) => row.id !== folder?.id);
  const [mode, setMode] = useState<'move' | 'deleteExams'>('move');
  const [targetId, setTargetId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !folder) return;
    const others = folders.filter((row) => row.id !== folder.id);
    setTargetsReset(others);
    setError('');
    setBusy(false);
  }, [open, folder, folders]);

  function setTargetsReset(others: ExamFolder[]) {
    setTargetId(others[0]?.id ?? '');
    setMode(examCount === 0 ? 'move' : others.length > 0 ? 'move' : 'deleteExams');
  }

  const submit = async () => {
    if (busy || !folder) return;
    if (mode === 'move' && examCount > 0 && !targetId) {
      setError('Choose a folder to move the exams to.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await deleteFolder(
        folder.id,
        mode === 'move'
          ? { action: 'move', targetFolderId: targetId }
          : { action: 'deleteExams' },
      );
      onDeleted?.();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Could not delete the folder.'));
    } finally {
      setBusy(false);
    }
  };

  const examWord = `${examCount} exam${examCount === 1 ? '' : 's'}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Delete "${folder?.name ?? 'folder'}"?`}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={mode === 'deleteExams' && examCount > 0 ? 'danger' : 'primary'} onClick={() => void submit()} disabled={busy}>
            {busy
              ? 'Working…'
              : examCount === 0
                ? 'Delete folder'
                : mode === 'move'
                  ? `Move ${examWord} & delete folder`
                  : `Delete folder & ${examWord}`}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {examCount === 0 ? (
          <p className="text-sm leading-relaxed text-ink-soft">
            This folder is empty. Deleting it cannot be undone.
          </p>
        ) : (
          <>
            <div className="flex gap-2.5 rounded-xl border border-warn/30 bg-warn-soft px-3 py-2.5 text-[12.5px] leading-relaxed text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                This folder holds <strong>{examWord}</strong>. Choose what happens to{' '}
                {examCount === 1 ? 'it' : 'them'} before the folder is deleted.
              </span>
            </div>

            <label
              className={clsx(
                'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm',
                mode === 'move' ? 'border-brand/40 bg-brand-soft/50' : 'border-line bg-surface',
              )}
            >
              <input
                type="radio"
                name="folder-delete-mode"
                checked={mode === 'move'}
                disabled={targets.length === 0}
                onChange={() => setMode('move')}
                className="mt-0.5 size-4 accent-[#10bfa0]"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">
                  Move {examCount === 1 ? 'the exam' : 'the exams'} to another folder
                </span>
                {targets.length === 0 ? (
                  <span className="mt-0.5 block text-[12px] text-muted">
                    There is no other folder to move them to. Create one first, or delete the exams.
                  </span>
                ) : (
                  <span className="mt-2 block">
                    <Select
                      aria-label="Move exams to folder"
                      value={targetId}
                      disabled={mode !== 'move'}
                      onChange={(event) => setTargetId(event.target.value)}
                    >
                      {targets.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                    </Select>
                  </span>
                )}
              </span>
            </label>

            <label
              className={clsx(
                'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm',
                mode === 'deleteExams' ? 'border-danger/40 bg-danger-soft/50' : 'border-line bg-surface',
              )}
            >
              <input
                type="radio"
                name="folder-delete-mode"
                checked={mode === 'deleteExams'}
                onChange={() => setMode('deleteExams')}
                className="mt-0.5 size-4 accent-[#e85843]"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-danger">
                  Delete the folder and {examCount === 1 ? 'its exam' : `all ${examCount} exams`}
                </span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                  Exam details, marks and results will be permanently removed from this browser.
                </span>
              </span>
            </label>
          </>
        )}
        {error ? (
          <p role="alert" className="text-[12.5px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
