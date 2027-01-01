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

export const useFormDraft = (key, initialValue) => {
  const storageKey = `${DRAFT_PREFIX}${key}`;
  const [values, setValues] = useState(() => readDraft(storageKey, initialValue));

  useEffect(() => {
    setValues(readDraft(storageKey, initialValue));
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
    }
  }, [storageKey, values]);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
    }
    setValues(initialValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [values, setValues, clearDraft];
};

export default useFormDraft;
