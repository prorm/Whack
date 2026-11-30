# Standalone CAPABLE X demo

Use Node.js 22.20 or a version that supports the existing repository's native TypeScript imports. Run the following PowerShell commands from the intelligence worktree. Create a fresh loopback PostgreSQL database and substitute your connection URL as needed.

```powershell
npm.cmd ci --prefix app
Push-Location scripts/capx/intelligence/preview
npm.cmd ci
Pop-Location
$env:CAPX_INTEL_PREVIEW_DATABASE_URL = 'postgres://capx@127.0.0.1:55437/capx_preview'
node scripts/capx/intelligence/preview/start.mjs
```

For the local PostgreSQL 17 installation used in this session, these commands create a separate development cluster. The cluster uses loopback with trust authentication for synthetic content and restricts the use case to local development.

```powershell
$pgBin = 'C:/Program Files/PostgreSQL/17/bin'
$previewData = Join-Path ([IO.Path]::GetTempPath()) 'capx-intel-local'
& "$pgBin/initdb.exe" -D $previewData --auth=trust --username=capx --encoding=UTF8 --locale=C
& "$pgBin/pg_ctl.exe" -D $previewData -l (Join-Path $previewData 'server.log') -o '-p 55437 -h 127.0.0.1' -w start
& "$pgBin/createdb.exe" -h 127.0.0.1 -p 55437 -U capx capx_preview
```

Open [standalone preview](http://127.0.0.1:4178/). Select **Employer** or **Admin** in the header to switch fictional accounts. **Reset demo** in Admin returns the three fixture roles to their initial state.

1. Start in **Employer** and use Paylane. Review exact source spans in the Work Compiler and select a graph node. Use **Compare roles** to inspect the shared foundation and the three employer branches.
2. Review and confirm the requirements. Edit priority and level where needed. **Stage curriculum** queues the version.
3. Switch to **Admin**, open **Pipeline**, and **Run ready jobs**. In **Review backlog**, approve G2, G3, and G5 with a comment. G4 shows the reason video review is inapplicable in this run.
4. In **Pipeline**, publish. Open **Published courses** to verify Backend & Payments version 1 and its persisted modules.
5. Return to the employer role. In **Stack drift**, add Docker and CI/CD. The fixture adds Linux, containers and CI/CD, contributes 36 minutes of draft learning, and preserves the existing unit IDs. Inspect the practice-only InfraLab route and reopen the published course to verify the pinned version. Undo creates a further draft version.
6. In **Assessments**, inspect the separate fictional practice case and compare available registry entries with requirements awaiting validation. Admin **AI & cost** shows actual local ledger totals.

## Merged showcase

Keep the frozen five-minute sequence after Agent 2 connects the platform. Cover the illustrative graduate hook, employer requirements and graph, learner GPS and diagnostic, first-week practice and AI Pair, unseen assessment with signed proof, consented employer dossier and role drift, and public verification. The standalone preview covers the employer and operations segments. Candidate consent, scored proof, and QR or phone verification require a merged rehearsal.

If needed, capture the local Employer, Pipeline and Stack drift routes from the checked browser flow. The storyboard can run offline with `node scripts/capx/intelligence/explain.mjs --preview <output-dir>` and labels narration pending. The [API check commands](API_CONTRACT_TESTS.md) include the optional browser screenshots.
