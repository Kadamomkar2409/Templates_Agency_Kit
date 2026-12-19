import 'dotenv/config';
import { McpApplicationFactory } from '@nitrostack/core';
import { AppModule, database } from './app.module.js';

await database.connect();
const server = await McpApplicationFactory.create(AppModule);
await server.start({ transport: 'stdio' });
