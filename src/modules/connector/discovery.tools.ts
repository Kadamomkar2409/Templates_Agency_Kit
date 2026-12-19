import { ToolDecorator as Tool, z } from '@nitrostack/core';
import { describeEntity, listEntities } from './discovery.js';
import { guidance } from './tool-call.js';
import { calls, config } from './runtime.js';

const listInput = z.object({}).strict('Invalid tool arguments');
const describeInput = z.object({ entity: z.string() }).strict('Invalid tool arguments');

export class DiscoveryTools {
  @Tool({ name: 'list_entities', description: 'List visible entities and fields.' + guidance, inputSchema: listInput })
  list(input: z.infer<typeof listInput>) {
    return calls.run('list_entities', listInput, input, ctx => listEntities(config, ctx));
  }

  @Tool({ name: 'describe_entity', description: 'Describe visible fields, filters, sorts and joins.' + guidance, inputSchema: describeInput })
  describe(input: z.infer<typeof describeInput>) {
    return calls.run('describe_entity', describeInput, input, (ctx, args) => describeEntity(config, ctx, args.entity));
  }
}
