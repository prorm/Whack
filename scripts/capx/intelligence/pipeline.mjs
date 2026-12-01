import { randomUUID } from 'node:crypto';
import { buildBeaconMotions } from '../../../app/src/capx/motion/beacon-lessons.ts';
import { aiReviewHash, promoteAiArtifacts, selectAiArtifacts } from './ai/review-promotion.mjs';
import { buildCourse, validateCourse } from './curriculum.mjs';
import { diffRoleVersions, redactKnownPatterns } from './compiler.mjs';
import { roleDto, roleRow } from './roles.mjs';
import { tutorialAvailable } from './topic-clips.mjs';
import { assertVersion, audit, expectedVersion, fail, hash, json, limitOf, localRole, operationsScope, paged, shortText } from './support.mjs';

const MAX_ATTEMPTS = 3;
const LEASE_SECONDS = 90;
const NAMES = { G2: 'Curriculum outline', G3: 'Practice checkpoints and resources', G4: 'Explainer media', G5: 'Assessment specification' };
const statusOf = row => ({ ...row.document, status: row.status });

function unitsOf(course) {
  return course.modules.flatMap(module => module.units);
}

function approvedRefs(course, assessments) {
  const units = unitsOf(course);
  return assessments.filter(item => item.status === 'approved' && units.some(unit =>
    unit.assessmentBlueprintIds.includes(item.blueprintId) &&
    item.tests.some(test => test.required && unit.capabilityIds.includes(test.capabilityId))))
    .map(({ id, version, blueprintId }) => ({ id, version, blueprintId }))
    .sort((a, b) => a.blueprintId.localeCompare(b.blueprintId) || a.id.localeCompare(b.id) || a.version - b.version);
}

export async function loadCourseVersion(db, roleId, roleVersion) {
  const result = await db.query('SELECT document,status FROM capx_intel.course_versions WHERE role_id=$1 AND role_version=$2', [roleId, roleVersion]);
  return result.rows[0] ? statusOf(result.rows[0]) : null;
}

async function courseRow(db, id, version) {
  const result = await db.query(
    "SELECT v.document,v.status,v.role_id,v.role_version FROM capx_intel.courses c JOIN capx_intel.course_versions v ON v.course_id=c.id AND v.version=COALESCE($2,c.published_version) WHERE c.id=$1 AND v.published_at IS NOT NULL AND v.status IN ('published','stale')",
    [id, version ?? null],
  );
  return result.rows[0] ?? null;
}

async function publishedCourse(db, id, version) {
  const row = await courseRow(db, id, version);
  if (!row) return null;
  const resourceIds = unitsOf(row.document).flatMap(unit => unit.resources.map(resource => resource.id));
  if (!resourceIds.length) return statusOf(row);
  const result = await db.query(
    "SELECT rc.id,rc.status FROM capx_intel.resource_catalog rc WHERE rc.id=ANY($1::text[]) AND (rc.status='unavailable' OR EXISTS (SELECT 1 FROM capx_intel.source_opt_outs o WHERE o.url IN (rc.document->>'canonicalUrl',rc.document->>'creatorUrl')))",
    [resourceIds],
  );
  const suppressed = new Set(result.rows.map(resource => resource.id));
  const clips = unitsOf(row.document).flatMap(unit => unit.resources.filter(item => item.media?.kind === 'topic-clip'));
  if (clips.length) {
    const available = (await db.query(`SELECT f.resource_id FROM capx_intel.topic_clip_files f
      JOIN capx_intel.tutorial_assets a ON a.id=f.tutorial_id WHERE f.resource_id=ANY($1::text[]) AND ${tutorialAvailable}`,
    [clips.map(clip => clip.id)])).rows;
    const visible = new Set(available.map(item => item.resource_id));
    for (const clip of clips) if (!visible.has(clip.id)) suppressed.add(clip.id);
  }
  const course = statusOf(row);
  const urls = unitsOf(course).flatMap(unit => unit.resources.flatMap(resource => [resource.canonicalUrl, resource.creatorUrl]));
  const pinnedOptOuts = new Set((await db.query('SELECT url FROM capx_intel.source_opt_outs WHERE url=ANY($1::text[])', [urls])).rows.map(row => row.url));
  for (const unit of unitsOf(course)) {
    unit.resources = unit.resources.filter(resource => resource.status === 'published' && !suppressed.has(resource.id) &&
      !pinnedOptOuts.has(resource.canonicalUrl) && !pinnedOptOuts.has(resource.creatorUrl));
  }
  return course;
}

