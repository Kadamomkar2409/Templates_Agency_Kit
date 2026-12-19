import { ToolDecorator as Tool, z } from '@nitrostack/core';
import { describeEntity, listEntities } from './discovery.js';
import { access, config } from './runtime.js';

const listInput = z.object({}).strict('Invalid tool arguments');
const describeInput = z.object({ entity: z.string() }).strict('Invalid tool arguments');

export class DiscoveryTools {
  @Tool({ name: 'list_entities', description: 'List visible entities and fields.', inputSchema: listInput })
  list(input: z.infer<typeof listInput>) {
    listInput.parse(input);
    return listEntities(config, access);
  }

  @Tool({ name: 'describe_entity', description: 'Describe visible fields, filters, sorts and joins.', inputSchema: describeInput })
  describe(input: z.infer<typeof describeInput>) {
    return describeEntity(config, access, describeInput.parse(input).entity);
  }
}
