import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Download, FileSpreadsheet, Printer } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge, PaymentStatusBadge } from '../components/ui/Badge';
import { StatCard } from '../components/ui/StatCard';
import { EmptyState } from '../components/ui/EmptyState';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { buildStudentRows } from '../lib/selectors';
import { methodTotals, totals } from '../lib/fees';
import { formatMoney, formatPercent } from '../lib/money';
import { formatDate, monthLabel, monthRange } from '../lib/date';
import { downloadFile, toCsv, toExcelXml } from '../lib/csv';

export default function Reports() {
  const { month, settings, toast } = useApp();
  const [exporting, setExporting] = useState(false);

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

  const { start, end } = monthRange(month);

  const model = useMemo(() => {
    if (!data) return null;
    const rows = buildStudentRows({
      ...data,
      month,
      overdueAfterDay: settings?.overdueAfterDay ?? 10,
    }).filter((row) => row.student.status === 'active');

    const classSummary = data.classes.map((tuitionClass) => {
      const classRows = rows.filter((row) => row.student.classId === tuitionClass.id);
      return { tuitionClass, count: classRows.length, totals: totals(classRows) };
    });
    const unassigned = rows.filter((row) => !row.student.classId);
    if (unassigned.length) {
      classSummary.push({
        tuitionClass: { id: 'none', name: 'No class', createdAt: 0 },
        count: unassigned.length,
        totals: totals(unassigned),
      });
    }

    const monthPayments = data.payments.filter(
      (payment) => payment.paidAt >= start && payment.paidAt <= end,
    );

    return {
      rows,
      feeTotals: totals(rows),
      classSummary,
      monthPayments,
      byMethod: methodTotals(monthPayments),
    };
  }, [data, month, settings?.overdueAfterDay, start, end]);

  const exportExcel = () => {
    if (!model) return;
    const feeHeader = ['Student ID', 'Name', 'Class', 'Batch', 'Fee', 'Paid', 'Balance', 'Status'];
    const feeRows = model.rows.map((row) => [
      row.student.code,
      row.student.name,
      row.className,
      row.batchName,
      row.due,
      row.paid,
      row.balance,
      row.status,
    ]);
    const summaryRows = [
      ['Report month', monthLabel(month)],
      ['Active students', model.rows.length],
      ['Expected', model.feeTotals.expected],
      ['Collected', model.feeTotals.collected],
      ['Due', model.feeTotals.outstanding],
      ['Overdue students', model.feeTotals.overdueCount],
    ];
    downloadFile(
      `report-${month}.xls`,
      toExcelXml([
        { name: 'Summary', rows: summaryRows },
        { name: 'Fees', rows: [feeHeader, ...feeRows] },
      ]),
      'application/vnd.ms-excel',
    );
    toast('Monthly workbook exported.');
  };

  const exportCsv = () => {
    if (!model) return;
    setExporting(true);
    downloadFile(
      `fee-report-${month}.csv`,
      toCsv([
        ['Student', 'Class', 'Batch', 'Fee', 'Paid', 'Balance', 'Status'],
        ...model.rows.map((row) => [
          row.student.name,
          row.className,
          row.batchName,
          row.due,
          row.paid,
          row.balance,
          row.status,
        ]),
      ]),
      'text/csv;charset=utf-8',
    );
    setExporting(false);
    toast('Report exported.');
  };

  if (!data || !model) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-surface" />;
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        description={`${monthLabel(month)} · ${formatDate(start)} – ${formatDate(end)}. Figures come straight from the saved fee and payment records.`}
        actions={
          <>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="size-3.5" aria-hidden />
              Print
            </Button>
            <Button size="sm" onClick={exportCsv} disabled={exporting}>
              <Download className="size-3.5" aria-hidden />
              CSV
            </Button>
            <Button size="sm" variant="primary" onClick={exportExcel}>
              <FileSpreadsheet className="size-3.5" aria-hidden />
              Excel workbook
            </Button>
          </>
        }
      />

      {model.rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="Nothing to report yet"
            description="Reports are built from your students, fee records and payments. Add a student to get started."
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <StatCard
              label="Expected"
              value={formatMoney(model.feeTotals.expected)}
              hint={`${model.rows.length} active students`}
            />
            <StatCard
              label="Collected"
              value={formatMoney(model.feeTotals.collected)}
              hint={`${formatPercent(
                model.feeTotals.expected
                  ? (model.feeTotals.collected / model.feeTotals.expected) * 100
                  : 0,
              )} of expected`}
              tone="green"
            />
            <StatCard
              label="Outstanding"
              value={formatMoney(model.feeTotals.outstanding)}
              hint="Due for this month"
              tone={model.feeTotals.outstanding ? 'amber' : 'green'}
            />
            <StatCard
              label="Overdue"
              value={model.feeTotals.overdueCount}
              hint="Past the due day with a balance"
              tone={model.feeTotals.overdueCount ? 'red' : 'green'}
            />
          </div>

          <Card className="mt-3">
            <CardHeader
              title="Fee collection by class"
              subtitle="Expected, collected and outstanding for the selected month"
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-[13px]">
                <thead className="bg-neutral-50 text-left text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Class</th>
                    <th className="px-3 py-2 text-right font-medium">Students</th>
                    <th className="px-3 py-2 text-right font-medium">Expected</th>
                    <th className="px-3 py-2 text-right font-medium">Collected</th>
                    <th className="px-3 py-2 text-right font-medium">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {model.classSummary.map((entry) => (
                    <tr key={entry.tuitionClass.id}>
                      <td className="px-3 py-2 font-medium text-ink">{entry.tuitionClass.name}</td>
                      <td className="num px-3 py-2 text-right text-ink-soft">{entry.count}</td>
                      <td className="num px-3 py-2 text-right text-ink-soft">
                        {formatMoney(entry.totals.expected)}
                      </td>
                      <td className="num px-3 py-2 text-right text-brand">
                        {formatMoney(entry.totals.collected)}
                      </td>
                      <td className="num px-3 py-2 text-right text-danger">
                        {formatMoney(entry.totals.outstanding)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="mt-3">
            <CardHeader
              title="Student fee report"
              subtitle={`Payments received in ${monthLabel(month)}: ${formatMoney(
                model.monthPayments.reduce((sum, payment) => sum + payment.amount, 0),
              )}`}
              action={
                <div className="hidden flex-wrap gap-1.5 sm:flex">
                  {Object.entries(model.byMethod).map(([method, amount]) => (
                    <Badge key={method} tone="neutral">
                      {method} {formatMoney(amount)}
                    </Badge>
                  ))}
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead className="bg-neutral-50 text-left text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Student</th>
                    <th className="px-3 py-2 font-medium">Class</th>
                    <th className="px-3 py-2 text-right font-medium">Fee</th>
                    <th className="px-3 py-2 text-right font-medium">Paid</th>
                    <th className="px-3 py-2 text-right font-medium">Balance</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {model.rows.map((row) => (
                    <tr key={row.student.id}>
                      <td className="px-3 py-1.5 text-ink-soft">{row.student.name}</td>
                      <td className="px-3 py-1.5 text-ink-soft">{row.className}</td>
                      <td className="num px-3 py-1.5 text-right text-ink-soft">{formatMoney(row.due)}</td>
                      <td className="num px-3 py-1.5 text-right text-ink-soft">{formatMoney(row.paid)}</td>
                      <td
                        className={`num px-3 py-1.5 text-right ${
                          row.balance > 0 ? 'text-danger' : 'text-muted'
                        }`}
                      >
                        {formatMoney(row.balance)}
                      </td>
                      <td className="px-3 py-1.5">
                        <PaymentStatusBadge status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <p className="mt-3 text-[11px] text-muted">
        Fee and payment records live in this browser. Export the monthly workbook before clearing
        browser data — reports cannot be rebuilt after deletion.
      </p>
    </div>
  );
}
