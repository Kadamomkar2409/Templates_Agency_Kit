# Configure a new PostgreSQL client

Target **200 minutes**, leaving 40 minutes before the four-hour limit. These are planning estimates. An independent engineer records actual elapsed time, including waits, in the [timed worksheet](CLIENT_WALKTHROUGH.md). Arrange client and database-owner availability before the session.

| Done | Minutes | Task and exit condition |
| --- | ---: | --- |
| ☐ | 20 | Agree the business questions, authorized users, regions, prohibited data and approved host. Obtain the signed acceptance below before retrieving client data. |
| ☐ | 25 | Install prerequisites from the README. Create a private client config directory with the five JSON files. Obtain a dedicated PostgreSQL login with read-only session defaults and SELECT on approved tables. Set the URI secret, independent cursor key and DBC_CONFIG_DIR. Configure primary host, database and intended TLS settings. |
| ☐ | 20 | **Introspect first.** Run `npm run introspect -- ./client-entities.draft.json` against the client database. Use a new destination. Compare discovered tables, supported types, single-column primary keys, foreign-key joins and index warnings with the database owner's inventory. |
| ☐ | 35 | Review the draft using the checklist below. Install the approved entity map. Record deliberate exclusions. Verify indexes cover costly filters and ordering before enabling those capabilities. |
| ☐ | 30 | Map verified emails to least-privileged roles and trusted user attributes. Scope every applicable entity and join. Put client timeout, row caps, per-user request budget and logging choices into limits.json. |
| ☐ | 30 | Remove fixture reports. For each needed named report, define typed params, bind values, declare roles and tables, review predicates and projection for every role, and run startup validation. |
| ☐ | 30 | Build and start the connector with the reviewed config. Exercise all six tools. Compare two restricted views, cross-region lookup, joins, masked fields, a permitted report and a denied call. Verify the audit entries. Use authorized test identities. |
| ☐ | 10 | Record sanitized evidence, outstanding risks, reviewer and elapsed time. Hand the approved five files and secret references to the operator. Keep credentials separate. |

### Security review

- [ ] **Leave out** unneeded tables, keyless or unsupported entities, unapproved joins, credentials, tokens, private notes and sensitive identifiers. Inspect free-text columns for unstructured personal information.
- [ ] **Hide** fields a role must never see. Put globally excluded physical columns outside the exposed field map. Check projection, discovery and report outputs, including aliases and expressions.
- [ ] **Mask** only where revealing a suffix is acceptable. Document who can unmask and why. Check masked fields cannot be probed through filters, sorting, grouping or metrics.
- [ ] Map trusted row attributes from user config. Test each region, related lookup and report join with a known permitted and prohibited row. Confirm unknown users get no data.
- [ ] Check that report SQL uses bound parameters and protects every scoped scan. Review row limits, query-log access and timeout behavior. Obtain data-owner approval for the exposed fields and roles.

### Written data-residency acceptance

> On behalf of **[client]**, I authorize **[approved host/model service]** to process connector query results for **[approved purpose and data classes]** under **[approved processing locations and applicable terms]**. I understand that query results pass through the host's model, including when our database and connector run locally. We have reviewed the permitted fields, masks, users and role restrictions and accept this data flow within the stated scope.

Client representative and title: __________ · Signature: __________ · Date: __________

Approved config version: __________ · Client evidence reference: __________
