import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input, Textarea } from '../components/ui/Field';
import { useApp } from '../state/AppContext';
import { saveSettings } from '../lib/repo';
import { parseMoney } from '../lib/money';
import type { AppSettings } from '../lib/types';

interface ProfileDraft {
  instituteName: string;
  tutorName: string;
  phone: string;
  altPhone: string;
  defaultFee: string;
  paymentInstructions: string;
}

const EMPTY: ProfileDraft = {
  instituteName: '',
  tutorName: '',
  phone: '',
  altPhone: '',
  defaultFee: '',
  paymentInstructions: '',
};

/** Names, phones and payment words: what receipts, reminders and the header show. */
export default function TuitionProfile() {
  const { settings, settingsLoaded, toast } = useApp();
  const [form, setForm] = useState<ProfileDraft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings || dirty) return;
    setForm({
      instituteName: settings.instituteName ?? '',
      tutorName: settings.tutorName ?? '',
      phone: settings.phone ?? '',
      altPhone: settings.altPhone ?? '',
      defaultFee: settings.defaultFee ? String(settings.defaultFee) : '',
      paymentInstructions: settings.paymentInstructions ?? '',
    });
  }, [settings, dirty]);

  const update = (patch: Partial<ProfileDraft>) => {
    setForm((current) => ({ ...current, ...patch }));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const patch: Partial<AppSettings> = {
        instituteName: form.instituteName.trim(),
        tutorName: form.tutorName.trim(),
        phone: form.phone.trim(),
        altPhone: form.altPhone.trim(),
        defaultFee: form.defaultFee ? parseMoney(form.defaultFee) : 0,
        paymentInstructions: form.paymentInstructions.trim(),
      };
      await saveSettings(patch);
      setDirty(false);
      toast('Tuition profile saved.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not save the profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Tuition profile"
        description="These details appear on receipts, reminders and the app header. Nothing leaves this browser."
        actions={
          <>
            {dirty ? (
              <Button size="sm" variant="ghost" onClick={() => setDirty(false)}>
                Discard changes
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="primary"
              onClick={save}
              disabled={saving || !settingsLoaded}
            >
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader title="Your tuition" subtitle="Used in reminders, receipts and the app header" />
        <CardBody className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Coaching centre / institute" htmlFor="institute">
              <Input
                id="institute"
                value={form.instituteName}
                placeholder="e.g. Ustad Tutoring Centre"
                onChange={(event) => update({ instituteName: event.target.value })}
              />
            </Field>
            <Field label="Tutor name" htmlFor="tutor">
              <Input
                id="tutor"
                value={form.tutorName}
                placeholder="Your name"
                onChange={(event) => update({ tutorName: event.target.value })}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Contact phone for reminders" htmlFor="phone">
              <Input
                id="phone"
                value={form.phone}
                placeholder="01XXXXXXXXX"
                inputMode="tel"
                onChange={(event) => update({ phone: event.target.value })}
              />
            </Field>
            <Field label="Alternate phone" htmlFor="alt-phone" hint="Optional second number">
              <Input
                id="alt-phone"
                value={form.altPhone}
                placeholder="01XXXXXXXXX"
                inputMode="tel"
                onChange={(event) => update({ altPhone: event.target.value })}
              />
            </Field>
          </div>

          <Field
            label="Default monthly fee (৳)"
            htmlFor="default-fee"
            hint="Used only when a class fee is not set yet"
          >
            <Input
              id="default-fee"
              value={form.defaultFee}
              placeholder="e.g. 1500"
              inputMode="decimal"
              onChange={(event) => update({ defaultFee: event.target.value })}
            />
          </Field>

          <Field
            label="Payment instructions"
            htmlFor="instructions"
            hint="Added to reminder messages, e.g. “bKash 01712345678 (personal)”"
          >
            <Textarea
              id="instructions"
              rows={2}
              value={form.paymentInstructions}
              placeholder="bKash / Nagad: 01XXXXXXXXX (personal). Cash accepted in class."
              onChange={(event) => update({ paymentInstructions: event.target.value })}
            />
          </Field>

          <div className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-[11.5px] leading-relaxed text-muted">
            <CheckCircle2 className="size-4 shrink-0 text-brand" aria-hidden />
            Changes are only saved when you press “Save profile”.
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
