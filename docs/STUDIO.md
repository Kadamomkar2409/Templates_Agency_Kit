# Exercise the six tools in NitroStack Studio

1. From the repository root, install dependencies with `npm ci`. Configure the local `.env` as described in the README and run `docker compose --env-file .env up -d`. Wait for `docker compose ps` to report healthy Postgres.
2. Set `DBC_DEV_USER_EMAIL=admin@fieldops.example` in the project’s `.env`. Remove any inherited shell or Studio override for that variable so the project file selects the caller.
3. Run `npm run dev` in the repository root and leave it running. The installed `@nitrostack/cli/dist/commands/dev.js` checks for `dist/index.js`, compiles it if missing, then starts TypeScript watch mode. Its ready screen gives the project path for Studio. Open the local NitroStack Studio application separately.
4. Open the displayed project directory in Studio and connect to its local MCP server over stdio. For a command-based connection use `node` with argument `dist/index.js` and the project root as the working directory. The server reads the project’s `.env` on startup.
5. In **Tools**, select **list_entities**, leave the arguments empty (`{}`) and execute. Select **describe_entity**, enter `customer` in the `entity` field and execute. Compare each result with the table below.
6. Disconnect and stop the Studio server process. Change the email in `.env` to the next row, start a fresh Studio stdio connection, and repeat both calls. For ops and support, also describe `invoice` and then an unknown entity. Both calls should return the same error.

| Caller email | Expected list | Expected customer description |
| --- | --- | --- |
| admin@fieldops.example | customer, technician, job, invoice, ticket | Phone is unmasked. Joins include jobs, invoices and tickets. |
| ops.east@fieldops.example | customer, technician, job, ticket | Phone is masked. Joins include jobs and tickets. This user's row policy is region 1. Discovery returns metadata only. |
| support@fieldops.example | customer, ticket | Phone is masked, created_at is omitted, and only the tickets join is visible. |

Every role omits tax_id. Compare the allowed filter and sort lists with the corresponding field flags.

## Query examples

Use the admin identity and enter these arguments in Studio's tool form.

| Tool | Arguments |
| --- | --- |
| search_records | `{"entity":"invoice","filters":[{"field":"status","op":"eq","value":"unpaid"},{"field":"amount","op":"gt","value":5000}],"sort":[{"field":"issued_at","direction":"desc"}],"limit":10}` |
| get_record | `{"entity":"ticket","id":1}` |
| aggregate | `{"entity":"ticket","group_by":["technician_id"],"metric":{"op":"count"},"filters":[{"field":"status","op":"eq","value":"open"}]}` |
| run_report | `{"report_id":"overdue_jobs","params":{"customer_name":"Acme"}}` |

For another search page, repeat the first call with its returned `next_cursor` in `cursor`. The query log defaults to `./logs/query.log`; set `DBC_QUERY_LOG` to choose another local file.

## Widget checks

Build with `npm run build` and connect Studio to the compiled stdio server. Use the response widget preview.

- As ops.east, call **search_records** for `customer` with limit 2. Verify the truncation notice, masked phone, right-aligned IDs and formatted dates. Use the keyboard to sort by ID and select Next and Previous. Check that phone has no sort button.
- As admin, call **run_report** for `unpaid_invoices_over` with `{"min_amount":0}`. Sort and page within the returned report. Its cap is shown when the database has more rows.
- As admin, call **get_record** for customer 1. Check the labeled fields and each permitted related list. The invoices section has its own truncation note. Repeat as ops.east to check masking and permitted joins. Try the views at a narrow width in both themes.
