/** Posizioni a pari merito: 1, 1, 3. Le righe arrivano già ordinate. */
export function withSharedRank<T>(rows: T[], valueOf: (row: T) => number | string) {
  let previous: number | string | undefined;
  let rank = 0;
  return rows.map((row, index) => {
    const value = valueOf(row);
    if (index === 0 || value !== previous) rank = index + 1;
    previous = value;
    return { row, rank };
  });
}