async function listPublished(db, roleId, query = {}) {
  const limit = limitOf(query.limit);
  const result = await db.query(
    'SELECT c.id FROM capx_intel.courses c WHERE c.published_version IS NOT NULL AND ($1::text IS NULL OR c.role_id=$1) AND c.id>$2 ORDER BY c.id LIMIT $3',
    [roleId ?? null, query.cursor ?? '', limit + 1],
  );
  const listing = paged(result.rows, limit);
  const items = await Promise.all(listing.items.map(({ id }) => publishedCourse(db, id)));
  return { ...listing, items: items.filter(Boolean) };
}

function pipelineDto(row) {
  return {
    id: row.id, roleId: row.role_id, roleVersion: row.role_version, stage: row.stage, status: row.status,
    version: row.version, attempts: row.attempts, detail: row.detail, updatedAt: row.updated_at, createdAt: row.created_at,
  };
}

function gateDto(row) {
  return {
    id: row.id, kind: row.kind, subjectId: row.role_id, roleVersion: row.role_version, version: row.version,
    title: row.title, status: row.status, createdAt: row.created_at, summary: row.summary,
    reviewPayload: row.review_payload, applicable: row.applicable,
  };
}

async function gatesFor(db, roleId, version) {
  return (await db.query('SELECT * FROM capx_intel.gates WHERE role_id=$1 AND role_version=$2 ORDER BY kind', [roleId, version])).rows;
}

async function buildStoredCourse(tx, role, capabilities, assessments) {
  const courseId = role.courseId ?? (role.id === 'role-paylane-backend' ? 'course-pay-101' : 'course-' + role.id);
  const version = role.version;
  const result = buildCourse({ role, capabilities, assessments, version, courseId });
  const prior = await publishedCourse(tx, courseId);
  if (prior) {
    const byId = new Map(unitsOf(prior).map(unit => [unit.id, unit]));
    for (const unit of unitsOf(result.course)) {
      const earlier = byId.get(unit.id);
      if (!earlier || hash([unit.objectives, unit.capabilityIds, unit.prerequisiteIds]) !==
        hash([earlier.objectives, earlier.capabilityIds, earlier.prerequisiteIds])) continue;
      const current = new Set(unit.resources.map(resource => resource.id));
      unit.resources.push(...earlier.resources.filter(resource => !current.has(resource.id)));
    }
  }
  const errors = validateCourse({ ...result, role, capabilities, assessments });
  if (errors.length) fail(422, 'CURRICULUM_INVALID', 'The curriculum failed publication validation.', { curriculum: errors.join(' ') });
  await tx.query('INSERT INTO capx_intel.courses (id,role_id,version) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET version=GREATEST(capx_intel.courses.version,EXCLUDED.version)', [courseId, role.id, version]);
  await tx.query('UPDATE capx_intel.roles SET course_id=$2 WHERE id=$1', [role.id, courseId]);
  await tx.query(
    "INSERT INTO capx_intel.course_versions (course_id,version,role_id,role_version,status,document) VALUES ($1,$2,$3,$2,'draft',$4::jsonb) ON CONFLICT (course_id,version) DO UPDATE SET document=EXCLUDED.document WHERE capx_intel.course_versions.status='draft'",
    [courseId, version, role.id, json(result.course)],
  );
  await tx.query('DELETE FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=$2', [courseId, version]);
  for (const checkpoint of result.checkpoints) {
    await tx.query('INSERT INTO capx_intel.checkpoints (course_id,course_version,unit_id,id,spec) VALUES ($1,$2,$3,$4,$5::jsonb)',
      [courseId, version, checkpoint.unitId, checkpoint.id, json(checkpoint)]);
  }
  let rank = 0;
  for (const unit of unitsOf(result.course)) {
    for (const resource of unit.resources) {
      await tx.query("INSERT INTO capx_intel.resource_catalog (id,document,status) VALUES ($1,$2::jsonb,'draft') ON CONFLICT (id) DO NOTHING", [resource.id, json(resource)]);
      await tx.query(
        'INSERT INTO capx_intel.resource_placements (course_id,course_version,unit_id,resource_id,rank,approved_document) VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (course_id,course_version,unit_id,resource_id) DO UPDATE SET rank=EXCLUDED.rank,approved_document=EXCLUDED.approved_document',
        [courseId, version, unit.id, resource.id, ++rank, json(resource)],
      );
    }
  }
  return result;
}

