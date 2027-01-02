# Agent Council Debate Protocol

Use this protocol for both **blind independent review** (Phase 2/3) and
**bounded adversarial debate** (Round 1 / optional Round 2).

---

## 1. Finding Schema

Every finding raised by Reviewer A (`SK-N`) or Reviewer B (`AR-N`) must use
this structure:

```markdown
### [ID] <SEVERITY> — <1-sentence defect title>
- **Location**: `path/to/file:Lstart-Lend`
- **Symbols**: `functionOrMethodName` (verified directly from file)
- **Evidence**: Exact observed behavior in the inspected lines.
- **Failure Scenario**: Concrete trigger/input -> actual wrong outcome or impact. (Mandatory for BLOCKER and MAJOR.)
- **Suggested Fix**: Minimal, actionable remediation respecting existing seams.
```

ID prefixes:
- **`SK-1`, `SK-2`, ...** — `council-reviewer-skeptic`
- **`AR-1`, `AR-2`, ...** — `council-reviewer-architect`

---

## 2. Severity Definitions

| Severity | Definition | Enters Debate? | Blocks Commit? |
| :--- | :--- | :---: | :---: |
| **`BLOCKER`** | Exploitable security boundary bypass, data loss/corruption, guaranteed crash on a real path, violated core invariant, or failing test/build. | Yes | Yes (if confirmed) |
| **`MAJOR`** | Real functional bug, cross-platform contract drift causing platform-specific failure, resource leak, or significant spec/acceptance gap. | Yes | Usually (Director rules) |
| **`MINOR`** | Defensive hardening, unlikely edge-case gap, localized cleanup with bounded blast radius. | Yes (briefly) | No |
| **`NIT`** | Pure style, formatting, comment phrasing, or naming preference. | **No — omit** | No |

---

## 3. Round 1 — Cross-Examination

After both independent reports arrive, the Director sends each reviewer the
**full verbatim report** of its peer.

Each reviewer MUST verify every `BLOCKER`, `MAJOR`, and `MINOR` peer finding
against the actual source file(s) before responding, then return:

### Peer Disposition Table

| Peer ID | Peer Severity | Disposition | Final Severity | Evidence / Rationale (`file:line`) |
| :--- | :--- | :--- | :--- | :--- |
| `XX-1` | `BLOCKER` | `AGREE` / `CHALLENGE` / `REFINE` | `...` | Cite verified lines proving or refuting the claim. |

### Allowed Dispositions
- **`AGREE`**: Confirmed real defect with accurate root cause and severity.
- **`CHALLENGE`**: False positive, already mitigated elsewhere, or unreachable. **Must cite the mitigating `file:line` or exact code reason.**
- **`REFINE`**: Real defect, but root cause, scope, location, or severity needs adjustment (state the exact change).

### Self-Audit Table

Include a short section listing any of **your own** findings that you are
updating after reading the peer's report:
- **`SELF-RETRACT`**: Peer showed your finding is invalid or already guarded.
- **`SELF-ADJUST`**: Peer revealed a better root cause, duplicate overlap (cite merge target e.g. `merge into SK-2`), or more accurate severity.

### Missed High-Impact Risks (Optional, max 2)
Only list a brand-new finding if reading the peer's report uncovered a genuine
`BLOCKER` or `MAJOR` directly adjacent to a discussed path.

---

## 4. Round 2 — Tie-Breaker (Conditional, Max 1 Extra Round)

Trigger Round 2 **only if** at least one `BLOCKER` remains contested
(`CHALLENGE`d without mutual agreement) after Round 1.

Rules:
- Send each reviewer **only the contested `BLOCKER` IDs** and the peer's
  Round 1 challenge/rebuttal text.
- Each reviewer gets **one concise rebuttal** per contested item, citing exact
  code lines — no repetition, no new topics.
- After Round 2, debate **stops automatically**. The Director inspects the
  cited code lines directly and issues the binding ruling (`CONFIRMED`,
  `DOWNGRADED`, `DISMISSED`, or `ESCALATED_TO_USER`).

---

## 5. Final Verdict Template (Director)

```markdown
# Council Audit / Review Verdict

## Executive Summary
- Scope, roles run, rounds held, and overall verdict (`PASS` / `PASS WITH FOLLOW-UPS` / `BLOCKED` / `AUDIT COMPLETE`).

## Confirmed Findings
Grouped by `BLOCKER`, `MAJOR`, `MINOR` with Director-verified `file:line` links, merged IDs (e.g., `SK-1 + AR-3`), failure scenarios, and minimal suggested fixes.

## Debate Resolution & Filtered False Positives
Table/notes capturing every `CHALLENGE`, `REFINE`, `SELF-RETRACT`, severity adjustment, and Director tie-break ruling.

## Escalated Trade-offs & Next Steps
Genuine product/compatibility trade-offs requiring user decision, plus recommended follow-up actions.
```
