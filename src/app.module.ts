import { McpApp, Module } from '@nitrostack/core';
import { CONNECTOR_CONFIG, loadConfig } from './config/loader.js';

import { PostgresAdapter } from './adapters/postgres/adapter.js';

const config = loadConfig();
export const database = new PostgresAdapter(config.connection);

@McpApp({
  module: AppModule,
  server: { name: 'private-connectors', version: '1.0.0' },
})
@Module({
  name: 'app',
  providers: [{ provide: CONNECTOR_CONFIG, useValue: config }, { provide: PostgresAdapter, useValue: database }],
})
export class AppModule {}
