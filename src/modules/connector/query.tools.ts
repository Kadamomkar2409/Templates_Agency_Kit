import { ToolDecorator as Tool, Widget, z } from '@nitrostack/core';
import { aggregateRequest, lookup, search } from '../../query/records.js';
import { calls, records, reports } from './runtime.js';
import { filterGuidance, guidance } from './tool-call.js';

const report = z.object({ report_id: z.string(), params: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])) }).strict();

export class QueryTools {
  @Widget('result-table')
  @Tool({ name: 'search_records', description: 'Search visible rows using allowed filters and sorts. Request up to 100 rows and pass next_cursor to continue.' + filterGuidance, inputSchema: search })
  search(input: z.infer<typeof search>) {
    return calls.run('search_records', search, input, (ctx, args) => records.searchRecords(ctx, args));
  }

  @Widget('record-card')
  @Tool({ name: 'get_record', description: 'Look up one visible record by entity and id, including permitted related records.' + guidance, inputSchema: lookup })
  get(input: z.infer<typeof lookup>) {
    return calls.run('get_record', lookup, input, (ctx, args) => records.getRecord(ctx, args));
  }

  @Tool({ name: 'aggregate', description: 'Group visible rows by up to two allowed fields. Choose count, sum, avg, min, or max.' + filterGuidance, inputSchema: aggregateRequest })
  aggregate(input: z.infer<typeof aggregateRequest>) {
    return calls.run('aggregate', aggregateRequest, input, (ctx, args) => records.aggregate(ctx, args));
  }

  @Widget('result-table')
  @Tool({ name: 'run_report', description: 'Run an approved report by ID with its declared parameters and your role and region restrictions.' + guidance, inputSchema: report })
  report(input: z.infer<typeof report>) {
    return calls.run('run_report', report, input, (ctx, args) => reports.run_report(ctx, args.report_id, args.params));
  }
}
