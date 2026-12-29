# Rasputin documentation index

This index is the map for the repository's documentation. The root
[`README.md`](../README.md) remains the user-facing installation guide; this
file explains which document to use for each job and prevents multiple
competing "current" roadmaps from forming.

## Start here

| Need | Use | Authority |
| --- | --- | --- |
| Install or run Rasputin | [`README.md`](../README.md) | User-facing commands and platform guidance |
| Join the project as a coding agent | [`CODEX_ONBOARDING.md`](CODEX_ONBOARDING.md) | Repository map, test workflow, and agent gotchas |
| Coordinate agents and compare Windows workflows | [`PROJECT_BOARD.md`](PROJECT_BOARD.md) | Live reports, Skydive evidence and per-pass scoring |
| Inherit or maintain the codebase | [`MAINTAINER_HANDOFF.md`](MAINTAINER_HANDOFF.md) | First-day workflow, ownership boundaries, maintenance baseline, and handoff acceptance |
| Understand the architecture | [`RASPUTIN_ARCHITECTURE_GUIDE.md`](RASPUTIN_ARCHITECTURE_GUIDE.md) | Runtime and frontend architecture reference |
| Run CI, build installers, and ship app updates | [`GITHUB_ACTIONS_DELIVERY.md`](GITHUB_ACTIONS_DELIVERY.md) | Automated gates, signed draft releases, update bootstrap and remaining evidence |
| Deploy or troubleshoot a runtime | [`DEPLOYMENT_MATRIX.md`](DEPLOYMENT_MATRIX.md) | Installed Desktop and source Native Host ownership, upgrades, and verification |
| Prepare a release | [`RELEASE_SETUP.md`](RELEASE_SETUP.md), [`PUBLIC_RELEASE_AUDIT.md`](PUBLIC_RELEASE_AUDIT.md), [`RASPUTIN_V1_OPERATOR_RUNBOOK.md`](RASPUTIN_V1_OPERATOR_RUNBOOK.md), and `scripts/verify_release_candidate.py` | Operational release steps, human evidence checklist, automated evidence, and explicit remaining boundaries |
| Change security-sensitive behavior | [`THREAT_MODEL.md`](../THREAT_MODEL.md), [`SECURITY.md`](../SECURITY.md) | Security boundaries and reporting policy |

## Current engineering work

These are the documents to consult before starting implementation work.

