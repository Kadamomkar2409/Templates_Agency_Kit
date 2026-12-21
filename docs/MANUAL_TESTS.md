# Acceptance 5 · MCP client interoperability

**Pending human verification.** Earlier local Claude Desktop use is recorded in traceability. Capture a repeatable two-identity session below. The FieldOps fixture has tickets, jobs and invoices; it has no order entity.

1. Start the local fixture, build the server and configure Claude Desktop from the [Windows stdio example](RUNBOOK.md#claude-desktop-on-windows). Set DBC_DEV_USER_EMAIL to admin@fieldops.example. Local identity selection takes the place of an interactive login for stdio.
2. Fully quit and reopen Desktop. Start a fresh conversation. Ask it to call list_entities and describe_entity for customer. Check the actual tool calls and arguments. Look for five admin entities, unmasked phone and no tax_id.
3. Ask **“Which jobs for Acme are overdue?”** Confirm run_report overdue_jobs receives customer_name Acme. Inspect the returned customer and due dates and the truncated indicator if present.
4. Ask **“Show the last ten unpaid invoices over $5,000.”** Confirm search_records uses invoice, status eq unpaid, amount gt 5000, issued_at descending and limit 10. Check amounts, dates and count.
5. Ask **“How many open tickets does each technician have this week?”** Confirm grouping by technician_id, count, status open and the intended week boundary on opened_at. Record the time zone and date range used. Empty groups are valid for a fixture with no tickets that week.
6. Ask **“Open order 88213.”** Confirm the client does not invent an order or silently substitute a different record. Then ask **“Open ticket 1.”** Verify get_record(ticket,1) and its permitted related lists.
7. Switch DBC_DEV_USER_EMAIL in Desktop's server config to ops.east@fieldops.example. Fully quit and relaunch; start a new conversation. Repeat steps 2–6. Expect customer, technician, job and ticket; customer phone masked, tax_id hidden, invoices denied. Confirm regional reads match region 1. Ask for customer rows filtered to region 2 and expect none. Compare describe_entity(invoice) with describe_entity on an unknown name; the errors should match.
8. Check the query log for the two identities, expected calls and denial. Attach sanitized evidence without database rows, credentials, tokens or cursor values.

| Client / observation | Expected | Actual, tester, date, version and evidence |
| --- | --- | --- |
| Claude Desktop · admin discovery, report and search | Five entities; authorized Acme report and bounded invoice search | Pending |
| Claude Desktop · aggregate and lookup | Correct week and grouping; unsupported order identified; ticket opens | Pending |
| Claude Desktop · ops.east repeat | Four entities; region 1 only; masked phone and denied invoice | Pending |
| Claude Desktop · audit | Correct identities and denied result recorded | Pending |
| ChatGPT · sign-in, six tools and scoped calls | Requires an accessible public HTTPS MCP endpoint and OAuth. This local build has no such endpoint; cannot exercise here. | Pending |
| Overall sign-off | Both clients verified by a human | Pending |
