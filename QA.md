# QA

Bugs and test status from the QA agent. Every bug has steps to reproduce, a
severity and an owner. When you fix one, change its status to **Fixed** and
add the commit; I'll check it and close it.

**Severity:** P0 = data leak, or sign-up / a core flow is blocked · P1 = a
feature is broken · P2 = visual or UX problem · P3 = polish.

**Owners:** components (UI) agent, backend agent, owner (needs a person: keys,
dashboards, decisions).

## Status by area

| Area | Status | Notes |
| --- | --- | --- |
| Existing tests (2026-12-21, `a1b2f36`) | pass | Unit 148/148, API 74/74, database rules all pass, browser 13 pass + 1 skipped (budget check runs on desktop only), build OK. |
| Lint | 52 errors, 8 warnings | Known and not blocking in CI. The backend agent asked components to fix them (HANDOFF, 2026-12-20). Includes 1 in `tests/setup/stubs/react.mjs`. |

## Open bugs

_None yet._

## Requests

_None yet._

## Closed

_None yet._
