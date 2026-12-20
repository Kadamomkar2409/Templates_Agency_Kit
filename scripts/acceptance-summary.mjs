import { accessSync } from 'node:fs';
import { URL } from 'node:url';
import process from 'node:process';

const checks = [
  [1,'Role, row and field access','Passed',['tests/acceptance/access-control.test.ts']],
  [2,'Parameter binding','Passed',['tests/integration/aggregate-related.test.ts','tests/integration/reports.test.ts']],
  [3,'Truncation and cursor paging','Passed',['tests/integration/record-queries.test.ts']],
  [4,'Million-row latency','Passed',['docs/PERF_RESULTS.md']],
  [5,'Claude and ChatGPT','Pending (manual)',['docs/MANUAL_TESTS.md']],
  [6,'Second client in under 4h','Pending (manual)',['docs/CLIENT_WALKTHROUGH.md']],
];

process.stdout.write('PRD | Acceptance test | Recorded status | Evidence or manual worksheet\n');
for (const [number, label, status, paths] of checks) {
  for (const path of paths) accessSync(new URL('../' + path, import.meta.url));
  process.stdout.write([number,label,status,paths.join(', ')].join(' | ') + '\n');
}
