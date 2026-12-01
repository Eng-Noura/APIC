"use client";
import * as React from "react";

/**
 * useState that remembers its value in this browser (a preference, e.g. which Part List table was open).
 * Only for components that are first drawn in the browser after data has loaded, so nothing is read during server rendering.
 */
export function usePersistentState<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = React.useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = React.useCallback((next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode / full: the choice just is not remembered */ }
      return v;
    });
  }, [key]);
  return [value, set];
}
