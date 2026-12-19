import { Module } from '@nitrostack/core';
import { CONNECTOR_CONFIG } from './config/loader.js';

import { PostgresAdapter } from './adapters/postgres/adapter.js';
import { REPORT_QUERIES } from './query/reports.js';
import { RecordQueries } from './query/records.js';

import { config, database, records, reports } from './modules/connector/runtime.js';
@Module({
  name: 'app',
  providers: [{ provide: CONNECTOR_CONFIG, useValue: config }, { provide: PostgresAdapter, useValue: database },
    { provide: RecordQueries, useValue: records }, { provide: REPORT_QUERIES, useValue: reports }],
})
export class AppModule {}
