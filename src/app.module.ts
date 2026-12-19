import { McpApp, Module } from '@nitrostack/core';
import { CONNECTOR_CONFIG } from './config/loader.js';

import { PostgresAdapter } from './adapters/postgres/adapter.js';
import { CursorSigner } from './query/cursor.js';
import { REPORT_QUERIES, ReportQueries } from './query/reports.js';
import { RecordQueries } from './query/records.js';

import { config } from './modules/connector/runtime.js';
import { ConnectorModule } from './modules/connector/connector.module.js';

export const database = new PostgresAdapter(config.connection);
const records = new RecordQueries(config, database, new CursorSigner());
const reports = await ReportQueries.create(config, database);

@McpApp({
  module: AppModule,
  server: { name: 'private-connectors', version: '1.0.0' },
})
@Module({
  name: 'app',
  imports: [ConnectorModule],
  providers: [{ provide: CONNECTOR_CONFIG, useValue: config }, { provide: PostgresAdapter, useValue: database },
    { provide: RecordQueries, useValue: records }, { provide: REPORT_QUERIES, useValue: reports }],
})
export class AppModule {}
