interface Searchable {
  label: string;
  words?: readonly string[];
}

export function match<T extends Searchable>(items: readonly T[], input: string): T[] {
  const query = input.trim().toLowerCase();
  if (!query) return [...items];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const values = [item.label, ...(item.words ?? [])].map((value) => value.toLowerCase());
    if (
      values.some(
        (value) =>
          value.startsWith(query) ||
          value.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(query)),
      )
    )
      starts.push(item);
    else if (values.some((value) => value.includes(query))) contains.push(item);
  }
  return [...starts, ...contains];
}
