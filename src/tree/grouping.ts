export interface FlagLike {
  readonly key: string;
}

export type FlagTreeEntry<T extends FlagLike> =
  | { readonly kind: 'group'; readonly prefix: string; readonly flags: readonly T[] }
  | { readonly kind: 'flag'; readonly flag: T };

export interface SplitFlagKey {
  readonly prefix: string;
  readonly rest: string;
}

/** Split `tienda-carro` on `-` into prefix `tienda` + rest `carro`. */
export function splitFlagKey(key: string, separator: string): SplitFlagKey | undefined {
  if (separator === '') {
    return undefined;
  }
  const index = key.indexOf(separator);
  if (index <= 0) {
    return undefined;
  }
  const prefix = key.slice(0, index);
  const rest = key.slice(index + separator.length);
  if (rest === '') {
    return undefined;
  }
  return { prefix, rest };
}

/**
 * Group flags that share the segment before the first separator. A prefix
 * becomes a group only when at least two flags use it, so a lone `foo-bar`
 * stays as a normal flat flag. Order follows the first appearance of each
 * flag/group in the source file.
 */
export function groupFlagsByPrefix<T extends FlagLike>(
  flags: readonly T[],
  separator: string,
): FlagTreeEntry<T>[] {
  if (separator === '') {
    return flags.map(flag => ({ kind: 'flag', flag }));
  }

  const prefixByIndex = new Map<number, string>();
  const buckets = new Map<string, T[]>();
  flags.forEach((flag, index) => {
    const split = splitFlagKey(flag.key, separator);
    if (split === undefined) {
      return;
    }
    prefixByIndex.set(index, split.prefix);
    const bucket = buckets.get(split.prefix);
    if (bucket === undefined) {
      buckets.set(split.prefix, [flag]);
    } else {
      bucket.push(flag);
    }
  });

  const eligible = new Set<string>();
  for (const [prefix, bucket] of buckets) {
    if (bucket.length >= 2) {
      eligible.add(prefix);
    }
  }

  const emitted = new Set<string>();
  const entries: FlagTreeEntry<T>[] = [];
  flags.forEach((flag, index) => {
    const prefix = prefixByIndex.get(index);
    if (prefix !== undefined && eligible.has(prefix)) {
      if (!emitted.has(prefix)) {
        emitted.add(prefix);
        entries.push({ kind: 'group', prefix, flags: [...(buckets.get(prefix) ?? [])] });
      }
      return;
    }
    entries.push({ kind: 'flag', flag });
  });
  return entries;
}

/** Short display label for a flag inside a prefix group. */
export function flagLeafLabel(key: string, prefix: string | undefined, separator: string): string {
  if (prefix === undefined) {
    return key;
  }
  const full = prefix + separator;
  return key.startsWith(full) && key.length > full.length ? key.slice(full.length) : key;
}
