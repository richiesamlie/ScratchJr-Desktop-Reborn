---
name: agent-council
description: >-
  Orchestrate a structured multi-agent hierarchy (Director, Product Manager,
  Programmer, and two adversarial Reviewers) for high-stakes code audits or
  feature delivery with blind dual review and bounded debate before committing.
  Use when the user asks for a multi-agent audit, adversarial review, council
  review, or hierarchical build-and-debate workflow.
---

# Agent Council

Orchestrate a flat, evidence-grounded multi-agent hierarchy where the primary
agent acts as **Director** coordinating specialized subagents through blind
dual review and a bounded adversarial debate before any verdict or commit.

## When to Use / Skip

- **Use** for security/architecture/cross-platform audits, risky refactors,
  data-layer or IPC changes, and substantial multi-file features.
- **Skip** for trivial edits, single-line bugfixes, formatting tweaks, or pure
  Q&A where a single agent is faster and equally accurate.

## Role Hierarchy & Tool Boundaries

| Role | Subagent Name | Write Tools | Responsibility |
| :--- | :--- | :--- | :--- |
| **Director** | Primary agent | Orchestrator | Routes concrete artifacts, arbitrates ties, verifies cited lines, gates commits and escalations. |
| **Product Manager** | `council-pm` | `false` | Reads repo rules and target files; produces a crisp **Audit Charter** (Audit Mode) or **Feature Spec** (Feature Mode). |
| **Programmer** | `council-programmer` | `true` | Feature/Fix Mode only. Implements strictly against the Spec, adds tests, and runs repository verification gates. |
| **Reviewer A (Skeptic)** | `council-reviewer-skeptic` | `false` | Adversarial correctness, security, race conditions, data integrity, error handling, and boundary-check audit. |
| **Reviewer B (Architect)** | `council-reviewer-architect` | `false` | Spec compliance, cross-platform/contract parity, seam cleanliness, maintainability, and stress-testing Reviewer A against false positives. |

## Pre-Flight

Before defining subagents, read both reference files:
- [roles.md](./references/roles.md) — exact `define_subagent` definitions,
  system prompts, and Director Playbook.
- [debate-protocol.md](./references/debate-protocol.md) — Finding Schema,
  severity rubric, and Round 1 / Round 2 debate format.

When activated from the custom skills library, fetch these via
`get_skill_resources` (`filenames: ["references/roles.md", "references/debate-protocol.md"]`).
When activated from `.agents/skills/agent-council/`, read them with `view_file`.

---

## Mode A — Audit Mode (Read-Only)

Use when auditing existing code with no source edits.

1. **Define specialists**: Call `define_subagent` for `council-pm`,
   `council-reviewer-skeptic`, and `council-reviewer-architect` (all
   `enable_write_tools: false`) using the definitions in `references/roles.md`.
2. **Phase 1 — Audit Charter**: Invoke `council-pm` (`Model: "inherit"`,
   default workspace) with the exact target file list and audit objective. Wait
   for the **Audit Charter**.
3. **Phase 2 — Blind Parallel Audit**: Invoke `council-reviewer-skeptic` and
   `council-reviewer-architect` **concurrently in one `invoke_subagent` call**
   (`Model: "inherit"`, default workspace), giving both the identical Audit
   Charter, target file list, and Finding Schema. Wait for **both** independent
   reports before starting debate.
4. **Phase 3 — Bounded Debate (1–2 rounds max)**:
   - **Round 1**: Call `send_message` in parallel — send Architect's full
     report to Skeptic, and Skeptic's full report to Architect — requesting
     structured dispositions (`AGREE` / `CHALLENGE` / `REFINE` / `SELF-RETRACT`).
     Wait for **both** replies.
   - **Round 2 (tie-break only)**: Run at most one extra exchange **only if** a
     `BLOCKER` remains contested after Round 1.
5. **Phase 4 — Director Fact-Check & Verdict**:
   - Independently call `view_file` on every cited `file:line` for surviving
     `BLOCKER`/`MAJOR` findings and contested `CHALLENGE`s.
   - Produce the final verdict grouping **Confirmed Findings**, **Debate
     Resolution / Filtered False Positives**, and **Escalated Trade-offs**.
   - Clean up completed subagents via `manage_subagents(Action: "kill_all")`.

---

## Mode B — Feature / Change Mode (Pre-Commit Gate)

Use when building a feature or applying a substantial fix.

1. **Define all four specialists**: `council-pm`, `council-programmer`,
   `council-reviewer-skeptic`, and `council-reviewer-architect`.
2. **Phase 1 — Spec**: Invoke `council-pm` to produce a **Feature Spec** with
   acceptance criteria, edge cases, and non-goals. Escalate any genuine product
   ambiguity to the user before coding.
3. **Phase 2 — Implement & Verify**: Invoke `council-programmer` with the Spec.
   Require minimal targeted edits, tests, full repo verification output (lint,
   typecheck, unit tests, required builds), and exact changed files + `git diff`.
4. **Phase 3 — Blind Dual Review**: Invoke both reviewers concurrently against
   the Spec, `git diff`, and verification logs. Wait for **both** reports.
5. **Phase 4 — Bounded Debate (max 2 rounds)**: Exchange peer reports via
   parallel `send_message` calls per `references/debate-protocol.md`.
6. **Phase 5 — Fix Loop & Commit Gate (max 2 cycles)**:
   - Send only Director-verified **confirmed `BLOCKER`s** (and approved
     `MAJOR`s) back to `council-programmer` via `send_message` to fix and
     re-verify.
   - Re-run blind review on the updated diff.
   - Stop and escalate to the user if unresolved after 2 fix cycles or if a
     product trade-off emerges.
   - Clean up subagents with `manage_subagents(Action: "kill_all")`.
   - **Never commit or push** unless the user explicitly requests it.

---

## Hard Guardrails

- **Mandatory blind first pass**: Never show Reviewer A's output to Reviewer B
  (or vice versa) until both independent reports are complete.
- **Evidence over prose**: Pass concrete artifacts (charters, file lists,
  `git diff`, test/lint logs), not loose summaries.
- **Grounded findings only**: Every `BLOCKER` or `MAJOR` must cite exact
  `file:line`, verified symbol names, and a concrete failure scenario. Exclude
  pure style nits from debate.
- **Inheritance defaults**: Always use `Model: "inherit"` and the default
  workspace mode (`inherit`) on `invoke_subagent` unless explicitly overridden.
- **Strict caps**: Enforce max 2 debate rounds and max 2 fix cycles so reviews
  never spiral into endless bikeshedding.
