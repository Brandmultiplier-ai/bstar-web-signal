const PAGE_SIZE = 1000;
/** Stops a server that ignores Range from looping. 100k rows is past any property we store. */
const MAX_PAGES = 100;

type Page<T> = {
  data: T[] | null;
  error: { message: string; code?: string } | null;
};

/**
 * PostgREST returns at most 1000 rows unless the caller asks for the next
 * page. All time on page and query tables is larger than that, so a single
 * select would drop the rest of the impressions, pageviews, and sessions.
 * `range` replaces the previous window, so the same builder can be reused.
 */
export async function readAllRows<T>(
  query: { range: (from: number, to: number) => PromiseLike<Page<T>> },
  pageSize = PAGE_SIZE,
): Promise<Page<T>> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) return { data: rows, error: null };
  }
  return {
    data: null,
    error: { message: "This range has more stored rows than one read can return." },
  };
}
