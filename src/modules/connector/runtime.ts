import { loadConfig } from '../../config/loader.js';
import { devEmail } from '../../access/dev-identity.js';
import { resolveAccess } from '../../access/resolver.js';

import { PostgresAdapter } from '../../adapters/postgres/adapter.js';
import { CursorSigner } from '../../query/cursor.js';
import { RecordQueries } from '../../query/records.js';
import { ReportQueries } from '../../query/reports.js';
import { ToolCalls } from './tool-call.js';

const email = devEmail(process.env);
export const config = loadConfig();
export const access = resolveAccess(config, email);
export const database = new PostgresAdapter(config.connection);
export const records = new RecordQueries(config, database, new CursorSigner());
export const reports = await ReportQueries.create(config, database);
export const calls = new ToolCalls(config, access);
