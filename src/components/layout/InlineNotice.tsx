import { AlertTriangle, X } from 'lucide-react';
import { useApp } from '../../state/AppContext';

/**
 * Failure note. It is fixed to the top of the screen and sits above every
 * dialog and sheet, so a message is never hidden behind a backdrop.
 * Confirmations stay silent — the screen already shows what changed.
 */
export function InlineNotice() {
  const { dbError, dismissDbError, notice, dismissNotice } = useApp();
  const message = dbError ?? notice?.message ?? null;
  if (!message) return null;

  const storageProblem = Boolean(dbError);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[85] flex justify-center px-3 pt-2.5">
      <div
        role="alert"
        className="pointer-events-auto notice-in flex w-full max-w-[460px] items-start gap-2.5 rounded-2xl border border-danger/30 bg-surface px-3.5 py-2.5 text-[12.5px] text-danger shadow-[0_18px_40px_-18px_rgba(9,61,45,0.55)]"
      >
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">
            {storageProblem ? 'Storage problem' : 'That did not work'}
          </p>
          <p className="mt-0.5 leading-snug">{message}</p>
          {storageProblem ? (
            <p className="mt-1 leading-snug">
              Your records are still in this browser. Export a backup from Backup before clearing
              anything.
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={storageProblem ? dismissDbError : dismissNotice}
          className="tap grid size-6 shrink-0 place-items-center rounded-full bg-danger-soft hover:bg-danger/15"
          aria-label="Dismiss message"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
