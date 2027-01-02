import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { ClassFeeSetup } from '../components/classes/ClassFeeSetup';
import { useApp } from '../state/AppContext';
import { db } from '../lib/db';
import { classFeeKey, readClassFees, saveClassFees } from '../lib/classFees';
import { parseMoney } from '../lib/money';

/**
 * One fee for each class. The teacher sets it here once; every student of the
 * class gets it automatically, so no student ever types a fee for themselves.
 */
export default function ClassFees() {
  const { toast } = useApp();
  const classes = useLiveQuery(() => db.classes.toArray(), []);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  const names = useMemo(
    () =>
      [...(classes ?? [])]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((row) => row.name),
    [classes],
  );

  const saved = useMemo(() => {
    const fees = readClassFees();
    const next: Record<string, string> = {};
    for (const name of names) {
      const fee = fees[classFeeKey(name)];
      next[name] = fee ? String(fee) : '';
    }
    return next;
    // `classes` is the trigger: the saved fees must be re-read when it changes.
  }, [classes, names]);

  const value = draft ?? saved;

  const timerRef = useRef<number | null>(null);
  const latestDraft = useRef<Record<string, string> | null>(null);
  latestDraft.current = draft;

  const flush = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const current = latestDraft.current;
    if (current === null) return;
    saveClassFees(names.map((name) => ({ name, fee: parseMoney(current[name] ?? '') })));
    // Keep the box mounted so typing never loses focus or closes the phone
    // keyboard. The draft stays as the shown value.
    latestDraft.current = null;
  };

  useEffect(() => {
    if (draft === null) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      flush();
      toast('Class fees saved.');
    }, 600);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [draft]);

  useEffect(() => {
    return () => {
      flush();
    };
  }, []);

  return (
    <div>
      <PageHeader
        title="Change class fees"
        description="The fee every student of a class pays each month. New students get it by themselves. Fees save on their own."
      />

      <Card>
        <CardHeader
          title="Monthly fee for each class"
          subtitle="Type the first fee and the empty classes follow it"
          action={<Wallet className="size-4 text-brand" aria-hidden />}
        />
        <CardBody>
          {classes ? (
            <ClassFeeSetup
              names={names}
              value={value}
              onChange={setDraft}
            />
          ) : (
            <div className="h-24 animate-pulse rounded-xl border border-line bg-surface" />
          )}
          <p className="mt-3 rounded-xl border border-brand/20 bg-brand-soft/50 px-3 py-2 text-[11.5px] leading-snug text-ink-soft">
            Students cannot type their own fee. A student who joins a class gets that class's fee
            automatically.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
