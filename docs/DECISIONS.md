# Step 0 decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Generate the official CLI 1.1.3 TypeScript starter in a temporary directory and integrate its bootstrap at the repository root. | Initialize over the existing files or copy a neighboring application. | The root already contained a database fixture, five config files and project instructions. Staging the generator preserved them and made the source of the scaffold reproducible. |
| Register only the root module and framework configuration during orientation. | Retain calculator tools, widgets, health examples and generated editor skills. | Those samples add unrelated behavior. The connector's six tools arrive in their assigned steps. |
| Use separate 32-byte random values for the admin and connector accounts. Use the connector value for both connector environment keys. | Keep example passwords or share a single account. | The fixture needs an admin for provisioning. The connector and verification session need only the read-only login. |
| Verify the real Compose database through a password-authenticated TCP session. Exercise zero-row writes and check grants independently. | Check the SQL initializer statically or test only with a local socket. | This verifies seed data, login, session settings and effective privileges while preserving data even if a grant regresses. |
| Keep a live account regression test in the Node test runner, plus ESLint and strict TypeScript checks. | Allow zero tests or add a separate test framework. | The initial fixture already has a meaningful contract and the standard runner supports it. |

## Step 1 decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Load the five documents eagerly into one frozen NitroStack value provider. | Read files lazily in handlers or expose mutable configuration. | A single invalid value prevents startup and all consumers see the same validated configuration. |
| Keep the environment reference and expose its resolved password as a non-enumerable, read-only connection property. Suppress parser excerpts in diagnostics. | Replace the reference inline or include the native JSON parse message. | Driver code can access the password explicitly while ordinary serialization and error messages omit its value. |
| Use strict schemas for fixed objects and typed maps for configurable names. User entries require a role and permit scalar attributes. Reserve JavaScript object prototype keys. | Hard-code region_id or allow arbitrary nested attributes. | A new client can declare its own row-policy attributes while map lookups stay unambiguous. |
| Treat hidden_columns as physical columns outside the exposed fields. Validate role-hidden and unmask references against exposed fields. | Require hidden_columns to appear in fields. | The shipped customer mapping deliberately omits tax_id from its exposed fields. |
| Return each SQL placeholder with its name and source span. Apply PostgreSQL quoting rules, skip casts and comments, and reserve the two engine parameter names. | Use a regex over the entire query or let a caller parameter shadow an engine binding. | Startup validation and later binding can use the same token boundaries and distinguish caller inputs from engine values. |
| Use tsx with the existing Node test runner and a separate strict no-emit test project. | Emit test JavaScript in the production build. | Tests and server code receive strict typechecking while the release artifact contains only the server. |
