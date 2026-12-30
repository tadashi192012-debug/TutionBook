import { monthLabel } from './date';
import { formatMoney } from './money';
import type { AppSettings, Student } from './types';

export function normalisePhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  if (digits.length === 10) return `880${digits}`;
  return digits;
}

export interface ReminderInput {
  student: Student;
  guardianName: string;
  className: string;
  month: string;
  outstanding: number;
  settings: AppSettings;
  language: 'en' | 'bn';
}

export function buildReminder(input: ReminderInput): string {
  const { student, guardianName, className, month, outstanding, settings, language } = input;
  const amount = formatMoney(outstanding);
  const monthText = monthLabel(month, language);
  const institute = settings.instituteName || settings.tutorName || 'Tuition';
  const instructions = settings.paymentInstructions.trim();
  const contact = settings.phone.trim();

  if (language === 'bn') {
    const lines = [
      `আসসালামু আলাইকুম, ${guardianName || 'অভিভাবক'}।`,
      `${institute} থেকে জানানো হচ্ছে — ${student.name}${className ? ` (${className})` : ''} এর ${monthText} মাসের টিউশন ফি বকেয়া ${amount}।`,
    ];
    if (instructions) lines.push(`পেমেন্ট: ${instructions}`);
    if (contact) lines.push(`যোগাযোগ: ${contact}`);
    lines.push('ধন্যবাদ।');
    return lines.join('\n');
  }

  const lines = [
    `Assalamu alaikum, ${guardianName || 'Guardian'}.`,
    `This is a friendly reminder from ${institute}: ${student.name}${className ? ` (${className})` : ''} has an outstanding tuition fee of ${amount} for ${monthText}.`,
  ];
  if (instructions) lines.push(`Payment: ${instructions}`);
  if (contact) lines.push(`Contact: ${contact}`);
  lines.push('Thank you.');
  return lines.join('\n');
}

export function whatsappLink(phone: string, message: string): string {
  const number = normalisePhone(phone);
  const text = encodeURIComponent(message);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

/**
 * Standard SMS composer link. Opens the phone's SMS app with the text filled
 * in — the tutor still has to press send, which is intentional: a web page
 * cannot send SMS from the device SIM by itself.
 */
export function smsLink(phone: string, message: string): string {
  const number = normalisePhone(phone);
  return `sms:${number}?body=${encodeURIComponent(message)}`;
}

/** Opens a blank Gmail compose window with the reminder subject and text filled in. */
export function gmailLink(studentName: string, message: string): string {
  const subject = encodeURIComponent(`Tuition fee reminder - ${studentName}`);
  return `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${encodeURIComponent(message)}`;
}
