import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  HardDrive,
  Upload,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input, Select } from '../components/ui/Field';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { createBatch, createClass, createStudent } from '../lib/repo';
import { buildStudentRows } from '../lib/selectors';
import {
  backupFilename,
  clearAllData,
  createBackup,
  restoreBackup,
  validateBackup,
  type BackupFile,
} from '../lib/backup';
import { downloadFile, parseCsv, toCsv, toExcelXml } from '../lib/csv';
import { formatMoney, parseMoney } from '../lib/money';
import { formatDate, isValidISODate, monthLabel, monthRange, todayISO } from '../lib/date';

type FieldKey = 'name' | 'guardian' | 'phone' | 'class' | 'batch' | 'fee' | 'joinDate' | 'code';

const FIELD_LABELS: { key: FieldKey; label: string; required?: boolean }[] = [
  { key: 'name', label: 'Student name', required: true },
  { key: 'guardian', label: 'Guardian name' },
  { key: 'phone', label: 'Guardian phone' },
  { key: 'class', label: 'Class' },
  { key: 'batch', label: 'Batch' },
  { key: 'fee', label: 'Monthly fee' },
  { key: 'joinDate', label: 'Join date' },
  { key: 'code', label: 'Student ID' },
];

const ALIASES: Record<FieldKey, string[]> = {
  name: ['student name', 'name', 'student', 'শিক্ষার্থী', 'নাম'],
  guardian: ['guardian', 'guardian name', 'parent', 'parent name', 'father', 'mother', 'অভিভাবক'],
  phone: ['phone', 'guardian phone', 'mobile', 'contact', 'phone number', 'ফোন', 'মোবাইল'],
  class: ['class', 'grade', 'শ্রেণি', 'ক্লাস'],
  batch: ['batch', 'section', 'group', 'ব্যাচ'],
  fee: ['monthly fee', 'fee', 'amount', 'monthly', 'বেতন', 'ফি'],
  joinDate: ['join date', 'joined', 'admission date', 'date', 'যোগদান'],
  code: ['student id', 'id', 'roll', 'code', 'রোল'],
};

type Mapping = Record<FieldKey, number>;

function autoMap(headers: string[]): Mapping {
  const normalised = headers.map((header) => header.trim().toLowerCase());
  const result = {} as Mapping;
  for (const field of FIELD_LABELS) {
    const index = normalised.findIndex((header) => ALIASES[field.key].includes(header));
    result[field.key] = index;
  }
  return result;
}

