/**
 * Pure result calculations for an exam.
 *
 * Rules:
 * - A saved mark is either a number ('entered') or 'absent'.
 * - A missing mark is 'not_entered' — never treated as an ordinary zero.
 * - Absent is never shown as 0; it is excluded from average and highest/lowest
 *   marks, and it does not meet a pass mark.
 * - Percentage is shown only when every subject is entered or marked absent.
 *   Incomplete students are flagged and not ranked.
 */

import type { ExamMark, ExamRecord, ExamStudentSnapshot, ExamSubjectConfig } from './examTypes';
import { examMarkId } from './examTypes';

export type CellStatus = 'entered' | 'absent' | 'not_entered';

export interface SubjectResult {
  subjectId: string;
  name: string;
  maxMarks: number;
  passMarks: number | null;
  status: CellStatus;
  marks: number | null;
  passed: boolean | null;
}

export interface StudentResult {
  student: ExamStudentSnapshot;
  subjects: SubjectResult[];
  totalMarks: number;
  maxTotal: number;
  enteredCount: number;
  absentCount: number;
  notEnteredCount: number;
  percentage: number | null;
  average: number | null;
  complete: boolean;
  outcome: 'pass' | 'fail' | 'incomplete';
  rank: number | null;
}

export interface SubjectStats {
  subjectId: string;
  name: string;
  maxMarks: number;
  passMarks: number | null;
  entered: number;
  absent: number;
  notEntered: number;
  passed: number;
  failed: number;
  highest: number | null;
  lowest: number | null;
  average: number | null;
}

export interface ExamResults {
  students: StudentResult[];
  ranked: StudentResult[];
  subjectStats: SubjectStats[];
  totalStudents: number;
  completeCount: number;
  incompleteCount: number;
  passCount: number;
  failCount: number;
  classAverage: number | null;
  highestPercentage: number | null;
  lowestPercentage: number | null;
  enteredCells: number;
  absentCells: number;
  markedCells: number;
  totalCells: number;
  progressPercent: number;
}

export interface ProgressInfo {
  marked: number;
  total: number;
  entered: number;
  absent: number;
  percent: number;
}

