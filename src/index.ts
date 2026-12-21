import 'dotenv/config';
import { NitroStackServer, type Resource } from '@nitrostack/core';
import { transportMode } from './access/http-identity.js';
import { AppModule } from './app.module.js';
import { ConnectorModule } from './modules/connector/connector.module.js';
import { database } from './modules/connector/runtime.js';

// Core also registers a spillover template during construction. This connector serves bounded tools only.
class ConnectorServer extends NitroStackServer {
  override resource(resource: Resource): this {
    if (resource.uri === 'resource://data-spillover/{id}') return this;
    return super.resource(resource);
  }
}

process.env.NITROSTACK_APP_MODE ??= process.env.APP_MODE ?? 'universal';
await database.connect();
const server = new ConnectorServer({ name: 'private-connectors', version: '1.0.0', protocolVersion: '2025-11-25' });
server.module(AppModule).module(ConnectorModule);
if (transportMode() === 'http') {
  const { startHttp } = await import('./auth/http.js');
  await startHttp(server);
} else {
  await server.start({ transport: 'stdio' });
}
