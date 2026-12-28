import { useSearchParams } from "react-router-dom";

/** The open tab, kept in the URL so the Back button returns to it. `first` is the tab shown when the URL has none. */
export function useUrlTab<T extends string>(first: T, param = "tab") {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = (searchParams.get(param) as T | null) ?? first;
  const setTab = (next: T) => {
    if (next === tab) return;
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === first) params.delete(param);
      else params.set(param, next);
      return params;
    });
  };
  return [tab, setTab] as const;
}
