# Shared architecture contract — data and lifecycle ownership

All new field/interface examples are proposed; inspect actual schemas before implementing and add minimal compatibility extensions. Do not copy the following into a parallel system.

## Identity, publication and evidence

Canonical capability ID lowercase kebab-case. Role identity `(role_id, version)`, course identity `(course_id, version)`, stable unit IDs and objective IDs bound by server. `U1`/`C1` etc are transient model refs. Explicit requirements retain exact UTF-16 quote offsets against sanitized source; inferred prereqs carry dependency derivation, not fake quoted evidence. Changes reuse or migrate unit/objective identity only when compatible. Enrollment pinned; published course documents immutable, new review/version for edits. Suppression for removed/revoked source is immediate availability overlay, not silent replacement. G1/G2/G3/G4/G5 selection exact version/hash, existing publication transaction. New artifact invalidates affected gate selection as existing policy requires. No double approval system.

Taxonomy/registry owns eligible proof; approved versioned unseen trial owns attempt/grade, existing receipts/signing owns evidence, mentor exact attempt owns attestation. Private exam answers never in public DTO or Git; pending, practice, checkpoints, passive watch and assignment completion not professional proof. Certificates project valid receipts, never award capability. Role drift preserves compatible receipt; consent and revocation remain authoritative.

## Resource and Topic Clip data

Reuse `resource_catalog`, `resource_placements`, `resource_evaluations`, `scout_quota`, `scout_cache`, `source_opt_outs`. Parent local or external video is a source; a topic segment is a distinct catalog resource. Stable ID from parent identity + immutable asset/version + integer start/end ms. Do not collapse distinct segments merely because URL is the same. Placement is per edition/unit/resource with approved_document and exact review hash. Rank/candidate evidence remain linked to actual unit/objective. No duplicate resource_sources/candidates/quota tables. Add minimal indexed cue/asset relation only if storage/index query requires it.

Suggested internal extension (adapt existing DTO names):

```json
{
  "media": {
    "kind": "local-video",
    "assetId": "server-bound-opaque-id",
    "durationMs": 720000,
    "segment": {
      "parentResourceId": "parent-resource-id",
      "startMs": 134000,
      "endMs": 243000,
      "topic": "Counter reset handling",
      "sourceHash": "sha256-of-authorized-original",
      "cueEvidenceHash": "sha256-of-reviewed-cues"
    }
  },
  "rights": {
    "status": "authorized",
    "basis": "owner-confirmed original",
    "allowProcessing": true,
    "allowExcerptPlayback": true,
    "allowDerivative": false
  }
}
```

The JSON above is a contract example, not actual asset metadata. For YouTube, media.kind remains existing `youtube`, `videoId` plus approved start/end; rights state `embed-only`, no local bytes, third-party transcripts or derivative. Timestamp provenance records human viewed / supplied authorized chapter, not inferred from titles. Source title, creator, original link, language and license visible where known. Internal paths, private rights proof, private cue content and credentials excluded from public DTO. `startMs` inclusive, `endMs` exclusive, within verified duration; actual browser frame/keyframe and embed precision have tolerances (Phase 3). Do not claim precision beyond measurement. Local source file stored privately under CAPX_STORAGE_DIR; generated motion stays CAPX_MEDIA_DIR. Never whole video blob in PG/public Git. Digest identifies immutable source, cue version and reviewed candidate. Rights revocation/expiry or digest mismatch denies serving immediately; keep audit metadata without content where needed.

## Job and event ownership

Role job unique per role/version; reuse pipeline leases and durable stage_runs for curriculum and reviewed artifacts. Source indexing/clip candidate recompute can be explicit idempotent operator task. Only add independent durable queue/outbox for real long-running non-role tasks; lease/expiry/token, bounded retries, idempotency, atomic stale-write checks, authorization, audit. No independent second curriculum worker. Never rerun successful paid batches after crash. Budget reservations live in existing ledger, per provider; token/credit usage separate from estimated/committed cost. Provider cache includes provider/model/prompt/schema/input identity; fixtures not live cache.

Checkpoint/practice failure/closed exam may create eligible misconception card via existing reviews service; idempotency key includes learner + source attempt + misconception. Only explicit recall event updates FSRS. Certificate completion reevaluated after actual graded/accepted trial or assignment review; recheck receipt status at issue and share/verify; revocation propagates, not stale PDF cache. Never event award from client.

## New API and safety

Routes extend existing /api/capx/v1 router except actual media/public verifier paths. Follow request wrapper, auth, CSRF and tenant scope. New route contract must specify actor, input, server authoritative binding, response, failure states, idempotency. Test anonymous, own/other learner, employer with/without consent, other tenant, assigned/unassigned mentor, admin; explicit allow/deny expected. Public verification limited data. Private media range access rechecks enrolled edition/resource entitlement, review, rights and digest. No arbitrary URL/path in media request. Public metadata client allowlisted HTTPS, time/size/redirect and DNS/IP checks; internal lab client fixed origin separate. Untrusted text escaped, no arbitrary HTML or model code. Logs no raw keys/PII/exam keys. Fixtures/offline no external requests. Optional live source checks verify current official policies, no circumvention. Only operator-authorized external code runner after isolation and private-data policy check.