async function draftGates(tx, row, result, assessments) {
  const modules = result.course.modules.map(module => ({ id: module.id, title: module.title, level: module.level, units: module.units.map(unit => ({ id: unit.id, title: unit.title, objectives: unit.objectives, effortMinutes: unit.effortMinutes })) }));
  const units = unitsOf(result.course);
  const resources = units.flatMap(unit => unit.resources);
  const refs = approvedRefs(result.course, assessments);
  const [qualified, unavailable] = [
    refs.length > 0,
    'No validated course assessment is linked. The course can publish for learning and practice.',
  ];
  const media = resources.filter(resource => resource.lane === 'explain' && resource.media?.kind === 'mp4');
  const authoredMotion = row.id === 'role-beacon-observability' ? buildBeaconMotions(result.course.id, units) : [];
  const plans = [
    ['G2', 'Review objectives, prerequisite order and effort.', { modules }, true],
    ['G3', 'Review practice prompts, feedback and attribution before publication.', { courseId: result.course.id, units: units.map(({ id, title, objectives, objectiveIds }) => ({ id, title, objectives, objectiveIds })), checkpointCount: result.checkpoints.length, checkpoints: result.checkpoints.map(({ unitId, items }) => ({ unitId, items })), resources,
      ...(result.course.assignment ? { assignment: result.course.assignment, completion: result.course.completion } : {}) }, true],
    ['G4', media.length || authoredMotion.length ? 'Review media, prediction answers and captions.' : 'No generated video is scheduled. Existing reviewed practice and text remain available.',
      { resources: media, ...(authoredMotion.length ? { aiProposals: { A9_AUTHORED: { mode: 'authored',
        items: authoredMotion.map(spec => ({ status: 'succeeded', mode: 'authored', spec })) } } } : {}) },
      media.length > 0 || authoredMotion.length > 0],
    ['G5', qualified ? 'Review the specification and verify the current core assessment references.' : unavailable, { references: refs, requiresRegistryMatch: qualified, pendingRequirements: row.compilation.graph.nodes
      .filter(node => node.validation === 'awaiting_validation').map(({ title, reason }) => ({ title, reason })) }, qualified],
  ];
  for (const [kind, summary, payload, applicable] of plans) {
    await tx.query(
      'INSERT INTO capx_intel.gates (id,role_id,role_version,kind,status,title,summary,review_payload,subject_hash,applicable) VALUES ($1,$2,$3,$4,\'pending\',$5,$6,$7::jsonb,$8,$9) ON CONFLICT (role_id,role_version,kind) DO NOTHING',
      [row.id + ':' + row.version + ':' + kind, row.id, row.version, kind, NAMES[kind], summary, json(payload),
        hash(kind === 'G3' ? { payload, checkpoints: result.checkpoints } : payload), applicable],
    );
  }
}

async function currentCheckpoint(tx, id, version) {
  const result = await tx.query(
    "SELECT k.spec FROM capx_intel.checkpoints k JOIN capx_intel.course_versions c ON c.course_id=k.course_id AND c.version=k.course_version WHERE k.unit_id=$1 AND k.course_version=$2 AND c.published_at IS NOT NULL AND c.status IN ('published','stale') LIMIT 2",
    [id, version],
  );
  return result.rows.length === 1 ? result.rows[0].spec : null;
}

