import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, DatabaseBackup, HardDrive, LogOut, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input, Select } from '../components/ui/Field';
import { Badge } from '../components/ui/Badge';
import { useApp } from '../state/AppContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { db } from '../lib/db';
import { auth } from '../lib/firebase';
import { clearAccount } from '../lib/account';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { saveSettings } from '../lib/repo';
import { parseMoney } from '../lib/money';
import type { AppSettings } from '../lib/types';

interface SettingsDraft {
  instituteName: string;
  tutorName: string;
  phone: string;
  altPhone: string;
  overdueAfterDay: string;
  defaultFee: string;
  paymentInstructions: string;
  reminderLanguage: 'en' | 'bn';
}

export default function SettingsPage() {
  const { settings, settingsLoaded, toast } = useApp();
  const [draft, setDraft] = usePersistentState<SettingsDraft | null>('hishab:settings:draft', null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [storageInfo, setStorageInfo] = useState<string | null>(null);

  const counts = useLiveQuery(async () => {
    const [students, invoices, payments] = await Promise.all([
      db.students.count(),
      db.invoices.count(),
      db.payments.count(),
    ]);
    return { students, invoices, payments };
  }, []);

  const base = useMemo<SettingsDraft>(
    () => ({
      instituteName: settings?.instituteName ?? '',
      tutorName: settings?.tutorName ?? '',
      phone: settings?.phone ?? '',
      altPhone: settings?.altPhone ?? '',
      overdueAfterDay: String(settings?.overdueAfterDay ?? 10),
      defaultFee: settings?.defaultFee ? String(settings.defaultFee) : '',
      paymentInstructions: settings?.paymentInstructions ?? '',
      reminderLanguage: settings?.reminderLanguage ?? 'en',
    }),
    [settings],
  );

  const form = draft ?? base;
  const dirty = Boolean(draft);

  const update = (patch: Partial<SettingsDraft>) => {
    setDraft({ ...form, ...patch });
  };

  useEffect(() => {
    let active = true;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((estimate) => {
          if (!active || !estimate.usage) return;
          setStorageInfo(`${(estimate.usage / 1024 / 1024).toFixed(2)} MB used by this site`);
        })
        .catch(() => setStorageInfo(null));
    }
    return () => {
      active = false;
    };
  }, []);

  /** Ends the account only — the records stay in this browser. */
  const signOutNow = async () => {
    setSigningOut(true);
    try {
      if (auth) await firebaseSignOut(auth);
    } catch {
      // A remote failure must never trap the teacher inside the app.
    }
    clearAccount();
    window.location.assign('/');
  };

  const save = async () => {
    const overdueDay = Number(form.overdueAfterDay);
    if (!Number.isFinite(overdueDay) || overdueDay < 1 || overdueDay > 28) {
      toast('Overdue day must be between 1 and 28.', 'error');
      return;
    }
    setSaving(true);
    try {
      const patch: Partial<AppSettings> = {
        instituteName: form.instituteName.trim(),
        tutorName: form.tutorName.trim(),
        phone: form.phone.trim(),
        altPhone: form.altPhone.trim(),
        overdueAfterDay: overdueDay,
        defaultFee: form.defaultFee ? parseMoney(form.defaultFee) : 0,
        paymentInstructions: form.paymentInstructions.trim(),
        reminderLanguage: form.reminderLanguage,
      };
      await saveSettings(patch);
      setDraft(null);
      toast('Settings saved.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        description="These details appear on payment reminders and receipts. Nothing leaves this browser."
        actions={
          <>
            {dirty ? (
              <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Discard changes
              </Button>
            ) : null}
            <Button size="sm" variant="primary" onClick={save} disabled={saving || !settingsLoaded}>
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Preferences"
            subtitle="How due dates and reminder messages work"
            action={dirty ? <Badge tone="amber">Unsaved changes</Badge> : <Badge tone="green">Saved</Badge>}
          />
          <CardBody className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Mark fees overdue after day"
                htmlFor="overdue-day"
                hint="A fee becomes Overdue after this day of the month"
              >
                <Input
                  id="overdue-day"
                  type="number"
                  min={1}
                  max={28}
                  value={form.overdueAfterDay}
                  onChange={(event) => update({ overdueAfterDay: event.target.value })}
                />
              </Field>
              <Field label="Default reminder language" htmlFor="reminder-language">
                <Select
                  id="reminder-language"
                  value={form.reminderLanguage}
                  onChange={(event) =>
                    update({ reminderLanguage: event.target.value as 'en' | 'bn' })
                  }
                >
                  <option value="en">English</option>
                  <option value="bn">বাংলা</option>
                </Select>
              </Field>
            </div>

            <div className="rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-[11.5px] leading-relaxed text-muted">
              Names, phone numbers, the default fee and payment words are on the Tuition profile
              page.
            </div>

            <div className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-[11.5px] leading-relaxed text-muted">
              <CheckCircle2 className="size-4 shrink-0 text-brand" aria-hidden />
              Changes are only saved when you press “Save settings”. Unfinished edits are kept in this
              browser so you can come back to them.
            </div>
          </CardBody>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader title="Local database" subtitle="IndexedDB in this browser" />
            <CardBody className="space-y-2.5 text-[13px]">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Students" value={counts?.students ?? 0} />
                <Stat label="Fee records" value={counts?.invoices ?? 0} />
                <Stat label="Payments" value={counts?.payments ?? 0} />
              </div>
              <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
                <HardDrive className="size-3.5" aria-hidden />
                {storageInfo ?? 'Storage usage unavailable in this browser'}
              </p>
              <div className="rounded-lg border border-warn/30 bg-warn-soft px-2.5 py-2 text-[11.5px] leading-relaxed text-warn">
                Data belongs to this browser and device only. It is not synced. Clearing site data
                removes it permanently.
              </div>
              <Link to="/backup">
                <Button className="w-full">
                  <DatabaseBackup className="size-4" aria-hidden />
                  Backup & import your datas
                </Button>
              </Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="About TuitionBook" subtitle="Free, offline-first tuition manager" />
            <CardBody className="text-[12px] leading-relaxed text-muted">
              <p>
                Everything runs in your browser: no subscription, no server copy of your records.
                The account is only your sign-in. Fee records are generated once per student per
                month, payments are kept forever, and balances are recalculated automatically.
              </p>
              <p className="mt-2">
                Reminders open WhatsApp or your SMS app with a prefilled message — you always press
                send yourself.
              </p>
              <Link to="/app?tour=1" className="mt-3 inline-flex">
                <Button size="sm">
                  <Sparkles className="size-4" aria-hidden />
                  Show the guide again
                </Button>
              </Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Account" subtitle="Your sign-in on this device" />
            <CardBody className="space-y-2.5 text-[12px] leading-relaxed text-muted">
              <p>
                Signing out only ends the account. Students, fees and payments stay in this
                browser, ready for the next sign-in.
              </p>
              <Button
                className="w-full"
                onClick={() => void signOutNow()}
                disabled={signingOut}
              >
                <LogOut className="size-4" aria-hidden />
                {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line px-2.5 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="num text-base font-semibold text-ink">{value}</p>
    </div>
  );
}
