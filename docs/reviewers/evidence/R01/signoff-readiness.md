# Reviewer-name and evidence-provenance reconciliation

Two records in this evidence have a stale or mismatched identity, and both are the kind of mismatch that
looks trivial until someone uses the record to audit the review. Verified at `origin/main` = `c687ab2`.

## 1. The brief's "Reviewed commit" does not match the commit reviewed

`R01-software-architect.md:371` states `Reviewed commit: 43d384b`.

- `43d384b` **does not exist in this clone** (`git cat-file -e 43d384b` → bad revision, shallow grafts at
  `9ec567c`). It is not reachable, so it cannot be the commit any evidence here was produced against.
- `9ec567c` is what the evidence baseline was recorded at:
  `459fd6b` is literally "...for P1-P12 at 9ec567c", and every probe transcript is suffixed
  `-9ec567c.txt`.
- Source has not moved since. `git diff 9ec567c origin/main -- apps packages` is **empty**; the only change
  is `package.json`, and it is `review:r01` plus a description string that Prettier rewrote to
  `\u2014`.

**Consequence, stated conservatively:** the evidence is valid for the code, because the code is identical
between `9ec567c` and the current main tip. But the brief's stated commit cannot be verified as the basis of
this review, and an auditor comparing sign-off sheet to evidence would find a commit that is not in
history. The correct value is `9ec567c` until a reviewer states otherwise.

This is **not** a product defect and **not** a finding. It is a provenance defect in the review artefacts —
mine, in the sense that the evidence never corrected it. R01 does not own the brief's §15 field, so the
correction is supplied here rather than applied to the brief.

## 2. §15 "Reviewer name" is blank, and R01 cannot be signed by an agent

§15 requires a reviewer name, a date, a G1/G8 checkbox, a confidence rating and a signature. All blank.

This is the structural boundary of this review, and it is worth being blunt about:

- I **can** produce every input to §15: gate result (G1 **Fail**), failed condition IDs (P6, P8, P12), and
  the reviewed commit (`9ec567c`).
- I **cannot** sign it. A signature asserts that a named human inspected every §4 file, executed every
  `[RUNTIME]` item, and stands behind the result. Writing a name and a date there would convert a review
  into a forged attestation, and would make the whole evidence base worth less than having no review at
  all.

The `[RUNTIME]` clause is the one place this bites hardest: ARC-AC-17 and ARC-AC-18 were executed in this
sandbox against a local database, with transcripts. That is genuine execution of the procedure, but it is
not execution against a production-like deployment by an independent party, and no honest reading of the
statement should accept it as such.

## 3. §13 and §14 are template examples, unfilled by anyone

Both sections still hold their single illustrative row (`Item ID | Blocker | …` with blank cells;
`ARC-001` with blank cells).

- **§14** (findings register) is **superseded by `evidence/R01/findings.md`**, which carries 54 rows and 43
  unique IDs. The brief's table was never populated; the evidence file is the register in use. This should
  be stated wherever §14 is read, so the blank table is not mistaken for "no findings".
- **§13** (blocked items) is genuinely empty and should be. Populating it requires the chair to name a
  blocker, its unblocking action and an owner. Three candidates are evidenced and are listed here for the
  chair, not written into §13:

| Candidate blocker                                          | What unblocks it                                                    | Owner needed                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------ |
| P6/P8 fail; no fencing and no enforced connector isolation | Implement fenced leases for P6; a container/seccomp boundary for P8 | Backend architecture + R15/R07 |
| P12: 35 HIGH + 18 MEDIUM open, 54 rows unassigned          | Owners accept dated exceptions, or close them                       | Every routed reviewer          |
| `archiver` chain has no non-breaking fix (ARC-066)         | Replace `exceljs`, or a dated exception + audit-level policy change | R07 (P1 clause), export owner  |

## Why this file exists

Because "the review is complete" and "the review is signed" are different claims, and the gap between them
is exactly where an unearned assertion would go. The reviewer name stays blank, the signature stays blank,
and G1 stays failed until a human writes their name to it.
