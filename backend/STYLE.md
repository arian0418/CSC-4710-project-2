# JavaScript conventions for the flooring API

## Names and structure

- Use nouns for data and verbs for actions. For example, `quoteHistoryFields` describes a response and `getQuoteHistory` reads it.
- Use camelCase for JavaScript names. Keep the existing snake_case names at the SQL and JSON boundaries.
- Use module-level `const` declarations for SQL, messages, limits, and domain values. Keep local constants with their feature. Shared roles and project states belong in [workflow.js](src/workflow.js).
- Give each module one responsibility. Put schemas and routes before handlers, then group each handler with its helpers. Leave a blank line between logical steps.
- Keep request bodies, database rows, and response schemas as plain data. Use functions for behavior. Introduce a class only when it owns state that needs protection.

## Functions and effects

- Aim for 10–15 lines per function, with a maximum of 20. Keep each function at one level of detail. For example, `issueQuote` coordinates the work and `estimateMaterial` calculates a single line.
- Prefer one or two arguments. Use a named parameter object for related inputs, such as `recordInstallations(db, { quoteId, installations })`.
- Keep queries free of writes. Make changes explicit in command names. Return generated IDs or session tokens where the API requires them. Keep unrelated reads out of commands.
- Pass helpers only the fields or connection they need. Avoid reaching through several objects to retrieve dependencies.
- Share validation and calculations. Keep comments for decisions that would otherwise be easy to miss, such as why project updates take a database lock.

## Errors and verification

- Reject invalid input at the route boundary. Use `check` for business rules and let the central error handler translate exceptions to HTTP responses.
- Use `runInTransaction` for related writes. Let failures propagate so the transaction rolls back and releases its connection.
- Use empty arrays for missing collections. Reserve `null` for MariaDB and JSON fields where the existing contract requires it.
- Keep a regression test for each business rule. Run `pnpm test` from this directory. Verify changes to routes and schemas in `/docs/json`.
