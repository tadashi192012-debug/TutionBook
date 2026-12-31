import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  ClipboardList,
  Pencil,
} from 'lucide-react';
import clsx from 'clsx';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { getExam, listExamMarks, listFolders } from '../lib/examRepo';
import { buildExamResults, type StudentResult, type SubjectResult } from '../lib/examResults';
import { formatDate } from '../lib/date';
import type { ExamRecord, ExamMark } from '../lib/examTypes';

function num(value: number | null, suffix = ''): string {
  if (value === null) return '—';
  return `${Math.round(value * 100) / 100}${suffix}`;
}

function markText(subject: SubjectResult): string {
  if (subject.status === 'entered' && subject.marks !== null) {
    return `${subject.marks} / ${subject.maxMarks}`;
  }
  if (subject.status === 'absent') return 'Absent';
  return 'Not entered';
}

function markTone(subject: SubjectResult): string {
  if (subject.status === 'entered') return 'text-ink';
  if (subject.status === 'absent') return 'text-warn font-semibold';
  return 'text-muted';
}

function OutcomeBadge({ result }: { result: StudentResult }) {
  if (result.outcome === 'pass') return <Badge tone="green">Pass</Badge>;
  if (result.outcome === 'fail') return <Badge tone="red">Fail</Badge>;
  return <Badge tone="amber">Incomplete</Badge>;
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'green' | 'red' | 'amber';
}) {
  return (
    <div className="glass-tint rounded-xl border border-line px-2.5 py-2 text-center">
      <p className="truncate text-[9px] font-bold uppercase tracking-[0.09em] text-muted">{label}</p>
      <p
        className={clsx(
          'num mt-1 truncate text-[16px] font-bold leading-tight',
          tone === 'green'
            ? 'text-success'
            : tone === 'red'
              ? 'text-danger'
              : tone === 'amber'
                ? 'text-warn'
                : 'text-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function ResultsView({ exam, marks }: { exam: ExamRecord; marks: ExamMark[] }) {
  const results = useMemo(() => buildExamResults(exam, marks), [exam, marks]);

  return (
    <>
      <section className="glass-tint rounded-2xl border border-line card-shadow p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <SummaryCard label="Students" value={String(results.totalStudents)} />
          <SummaryCard label="Complete" value={String(results.completeCount)} tone="green" />
          <SummaryCard
            label="Incomplete"
            value={String(results.incompleteCount)}
            tone={results.incompleteCount > 0 ? 'amber' : undefined}
          />
          <SummaryCard label="Pass" value={String(results.passCount)} tone="green" />
          <SummaryCard
            label="Fail"
            value={String(results.failCount)}
            tone={results.failCount > 0 ? 'red' : undefined}
          />
          <SummaryCard
            label="Class average"
            value={num(results.classAverage, '%')}
          />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Highest complete result:{' '}
          <span className="num font-semibold text-ink-soft">{num(results.highestPercentage, '%')}</span>
          <span className="text-muted"> · </span>
          Lowest complete result:{' '}
          <span className="num font-semibold text-ink-soft">{num(results.lowestPercentage, '%')}</span>
          <span className="text-muted"> · </span>
          Marks saved:{' '}
          <span className="num font-semibold text-ink-soft">
            {results.markedCells} of {results.totalCells}
          </span>
        </p>
      </section>

      {results.incompleteCount > 0 ? (
        <div className="mt-2.5 rounded-xl border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-[12px] leading-relaxed text-warn">
          <span className="num font-semibold">{results.incompleteCount}</span> student
          {results.incompleteCount === 1 ? ' has' : 's have'} incomplete results. A missing mark is
          not counted as zero; those students are not ranked until every subject is entered or marked
          absent.
        </div>
      ) : null}

      {/* Subject-wise results */}
      <section className="glass-tint mt-3 rounded-2xl border border-line card-shadow p-3">
        <h2 className="mb-2 text-[13px] font-semibold text-ink">Subject-wise results</h2>
        <div className="edge overflow-x-auto rounded-xl border bg-surface/60">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-line bg-[#f4fbf7] text-[10.5px] uppercase tracking-wide text-muted">
                <th scope="col" className="sticky left-0 z-10 bg-[#f4fbf7] px-3 py-2 font-semibold">Subject</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Max</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Pass</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Entered</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Absent</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Not entered</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Highest</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Lowest</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Average</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Passed</th>
                <th scope="col" className="px-2 py-2 text-center font-semibold">Failed</th>
              </tr>
            </thead>
            <tbody>
              {results.subjectStats.map((subject) => (
                <tr key={subject.subjectId} className="border-b border-line last:border-b-0">
                  <th scope="row" className="sticky left-0 z-10 bg-[#fbfefd] px-3 py-2 text-left text-[12px] font-semibold text-ink">
                    {subject.name}
                  </th>
                  <td className="num px-2 py-2 text-center text-ink-soft">{subject.maxMarks}</td>
                  <td className="num px-2 py-2 text-center text-ink-soft">{num(subject.passMarks)}</td>
                  <td className="num px-2 py-2 text-center text-ink-soft">{subject.entered}</td>
                  <td className={clsx('num px-2 py-2 text-center', subject.absent > 0 ? 'font-semibold text-warn' : 'text-ink-soft')}>
                    {subject.absent}
                  </td>
                  <td className={clsx('num px-2 py-2 text-center', subject.notEntered > 0 ? 'font-semibold text-muted' : 'text-ink-soft')}>
                    {subject.notEntered}
                  </td>
                  <td className="num px-2 py-2 text-center text-ink">{num(subject.highest)}</td>
                  <td className="num px-2 py-2 text-center text-ink">{num(subject.lowest)}</td>
                  <td className="num px-2 py-2 text-center text-ink">{num(subject.average)}</td>
                  <td className="num px-2 py-2 text-center font-semibold text-success">{subject.passed}</td>
                  <td className={clsx('num px-2 py-2 text-center font-semibold', subject.failed > 0 ? 'text-danger' : 'text-ink-soft')}>
                    {subject.failed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Highest, lowest and average use entered marks only. Absent is never shown as zero.
          Pass/fail counts use each subject&apos;s pass marks; absent does not meet a pass mark. When
          no pass mark is set, any entered mark counts as a pass.
        </p>
      </section>

      {/* Student ranking */}
      <section className="glass-tint mt-3 rounded-2xl border border-line card-shadow p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-ink">Student results &amp; ranking</h2>
          <span className="text-[10.5px] text-muted">Tap a student for subject-wise marks</span>
        </div>
        <ul className="space-y-2">
          {results.ranked.map((result) => (
            <li key={result.student.studentId} className="edge rounded-xl border bg-surface/70">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 p-2.5 [&::-webkit-details-marker]:hidden">
                  <span
                    className={clsx(
                      'num grid size-8 shrink-0 place-items-center rounded-full border text-[12px] font-bold',
                      result.rank === 1
                        ? 'border-brand/40 bg-brand-soft text-brand'
                        : 'border-line bg-surface text-ink-soft',
                    )}
                    title={result.rank ? `Rank ${result.rank}` : 'Not ranked yet'}
                  >
                    {result.rank ?? '–'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">
                      {result.student.name}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-muted">
                      {result.student.code || '—'}
                      <span className="text-muted"> · </span>
                      <span className="num">
                        Total {result.totalMarks} / {result.maxTotal}
                      </span>
                      {result.absentCount > 0 ? (
                        <>
                          <span className="text-muted"> · </span>
                          {result.absentCount} absent
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num block text-[13px] font-bold text-ink">
                      {result.percentage !== null ? `${result.percentage}%` : '—'}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-muted">
                      {result.percentage !== null ? 'Percentage' : 'Not complete'}
                    </span>
                  </span>
                  <OutcomeBadge result={result} />
                  <ChevronRight
                    className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
                    aria-hidden
                  />
                </summary>
                <div className="border-t border-line px-2.5 pb-2.5 pt-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                    <span>
                      Average:{' '}
                      <span className="num font-semibold text-ink-soft">{num(result.average)}</span>
                    </span>
                    <span>
                      Percentage:{' '}
                      <span className="num font-semibold text-ink-soft">
                        {result.percentage !== null ? `${result.percentage}%` : 'Incomplete'}
                      </span>
                    </span>
                    <span>
                      Entered: <span className="num font-semibold text-ink-soft">{result.enteredCount}</span>
                    </span>
                    <span>
                      Absent: <span className="num font-semibold text-ink-soft">{result.absentCount}</span>
                    </span>
                    <span>
                      Not entered:{' '}
                      <span className="num font-semibold text-ink-soft">{result.notEnteredCount}</span>
                    </span>
                  </div>
                  <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-surface/70">
                    {result.subjects.map((subject) => (
                      <li key={subject.subjectId} className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">{subject.name}</span>
                          <span className="block text-[10px] text-muted">
                            Max {subject.maxMarks}
                            {subject.passMarks !== null ? ` · Pass ${subject.passMarks}` : ''}
                          </span>
                        </span>
                        <span className={clsx('num shrink-0 text-[12px]', markTone(subject))}>
                          {markText(subject)}
                        </span>
                        {subject.status === 'entered' ? (
                          <Badge tone={subject.passed ? 'green' : 'red'} className="shrink-0">
                            {subject.passed ? 'Pass' : 'Fail'}
                          </Badge>
                        ) : subject.status === 'absent' ? (
                          <Badge tone="amber" className="shrink-0">
                            Absent
                          </Badge>
                        ) : (
                          <Badge tone="neutral" className="shrink-0">
                            Pending
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function ExamResults() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();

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
          icon={BarChart3}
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

  return (
    <div>
      <Link
        to={`/exams/folder/${exam.folderId}`}
        className="tap mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Back to folder
      </Link>

      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            {exam.name}
          </h1>
          <p className="mt-1 text-[12px] text-ink-soft">
            {formatDate(exam.date)}
            <span className="text-muted"> · </span>
            {exam.className || '—'}
            <span className="text-muted"> · </span>
            {exam.batchName || '—'}
            {exam.semester ? (
              <>
                <span className="text-muted"> · </span>
                {exam.semester}
              </>
            ) : null}
          </p>
          {live.folderName ? (
            <p className="mt-0.5 text-[11px] text-muted">{live.folderName}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Link
            to={`/exams/${exam.id}/marks`}
            className="tap inline-flex h-9 items-center gap-1.5 rounded-full border border-brand/40 bg-brand px-3 text-[12.5px] font-semibold text-[#04231b] hover:bg-brand-dark"
          >
            <ClipboardList className="size-3.5" aria-hidden />
            Enter marks
          </Link>
          <Link
            to={`/exams/${exam.id}/edit`}
            className="tap inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-semibold text-ink-soft hover:border-brand/40 hover:text-brand"
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit exam
          </Link>
        </div>
      </div>

      {exam.students.length === 0 || exam.subjects.length === 0 ? (
        <div className="glass-tint rounded-2xl border border-line card-shadow">
          <EmptyState
            icon={BarChart3}
            title="No results to show yet"
            description="This exam has no students or subjects. Edit the exam to add them."
            action={
              <Button variant="primary" onClick={() => navigate(`/exams/${exam.id}/edit`)}>
                Edit exam
              </Button>
            }
          />
        </div>
      ) : (
        <ResultsView exam={exam} marks={live.marks} />
      )}
    </div>
  );
}
