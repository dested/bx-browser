// Page sizes by name, for `bx viewport`, `bx check --at` and b.check().

import { CliError } from "./errors.ts";

export interface PageSize {
  width: number;
  height: number;
  dpr?: number;
  touch?: boolean;
}

/** The sizes worth a name: an iPhone, an iPad, and what bx starts with. */
const NAMED: Record<string, PageSize> = {
  phone: { width: 390, height: 844, dpr: 3, touch: true },
  tablet: { width: 820, height: 1180, dpr: 2, touch: true },
  desktop: { width: 1280, height: 800, dpr: 1, touch: false },
};

/** "phone", "tablet", "desktop" or "1440x900"; null when it is none of those. */
export function parseSize(raw: string): PageSize | null {
  const named = NAMED[raw];
  if (named) return named;
  const m = /^(\d{3,4})x(\d{3,4})$/i.exec(raw);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

/** What `--at desktop,phone` names, in order. */
export function parseSizes(names: string[]): (PageSize & { name?: string })[] {
  return names.map((name) => {
    const size = parseSize(name);
    if (size === null) throw new CliError(2, `"${name}" is not a page size: use phone, tablet, desktop or <width>x<height>`);
    return name in NAMED ? { name, ...size } : size;
  });
}
