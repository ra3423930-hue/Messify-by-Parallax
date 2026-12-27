import { useCallback, useEffect, useState } from "react";
import { describeError } from "../../lib/messages";

const PAGE = 1000; // Supabase returns at most this many rows at a time

// Reads every row of a query. "query" must be defined outside the component.
export function useRows(query) {
  const [state, setState] = useState({ rows: null, error: "" });

  const reload = useCallback(async () => {
    const rows = [];
    for (;;) {
      const { data, error } = await query().range(rows.length, rows.length + PAGE - 1);
      if (error) {
        setState((old) => ({ ...old, error: describeError(error) }));
        return;
      }
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    setState({ rows, error: "" });
  }, [query]);

  useEffect(() => {
    async function load() {
      await reload();
    }
    load();
  }, [reload]);

  return { ...state, reload };
}
