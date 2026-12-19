# Local access control

Each stdio process takes its caller from `DBC_DEV_USER_EMAIL`. The resolver maps ASCII email letters to lowercase for both identity and configuration. Startup rejects configured users whose addresses collide after normalization. An unknown user sees an empty entity list. When a configured user lacks a required row-policy attribute, tool calls fail closed and the query log records the denial.

| Rule | Enforcement | Acceptance evidence |
| --- | --- | --- |
| Entity visibility | Discovery lists the role's configured entities and joins. Record queries check the same allowlist. Denied and unknown entities share a public error. | Finance, support, ops, unknown email, case variants, whitespace and lookalike entity names. |
| Row visibility | Search, lookup and aggregate bind trusted row predicates alongside request filters. Each join restricts both the target and the parent lookup. | East/West IDs, mixed-region and null filters, related collections, regional group counts, oversized pages. |
| Field visibility | SQL projection omits hidden fields and applies masks. Hidden and masked fields cannot serve as filter, sort, grouping or metric inputs. Discovery reflects these restrictions. | Tax ID, support's customer creation date, phone probes, returned phone suffixes and joined rows. |
| Continuations | Record queries bind cursors to the caller, role, entity and query shape. | Reuse of a West user's cursor and an East cursor from a different entity. |
| Named reports | Report admission checks the role. Reviewed SQL receives the caller's bound region and typed report parameters. | East overdue jobs and technician counts compared with independent PostgreSQL reads, denied report IDs and instruction-like strings. |

The [acceptance suite](../tests/acceptance/access-control.test.ts) runs the compiled tools through real MCP stdio clients, one server per identity. For each request it checks the response, the audit event and the observed SQL. Scoped reads must bind region 1 on every protected scan. Cases denied before execution must issue zero data statements. A West primary key and a missing key each execute one scoped lookup and return the same error.

**Limits.** The local dev identity assumes control of the server environment. Masking protects tool output and still reveals the configured suffix. Engineers must review named report joins, predicates, aliases and expressions. Startup plan and column checks cannot prove report authorization.
