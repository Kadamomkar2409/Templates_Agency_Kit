import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

for (const condition of ['missing', 'short']) {
  test('server rejects ' + condition + ' cursor signing secret before serving', t => {
    const dir = mkdtempSync(join(tmpdir(), 'dbc-startup-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const env: NodeJS.ProcessEnv = { ...process.env, DOTENV_CONFIG_PATH: join(dir, '.env') };
    if (condition === 'missing') delete env.DBC_CURSOR_SECRET;
    else env.DBC_CURSOR_SECRET = 'x'.repeat(31);
    const run = spawnSync(process.execPath, ['--import','tsx','src/index.ts'], { env, encoding: 'utf8', timeout: 15000 });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /DBC_CURSOR_SECRET must contain at least 32 characters/);
  });
}
