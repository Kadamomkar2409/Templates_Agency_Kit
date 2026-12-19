import { Module } from '@nitrostack/core';
import { DiscoveryTools } from './discovery.tools.js';

@Module({ name: 'connector', controllers: [DiscoveryTools] })
export class ConnectorModule {}
