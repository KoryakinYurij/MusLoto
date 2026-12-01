# AGENTS.md — Universal Agent Workflow & Harness Contract

> Keep this file **domain-agnostic** and **under 90 lines**. Store project specifics in `docs/`.

## 1. Repository Memory Layout & Hard Caps (`docs/`)

| Path | Role | Hard Cap & Rollover |
| :--- | :--- | :--- |
| `docs/CONTEXT.md` | Non-inferable commands, verification contract, hidden coupling. | `<100` lines. |
| `docs/MEMORY.md` | Operational lessons, tool pitfalls, user preferences + topic links. | `<150` lines. |
| `docs/decisions/` | `INDEX.md` + immutable `NNNN-short-title.md` ADRs (why + invariants). | One file per ADR. |
| `docs/ISSUES.md` | Queue (`open` \| `in-progress` \| `fixed-pending-review` \| `verified`). | `<200` lines. |
| `docs/WORKLOG.md` | Chronological handoff log (newest-first). | `<300` lines. |

## 2. Session Startup Protocol (Mandatory Before Editing)

1. Read `AGENTS.md`.
2. Orient via `docs/CONTEXT.md`, `docs/MEMORY.md`, `docs/decisions/INDEX.md`, `docs/ISSUES.md`, and the top 2–3 entries of `docs/WORKLOG.md`.
3. Code beats docs — if `docs/` contradicts actual code/configs, trust code and update `docs/`.
4. Run baseline build/test check before edits.

## 3. Execution, Safety & Self-Learning Rules

- **Sequential Atomic Execution:** Finish, verify, and update `docs/ISSUES.md` for one milestone before moving to the next.
- **Respect ADRs:** Never silently break an active `Invariant (Do Not Break)`.
- **Honest Verification:** Report only checks executed after the final edit.
- **Circuit-Breaker:** After two consecutive failed attempts on the same issue, stop editing, log rejected hypotheses in `docs/WORKLOG.md`, and re-evaluate root cause.
- **No Secrets:** Never write API keys, tokens, or credentials into `AGENTS.md` or `docs/`.

## 4. End-of-Task Checklist

1. Run verification commands from `docs/CONTEXT.md` after final edit.
2. Update `docs/ISSUES.md` and prepend a concise entry to `docs/WORKLOG.md`.
3. Update `docs/decisions/` or `docs/MEMORY.md` if an invariant or durable lesson changed.