export interface StudentHistoryEntry {
  examId: string;
  examName: string;
  folderName: string;
  date: string;
  className: string;
  batchName: string;
  semester: string;
  subjects: SubjectResult[];
  totalMarks: number;
  maxTotal: number;
  enteredCount: number;
  absentCount: number;
  notEnteredCount: number;
  complete: boolean;
  percentage: number | null;
  outcome: 'pass' | 'fail' | 'incomplete';
  previousPercentage: number | null;
  change: number | null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function subjectResultFor(subject: ExamSubjectConfig, mark: ExamMark | undefined): SubjectResult {
  const base = {
    subjectId: subject.subjectId,
    name: subject.name,
    maxMarks: subject.maxMarks,
    passMarks: subject.passMarks,
  };
  if (!mark) return { ...base, status: 'not_entered', marks: null, passed: null };
  if (mark.status === 'absent') return { ...base, status: 'absent', marks: null, passed: false };
  if (typeof mark.marks === 'number' && Number.isFinite(mark.marks)) {
    const passed = subject.passMarks === null ? true : mark.marks >= subject.passMarks;
    return { ...base, status: 'entered', marks: mark.marks, passed };
  }
  return { ...base, status: 'not_entered', marks: null, passed: null };
}

function computeStudentResult(
  exam: ExamRecord,
  student: ExamStudentSnapshot,
  marksById: Map<string, ExamMark>,
): StudentResult {
  const subjects = exam.subjects.map((subject) =>
    subjectResultFor(subject, marksById.get(examMarkId(exam.id, student.studentId, subject.subjectId))),
  );
  let totalMarks = 0;
  let maxTotal = 0;
  let enteredCount = 0;
  let absentCount = 0;
  let notEnteredCount = 0;
  for (const subject of subjects) {
    maxTotal += subject.maxMarks;
    if (subject.status === 'entered' && subject.marks !== null) {
      enteredCount += 1;
      totalMarks += subject.marks;
    } else if (subject.status === 'absent') {
      absentCount += 1;
    } else {
      notEnteredCount += 1;
    }
  }
  totalMarks = round2(totalMarks);
  maxTotal = round2(maxTotal);
  const complete = subjects.length > 0 && notEnteredCount === 0;
  const percentage = complete && maxTotal > 0 ? round2((totalMarks / maxTotal) * 100) : null;
  const average = enteredCount > 0 ? round2(totalMarks / enteredCount) : null;
  let outcome: StudentResult['outcome'] = 'incomplete';
  if (complete) {
    outcome = subjects.some((subject) => subject.passed === false) ? 'fail' : 'pass';
  }
  return {
    student,
    subjects,
    totalMarks,
    maxTotal,
    enteredCount,
    absentCount,
    notEnteredCount,
    percentage,
    average,
    complete,
    outcome,
    rank: null,
  };
}

export function buildExamResults(exam: ExamRecord, marks: ExamMark[]): ExamResults {
  const marksById = new Map<string, ExamMark>();
  for (const mark of marks) {
    if (mark.examId !== exam.id) continue;
    marksById.set(examMarkId(exam.id, mark.studentId, mark.subjectId), mark);
  }

  const students = exam.students.map((student) => computeStudentResult(exam, student, marksById));

  // Rank complete students by total marks. Equal totals share a rank.
  const complete = students
    .filter((student) => student.complete)
    .sort(
      (a, b) =>
        b.totalMarks - a.totalMarks || a.student.name.localeCompare(b.student.name),
    );
  let lastTotal: number | null = null;
  let lastRank = 0;
  complete.forEach((student, index) => {
    if (lastTotal !== null && student.totalMarks === lastTotal) {
      student.rank = lastRank;
    } else {
      student.rank = index + 1;
      lastRank = student.rank;
      lastTotal = student.totalMarks;
    }
  });

  const ranked = [...students].sort((a, b) => {
    if (a.rank !== null && b.rank !== null) {
      return a.rank - b.rank || a.student.name.localeCompare(b.student.name);
    }
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.student.name.localeCompare(b.student.name);
  });

  const subjectStats: SubjectStats[] = exam.subjects.map((subject) => {
    const results = students.map(
      (student) => student.subjects.find((row) => row.subjectId === subject.subjectId)!,
    );
    const numbers = results
      .filter((row) => row.status === 'entered' && row.marks !== null)
      .map((row) => row.marks as number);
    const passed = results.filter((row) => row.passed === true).length;
    const failed = results.filter((row) => row.passed === false).length;
    return {
      subjectId: subject.subjectId,
      name: subject.name,
      maxMarks: subject.maxMarks,
      passMarks: subject.passMarks,
      entered: numbers.length,
      absent: results.filter((row) => row.status === 'absent').length,
      notEntered: results.filter((row) => row.status === 'not_entered').length,
      passed,
      failed,
      highest: numbers.length ? Math.max(...numbers) : null,
      lowest: numbers.length ? Math.min(...numbers) : null,
      average: numbers.length
        ? round2(numbers.reduce((sum, value) => sum + value, 0) / numbers.length)
        : null,
    };
  });

  const completeStudents = students.filter((student) => student.complete);
  const percentages = completeStudents
    .map((student) => student.percentage)
    .filter((value): value is number => value !== null);

  let enteredCells = 0;
  let absentCells = 0;
  let notEnteredCells = 0;
  for (const student of students) {
    enteredCells += student.enteredCount;
    absentCells += student.absentCount;
    notEnteredCells += student.notEnteredCount;
  }
  const markedCells = enteredCells + absentCells;
  const totalCells = markedCells + notEnteredCells;

  return {
    students,
    ranked,
    subjectStats,
    totalStudents: students.length,
    completeCount: completeStudents.length,
    incompleteCount: students.length - complete.length,
    passCount: completeStudents.filter((student) => student.outcome === 'pass').length,
    failCount: completeStudents.filter((student) => student.outcome === 'fail').length,
    classAverage: percentages.length
      ? round2(percentages.reduce((sum, value) => sum + value, 0) / percentages.length)
      : null,
    highestPercentage: percentages.length ? Math.max(...percentages) : null,
    lowestPercentage: percentages.length ? Math.min(...percentages) : null,
    enteredCells,
    absentCells,
    markedCells,
    totalCells,
    progressPercent: totalCells ? Math.round((markedCells / totalCells) * 100) : 0,
  };
}

/** Marks entry progress for one exam, from saved marks only. */
export function examProgress(exam: ExamRecord, marks: ExamMark[]): ProgressInfo {
  const studentIds = new Set(exam.students.map((student) => student.studentId));
  const subjectIds = new Set(exam.subjects.map((subject) => subject.subjectId));
  const seen = new Set<string>();
  let entered = 0;
  let absent = 0;
  for (const mark of marks) {
    if (mark.examId !== exam.id) continue;
    if (!studentIds.has(mark.studentId) || !subjectIds.has(mark.subjectId)) continue;
    const key = examMarkId(exam.id, mark.studentId, mark.subjectId);
    if (seen.has(key)) continue;
    if (mark.status === 'entered' && typeof mark.marks === 'number' && Number.isFinite(mark.marks)) {
      seen.add(key);
      entered += 1;
    } else if (mark.status === 'absent') {
      seen.add(key);
      absent += 1;
    }
  }
  const total = studentIds.size * subjectIds.size;
  const marked = entered + absent;
  return {
    marked,
    total,
    entered,
    absent,
    percent: total ? Math.round((marked / total) * 100) : 0,
  };
}

/**
 * All exams a student took part in, newest first, with previous performance.
 * Uses the exam's enrollment snapshot and saved marks, so later changes to the
 * student's class or batch never hide or rewrite old results.
 */
export function buildStudentExamHistory(
  exams: ExamRecord[],
  marks: ExamMark[],
  studentId: string,
  folderNames?: Map<string, string>,
): StudentHistoryEntry[] {
  const enrolled = exams.filter((exam) =>
    exam.students.some((student) => student.studentId === studentId),
  );
  const ascending = [...enrolled].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt,
  );
  const entries: StudentHistoryEntry[] = [];
  let previousPercentage: number | null = null;
  for (const exam of ascending) {
    const student = exam.students.find((row) => row.studentId === studentId);
    if (!student) continue;
    const marksById = new Map<string, ExamMark>();
    for (const mark of marks) {
      if (mark.examId !== exam.id || mark.studentId !== studentId) continue;
      marksById.set(examMarkId(exam.id, studentId, mark.subjectId), mark);
    }
    const result = computeStudentResult(exam, student, marksById);
    const change =
      result.percentage !== null && previousPercentage !== null
        ? round2(result.percentage - previousPercentage)
        : null;
    entries.push({
      examId: exam.id,
      examName: exam.name,
      folderName: folderNames?.get(exam.folderId) ?? '',
      date: exam.date,
      className: exam.className,
      batchName: exam.batchName,
      semester: exam.semester,
      subjects: result.subjects,
      totalMarks: result.totalMarks,
      maxTotal: result.maxTotal,
      enteredCount: result.enteredCount,
      absentCount: result.absentCount,
      notEnteredCount: result.notEnteredCount,
      complete: result.complete,
      percentage: result.percentage,
      outcome: result.outcome,
      previousPercentage,
      change,
    });
    if (result.percentage !== null) previousPercentage = result.percentage;
  }
  return entries.reverse();
}
