# Step 0 decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Generate the official CLI 1.1.3 TypeScript starter in a temporary directory and integrate its bootstrap at the repository root. | Initialize over the existing files or copy a neighboring application. | The root already contained a database fixture, five config files and project instructions. Staging the generator preserved them and made the source of the scaffold reproducible. |
| Register only the root module and framework configuration during orientation. | Retain calculator tools, widgets, health examples and generated editor skills. | Those samples add unrelated behavior. The connector's six tools arrive in their assigned steps. |
| Use separate 32-byte random values for the admin and connector accounts. Use the connector value for both connector environment keys. | Keep example passwords or share a single account. | The fixture needs an admin for provisioning. The connector and verification session need only the read-only login. |
| Verify the real Compose database through a password-authenticated TCP session. Exercise zero-row writes and check grants independently. | Check the SQL initializer statically or test only with a local socket. | This verifies seed data, login, session settings and effective privileges while preserving data even if a grant regresses. |
| Keep a live account regression test in the Node test runner, plus ESLint and strict TypeScript checks. | Allow zero tests or add a separate test framework. | The initial fixture already has a meaningful contract and the standard runner supports it. |