export default function ImportExport() {
  const { month, settings, toast } = useApp();
  const csvInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [csvFileName, setCsvFileName] = useState('');
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [createMissing, setCreateMissing] = useState(true);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; skipped: number; failed: string[] } | null>(
    null,
  );
  const [pendingRestore, setPendingRestore] = useState<BackupFile | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearWord, setClearWord] = useState('');

  const data = useLiveQuery(async () => {
    const [students, classes, batches, invoices, payments, examFolders, exams, examMarks] =
      await Promise.all([
        db.students.toArray(),
        db.classes.toArray(),
        db.batches.toArray(),
        db.invoices.toArray(),
        db.payments.toArray(),
        db.examFolders.count(),
        db.exams.count(),
        db.examMarks.count(),
      ]);
    return { students, classes, batches, invoices, payments, examFolders, exams, examMarks };
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    return buildStudentRows({
      ...data,
      month,
      overdueAfterDay: settings?.overdueAfterDay ?? 10,
    });
  }, [data, month, settings?.overdueAfterDay]);

  const handleCsvFile = async (file: File) => {
    setImportResult(null);
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      if (parsed.length < 2) {
        toast('That CSV has no data rows. The first row must be the header.', 'error');
        return;
      }
      const headers = parsed[0].map((header) => header.trim());
      setCsvFileName(file.name);
      setCsvHeaders(headers);
      setCsvRows(parsed.slice(1));
      setMapping(autoMap(headers));
    } catch {
      toast('Could not read that file. Export it as CSV (comma separated) first.', 'error');
    } finally {
      if (csvInput.current) csvInput.current.value = '';
    }
  };

  const runImport = async () => {
    if (!mapping) return;
    if (mapping.name < 0) {
      toast('Map the "Student name" column before importing.', 'error');
      return;
    }
    setImporting(true);
    setImportResult(null);
    const classes = await db.classes.toArray();
    const batches = await db.batches.toArray();
    const classCache = new Map(classes.map((row) => [row.name.toLowerCase(), row.id]));
    const existing = await db.students.toArray();
    const seen = new Set(
      existing.map((student) => `${student.name.toLowerCase()}|${student.guardianPhone.replace(/\D/g, '')}`),
    );
    let created = 0;
    let skipped = 0;
    const failed: string[] = [];

    for (let index = 0; index < csvRows.length; index += 1) {
      const row = csvRows[index];
      const cell = (field: FieldKey) => {
        const column = mapping[field];
        return column >= 0 ? (row[column] ?? '').trim() : '';
      };
      const name = cell('name');
      const line = index + 2;
      if (!name) {
        failed.push(`Row ${line}: missing student name`);
        continue;
      }
      const phone = cell('phone');
      const key = `${name.toLowerCase()}|${phone.replace(/\D/g, '')}`;
      if (skipDuplicates && seen.has(key)) {
        skipped += 1;
        continue;
      }

      try {
        let classId: string | null = null;
        const className = cell('class');
        if (className) {
          const cached = classCache.get(className.toLowerCase());
          if (cached) classId = cached;
          else if (createMissing) {
            const record = await createClass(className);
            classCache.set(record.name.toLowerCase(), record.id);
            classId = record.id;
          }
        }

        let batchId: string | null = null;
        const batchName = cell('batch');
        if (batchName) {
          const existingBatch = batches.find(
            (batch) =>
              batch.name.toLowerCase() === batchName.toLowerCase() &&
              (classId ? batch.classId === classId : true),
          );
          if (existingBatch) batchId = existingBatch.id;
          else if (createMissing && classId) {
            const record = await createBatch(classId, batchName);
            batches.push(record);
            batchId = record.id;
          }
        }

        const joinDateRaw = cell('joinDate');
        const joinDate = isValidISODate(joinDateRaw)
          ? joinDateRaw
          : isValidISODate(
                joinDateRaw
                  .split(/[/.]/)
                  .reverse()
                  .join('-'),
              )
            ? joinDateRaw.split(/[/.]/).reverse().join('-')
            : todayISO();

        await createStudent(
          {
            name,
            guardianName: cell('guardian'),
            guardianPhone: phone,
            classId,
            batchId,
            monthlyFee: cell('fee') ? parseMoney(cell('fee')) : 0,
            joinDate,
          },
          cell('code') || undefined,
        );
        seen.add(key);
        created += 1;
      } catch (error) {
        failed.push(`Row ${line}: ${error instanceof Error ? error.message : 'could not import'}`);
      }
    }

    setImporting(false);
    setImportResult({ created, skipped, failed });
    if (created > 0) {
      toast(`Imported ${created} student${created === 1 ? '' : 's'}.`);
    } else {
      toast('No students were imported — check the mapping and the file.', 'error');
    }
  };

  const closeImport = () => {
    setCsvHeaders([]);
    setCsvRows([]);
    setMapping(null);
    setCsvFileName('');
    setImportResult(null);
  };

  const exportStudents = (format: 'csv' | 'excel') => {
    const header = ['Student ID', 'Name', 'Guardian', 'Phone', 'Class', 'Batch', 'Monthly Fee', 'Join Date', 'Status'];
    const body = rows.map((row) => [
      row.student.code,
      row.student.name,
      row.student.guardianName,
      row.student.guardianPhone,
      row.className,
      row.batchName,
      row.student.monthlyFee,
      row.student.joinDate,
      row.student.status,
    ]);
    if (format === 'csv') {
      downloadFile('students.csv', toCsv([header, ...body]), 'text/csv;charset=utf-8');
    } else {
      downloadFile(
        'students.xls',
        toExcelXml([{ name: 'Students', rows: [header, ...body] }]),
        'application/vnd.ms-excel',
      );
    }
    toast('Students exported.');
  };

  const exportFees = () => {
    const header = ['Student', 'Class', 'Batch', 'Month', 'Fee', 'Paid', 'Balance', 'Status'];
    const body = rows.map((row) => [
      row.student.name,
      row.className,
      row.batchName,
      monthLabel(month),
      row.due,
      row.paid,
      row.balance,
      row.status,
    ]);
    downloadFile(
      `fees-${month}.csv`,
      toCsv([header, ...body]),
      'text/csv;charset=utf-8',
    );
    toast(`Fee sheet exported for ${monthLabel(month)}.`);
  };

  const exportJson = async () => {
    try {
      const backup = await createBackup();
      downloadFile(
        backupFilename(),
        JSON.stringify(backup, null, 2),
        'application/json',
      );
      toast('Full backup downloaded. Keep it somewhere safe.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not create the backup.', 'error');
    }
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      const backup = validateBackup(raw);
      setPendingRestore(backup);
      setConfirmRestore(true);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That file is not a valid backup.', 'error');
    } finally {
      if (jsonInput.current) jsonInput.current.value = '';
    }
  };

  const counts = {
    students: data?.students.length ?? 0,
    classes: data?.classes.length ?? 0,
    batches: data?.batches.length ?? 0,
    payments: data?.payments.length ?? 0,
    invoices: data?.invoices.length ?? 0,
    examFolders: data?.examFolders ?? 0,
    exams: data?.exams ?? 0,
    examMarks: data?.examMarks ?? 0,
  };

  const { start, end } = monthRange(month);

  return (
    <div>
      <PageHeader
        title="Backup & import your datas"
        description="Download a full backup, restore it, move students in from a spreadsheet, or export fee sheets."
      />

      <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn-soft px-3.5 py-3">
        <HardDrive className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        <div className="text-[12.5px] leading-relaxed text-warn">
          <p className="font-semibold">Your data lives only in this browser on this device.</p>
          <p>
            It is not synced anywhere and there is no server copy. Clearing browser data, using a
            different browser or a private window will make it disappear. Download a JSON backup
            regularly and keep it in Google Drive or email it to yourself.
          </p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Import students from CSV"
            subtitle="First row must be column headers. Bangla text is supported."
            action={<Badge tone="neutral">CSV</Badge>}
          />
          <CardBody>
            <input
              ref={csvInput}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleCsvFile(file);
              }}
            />
            <Button variant="primary" onClick={() => csvInput.current?.click()}>
              <Upload className="size-4" aria-hidden />
              Choose a CSV file
            </Button>
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
              Tip: export your existing list from another app with columns like “Student Name,
              Guardian, Phone, Class, Batch, Monthly Fee, Join Date”. You can map columns in the next
              step.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Backup & restore"
            subtitle="JSON contains every student, class, batch, fee record, payment and setting."
            action={<Badge tone="neutral">JSON</Badge>}
          />
          <CardBody className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={exportJson}>
                <DatabaseBackup className="size-4" aria-hidden />
                Download full backup
              </Button>
              <Button onClick={() => jsonInput.current?.click()}>
                <Upload className="size-4" aria-hidden />
                Restore from JSON
              </Button>
              <input
                ref={jsonInput}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleRestoreFile(file);
                }}
              />
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted">
              Restoring replaces everything currently in this browser. It asks for confirmation and
              shows how many records the file contains first.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Export spreadsheets" subtitle="Open in Excel, Google Sheets or Numbers" />
          <CardBody className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button onClick={() => exportStudents('csv')}>
              <Download className="size-4" aria-hidden />
              Students CSV
            </Button>
            <Button onClick={() => exportStudents('excel')}>
              <FileSpreadsheet className="size-4" aria-hidden />
              Students Excel
            </Button>
            <Button onClick={exportFees}>
              <Download className="size-4" aria-hidden />
              Fee sheet CSV ({monthLabel(month)})
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="What is stored" subtitle="Row counts in this browser's database" />
          <CardBody>
            <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-3">
              {Object.entries(counts).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-line px-2.5 py-2">
                  <dt className="text-[11px] capitalize text-muted">{label}</dt>
                  <dd className="num text-base font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[11.5px] text-muted">
              Current month window: {formatDate(start)} – {formatDate(end)}. Payments counted:{' '}
              {data?.payments.filter((payment) => payment.paidAt >= start && payment.paidAt <= end).length ?? 0}.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-3 border-danger/30">
        <CardHeader
          title="Clear all data"
          subtitle="Deletes every student, exam, payment and fee record from this browser."
        />
        <CardBody>
          <Button variant="danger" onClick={() => setClearOpen(true)}>
            <AlertTriangle className="size-4" aria-hidden />
            Clear all local data
          </Button>
          <p className="mt-2 text-[11.5px] text-muted">
            Settings such as your tuition name are kept. This cannot be undone.
          </p>
        </CardBody>
      </Card>

      {/* CSV mapping modal */}
      <Modal
        open={Boolean(mapping)}
        onClose={closeImport}
        title={`Import ${csvRows.length} row${csvRows.length === 1 ? '' : 's'}`}
        description={csvFileName ? `From ${csvFileName}. Map each field to a column.` : undefined}
        size="lg"
        footer={
          <>
            <Button onClick={closeImport} disabled={importing}>
              Cancel
            </Button>
            <Button variant="primary" onClick={runImport} disabled={importing || !csvHeaders.length}>
              {importing ? 'Importing…' : 'Import students'}
            </Button>
          </>
        }
      >
        {mapping ? (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {FIELD_LABELS.map((field) => (
                <Field
                  key={field.key}
                  label={`${field.label}${field.required ? ' *' : ''}`}
                  htmlFor={`map-${field.key}`}
                >
                  <Select
                    id={`map-${field.key}`}
                    value={mapping[field.key]}
                    onChange={(event) =>
                      setMapping((previous) =>
                        previous ? { ...previous, [field.key]: Number(event.target.value) } : previous,
                      )
                    }
                  >
                    <option value={-1}>Not in this file</option>
                    {csvHeaders.map((header, index) => (
                      <option key={`${header}-${index}`} value={index}>
                        {header || `Column ${index + 1}`}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                <input
                  type="checkbox"
                  checked={createMissing}
                  onChange={(event) => setCreateMissing(event.target.checked)}
                  className="size-3.5 accent-[#c96442]"
                />
                Create missing classes and batches automatically
              </label>
              <label className="flex items-center gap-2 text-[13px] text-ink-soft">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(event) => setSkipDuplicates(event.target.checked)}
                  className="size-3.5 accent-[#c96442]"
                />
                Skip students that already exist (same name and phone)
              </label>
            </div>

            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-[12px]">
                <thead className="bg-neutral-50 text-left text-[10.5px] uppercase tracking-wide text-muted">
                  <tr>
                    {FIELD_LABELS.map((field) => (
                      <th key={field.key} className="px-2 py-1.5 font-medium">
                        {field.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {csvRows.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      {FIELD_LABELS.map((field) => (
                        <td key={field.key} className="max-w-[160px] truncate px-2 py-1.5 text-ink-soft">
                          {mapping[field.key] >= 0 ? (
                            field.key === 'fee' && row[mapping[field.key]] ? (
                              formatMoney(parseMoney(row[mapping[field.key]]))
                            ) : (
                              row[mapping[field.key]] || '—'
                            )
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted">
              Preview shows the first 5 of {csvRows.length} rows. Invalid dates fall back to today.
            </p>

            {importResult ? (
              <div className="rounded-lg border border-line bg-neutral-50/70 px-3 py-2.5 text-[12.5px]">
                <p className="font-medium text-ink">
                  Imported {importResult.created}, skipped {importResult.skipped}, failed{' '}
                  {importResult.failed.length}
                </p>
                {importResult.failed.length ? (
                  <ul className="mt-1 max-h-28 overflow-y-auto text-danger">
                    {importResult.failed.slice(0, 12).map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmRestore}
        onClose={() => {
          setConfirmRestore(false);
          setPendingRestore(null);
        }}
        danger
        title="Replace all data with this backup?"
        confirmLabel="Restore backup"
        body={
          pendingRestore ? (
            <>
              The file contains {pendingRestore.data.students?.length ?? 0} students,{' '}
              {pendingRestore.data.payments?.length ?? 0} payments,{' '}
              {pendingRestore.data.invoices?.length ?? 0} fee records (exported{' '}
              {pendingRestore.exportedAt ? formatDate(pendingRestore.exportedAt.slice(0, 10)) : 'unknown date'}
              ). Everything currently in this browser will be replaced.
            </>
          ) : null
        }
        onConfirm={async () => {
          if (!pendingRestore) return;
          try {
            await restoreBackup(pendingRestore);
            toast('Backup restored.');
            setPendingRestore(null);
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Restore failed.', 'error');
          }
        }}
      />

      <Modal
        open={clearOpen}
        onClose={() => {
          setClearOpen(false);
          setClearWord('');
        }}
        title="Clear all local data"
        description="This cannot be undone. Export a JSON backup first if you are not sure."
        size="sm"
        footer={
          <>
            <Button
              onClick={() => {
                setClearOpen(false);
                setClearWord('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={clearWord !== 'DELETE'}
              onClick={async () => {
                try {
                  await clearAllData(true);
                  toast('All student, fee and exam data cleared.');
                  setClearOpen(false);
                  setClearWord('');
                } catch (error) {
                  toast(error instanceof Error ? error.message : 'Could not clear data.', 'error');
                }
              }}
            >
              Delete everything
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Type <strong>DELETE</strong> to confirm. Every student, fee record, payment and exam
            record will be removed from this browser.
          </p>
          <Input
            value={clearWord}
            onChange={(event) => setClearWord(event.target.value)}
            placeholder="DELETE"
            aria-label="Type DELETE to confirm"
            data-autofocus
          />
        </div>
      </Modal>
    </div>
  );
}
