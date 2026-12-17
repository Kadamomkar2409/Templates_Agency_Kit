import { ConfigModule, McpApp, Module } from '@nitrostack/core';

@McpApp({
  module: AppModule,
  server: { name: 'private-connectors', version: '1.0.0' },
})
@Module({
  name: 'app',
  imports: [ConfigModule.forRoot()],
})
export class AppModule {}
