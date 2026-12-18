import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Reveal } from '../ui/Reveal';
import { Button } from '../ui/Button';
import { SelectField, TextField, Textarea } from '../ui/Field';
import { TimeBox, emptyTimeRange, isValidHour, timeRangeLabel } from '../ui/TimeBox';
import type { TimeRangeDraft } from '../ui/TimeBox';
import { useApp } from '../../state/AppContext';
import { createBatch, createStudent, updateStudent, STUDENT_NAME_MAX } from '../../lib/repo';
import { isValidISODate, todayISO } from '../../lib/date';
import { parseMoney } from '../../lib/money';
import { classFeeFor } from '../../lib/classFees';
import type { Batch, Student, StudentStatus, TuitionClass } from '../../lib/types';

interface FormState {
  name: string;
  guardianName: string;
  guardianPhone: string;
  classId: string;
  batchId: string;
  monthlyFee: string;
  joinDate: string;
  status: StudentStatus;
  note: string;
}

interface FieldErrors {
  name?: string;
  classId?: string;
  monthlyFee?: string;
  joinDate?: string;
  guardianPhone?: string;
}

const emptyForm = (defaultFee: number): FormState => ({
  name: '',
  guardianName: '',
  guardianPhone: '',
  classId: '',
  batchId: '',
  monthlyFee: defaultFee ? String(defaultFee) : '',
  joinDate: todayISO(),
  status: 'active',
  note: '',
});

/**
 * A free alternative to a taken name: "Rahim (1)", "Rahim (2)"… kept inside
 * the 16-character limit by shortening the stem when the name is long.
 */