| Document | Scope | Status |
| --- | --- | --- |
| [`NON_CHAT_UX_ACTION_PLAN.md`](NON_CHAT_UX_ACTION_PLAN.md) | Twelve scoped work packages from the October 30 Unsloth-reference audit, with dependencies, acceptance criteria, verification, and tracking | Planned October 31; companion to the existing UI audits, excludes Chat layout changes |
| [`RASPUTIN_UI_AUDIT_2026-10-28.md`](RASPUTIN_UI_AUDIT_2026-10-28.md) / [illustrated PDF](RASPUTIN_UI_AUDIT_2026-10-28.pdf) | Fresh review of `codex/restore-rea-home` at `44a251e`, current interactions, visible packaged Electron checks, and prioritized changes | Audit complete; eight grouped issues remain open, normal installed data untouched |
| [`RASPUTIN_UI_REMEDIATION_REPORT_2026-10-27.md`](RASPUTIN_UI_REMEDIATION_REPORT_2026-10-27.md) | Eight prioritized UI fixes with measured audit evidence, source locations, required changes, and acceptance checks | Planned; source audit only, fixes and installed verification remain open |
| [`RASPUTIN_USER_TESTING_PLAYBOOK.md`](RASPUTIN_USER_TESTING_PLAYBOOK.md) | Computer Use user journeys, complete control inventory, responsive/accessibility checks, and verified improvement workflow | Reusable campaign guide; full campaign not yet executed |
| [`RASPUTIN_USER_TESTING_REPORT_2026-09-09.md`](RASPUTIN_USER_TESTING_REPORT_2026-09-09.md) | Recorded native-app checks, 19 UI/UX findings, source regression evidence, and known coverage limits | Final September 10 report; attachment upload owner-verified, cancellation inconclusive; six source fixes, no installed-fix certification |
| [`RASPUTIN_UX_IMPLEMENTATION_PLAN.md`](RASPUTIN_UX_IMPLEMENTATION_PLAN.md) | Code-grounded work packages for all 19 campaign findings, dependencies, acceptance tests, and installed closure | September 12 first source slice: fit-filter and metadata regressions pass; six pre-existing backend smoke failures; remaining packages and installed closure open |
| [`CODING_AGENT_IMPLEMENTATION_CHECKLIST.md`](CODING_AGENT_IMPLEMENTATION_CHECKLIST.md) | Coding-agent capability and verification queue | Active working checklist |
| [`MAINTAINER_HANDOFF.md`](MAINTAINER_HANDOFF.md) | Maintainer entry point, ownership map, code-health targets, and transfer acceptance | Current handoff contract |
| [`CSS_OWNERSHIP.md`](CSS_OWNERSHIP.md) | Global cascade, stylesheet owners, and behavior-preserving extraction order | Current refactoring contract |
| [`ADAPTIVE_CONTEXT_AND_THROUGHPUT.md`](ADAPTIVE_CONTEXT_AND_THROUGHPUT.md) | Evidence-bound context sizing and child-work budgets | Implemented policy contract; measured runtime evidence remains bounded |
| [`RASPUTIN_APPLICATION_READINESS_GAP_REPORT.md`](RASPUTIN_APPLICATION_READINESS_GAP_REPORT.md) | Release-readiness gaps and evidence requirements | Current readiness report |
| [`RASPUTIN_FRESH_USER_RELEASE_GATE_REPORT_2026-08-18.md`](RASPUTIN_FRESH_USER_RELEASE_GATE_REPORT_2026-08-18.md) | Independent fresh-user audit of the rebuilt model-orchestration and UI/UX revision | Historical server-era audit; not current deployment guidance |
| [`RASPUTIN_IMPLEMENTATION_LEDGER.md`](RASPUTIN_IMPLEMENTATION_LEDGER.md) | Compact source/test evidence ledger for current workstation and Assistant status | Reconcile before roadmap edits |
| [`RASPUTIN_V1_RELEASE_CONTRACT.md`](RASPUTIN_V1_RELEASE_CONTRACT.md) | Frozen ten-slice v1 finish line, evidence matrix, and explicit non-goals | Scope authority for the completion batch |
| [`RELEASE_EVIDENCE.md`](RELEASE_EVIDENCE.md) | Source regression gates, native release evidence schema, and recovery/scorecard semantics | Implemented source contract; installed/live-model evidence remains separate |
| [`DESKTOP_ARCHITECTURE.md`](DESKTOP_ARCHITECTURE.md) | Windows desktop packaging and lifecycle | Current packaging reference |
| [`WRAPPER_RUNTIME_CONTRACT.md`](WRAPPER_RUNTIME_CONTRACT.md) | Native model, data, and execution behavior | Runtime contract |
| [`MODEL_RESOURCE_MANIFEST.md`](MODEL_RESOURCE_MANIFEST.md) | Versioned model resource and placement evidence schema | Implemented contract; live runtime measurements remain bounded |
| [`LASTING_MEMORY.md`](LASTING_MEMORY.md) | Owner/workspace-scoped durable memory contract and current API/UI | Implemented foundation; follow-up slices remain |
| [`MCP_CAPABILITY_CONTRACT.md`](MCP_CAPABILITY_CONTRACT.md) | Versioned MCP tool discovery and callable-only model surface | Implemented capability contract |
| [`ASSISTANT_COMMAND_ROUTING.md`](ASSISTANT_COMMAND_ROUTING.md) | Deterministic assistant command previews and approval states | Implemented preview boundary |
| [`ASSISTANT_PERSONALITY_PROFILE.md`](ASSISTANT_PERSONALITY_PROFILE.md) | Bounded sarcastic-but-respectful identity controls and safety invariants | Implemented profile contract |
| [`LOCAL_VOICE_ADAPTER.md`](LOCAL_VOICE_ADAPTER.md) | Local speech-to-text and text-to-speech transport contract | Implemented device-free vertical slice |
| [`LOCAL_VOICE_MODEL_READINESS.md`](LOCAL_VOICE_MODEL_READINESS.md) | Supported local STT/TTS pair profile and redacted readiness boundary | Implemented profile contract; model and hardware setup remain operator work |
| [`RUNTIME_BENCHMARK_CERTIFICATES.md`](RUNTIME_BENCHMARK_CERTIFICATES.md) | Owner-scoped runtime measurements and selected-fleet certification | Implemented latency-only evidence path; throughput and live model evidence remain bounded gaps |
| [`RASPUTIN_V1_POST_RELEASE_BACKLOG.md`](RASPUTIN_V1_POST_RELEASE_BACKLOG.md) | Finite parking lot for release boundaries and deferred capabilities | Scope-locked v1 follow-up list |