export function createPipeline({ db, services, log }) {
  const registry = () => Promise.all([services.getCapabilities(), services.getAssessmentCatalog()]);

  async function enqueue(roleId, wantedVersion) {
    return db.transaction(async tx => {
      const row = await roleRow(tx, roleId, { lock: true });
      if (!row) fail(404, 'ROLE_NOT_FOUND', 'Role not found.');
      assertVersion(row.version, wantedVersion);
      if (!['confirmed', 'published'].includes(row.status)) fail(422, 'G1_REQUIRED', 'Confirm the requirements before generating a curriculum.');
      const id = 'pipeline:' + row.id + ':' + row.version;
      await tx.query("INSERT INTO capx_intel.jobs (id,role_id,role_version,stage,status) VALUES ($1,$2,$3,'curriculum','queued') ON CONFLICT (id) DO NOTHING",
        [id, row.id, row.version]);
      const job = (await tx.query('SELECT * FROM capx_intel.jobs WHERE id=$1', [id])).rows[0];
      return { course: await loadCourseVersion(tx, row.id, row.version), gates: (await gatesFor(tx, row.id, row.version)).map(gateDto), pipeline: pipelineDto(job) };
    });
  }

  async function stageDrift(tx, previous, updated, capabilities) {
    const beforeCourse = await loadCourseVersion(tx, updated.id, previous.version) ??
      (previous.published_version ? await loadCourseVersion(tx, updated.id, previous.published_version) : null);
    let draftCourse = null;
    if (beforeCourse && updated.requirements.length) {
      const result = await buildStoredCourse(tx, updated, capabilities, await services.getAssessmentCatalog());
      draftCourse = result.course;
    }
    return { diff: diffRoleVersions(roleDto(previous), updated, { beforeCourse, afterCourse: draftCourse }), draftCourse };
  }

  async function claim(id, wantedVersion) {
    return db.transaction(async tx => {
      const flags = await tx.query("SELECT enabled FROM capx_intel.feature_flags WHERE name='pipeline'");
      if (flags.rows[0]?.enabled === false) fail(409, 'PIPELINE_DISABLED', 'Pipeline processing is paused in settings.');
      await tx.query(
        "UPDATE capx_intel.jobs SET status='dead_letter',version=version+1,detail='The worker lease expired after the retry limit.',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE status='running' AND lease_until <= now() AND attempts >= $1",
        [MAX_ATTEMPTS],
      );
      return (await tx.query(
        `WITH available AS (
          SELECT id FROM capx_intel.jobs WHERE ($1::text IS NULL OR id=$1)
            AND ($5::integer IS NULL OR version=$5) AND attempts<$2 AND ((status IN ('queued','failed') AND available_at<=now()) OR (status='running' AND lease_until<=now()))
          ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1
        ) UPDATE capx_intel.jobs j SET status='running',attempts=j.attempts+1,version=j.version+1,lease_until=now()+make_interval(secs=>$3),lease_token=$4,updated_at=now()
        FROM available WHERE j.id=available.id RETURNING j.*`,
        [id ?? null, MAX_ATTEMPTS, LEASE_SECONDS, randomUUID(), wantedVersion ?? null],
      )).rows[0] ?? null;
    });
  }

  async function heartbeat(job) {
    return (await db.query(
      "UPDATE capx_intel.jobs SET lease_until=now()+make_interval(secs=>$3) WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now()",
      [job.id, job.lease_token, LEASE_SECONDS],
    )).rowCount === 1;
  }

  async function runNext(id, wantedVersion) {
    const job = await claim(id, wantedVersion);
    if (!job) return null;
    const started = performance.now();
    try {
      const [capabilities, assessments] = await registry();
      if (!await heartbeat(job)) return null;
      return await db.transaction(async tx => {
        const row = await roleRow(tx, job.role_id, { lock: true });
        const latest = (await tx.query("SELECT * FROM capx_intel.jobs WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now() FOR UPDATE", [job.id, job.lease_token])).rows[0];
        if (!latest) return null;
        if (!row || row.version !== job.role_version || row.status !== 'confirmed') {
          const stopped = (await tx.query("UPDATE capx_intel.jobs SET status='cancelled',detail='This role version is no longer current.',version=version+1,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 RETURNING *", [job.id])).rows[0];
          return pipelineDto(stopped);
        }
        const result = await buildStoredCourse(tx, roleDto(row), capabilities, assessments);
        await draftGates(tx, row, result, assessments);
        const ready = (await tx.query("UPDATE capx_intel.jobs SET stage='review',status='review',version=version+1,detail=NULL,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 RETURNING *", [job.id])).rows[0];
        await tx.query("INSERT INTO capx_intel.runs (id,job_id,actor,stage,status,prompt_version,input_hash,output_ref,duration_ms) VALUES ($1,$2,'A2/A3/A8/A10','curriculum','succeeded','offline-v1',$3,$4,$5)",
          [randomUUID(), job.id, hash(row.compilation.requirements), result.course.id + '@' + result.course.version, Math.round(performance.now() - started)]);
        return pipelineDto(ready);
      });
    } catch (error) {
      const detail = error.code === 'CURRICULUM_INVALID' ? 'The curriculum failed validation. Review the role inputs.' : 'The curriculum stage failed. Retry from the pipeline.';
      return db.transaction(async tx => {
        const result = await tx.query(
          "UPDATE capx_intel.jobs SET status=$3,detail=$4,version=version+1,available_at=now()+make_interval(secs=>$5),lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 RETURNING *",
          [job.id, job.lease_token, job.attempts >= MAX_ATTEMPTS ? 'dead_letter' : 'failed', detail, 2 ** job.attempts],
        );
        if (!result.rowCount) return null;
        await tx.query("INSERT INTO capx_intel.runs (id,job_id,actor,stage,status,prompt_version,input_hash,duration_ms,detail) VALUES ($1,$2,'A11','curriculum','failed','offline-v1',$3,$4,$5)",
          [randomUUID(), job.id, hash(job.id), Math.round(performance.now() - started), detail]);
        log?.warn?.('Curriculum worker stage failed', { jobId: job.id, code: error.code ?? 'INTERNAL' });
        return pipelineDto(result.rows[0]);
      });
    }
  }

  async function assignmentsFor(principal) {
    const result = await services.getMentorAssignments(principal);
    return Array.isArray(result) ? result : result?.items ?? [];
  }

  const assigned = (assignments, row) => assignments.some(assignment =>
    typeof assignment === 'string' ? [row.id, row.role_id].includes(assignment) :
      assignment && (assignment.gateId === row.id || [assignment.roleId, assignment.subjectId].includes(row.role_id)));
  async function getPendingGates(principal) {
    localRole(principal, ['admin', 'mentor']);
    if (principal.role === 'admin') operationsScope(principal);
    const assignments = principal.role === 'mentor' ? await assignmentsFor(principal) : null;
    const result = await db.query("SELECT g.* FROM capx_intel.gates g JOIN capx_intel.roles r ON r.id=g.role_id AND r.version=g.role_version WHERE g.applicable AND g.kind<>'G1' AND g.status IN ('pending','changes_requested') ORDER BY g.created_at,g.id");
    return result.rows.filter(row => assignments === null || assigned(assignments, row)).map(gateDto);
  }

  async function decideGate({ principal, gateId, expectedVersion: wantedVersion, decision, comment, acceptedAi }) {
    localRole(principal, ['admin', 'mentor']);
    if (principal.role === 'admin') operationsScope(principal);
    const assignments = principal.role === 'mentor' ? await assignmentsFor(principal) : null;
    if (!['approved', 'changes_requested', 'rejected'].includes(decision)) fail(400, 'INVALID_DECISION', 'Choose an allowed gate decision.');
    if (acceptedAi !== undefined && (decision !== 'approved' || !Array.isArray(acceptedAi))) {
      fail(400, 'INVALID_AI_SELECTION', 'Record an approval to select AI proposals.');
    }
    const safeComment = redactKnownPatterns(shortText(comment, 'Decision comment', 800)).sourceText;
    const catalog = decision === 'approved' ? await services.getAssessmentCatalog() : [];
    const response = await db.transaction(async tx => {
      const id = (await tx.query('SELECT role_id FROM capx_intel.gates WHERE id=$1', [gateId])).rows[0]?.role_id;
      const role = id ? await roleRow(tx, id, { lock: true }) : null;
      const row = (await tx.query('SELECT * FROM capx_intel.gates WHERE id=$1 FOR UPDATE', [gateId])).rows[0];
      if (!row || (assignments !== null && !assigned(assignments, row))) fail(404, 'GATE_NOT_FOUND', 'Review gate not found.');
      assertVersion(row.version, wantedVersion);
      if (!row.applicable || row.kind === 'G1' || row.role_version !== role?.version || role.status !== 'confirmed' || !['pending', 'changes_requested'].includes(row.status)) {
        fail(409, 'GATE_CLOSED', 'This review gate no longer accepts decisions.');
      }
      if (row.kind === 'G4') {
        const motion = await tx.query(`SELECT 1 FROM capx_intel.stage_runs s JOIN capx_intel.jobs j ON j.id=s.job_id
          WHERE j.role_id=$1 AND j.role_version=$2 AND s.stage='A9' AND s.status='running' AND s.lease_until>clock_timestamp()`,
          [row.role_id, row.role_version]);
        if (motion.rowCount) fail(409, 'MOTION_REVIEW_RUNNING', 'Wait for the running motion proposal before recording a G4 decision.');
      }
      if (row.kind === 'G5' && decision === 'approved') {
        const course = await loadCourseVersion(tx, row.role_id, row.role_version);
        if (!course || hash(approvedRefs(course, catalog)) !== hash(row.review_payload.references)) {
          fail(422, 'ASSESSMENT_REGISTRY_CHANGED', 'The linked assessment version requires independent core validation.');
        }
      }
      let payload = row.review_payload;
      let subjectHash = row.subject_hash;
      if (acceptedAi?.length) {
        const course = await loadCourseVersion(tx, row.role_id, row.role_version);
        if (!course || course.status !== 'draft') fail(409, 'CURRICULUM_MISSING', 'Load the current draft before selecting a proposal.');
        const selected = selectAiArtifacts(row.kind, payload, acceptedAi, course, catalog, roleDto(role, true));
        payload = { ...payload, acceptedAi: selected };
        const checkpoints = row.kind === 'G3' ? await checkpointSpecs(tx, course) : [];
        subjectHash = aiReviewHash(row.kind, payload, checkpoints);
      }
      const updated = (await tx.query('UPDATE capx_intel.gates SET status=$2,version=version+1,review_payload=$3::jsonb,subject_hash=$4 WHERE id=$1 RETURNING *',
        [gateId, decision, json(payload), subjectHash])).rows[0];
      await tx.query('INSERT INTO capx_intel.gate_decisions (gate_id,gate_version,actor_id,decision,comment,subject_hash) VALUES ($1,$2,$3,$4,$5,$6)',
        [row.id, updated.version, principal.userId, decision, safeComment, subjectHash]);
      return gateDto(updated);
    });
    await audit(services, log, { principal, action: 'intel.gate.' + decision, subjectId: gateId,
      details: { version: response.version, ...(acceptedAi?.length ? { acceptedAi: response.reviewPayload.acceptedAi } : {}) } });
    return response;
  }

  async function checkpointSpecs(tx, course) {
    return (await tx.query('SELECT spec FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=$2', [course.id, course.version])).rows.map(row => row.spec);
  }

  async function publish(tx, job, role, capabilities, assessments) {
    if (job.status !== 'review' || role.version !== job.role_version || role.status !== 'confirmed') fail(409, 'PIPELINE_NOT_READY', 'This role version is not in publication review.');
    const rows = await gatesFor(tx, role.id, role.version);
    const unapproved = rows.filter(row => row.applicable && row.status !== 'approved').map(row => row.kind);
    if (rows.length !== 5 || unapproved.length) {
      fail(422, 'GATES_REQUIRED', 'Approve all applicable gates before publishing. ' + unapproved.join(', '));
    }
    const draft = await loadCourseVersion(tx, role.id, role.version);
    if (!draft || draft.status !== 'draft') fail(409, 'CURRICULUM_MISSING', 'Load the current curriculum draft before publishing.');
    const baselineCheckpoints = await checkpointSpecs(tx, draft);
    const selected = rows.filter(row => row.review_payload.acceptedAi !== undefined);
    let promotion = { course: draft, checkpoints: baselineCheckpoints, promotedCheckpoints: [] };
    if (selected.length) {
      const decisions = (await tx.query(
        "SELECT d.gate_id,d.subject_hash FROM capx_intel.gate_decisions d JOIN capx_intel.gates g ON g.id=d.gate_id AND g.version=d.gate_version WHERE d.decision='approved' AND g.id=ANY($1::text[])",
        [selected.map(row => row.id)],
      )).rows;
      promotion = promoteAiArtifacts({ course: draft, checkpoints: baselineCheckpoints, gates: selected, assessments, role: roleDto(role, true),
        decisionHashes: new Map(decisions.map(({ gate_id, subject_hash }) => [gate_id, subject_hash])) });
    }
    const { course, checkpoints, promotedCheckpoints } = promotion;
    const clips = unitsOf(course).flatMap(unit => unit.resources.filter(resource => resource.media?.kind === 'topic-clip')
      .map(resource => ({ ...resource, objective: unit.objectives[unit.objectiveIds.indexOf(resource.media.objectiveId)] })));
    if (clips.length) {
      const usable = (await tx.query(`SELECT f.resource_id,f.sha256,a.sha256 AS source_hash,a.cue_hash
        FROM capx_intel.topic_clip_files f JOIN capx_intel.tutorial_assets a ON a.id=f.tutorial_id
        WHERE f.resource_id=ANY($1::text[]) AND ${tutorialAvailable} ORDER BY a.id,f.resource_id FOR SHARE OF a`,
      [clips.map(clip => clip.id)])).rows;
      const byId = new Map(usable.map(item => [item.resource_id, item]));
      if (clips.some(({ id, media, objective }) => {
        const file = byId.get(id);
        return !objective || hash([media.objectiveId, objective.trim()]) !== media.objectiveHash ||
          !file || file.sha256 !== media.clipHash || file.source_hash !== media.sourceHash || file.cue_hash !== media.cueHash;
      })) fail(409, 'CLIP_REVIEW_STALE', 'A selected clip or source authorization changed. Reopen resource review.');
    }
    const errors = validateCourse({ course, role: roleDto(role, true), capabilities, assessments, checkpoints });
    const g5 = rows.find(row => row.kind === 'G5');
    if (errors.length || hash(approvedRefs(course, assessments)) !== hash(g5.review_payload.references)) {
      fail(422, 'CURRICULUM_REVIEW_STALE', 'Update the curriculum and review the current assessment references before publishing.');
    }
    for (const checkpoint of promotedCheckpoints) {
      const result = await tx.query('UPDATE capx_intel.checkpoints SET spec=$4::jsonb WHERE course_id=$1 AND course_version=$2 AND unit_id=$3',
        [course.id, course.version, checkpoint.unitId, json(checkpoint)]);
      if (result.rowCount !== 1) fail(422, 'AI_PROMOTION_INVALID', 'A reviewed checkpoint no longer matches its unit.');
    }
    await tx.query("UPDATE capx_intel.course_versions SET status='stale' WHERE course_id=$1 AND status='published'", [course.id]);
    const eligible = (await tx.query(
      `SELECT rc.id,p.unit_id FROM capx_intel.resource_placements p
       JOIN capx_intel.resource_catalog rc ON rc.id=p.resource_id
       WHERE p.course_id=$1 AND p.course_version=$2 AND rc.status IN ('draft','published') AND NOT EXISTS (
         SELECT 1 FROM capx_intel.source_opt_outs o WHERE o.url IN (rc.document->>'canonicalUrl',rc.document->>'creatorUrl',
           p.approved_document->>'canonicalUrl',p.approved_document->>'creatorUrl')
       ) ORDER BY rc.id,p.unit_id FOR UPDATE OF rc`,
      [course.id, course.version],
    )).rows;
    const eligiblePlacements = new Set(eligible.map(({ id, unit_id }) => json([unit_id, id])));
    for (const unit of unitsOf(course)) {
      unit.resources = unit.resources.map(resource => ({
        ...resource, status: eligiblePlacements.has(json([unit.id, resource.id])) ? 'published' : 'unavailable',
      }));
    }
    await tx.query(
      "UPDATE capx_intel.course_versions SET status='published',published_at=now(),document=$3::jsonb WHERE course_id=$1 AND version=$2",
      [course.id, course.version, json({ ...course, status: 'published' })],
    );
    await tx.query(
      `UPDATE capx_intel.resource_placements SET approved_document=jsonb_set(approved_document,'{status}',to_jsonb(
        CASE WHEN (unit_id,resource_id) IN (SELECT unit_id,id FROM jsonb_to_recordset($3::jsonb) AS visible(unit_id text,id text))
          THEN 'published'::text ELSE 'unavailable'::text END)) WHERE course_id=$1 AND course_version=$2`,
      [course.id, course.version, json(eligible)],
    );
    await tx.query("UPDATE capx_intel.resource_catalog SET status='published' WHERE status='draft' AND id=ANY($1::text[])", [eligible.map(({ id }) => id)]);
    await tx.query('UPDATE capx_intel.courses SET published_version=$2 WHERE id=$1', [course.id, course.version]);
    await tx.query("UPDATE capx_intel.role_versions SET status='published' WHERE role_id=$1 AND version=$2", [role.id, role.version]);
    await tx.query('UPDATE capx_intel.roles SET published_version=$2 WHERE id=$1', [role.id, role.version]);
    return (await tx.query("UPDATE capx_intel.jobs SET stage='published',status='published',version=version+1,updated_at=now() WHERE id=$1 RETURNING *", [job.id])).rows[0];
  }

  async function jobAction(principal, id, body) {
    operationsScope(principal);
    const check = (await db.query('SELECT * FROM capx_intel.jobs WHERE id=$1', [id])).rows[0];
    if (!check) fail(404, 'PIPELINE_NOT_FOUND', 'Pipeline not found.');
    assertVersion(check.version, body.expectedVersion);
    if (body.action === 'run') {
      if (!['queued', 'failed', 'running'].includes(check.status)) fail(409, 'INVALID_PIPELINE_ACTION', 'This pipeline is not ready to run.');
      const result = await runNext(id, body.expectedVersion);
      if (!result) fail(409, 'PIPELINE_BUSY', 'A worker holds the lease or the retry window has not opened.');
      await audit(services, log, { principal, action: 'intel.pipeline.run', subjectId: id, details: { version: result.version } });
      return result;
    }
    const [capabilities, assessments] = body.action === 'publish' ? await registry() : [[], []];
    const next = await db.transaction(async tx => {
      const role = await roleRow(tx, check.role_id, { lock: true });
      const job = (await tx.query('SELECT * FROM capx_intel.jobs WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!job || !role) fail(404, 'PIPELINE_NOT_FOUND', 'Pipeline not found.');
      assertVersion(job.version, body.expectedVersion);
      if (body.action === 'publish') return publish(tx, job, role, capabilities, assessments);
      const transitions = {
        pause: { queued: 'paused', running: 'paused', failed: 'paused' },
        resume: { paused: 'queued' },
        retry: { failed: 'queued', dead_letter: 'queued' },
        cancel: { queued: 'cancelled', paused: 'cancelled', failed: 'cancelled', dead_letter: 'cancelled', running: 'cancelled', review: 'cancelled' },
      };
      const newStatus = Object.hasOwn(transitions, body.action) ? transitions[body.action][job.status] : null;
      if (!newStatus) fail(409, 'INVALID_PIPELINE_ACTION', 'This action is unavailable for the current pipeline state.');
      return (await tx.query(
        'UPDATE capx_intel.jobs SET status=$2,version=version+1,attempts=CASE WHEN $3 THEN 0 ELSE attempts END,available_at=now(),lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 RETURNING *',
        [id, newStatus, body.action === 'retry'],
      )).rows[0];
    });
    await audit(services, log, { principal, action: 'intel.pipeline.' + body.action, subjectId: id, details: { version: next.version } });
    return pipelineDto(next);
  }

  function register(add) {
    add('GET', '/courses', ({ principal, query }) => {
      localRole(principal, ['learner', 'employer', 'mentor', 'admin']);
      return listPublished(db, query.roleId, query);
    });
    add('GET', '/courses/:id', async ({ principal, params, query }) => {
      localRole(principal, ['learner', 'employer', 'mentor', 'admin']);
      const version = query.version === undefined ? undefined : expectedVersion(Number(query.version));
      const course = await publishedCourse(db, params.id, version);
      if (!course) fail(404, 'COURSE_NOT_FOUND', 'Published course not found.');
      return course;
    });
    add('GET', '/admin/pipelines', async ({ principal, query }) => {
      operationsScope(principal);
      const limit = limitOf(query.limit);
      const result = await db.query('SELECT * FROM capx_intel.jobs WHERE id>$1 AND ($2::text IS NULL OR status=$2) ORDER BY id LIMIT $3', [query.cursor ?? '', query.status ?? null, limit + 1]);
      return paged(result.rows.map(pipelineDto), limit);
    });
    add('POST', '/admin/pipelines/:id/action', ({ principal, params, body }) => jobAction(principal, params.id, body));
    add('GET', '/admin/gates', async ({ principal, query }) => {
      operationsScope(principal);
      const limit = limitOf(query.limit);
      const result = await db.query('SELECT g.* FROM capx_intel.gates g JOIN capx_intel.roles r ON r.id=g.role_id AND r.version=g.role_version WHERE g.id>$1 AND ($2::text IS NULL OR g.status=$2) ORDER BY g.id LIMIT $3', [query.cursor ?? '', query.status ?? null, limit + 1]);
      return paged(result.rows.map(gateDto), limit);
    });
    add('POST', '/admin/gates/:id/decision', ({ principal, params, body }) => {
      operationsScope(principal);
      return decideGate({ ...body, principal, gateId: params.id });
    });
  }

  return {
    register, enqueue, stageDrift, runNext, claim, heartbeat,
    getPendingGates, decideGate,
    getPublishedCourse: (id, version) => publishedCourse(db, id, version),
    listPublishedCourses: async roleId => (await listPublished(db, roleId, { limit: 100 })).items,
    getUnitCheckpoint: (id, version) => currentCheckpoint(db, id, version),
  };
}
