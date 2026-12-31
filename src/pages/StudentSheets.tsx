import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Field';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataGrid, type GridColumn } from '../components/grid/DataGrid';
import { StudentFormModal } from '../components/students/StudentFormModal';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { deleteStudents, duplicateStudents, updateStudent } from '../lib/repo';
import { buildStudentRows, studentSearchText, type StudentRow } from '../lib/selectors';
import { isValidISODate, todayISO } from '../lib/date';
import { downloadFile, toCsv, toExcelXml, toTsv } from '../lib/csv';
import { formatMoney, parseMoney } from '../lib/money';
import type { Student } from '../lib/types';

const SHEET_COLUMNS = [
  'Student ID',
  'Name',
  'Guardian',
  'Phone',
  'Class',
  'Batch',
  'Monthly fee',
  'Join date',
  'Status',
  'Note',
];

export default function StudentSheets() {
  const { month, settings, toast } = useApp();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const data = useLiveQuery(async () => {
    const [students, classes, batches, invoices, payments] = await Promise.all([
      db.students.toArray(),
      db.classes.toArray(),
      db.batches.toArray(),
      db.invoices.toArray(),
      db.payments.toArray(),
    ]);
    return { students, classes, batches, invoices, payments };
  }, []);

  const classes = useMemo(
    () =>
      [...(data?.classes ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
    [data?.classes],
  );
  const batches = useMemo(() => data?.batches ?? [], [data?.batches]);

  const rows = useMemo(() => {
    if (!data) return [];
    return buildStudentRows({
      students: data.students,
      classes: data.classes,
      batches: data.batches,
      invoices: data.invoices,
      payments: data.payments,
      month,
      overdueAfterDay: settings?.overdueAfterDay ?? 10,
    });
  }, [data, month, settings?.overdueAfterDay]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (classFilter === 'none' && row.student.classId !== null) return false;
      if (classFilter !== 'all' && classFilter !== 'none' && row.student.classId !== classFilter) {
        return false;
      }
      if (statusFilter !== 'all' && row.student.status !== statusFilter) return false;
      if (!query) return true;
      return (
        studentSearchText(row).includes(query) ||
        (row.student.note ?? '').toLowerCase().includes(query)
      );
    });
  }, [rows, search, classFilter, statusFilter]);

  /** Only rows that are still visible can stay selected. */
  const visibleIds = useMemo(
    () => new Set(filtered.map((row) => row.student.id)),
    [filtered],
  );
  const effectiveSelected = useMemo(
    () => selected.filter((id) => visibleIds.has(id)),
    [selected, visibleIds],
  );

  const classNames = useMemo(
    () => new Map(classes.map((row) => [row.id, row.name])),
    [classes],
  );

  const classOptions = useMemo(
    () => classes.map((row) => ({ value: row.id, label: row.name })),
    [classes],
  );
  const batchOptions = useMemo(
    () =>
      [...batches]
        .sort((a, b) =>
          `${classNames.get(a.classId) ?? ''} ${a.name}`.localeCompare(
            `${classNames.get(b.classId) ?? ''} ${b.name}`,
            undefined,
            { numeric: true },
          ),
        )
        .map((batch) => ({
          value: batch.id,
          label: `${classNames.get(batch.classId) ?? 'Class'} · ${batch.name}`,
        })),
    [batches, classNames],
  );

  /* ------------------------------- columns ------------------------------ */

  const columns = useMemo<GridColumn<StudentRow>[]>(
    () => [
      {
        key: 'code',
        header: 'Student ID',
        width: 112,
        editable: true,
        value: (row) => row.student.code,
        hint: 'Student ID, e.g. STU-0007',
      },
      {
        key: 'name',
        header: 'Student name',
        width: 128,
        editable: true,
        value: (row) => row.student.name,
        hint: 'Up to 16 characters, unique',
      },
      {
        key: 'guardianName',
        header: 'Guardian',
        width: 112,
        editable: true,
        value: (row) => row.student.guardianName,
      },
      {
        key: 'guardianPhone',
        header: 'Phone',
        width: 108,
        editable: true,
        value: (row) => row.student.guardianPhone,
      },
      {
        key: 'classId',
        header: 'Class',
        width: 88,
        editable: true,
        editor: 'select',
        options: classOptions,
        value: (row) => (row.student.classId ? row.className : ''),
        editValue: (row) => row.student.classId ?? '',
        render: (row) =>
          row.student.classId ? (
            row.className
          ) : (
            <span className="text-neutral-400">—</span>
          ),
      },
      {
        key: 'batchId',
        header: 'Batch',
        width: 96,
        editable: true,
        editor: 'select',
        options: batchOptions,
        value: (row) => (row.student.batchId ? row.batchName : ''),
        editValue: (row) => row.student.batchId ?? '',
        render: (row) =>
          row.student.batchId ? (
            row.batchName
          ) : (
            <span className="text-neutral-400">—</span>
          ),
      },
      {
        key: 'monthlyFee',
        header: 'Monthly fee',
        width: 122,
        align: 'right',
        editable: true,
        editor: 'number',
        value: (row) => row.student.monthlyFee,
        render: (row) => <span className="num">{formatMoney(row.student.monthlyFee)}</span>,
      },
      {
        key: 'joinDate',
        header: 'Join date',
        width: 100,
        editable: true,
        editor: 'date',
        value: (row) => row.student.joinDate,
      },
      {
        key: 'status',
        header: 'Status',
        width: 84,
        editable: true,
        editor: 'select',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive' },
        ],
        value: (row) => (row.student.status === 'active' ? 'Active' : 'Inactive'),
        editValue: (row) => row.student.status,
        render: (row) => (
          <span
            className={
              row.student.status === 'active'
                ? 'font-medium text-success'
                : 'font-medium text-muted'
            }
          >
            {row.student.status === 'active' ? 'Active' : 'Inactive'}
          </span>
        ),
      },
      {
        key: 'note',
        header: 'Note',
        width: 106,
        editable: true,
        value: (row) => row.student.note ?? '',
      },
    ],
    [classOptions, batchOptions],
  );

  /* ------------------------------- editing ------------------------------ */

  const handleEdit = async (rowId: string, columnKey: string, rawValue: string) => {
    const student = data?.students.find((row) => row.id === rowId);
    if (!student) return;
    const raw = rawValue.trim();
    try {
      switch (columnKey) {
        case 'code': {
          const code = raw.toUpperCase();
          if (!code) throw new Error('Student ID cannot be empty.');
          if (
            data?.students.some(
              (row) => row.id !== rowId && row.code.trim().toLowerCase() === code.toLowerCase(),
            )
          ) {
            throw new Error(`Student ID “${code}” is already used.`);
          }
          await updateStudent(rowId, { code });
          break;
        }
        case 'name':
          await updateStudent(rowId, { name: raw });
          break;
        case 'guardianName':
          await updateStudent(rowId, { guardianName: raw });
          break;
        case 'guardianPhone':
          await updateStudent(rowId, { guardianPhone: raw });
          break;
        case 'classId': {
          let classId: string | null = null;
          if (raw) {
            const match =
              classes.find((row) => row.id === raw) ??
              classes.find((row) => row.name.trim().toLowerCase() === raw.toLowerCase());
            if (!match) throw new Error(`Class “${raw}” was not found.`);
            classId = match.id;
          }
          const patch: Partial<Student> = { classId };
          if (student.batchId) {
            const batch = batches.find((row) => row.id === student.batchId);
            if (!batch || batch.classId !== classId) patch.batchId = null;
          }
          await updateStudent(rowId, patch);
          break;
        }
        case 'batchId': {
          if (!raw) {
            await updateStudent(rowId, { batchId: null });
            break;
          }
          const byName = raw.includes('·') ? raw.split('·').pop()!.trim() : raw;
          const match =
            batches.find((row) => row.id === raw) ??
            batches.find((row) => row.name.trim().toLowerCase() === byName.toLowerCase());
          if (!match) throw new Error(`Batch “${raw}” was not found.`);
          const patch: Partial<Student> = { batchId: match.id };
          // A batch belongs to one class, so picking it also fixes the class.
          if (match.classId !== student.classId) patch.classId = match.classId;
          await updateStudent(rowId, patch);
          break;
        }
        case 'monthlyFee': {
          if (!raw) throw new Error('Enter a monthly fee.');
          if (!/\d/.test(raw)) throw new Error('Monthly fee must be a number.');
          await updateStudent(rowId, { monthlyFee: parseMoney(raw) });
          break;
        }
        case 'joinDate': {
          let date = raw;
          if (!isValidISODate(date)) {
            const parts = date.split(/[/.]/);
            if (parts.length === 3) {
              const candidate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
              if (isValidISODate(candidate)) date = candidate;
            }
          }
          if (!isValidISODate(date)) throw new Error('Use a date like 2026-01-15.');
          await updateStudent(rowId, { joinDate: date });
          break;
        }
        case 'status': {
          const value = raw.toLowerCase();
          if (!value) break;
          if (value !== 'active' && value !== 'inactive') {
            throw new Error('Status must be Active or Inactive.');
          }
          await updateStudent(rowId, { status: value });
          break;
        }
        case 'note':
          await updateStudent(rowId, { note: raw });
          break;
        default:
          break;
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save that cell.', 'error');
    }
  };

  /* ------------------------- bulk actions & export ---------------------- */

  const selectedFees = useMemo(
    () =>
      filtered
        .filter((row) => effectiveSelected.includes(row.student.id))
        .reduce((sum, row) => sum + row.student.monthlyFee, 0),
    [filtered, effectiveSelected],
  );

  const activeCount = useMemo(
    () => filtered.filter((row) => row.student.status === 'active').length,
    [filtered],
  );
  const totalFees = useMemo(
    () => filtered.reduce((sum, row) => sum + row.student.monthlyFee, 0),
    [filtered],
  );

  const duplicateSelected = async () => {
    if (!effectiveSelected.length) return;
    setBusy(true);
    try {
      const count = await duplicateStudents(effectiveSelected);
      setSelected([]);
      if (count === 0) toast('Nothing to duplicate.', 'error');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not duplicate the rows.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeSelected = async () => {
    if (!effectiveSelected.length) return;
    try {
      await deleteStudents(effectiveSelected);
      setSelected([]);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not delete the rows.', 'error');
    }
  };

  const exportMatrix = (): (string | number)[][] => {
    const header = [...SHEET_COLUMNS];
    const body = filtered.map((row) => [
      row.student.code,
      row.student.name,
      row.student.guardianName,
      row.student.guardianPhone,
      row.student.classId ? row.className : '',
      row.student.batchId ? row.batchName : '',
      row.student.monthlyFee,
      row.student.joinDate,
      row.student.status === 'active' ? 'Active' : 'Inactive',
      row.student.note ?? '',
    ]);
    return [header, ...body];
  };

  const exportExcel = () => {
    downloadFile(
      `student-sheets-${todayISO()}.xls`,
      toExcelXml([{ name: 'Students', rows: exportMatrix() }]),
      'application/vnd.ms-excel',
    );
  };

  const exportCsv = () => {
    downloadFile(
      `student-sheets-${todayISO()}.csv`,
      toCsv(exportMatrix()),
      'text/csv;charset=utf-8',
    );
  };

  const copySheet = async () => {
    const text = toTsv(exportMatrix());
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement('textarea');
        field.value = text;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        document.execCommand('copy');
        document.body.removeChild(field);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('Could not copy. Use the Excel or CSV download instead.', 'error');
    }
  };

  const clearFilters = () => {
    setSearch('');
    setClassFilter('all');
    setStatusFilter('all');
  };

  if (!data) return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;

  const hasStudents = data.students.length > 0;
  const filtersActive = Boolean(search.trim()) || classFilter !== 'all' || statusFilter !== 'all';

  const toolbar = (
    <>
      <div className="relative min-w-[140px] flex-1 basis-full sm:max-w-[210px] sm:basis-0">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400"
          aria-hidden
        />
        <Input
          aria-label="Search students"
          placeholder="Search students…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-8 w-full pl-8 text-[13px]"
        />
      </div>
      <Select
        aria-label="Filter by class"
        value={classFilter}
        onChange={(event) => setClassFilter(event.target.value)}
        className="h-8 shrink-0 text-[12.5px]"
        style={{ width: 136 }}
      >
        <option value="all">All classes</option>
        {classes.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
        <option value="none">No class</option>
      </Select>
      <Select
        aria-label="Filter by status"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
        className="h-8 shrink-0 text-[12.5px]"
        style={{ width: 132 }}
      >
        <option value="all">Any status</option>
        <option value="active">Active</option>
        <option value="inactive">Inactive</option>
      </Select>
      {effectiveSelected.length > 0 ? (
        <>
          <Button
            size="sm"
            onClick={duplicateSelected}
            disabled={busy}
            title="Duplicate selected students"
          >
            <Copy className="size-3.5" aria-hidden />
            Duplicate
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setConfirmDelete(true)}
            disabled={busy}
            title="Delete selected students"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </Button>
        </>
      ) : null}
    </>
  );

  const emptyState = hasStudents ? (
    <EmptyState
      icon={Search}
      title="No rows match"
      description="Clear the search or change the class and status filters."
      action={
        filtersActive ? (
          <Button onClick={clearFilters}>Clear filters</Button>
        ) : undefined
      }
    />
  ) : (
    <EmptyState
      icon={FileSpreadsheet}
      title="Your sheet is empty"
      description="Add your first student. Every student then shows here like a row in Excel."
      action={
        <Button variant="primary" onClick={() => setFormOpen(true)}>
          <UserPlus className="size-4" aria-hidden />
          Add student
        </Button>
      }
    />
  );

  const totalsFooter = (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-neutral-50 px-3 py-2 text-[11.5px] text-muted"
      aria-label="Sheet totals"
    >
      <span>
        Rows <b className="num font-semibold text-ink-soft">{filtered.length}</b>
      </span>
      <span>
        Active <b className="num font-semibold text-ink-soft">{activeCount}</b>
      </span>
      <span>
        Monthly fees <b className="num font-semibold text-ink-soft">{formatMoney(totalFees)}</b>
      </span>
      {effectiveSelected.length > 0 ? (
        <span className="text-brand">
          Selected <b className="num font-semibold">{effectiveSelected.length}</b> · fees{' '}
          <b className="num font-semibold">{formatMoney(selectedFees)}</b>
        </span>
      ) : null}
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Student sheets"
        description="Every student in one Excel-like sheet. Edit cells directly, paste from Excel, and export when you need."
        actions={
          <Button variant="primary" size="sm" onClick={() => setFormOpen(true)}>
            <Plus className="size-3.5" aria-hidden />
            Add student
          </Button>
        }
      />

      <DataGrid<StudentRow>
        rows={filtered}
        columns={columns}
        getRowId={(row) => row.student.id}
        selected={effectiveSelected}
        onSelectedChange={setSelected}
        onEdit={handleEdit}
        storageKey="student-sheets"
        initialSort={{ key: 'code', dir: 'asc' }}
        toolbar={toolbar}
        emptyState={emptyState}
        formulaBar
        footer={totalsFooter}
        rowClassName={(row) => (row.student.status === 'inactive' ? 'text-muted' : undefined)}
        testId="student-sheets"
      />

      <Card className="mt-3 overflow-hidden border-brand/25">
        <CardHeader
          className="border-brand/20 bg-brand-soft/50"
          title={
            <span className="flex items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-brand/30 bg-surface text-brand">
                <FileSpreadsheet className="size-4" aria-hidden />
              </span>
              Export this sheet
            </span>
          }
          subtitle={`Download the ${filtered.length} row${filtered.length === 1 ? '' : 's'} you see now. The file opens in Excel, Google Sheets or Numbers.`}
          action={<Badge tone="green" className="shrink-0 whitespace-nowrap">{filtered.length} rows</Badge>}
        />
        <CardBody>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button variant="primary" className="h-11" onClick={exportExcel}>
              <FileSpreadsheet className="size-4" aria-hidden />
              Download Excel (.xls)
            </Button>
            <Button className="h-11" onClick={exportCsv}>
              <Download className="size-4" aria-hidden />
              Download CSV
            </Button>
            <Button className="h-11" onClick={copySheet}>
              {copied ? (
                <>
                  <Check className="size-4" aria-hidden />
                  Copied all rows
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden />
                  Copy sheet
                </>
              )}
            </Button>
          </div>
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">
            Columns: {SHEET_COLUMNS.join(', ')}. Search and filters change what gets exported.
            Bangla text stays intact. You can also paste rows straight from Excel into the sheet.
          </p>
        </CardBody>
      </Card>

      <StudentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        classes={classes}
        batches={batches}
        students={data.students}
      />

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title={`Delete ${effectiveSelected.length} student${effectiveSelected.length === 1 ? '' : 's'}?`}
        confirmLabel="Delete"
        body={
          <>
            The selected student{effectiveSelected.length === 1 ? '' : 's'} will be removed from
            the sheet. Their fee records and payment history are deleted too. This cannot be
            undone — export the sheet first if you are not sure.
          </>
        }
        onConfirm={removeSelected}
      />
    </div>
  );
}
