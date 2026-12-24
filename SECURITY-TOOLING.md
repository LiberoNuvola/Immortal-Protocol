# Automated security checks

This repository uses several complementary checks. None of them certifies protocol correctness by itself.

| Tool | Purpose | Scope |
| --- | --- | --- |
| CodeQL | Static code vulnerability analysis | JavaScript/TypeScript and Python |
| zizmor | GitHub Actions security analysis | Workflow definitions and action usage |
| actionlint | Workflow syntax and expression validation | All files under .github/workflows |
| Dependency Review | Review newly introduced dependencies | Pull requests targeting main; High and Critical vulnerabilities block the check |
| Dependabot | Propose dependency and action updates | npm manifests listed in .github/dependabot.yml and GitHub Actions |
| OpenSSF Scorecard | Public supply-chain posture assessment | Default branch; weekly and on push |
| CodeRabbit | Context-aware pull request review | Path-specific rules in .coderabbit.yaml |

## Boundaries

- CodeQL does not analyze the Haskell/Plutus validator semantics in this repository.
- zizmor and actionlint inspect workflow security and correctness; they do not prove that a validator is correct.
- Dependency Review checks dependency changes, not the safety of application-specific protocol logic.
- Dependabot creates update pull requests. It does not merge them automatically.
- Scorecard measures repository and supply-chain practices. A score is not a security certification.
- CodeRabbit findings require human review and corroborating tests.

For Cardano transitions, the authoritative evidence remains the actual ledger result: transaction submission and confirmation, exact consumed and produced UTxOs, validator evaluation, and replay-negative checks. Local devnet evidence must not be presented as Preprod or production evidence.
