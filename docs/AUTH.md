# Local OAuth sign-in

The HTTP resource is `http://127.0.0.1:8181/mcp` by default. Its public protected-resource metadata advertises the configured issuer. Register the MCP client's callback with the authorization server and use authorization code with PKCE. Configure the client to request an access token for the connector's API audience.

| Environment setting | Value |
| --- | --- |
| `DBC_OAUTH_ISSUER` | Exact trusted issuer from the IdP's discovery document |
| `DBC_OAUTH_JWKS_URL` | That issuer's trusted `jwks_uri` |
| `DBC_OAUTH_AUDIENCE` | Dedicated connector API audience, distinct from interactive client IDs |
| `MCP_TRANSPORT_TYPE`, `PORT` | `http` and the local connector port (default 8181) |

Send the signed JWT access token in the HTTP Authorization Bearer header on every MCP request. The server verifies its signature, issuer, audience, mandatory expiration and optional not-before time. It requires a subject, a valid email and boolean `email_verified=true`. The lowercase email must exist in `roles.json`, which supplies both role and region. Every authentication denial returns the same authentication error. The audit log records a verified email when available and omits token data.

## Client identity providers

- **Okta** — Use a custom authorization server with the connector's API audience. Include verified email claims in its access tokens. [Okta authorization server guide](https://developer.okta.com/docs/guides/customize-authz-server/main/)
- **Entra ID** — Use a tenant-specific issuer and register the connector API. Require a trusted claim mapping or broker that attests mailbox verification. A verified domain alone does not establish mailbox ownership. [Entra optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)
- **Google** — Federate Google sign-in through a trusted issuer such as Keycloak that issues connector-audience JWT access tokens and preserves verified email. Google's OpenID Connect ID token identifies the sign-in client. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

## Run the local fixture

1. Configure the database and cursor settings as described in the README. Set independent random values for `DBC_KC_TEST_PASSWORD` and `DBC_KC_CLIENT_SECRET` in the local `.env`. Copy the three `DBC_OAUTH_*` example values. Remove `DBC_DEV_USER_EMAIL` for HTTP.
2. Run `docker compose --profile auth up -d postgres keycloak`. The FieldOps realm imports on first start. Its password-grant clients are integration fixtures. The confidential client supports authorization code with PKCE and a local callback at `http://127.0.0.1:8182/callback`.
3. Set `MCP_TRANSPORT_TYPE=http` and run `npm start`. For the automated checks, run `npm run test:auth`. It starts the profile, compiles the server, starts a separate HTTP listener and compares actual Keycloak sign-ins with stdio results. Run `docker compose --profile auth stop keycloak` to reclaim memory.
