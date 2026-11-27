import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { readNight } from '../src/digest/types.js';

const baseConfig = {
  adapter: 'shim',
  installed: '2026-10-29T14:06:00+01:00',
  beatEverySeconds: 60,
};

const NIGHT_OK = '2026-06-15';
const NIGHT_EMPTY = '2026-06-16';
const NIGHT_MISSING = '2026-06-17';

describe('digest routes', () => {
  let runsDir: string;

  afterEach(() => {
    if (runsDir) rmSync(runsDir, { recursive: true, force: true });
    delete process.env.LANE_MARKER;
  });

  function app() {
    return createApp({ ...baseConfig, runsDir });
  }

  function writeNightWithJobsAndBadLine() {
    const body = [
      '{"at":"2026-06-15T10:00:00+01:00","job":"beta/task","status":"ok","owner":null}',
      'not valid json',
      '{"at":"2026-06-15T11:00:00+01:00","job":"alpha/task","status":"retry","owner":"lane-07"}',
    ].join('\n');
    writeFileSync(join(runsDir, `${NIGHT_OK}.jsonl`), body);
  }

  describe('GET /digest/:night', () => {
    it('returns 200 with both job names when the night has two jobs and one bad line', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeNightWithJobsAndBadLine();
      process.env.LANE_MARKER = 'TEST-MARKER';

      const res = await app().request(`/digest/${NIGHT_OK}`);
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(res.status).not.toBe(500);
      expect(html).toContain('TEST-MARKER');
      expect(html).toContain('alpha/task');
      expect(html).toContain('beta/task');

      const expected = readNight(runsDir, NIGHT_OK);
      const jsonRes = await app().request(`/api/digest/${NIGHT_OK}`);
      const json = await jsonRes.json();
      expect(json.rows.map((row: { job: string }) => row.job)).toEqual(
        expected?.rows.map((row) => row.job),
      );
    });

    it('returns 404 when the night file is missing', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));

      const res = await app().request(`/digest/${NIGHT_MISSING}`);
      expect(res.status).toBe(404);
    });

    it('returns 200 with nothing ran when the night file is empty', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeFileSync(join(runsDir, `${NIGHT_EMPTY}.jsonl`), '');

      const res = await app().request(`/digest/${NIGHT_EMPTY}`);
      const html = await res.text();

      expect(res.status).toBe(200);
      expect(html).toContain('nothing ran');
    });

    it('does not return 500 for a night with a bad line', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeNightWithJobsAndBadLine();

      const res = await app().request(`/digest/${NIGHT_OK}`);
      expect(res.status).toBe(200);
      expect(res.status).not.toBe(500);
    });
  });

  describe('GET /api/digest/:night', () => {
    it('returns 200 with reader output when the night has two jobs and one bad line', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeNightWithJobsAndBadLine();

      const res = await app().request(`/api/digest/${NIGHT_OK}`);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(res.status).not.toBe(500);
      expect(body).toEqual(readNight(runsDir, NIGHT_OK));
      expect(body.rows).toHaveLength(2);
      expect(body.rows.map((row: { job: string }) => row.job)).toEqual(['alpha/task', 'beta/task']);
      expect(body.badLines).toBe(1);

      const pageRes = await app().request(`/digest/${NIGHT_OK}`);
      const html = await pageRes.text();
      for (const row of body.rows) {
        expect(html).toContain(row.job);
      }
    });

    it('returns 404 when the night file is missing', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));

      const res = await app().request(`/api/digest/${NIGHT_MISSING}`);
      expect(res.status).toBe(404);
    });

    it('returns 200 with empty rows when the night file is empty', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeFileSync(join(runsDir, `${NIGHT_EMPTY}.jsonl`), '');

      const res = await app().request(`/api/digest/${NIGHT_EMPTY}`);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual(readNight(runsDir, NIGHT_EMPTY));
      expect(body.rows).toHaveLength(0);
      expect(body.empty).toBe(true);
    });

    it('does not return 500 for a night with a bad line', async () => {
      runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-route-'));
      writeNightWithJobsAndBadLine();

      const res = await app().request(`/api/digest/${NIGHT_OK}`);
      expect(res.status).toBe(200);
      expect(res.status).not.toBe(500);
    });
  });
});