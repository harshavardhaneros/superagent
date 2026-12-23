# @eros/contracts

Shared Zod schemas and TypeScript types used by:

- `plugin/eros/` (via MCP tool payloads and skills documentation)
- `apps/production/` (Production API)
- `tests/` (fixtures and API contracts)

## Public vs internal

| In this package | Stays in Production API only |
| --- | --- |
| `ProjectFixture`, deliverable types, asset records | QC checklist builders, repair ladders |
| Image request/response, QC report shape | MCP server handlers, provider clients |
| Workflow input schemas (design, sheet, expressions, …) | Ledger persistence, DB adapters |

Do not add vendor secrets, `.env` keys, or generation prompt templates here.