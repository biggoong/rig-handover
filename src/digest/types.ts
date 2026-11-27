import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type RunStatus = 'ok' | 'retry' | 'fail';

export type DigestRow = {
  job: string;
  owner: string | null;
  runs: number;
  retries: number;
  lastStatus: RunStatus;
  lastError: string | null;
  firstAt: string;
  lastAt: string;
};

export type StatusCounts = { ok: number; retry: number; fail: number };

export type NightDigest = {
  rows: DigestRow[];
  badLines: number;
  counts: StatusCounts;
  empty: boolean;
};

const NIGHT = /^\d{4}-\d{2}-\d{2}$/;

type ParsedLine = {
  at: string;
  job: string;
  status: RunStatus;
  owner: string | null;
  error?: string;
};

function parseLine(line: string): ParsedLine | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.at !== 'string' || typeof row.job !== 'string') return null;
  if (row.status !== 'ok' && row.status !== 'retry' && row.status !== 'fail') return null;
  if (row.owner !== null && typeof row.owner !== 'string') return null;
  if (row.error !== undefined && typeof row.error !== 'string') return null;
  return {
    at: row.at,
    job: row.job,
    status: row.status,
    owner: row.owner,
    ...(typeof row.error === 'string' ? { error: row.error } : {}),
  };
}

export function readNight(runsDir: string, night: string): NightDigest | null {
  if (!NIGHT.test(night)) return null;
  const path = join(runsDir, `${night}.jsonl`);
  if (!existsSync(path)) return null;

  const text = readFileSync(path, 'utf8');
  if (text.trim() === '') {
    return { rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 }, empty: true };
  }

  const byJob = new Map<string, DigestRow>();
  let badLines = 0;
  const counts: StatusCounts = { ok: 0, retry: 0, fail: 0 };

  for (const line of text.split('\n')) {
    if (line === '') continue;
    const parsed = parseLine(line);
    if (!parsed) {
      badLines += 1;
      continue;
    }
    counts[parsed.status] += 1;
    const prev = byJob.get(parsed.job);
    if (!prev) {
      byJob.set(parsed.job, {
        job: parsed.job,
        owner: parsed.owner,
        runs: 1,
        retries: parsed.status === 'retry' ? 1 : 0,
        lastStatus: parsed.status,
        lastError: parsed.error ?? null,
        firstAt: parsed.at,
        lastAt: parsed.at,
      });
      continue;
    }
    prev.runs += 1;
    if (parsed.status === 'retry') prev.retries += 1;
    prev.owner = parsed.owner;
    prev.lastStatus = parsed.status;
    prev.lastError = parsed.error ?? null;
    prev.lastAt = parsed.at;
  }

  const rows = [...byJob.values()].sort((a, b) => (a.job < b.job ? -1 : a.job > b.job ? 1 : 0));
  return { rows, badLines, counts, empty: false };
}
