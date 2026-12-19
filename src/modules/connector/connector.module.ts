import { Module } from '@nitrostack/core';
import { DiscoveryTools } from './discovery.tools.js';

import { QueryTools } from './query.tools.js';

@Module({ name: 'connector', controllers: [DiscoveryTools, QueryTools] })
export class ConnectorModule {}
