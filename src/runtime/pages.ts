// Reading a whole table through an API that hands back at most 1,000 rows a request. The product screens library is
// close to that on its own, and a video's own media is read together with it, so one request would drop rows quietly.

/** The most rows one request returns. */
export const PAGE = 1000;

interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/** Every row of a query, page by page. `page` must sort by something unique (end with id), or rows can repeat or go missing. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}