## Product direction and design records

These documents describe direction, proposals, or lessons. They do not override
implemented behavior or security policy.

| Document | Purpose |
| --- | --- |
| [`UNSLOTH_REVERSE_ENGINEERING_2026-10-26.md`](UNSLOTH_REVERSE_ENGINEERING_2026-10-26.md) | Installed Unsloth artifact/source reconstruction with REA evidence, feature flows, and explicit runtime unknowns; no implementation plan |
| [System improvement review - 2026-09-04](reviews/RASPUTIN_SYSTEM_IMPROVEMENT_REVIEW_2026-09-04.md) | Current-code overview, fresh focused checks, and prioritized engineering recommendations; proposal subordinate to the v1 release contract |
| [`RASPUTIN_PERSONAL_ASSISTANT_EVOLUTION_PROPOSAL.docx`](RASPUTIN_PERSONAL_ASSISTANT_EVOLUTION_PROPOSAL.docx) / [`PDF`](RASPUTIN_PERSONAL_ASSISTANT_EVOLUTION_PROPOSAL.pdf) | Native-runtime-aligned visual proposal; proposed features remain proposals |
| [`RASPUTIN_VS_ODYSSEUS_COMPARISON.md`](RASPUTIN_VS_ODYSSEUS_COMPARISON.md) | Product and architecture comparison |
| [`ODYSSEUS_INSPIRED_RASPUTIN_ROADMAP.md`](ODYSSEUS_INSPIRED_RASPUTIN_ROADMAP.md) | Project Prometheus roadmap and adoption boundaries |
| [`PROJECT_PROMETHEUS_PHASE_0_STATUS.md`](PROJECT_PROMETHEUS_PHASE_0_STATUS.md) | Historical phase-0 milestone record; not current startup advice |

## Governance, upstream, and audit records

| Area | Documents |
| --- | --- |
| Repository governance | [`GOVERNANCE.md`](../GOVERNANCE.md), [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) |
| Upstream decisions | [`UPSTREAM_ADOPTION_POLICY.md`](UPSTREAM_ADOPTION_POLICY.md), [`upstream/ADOPTION_REGISTER.md`](upstream/ADOPTION_REGISTER.md), [`upstream/ODYSSEUS_MODULE_STUDY.md`](upstream/ODYSSEUS_MODULE_STUDY.md) |
| Public-release evidence | [`PUBLIC_RELEASE_AUDIT.md`](PUBLIC_RELEASE_AUDIT.md) |

## Repository map

| Path | Role | Edit policy |
| --- | --- | --- |
| `backend/` | FastAPI services, orchestration, security, model/runtime adapters | Source of truth |
| `frontend-src/` | React/Vite source | Source of truth; edit this tree |
| `frontend/` | Vite production output | Generated; never hand-edit |
| `tests/` | Backend, integration, and UI verification | Extend with behavior changes |
| `scripts/` | Verification, deployment, and maintenance helpers | Keep commands documented in README |
| `desktop/`, `runtime/` | Desktop shell and native runtime manifests | Runtime-specific source |
| `workspace/`, `models/`, `data/` | Local mounts, model files, and runtime state | Local state; ignored by Git |
| `build/`, `dist/`, `node_modules/`, `.venv/` | Build output and local dependencies | Generated/local; ignored by Git |

## Documentation maintenance rules

1. Trust code and passing tests over a stale implementation claim. The product direction is Windows native; retained server-era code is not a supported user workflow.
2. Put user-facing installation and lifecycle commands in the root README.
3. Put per-runtime deployment details in `DEPLOYMENT_MATRIX.md`; link to it
   instead of copying the same command tables into another document. Docker control and container deployment are retired, not optional setup features.
4. Put active implementation work in the checklist or a dated readiness report.
   Keep proposals and milestone audits clearly labeled as design/history.
5. Add new proposal or research artifacts under a descriptive subdirectory
   when the collection grows; update this index in the same change.
6. Do not commit generated frontend output, runtime state, model weights,
   credentials, or test reports.
7. Run `C:\Users\elliott\OneDrive\Documents\WrapperProject\.venv\Scripts\python.exe scripts\verify_docs.py`
   after documentation changes to catch broken local links, stale generated-frontend instructions,
   missing onboarding commands, and incomplete ledger statuses.

If a document and the application disagree, fix the document or record the
known gap; do not silently widen the implementation to match stale prose.
