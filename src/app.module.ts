import { ConfigModule, McpApp, Module } from '@nitrostack/core';
import { CONNECTOR_CONFIG, loadConfig } from './config/loader.js';

@McpApp({
  module: AppModule,
  server: { name: 'private-connectors', version: '1.0.0' },
})
@Module({
  name: 'app',
  imports: [ConfigModule.forRoot()],
  providers: [{ provide: CONNECTOR_CONFIG, useValue: loadConfig() }],
})
export class AppModule {}