function nextAvailableName(name: string, students: Student[], exceptId?: string): string {
  const taken = new Set(
    students
      .filter((row) => row.id !== exceptId)
      .map((row) => row.name.trim().toLowerCase()),
  );
  const stem = name.length > 12 ? name.slice(0, 12).trimEnd() : name;
  for (let index = 1; index < 100; index += 1) {
    const candidate = `${stem} (${index})`;
    if (candidate.length <= STUDENT_NAME_MAX && !taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${stem} (1)`.slice(0, STUDENT_NAME_MAX);
}

export function StudentFormModal({
  open,
  onClose,
  student,
  classes,
  batches,
  students = [],
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  student?: Student | null;
  classes: TuitionClass[];
  batches: Batch[];
  students?: Student[];
  onSaved?: (student: Student) => void;
}) {
  const { settings, toast } = useApp();
  const [form, setForm] = useState<FormState>(emptyForm(settings?.defaultFee ?? 0));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newBatchOpen, setNewBatchOpen] = useState(false);
  const [newBatch, setNewBatch] = useState<TimeRangeDraft>(emptyTimeRange());
  const [batchBusy, setBatchBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setErrors({});
    setNewBatchOpen(false);
    setNewBatch(emptyTimeRange());
    if (student) {
      setForm({
        name: student.name,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
        classId: student.classId ?? '',
        batchId: student.batchId ?? '',
        monthlyFee: String(student.monthlyFee ?? ''),
        joinDate: student.joinDate,
        status: student.status,
        note: student.note ?? '',
      });
    } else {
      setForm(emptyForm(settings?.defaultFee ?? 0));
    }
  }, [open, student, settings?.defaultFee]);

  const batchChoices = batches.filter(
    (batch) => !form.classId || batch.classId === form.classId,
  );
  const classChoices = [...classes].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );

  const trimmedName = form.name.trim();
  // Checked as the tutor types, so a clash is visible before they hit save.
  const duplicate = useMemo(() => {
    if (!trimmedName) return null;
    const key = trimmedName.toLowerCase();
    return (
      students.find((row) => row.id !== student?.id && row.name.trim().toLowerCase() === key) ??
      null
    );
  }, [students, student?.id, trimmedName]);
  const suggestion = duplicate ? nextAvailableName(trimmedName, students, student?.id) : null;

  const update = <Key extends keyof FormState>(key: Key, value: FormState[Key]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key as keyof FieldErrors];
      return next;
    });
  };

  /** Batches belong to a class, so the inline form needs one picked first. */
  const addBatchInline = async () => {
    if (!form.classId) {
      setNewBatchOpen(false);
      setErrors((previous) => ({ ...previous, classId: 'Choose the class first, then add a batch.' }));
      return;
    }
    if (!isValidHour(newBatch.start) || !isValidHour(newBatch.end)) return;
    setBatchBusy(true);
    try {
      const created = await createBatch(form.classId, timeRangeLabel(newBatch));
      update('batchId', created.id);
      setNewBatch(emptyTimeRange());
      setNewBatchOpen(false);
      toast(`Batch “${created.name}” added.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not add the batch.';
      setError(message);
      toast(message, 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const submit = async () => {
    const next: FieldErrors = {};
    if (!trimmedName) next.name = 'Enter the student’s name.';
    else if (trimmedName.length > STUDENT_NAME_MAX) {
      next.name = `Use ${STUDENT_NAME_MAX} characters or fewer.`;
    } else if (duplicate) {
      next.name = 'This name is already taken.';
    }
    if (!form.classId) next.classId = 'Choose the class.';
    const fee = parseMoney(form.monthlyFee);
    if (!(fee > 0)) next.monthlyFee = 'Enter the monthly fee.';
    if (!form.joinDate) next.joinDate = 'Choose the join date.';
    else if (!isValidISODate(form.joinDate)) next.joinDate = 'Choose a real date.';
    if (form.guardianPhone && form.guardianPhone.replace(/\D/g, '').length < 6) {
      next.guardianPhone = 'This phone looks too short.';
    }
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const payload = {
        name: trimmedName,
        guardianName: form.guardianName,
        guardianPhone: form.guardianPhone,
        classId: form.classId || null,
        batchId: form.batchId || null,
        monthlyFee: fee,
        joinDate: form.joinDate || todayISO(),
        status: form.status,
        note: form.note,
      };
      if (student) {
        await updateStudent(student.id, payload);
        toast(`${payload.name} updated.`);
        onSaved?.({ ...student, ...payload });
      } else {
        const created = await createStudent(payload);
        toast(`${created.name} added to the spreadsheet.`);
        onSaved?.(created);
      }
      onClose();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not save the student.';
      setError(message);
      toast(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={student ? 'Edit student' : 'Add a student'}
      description={
        student
          ? 'A new fee only changes future months.'
          : 'Name, class, fee and join date are required.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy} data-autofocus>
            {busy ? 'Saving…' : student ? 'Save changes' : 'Add student'}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="space-y-1.5">
          <TextField
            label="Student name *"
            value={form.name}
            maxLength={STUDENT_NAME_MAX}
            placeholder="e.g. Rahim Ahmed"
            autoComplete="off"
            error={errors.name}
            onChange={(event) => update('name', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit();
            }}
          />
          {suggestion ? (
            <div
              className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-danger-soft px-2.5 py-2 text-[12px] font-medium leading-snug text-danger"
              role="status"
            >
              <span>The name already exists, use instead “{suggestion}”</span>
              <button
                type="button"
                onClick={() => update('name', suggestion)}
                className="tap rounded border border-danger/40 bg-surface px-1.5 py-0.5 text-[11px] font-bold text-danger hover:bg-danger/10"
              >
                Use
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Class *"
            value={form.classId}
            error={errors.classId}
            onChange={(event) => {
              const classId = event.target.value;
              // The fee set up for this class fills in by itself; whatever the
              // tutor typed already is never overwritten.
              const suggestion = classFeeFor(classes.find((row) => row.id === classId)?.name);
              setForm((previous) => ({
                ...previous,
                classId,
                monthlyFee:
                  previous.monthlyFee.trim() || suggestion <= 0
                    ? previous.monthlyFee
                    : String(suggestion),
                batchId:
                  previous.batchId &&
                  batches.some((batch) => batch.id === previous.batchId && batch.classId === classId)
                    ? previous.batchId
                    : '',
              }));
              setErrors((previous) => ({ ...previous, classId: undefined }));
            }}
          >
            <option value="">Choose a class</option>
            {classChoices.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Batch (optional)"
            value={form.batchId}
            onChange={(event) => update('batchId', event.target.value)}
            disabled={batchChoices.length === 0}
          >
            <option value="">{batchChoices.length ? 'No batch' : 'No batch yet'}</option>
            {batchChoices.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}
              </option>
            ))}
          </SelectField>
        </div>

        {batchChoices.length === 0 && !newBatchOpen ? (
          <button
            type="button"
            onClick={() => {
              if (!form.classId) {
                setErrors((previous) => ({
                  ...previous,
                  classId: 'Choose the class first, then add a batch.',
                }));
                return;
              }
              setNewBatchOpen(true);
            }}
            className="tap flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand/45 bg-brand-soft/60 text-[12px] font-semibold text-brand hover:border-brand/70 hover:bg-brand-soft"
          >
            <Plus className="size-3.5" strokeWidth={2.6} aria-hidden />
            Add batch
          </button>
        ) : null}

        <Reveal open={newBatchOpen}>
          <div className="space-y-2 rounded-xl border border-brand/30 bg-brand-soft/45 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-ink-soft">New batch time</span>
              <button
                type="button"
                onClick={() => setNewBatchOpen(false)}
                className="tap text-[11px] font-semibold text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <TimeBox
                label="Batch start hour"
                hour={newBatch.start}
                meridiem={newBatch.startMeridiem}
                onHour={(value) => setNewBatch((previous) => ({ ...previous, start: value }))}
                onMeridiem={(value) =>
                  setNewBatch((previous) => ({ ...previous, startMeridiem: value }))
                }
                onEnter={() => void addBatchInline()}
              />
              <span className="shrink-0 text-muted" aria-hidden>
                –
              </span>
              <TimeBox
                label="Batch end hour"
                hour={newBatch.end}
                meridiem={newBatch.endMeridiem}
                onHour={(value) => setNewBatch((previous) => ({ ...previous, end: value }))}
                onMeridiem={(value) =>
                  setNewBatch((previous) => ({ ...previous, endMeridiem: value }))
                }
                onEnter={() => void addBatchInline()}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-[11.5px] text-muted">
                {isValidHour(newBatch.start) && isValidHour(newBatch.end)
                  ? `Batch name: ${timeRangeLabel(newBatch)}`
                  : 'Type both hours, 1 to 12.'}
              </p>
              <button
                type="button"
                onClick={() => void addBatchInline()}
                disabled={
                  batchBusy || !isValidHour(newBatch.start) || !isValidHour(newBatch.end)
                }
                className="tap inline-flex h-8 shrink-0 items-center rounded-lg border border-brand-dark/20 bg-brand px-2.5 text-[11.5px] font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {batchBusy ? 'Adding…' : 'Add'}
              </button>
            </div>
          </div>
        </Reveal>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Monthly fee (৳) *"
            inputMode="decimal"
            value={form.monthlyFee}
            placeholder="e.g. 1500"
            error={errors.monthlyFee}
            onChange={(event) => update('monthlyFee', event.target.value)}
          />
          <TextField
            label="Join date *"
            type="date"
            value={form.joinDate}
            error={errors.joinDate}
            hint="Joined on any date in a month? Fees count from the 1st of that month."
            onChange={(event) => update('joinDate', event.target.value)}
          />
        </div>

        <div className="flex items-center gap-2 pt-0.5">
          <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
            Optional
          </span>
          <span className="h-px flex-1 bg-line" aria-hidden />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Guardian name (optional)"
            value={form.guardianName}
            placeholder="e.g. Karim Ahmed"
            onChange={(event) => update('guardianName', event.target.value)}
          />
          <TextField
            label="Guardian phone (optional)"
            value={form.guardianPhone}
            placeholder="01XXXXXXXXX"
            inputMode="tel"
            error={errors.guardianPhone}
            onChange={(event) => update('guardianPhone', event.target.value)}
          />
        </div>
        <SelectField
          label="Status"
          value={form.status}
          onChange={(event) => update('status', event.target.value as StudentStatus)}
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive (no new monthly fees)</option>
        </SelectField>
        <Textarea
          aria-label="Notes"
          rows={2}
          placeholder="Notes (optional) — e.g. parent prefers evening calls"
          value={form.note}
          onChange={(event) => update('note', event.target.value)}
        />
        {error ? (
          <p className="rounded-md bg-danger-soft px-2.5 py-2 text-[13px] text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
