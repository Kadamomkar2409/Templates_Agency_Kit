// Loaded only by the acceptance client's child process. Keep SQL and numeric policy slots,
// never caller strings, connection details, tokens or result rows.
import process from 'node:process';
import { channel } from 'node:diagnostics_channel';
import { appendFileSync } from 'node:fs';

channel('nitrostack.connector.postgres.query').subscribe(({ sql, parameters }) => {
  const numbers = parameters.map(value => typeof value === 'number' ? value : null);
  appendFileSync(process.env.TEST_SQL_TRACE, JSON.stringify({ sql, numbers }) + '\n');
});
