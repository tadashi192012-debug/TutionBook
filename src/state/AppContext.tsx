import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, loadSettings, onSaved } from '../lib/db';
import { currentMonth, isValidMonth, normalizeMonth } from '../lib/date';
import { saveSettings } from '../lib/repo';
import type { AppSettings } from '../lib/types';
import { usePersistentState } from '../hooks/usePersistentState';

type ToastVariant = 'success' | 'error' | 'info';

interface AppContextValue {
  settings: AppSettings | null;
  settingsLoaded: boolean;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  /** Kept for call sites: only failures are reported, and they render inline. */
  toast: (message: string, variant?: ToastVariant) => void;
  /** Latest failure, shown as an inline note on the page — never a popup. */
  notice: { id: number; message: string } | null;
  dismissNotice: () => void;
  /** Selected working month, remembered across visits. */
  month: string;
  setMonth: (month: string) => void;
  /** The dashboard's chart board, folded away until the tutor asks for it back. */
  chartHidden: boolean;
  setChartHidden: (hidden: boolean) => void;
  lastSavedAt: number;
  dbError: string | null;
  dismissDbError: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const settings = useLiveQuery(() => db.settings.get('app'), []);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [notice, setNotice] = useState<{ id: number; message: string } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState(0);
  const [dbError, setDbError] = useState<string | null>(null);
  const [storedMonth, setStoredMonth] = usePersistentState<string>('hishab:month', currentMonth());
  // A value written by an older build (or a half-finished native picker) is
  // never trusted: the app always works on a real YYYY-MM.
  const month = isValidMonth(storedMonth) ? storedMonth : currentMonth();
  const setMonth = useCallback(
    (next: string) => {
      const clean = normalizeMonth(next);
      if (clean) setStoredMonth(clean);
    },
    [setStoredMonth],
  );
  const [chartHidden, setChartHiddenState] = useState(false);
  const setChartHidden = useCallback(
    (hidden: boolean) => setChartHiddenState((current) => (current === hidden ? current : hidden)),
    [],
  );
  const noticeId = useRef(0);

  useEffect(() => {
    let active = true;
    loadSettings()
      .catch((error: unknown) => {
        setDbError(
          error instanceof Error
            ? `Local database unavailable: ${error.message}`
            : 'Local database unavailable in this browser.',
        );
      })
      .finally(() => {
        if (active) setSettingsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => onSaved(setLastSavedAt), []);

  const toast = useCallback((message: string, variant: ToastVariant = 'success') => {
    // Nothing pops up. Confirmations are silent because the screen already
    // shows what changed; a failure is written into the page as an inline note.
    if (variant !== 'error') return;
    noticeId.current += 1;
    setNotice({ id: noticeId.current, message });
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    try {
      await saveSettings(patch);
    } catch (error) {
      setDbError(error instanceof Error ? error.message : 'Could not save settings.');
      throw error;
    }
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      settings: settings ?? null,
      settingsLoaded,
      updateSettings,
      toast,
      notice,
      dismissNotice: () => setNotice(null),
      month,
      setMonth,
      chartHidden,
      setChartHidden,
      lastSavedAt,
      dbError,
      dismissDbError: () => setDbError(null),
    }),
    [
      settings,
      settingsLoaded,
      updateSettings,
      toast,
      notice,
      month,
      setMonth,
      chartHidden,
      setChartHidden,
      lastSavedAt,
      dbError,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
