import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { SelectField, TextField } from '../ui/Field';
import {
  TimeBox,
  isValidHour,
  parseTimeRange,
  timeRangeLabel,
  type TimeRangeDraft,
} from '../ui/TimeBox';
import { useApp } from '../../state/AppContext';
import { db } from '../../lib/db';
import { createBatch, createClass, updateBatch } from '../../lib/repo';
import type { Batch } from '../../lib/types';

/** A batch is named after its slot, so the box only asks for the two hours. */
interface BatchDraft extends TimeRangeDraft {
  classId: string;
}

const emptyBatch = (classId = ''): BatchDraft => ({
  classId,
  start: '',
  startMeridiem: 'AM',
  end: '',
  endMeridiem: 'AM',
});

/** Quick "Add class" from the menu: type the grade number, nothing else. */
export function AddClassModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setName('');
  }, [open]);

  const save = async () => {
    const typed = name.trim();
    if (!typed) return;
    // The box asks for the grade number, so "9" means the seeded "Class 9".
    const label = /^\d+$/.test(typed) ? `Class ${typed}` : typed;
    setBusy(true);
    try {
      const created = await createClass(label);
      toast(`Class "${created.name}" added.`);
      setName('');
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not add the class.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a class"
      description="Type the grade number. Class 3 to 11 are already here."
      size="sm"
      keepKeyboard
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !name.trim()}>
            {busy ? 'Adding…' : 'Add class'}
          </Button>
        </>
      }
    >
      <TextField
        label="Class"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={name}
        placeholder="eg. 9"
        onChange={(event) => setName(event.target.value.replace(/\D/g, '').slice(0, 2))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void save();
        }}
      />
    </Modal>
  );
}

/**
 * One batch box for the whole app.
 *
 * - From the menu bar the class is chosen inside the box.
 * - From a class card the class is fixed, so the class box is not shown.
 * - Pass `batch` to change a batch; its name is read back into the two hours.
 *
 * Both times always show their own AM and PM buttons.
 */
export function BatchModal({
  open,
  onClose,
  classId,
  lockClass = false,
  batch = null,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  classId?: string;
  lockClass?: boolean;
  batch?: Batch | null;
  /** Gives the new batch to the caller, so a form can pick it at once. */
  onCreated?: (batch: Batch) => void;
}) {
  const { toast } = useApp();
  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];
  const [draft, setDraft] = useState<BatchDraft>(emptyBatch(classId));
  const [busy, setBusy] = useState(false);
  const [keptName, setKeptName] = useState('');

  useEffect(() => {
    if (!open) return;
    if (batch) {
      const range = parseTimeRange(batch.name);
      setDraft({
        classId: batch.classId,
        start: range?.start ?? '',
        startMeridiem: range?.startMeridiem ?? 'AM',
        end: range?.end ?? '',
        endMeridiem: range?.endMeridiem ?? 'AM',
      });
      setKeptName(range ? '' : batch.name);
    } else {
      setDraft(emptyBatch(classId));
      setKeptName('');
    }
    setBusy(false);
  }, [open, classId, batch]);

  const ready = Boolean(draft.classId) && isValidHour(draft.start) && isValidHour(draft.end);

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const name = timeRangeLabel(draft);
      if (batch) {
        await updateBatch(batch.id, { name });
        toast('Batch updated.');
      } else {
        const created = await createBatch(draft.classId, name);
        toast(`Batch "${created.name}" added.`);
        onCreated?.(created);
      }
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the batch.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const editing = Boolean(batch);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit batch' : 'Add a batch'}
      description={
        editing
          ? 'Change the two hours. The batch is named after its slot.'
          : 'Type the start and end hour — the batch is named after its slot.'
      }
      size="sm"
      keepKeyboard
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !ready}>
            {busy ? 'Saving…' : editing ? 'Save batch' : 'Add batch'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {keptName ? (
          <p className="rounded-xl border border-warn/30 bg-warn-soft px-3 py-2 text-[12px] leading-snug text-warn">
            This batch is named “{keptName}”. Set the two hours to name it after the slot.
          </p>
        ) : null}

        {lockClass ? null : (
          <SelectField
            label="Class"
            value={draft.classId}
            onChange={(event) =>
              setDraft((previous) => ({ ...previous, classId: event.target.value }))
            }
          >
            <option value="">Choose a class</option>
            {classes.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name.replace(/^class\s+/i, '')}
              </option>
            ))}
          </SelectField>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink-soft">Batch time</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11.5px] font-semibold text-muted">Start</span>
              <TimeBox
                label="Batch start hour"
                hour={draft.start}
                meridiem={draft.startMeridiem}
                onHour={(value) => setDraft((previous) => ({ ...previous, start: value }))}
                onMeridiem={(value) =>
                  setDraft((previous) => ({ ...previous, startMeridiem: value }))
                }
                onEnter={() => void save()}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11.5px] font-semibold text-muted">End</span>
              <TimeBox
                label="Batch end hour"
                hour={draft.end}
                meridiem={draft.endMeridiem}
                onHour={(value) => setDraft((previous) => ({ ...previous, end: value }))}
                onMeridiem={(value) =>
                  setDraft((previous) => ({ ...previous, endMeridiem: value }))
                }
                onEnter={() => void save()}
              />
            </div>
          </div>
          <p className="text-[11.5px] text-muted">
            {ready ? `Batch name: ${timeRangeLabel(draft)}` : 'Type the start and end hour, 1 to 12.'}
          </p>
        </div>
      </div>
    </Modal>
  );
}
