import { useCallback, useEffect, useState } from "react";

const DRAFT_PREFIX = "gigarmour_draft:";

const readDraft = (storageKey, initialValue) => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return initialValue;
    const parsed = JSON.parse(raw);
    if (
      initialValue &&
      typeof initialValue === "object" &&
      !Array.isArray(initialValue) &&
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return { ...initialValue, ...parsed };
    }
    return parsed;
  } catch {
    return initialValue;
  }
};

/**
 * Lightweight localStorage draft persistence hook keyed by route/form.
 * Restores unsaved inputs after an accidental page refresh (F5) and clears on submit.
 */
export const useFormDraft = (key, initialValue) => {
  const storageKey = `${DRAFT_PREFIX}${key}`;
  const [values, setValues] = useState(() => readDraft(storageKey, initialValue));

  useEffect(() => {
    setValues(readDraft(storageKey, initialValue));
    // Re-sync only when draft key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    try {
      const isEmpty =
        values == null ||
        values === "" ||
        (typeof values === "object" &&
          !Array.isArray(values) &&
          Object.values(values).every((v) => v === "" || v == null));

      if (isEmpty) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(values));
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [storageKey, values]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
    setValues(initialValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [values, setValues, clearDraft];
};

export default useFormDraft;
