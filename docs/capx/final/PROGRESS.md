# Final live release progress

| Milestone | Evidence | State |
| --- | --- | --- |
| Synchronize baseline | `origin/capable-x/cloud-completion` at `eeac9cc`, containing the earlier intelligence and experience work | Separate release worktree |
| Provision and back up databases | PostgreSQL 17 on loopback, fresh release and browser databases plus two separate regression databases, `pg_dump -Fc` archives made before the provider migration | Local setup verified |
| Verify provider access | ADC token and exact global model metadata, then live structured output for Argon, Hydrogen and Flash-Lite | Pilot verified |
| Connect reviewed AI artifacts to learner course | Explicit mentor selection and transactional publish, with provenance, practice-only grading and exact media hashes | Integration verification in progress |
| Restore authored media and add narration | Local Remotion renders and included-credit ElevenLabs synthesis from the authored captions | Media verification in progress |
| Rehearse integrated demo and prepare handoff | Dedicated fixture listener and public branch checkpoint | Verification in progress |

The original cloud checkpoint and its evidence are in [release/HANDOFF.md](../release/HANDOFF.md). Current release evidence belongs in this directory. Keep the private files out of git.
