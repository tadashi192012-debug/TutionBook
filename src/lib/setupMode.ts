import { useSyncExternalStore } from 'react';

/**
 * The book setup replaces the top bar with its own back button and progress
 * line. The setup lives inside a page, so it tells the shell directly: while
 * one setup screen is mounted, the month calendar and the menu stay hidden.
 */
let openCount = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

/** Call from a setup screen. Returns the cleanup for its unmount. */
export function beginSetup(): () => void {
  openCount += 1;
  emit();
  return () => {
    openCount = Math.max(0, openCount - 1);
    emit();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => openCount > 0;

export function useSetupOpen(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
