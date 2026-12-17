import 'dotenv/config';
import { existsSync } from 'node:fs';
import { link, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConnection, loadEntities } from '../config/loader.js';
import { PostgresAdapter } from '../adapters/postgres/adapter.js';
import { buildDraft } from './entity-draft.js';

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    force: { type: 'boolean' }, output: { type: 'string' },
  } });
  const paths = [...positionals, ...(values.output ? [values.output] : [])];
  if (paths.length !== 1 || !paths[0]) throw new Error('Usage: npm run introspect -- <output-file> [--force]');
  const output = resolve(paths[0]);
  const directory = process.env.DBC_CONFIG_DIR ?? './config';
  const adapter = new PostgresAdapter(loadConnection(directory));
  try {
    const previous = existsSync(join(directory, 'entities.json')) ? loadEntities(directory).entities : {};
    const { draft, warnings } = buildDraft(await adapter.introspect(), previous);
    const temporary = await mkdtemp(join(dirname(output), '.dbc-draft-'));
    try {
      const file = join(temporary, 'entities.json');
      await writeFile(file, JSON.stringify(draft, null, 2) + '\n');
      if (values.force) await rename(file, output);
      else await link(file, output); // Atomic no-replace, including symlinks and concurrent writers.
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error('Output exists; pass --force to replace it', { cause: error });
      }
      throw error;
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
    for (const warning of warnings) console.warn(warning);
    console.log(`Wrote draft with ${Object.keys(draft.entities).length} entities. Review before activation.`);
  } finally {
    await adapter.close();
  }
}
main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
