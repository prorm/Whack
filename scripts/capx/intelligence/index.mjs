import { redactKnownPatterns, validateSemanticProposal } from './compiler.mjs';
import { DEMO_ROLES } from './demo-fixtures.mjs';
import { createBudgetLedger, createVertexProposer, HARD_CAP_MICRODOLLARS, loadProviderConfig } from './providers.mjs';
import { createSourceScouts, discoverUnitResources } from './sources.mjs';
import { coachFromPublishedUnit, suggestModeration } from './explain.mjs';
import { listEvaluations, selectResource } from './resource-review.mjs';
import { registerTopicClips } from './topic-clips.mjs';
import { createPipeline, loadCourseVersion } from './pipeline.mjs';
import { compileInput, currentEmployerRole, insertRoleVersion, registerRoleRoutes, roleRow } from './roles.mjs';
import { assertVersion, audit, expectedVersion, fail, json, limitOf, localRole, operationsScope, page, paged, shortText, wrapRoute } from './support.mjs';
import { createAiClient } from './ai/client.mjs';
import { mentorPassages } from './ai/stages.mjs';
import { loadAiConfig, publicAiConfig } from './ai/config.mjs';
import { createAiOrchestrator } from './ai/orchestrator.mjs';

function rateLimiter(maximum, windowMs) {
  const records = new Map();
  return function check(key) {
    const now = Date.now();
    const bucket = records.get(key);
    if (!bucket || bucket.until <= now) {
      if (records.size >= 1024) {
        for (const [id, record] of records) if (record.until <= now) records.delete(id);
        if (records.size >= 1024) fail(429, 'RATE_LIMIT', 'This tool is busy. Try again shortly.');
      }
      records.set(key, { count: 1, until: now + windowMs });
    } else if (bucket.count >= maximum) {
      fail(429, 'RATE_LIMIT', 'The request limit has been reached. Try again shortly.');
    } else {
      bucket.count++;
    }
  };
}

export async function registerIntelligence({ route, db, services, env = {}, log, aiOptions = {} }) {
  const add = (method, path, handler) => wrapRoute(route, log, method, path, handler);
  const pipeline = createPipeline({ db, services, log });
  const roles = registerRoleRoutes({ add, db, services, log, ...pipeline, loadCourseVersion });
  pipeline.register(add);
  registerTopicClips({ route, db, services, storage: env.CAPX_STORAGE_DIR, log, selectResource });

  const configuration = loadProviderConfig(env);
  const ledger = createBudgetLedger(db, configuration);
  const semantic = createVertexProposer({
    db, env, getAccessToken: services.getVertexAccessToken,
    sanitize: text => redactKnownPatterns(text).sourceText,
  });
  const scouts = createSourceScouts({ db, env });
  const ai = createAiClient({ db, env, getAccessToken: services.getVertexAccessToken, log, ...aiOptions });
  const orchestrator = createAiOrchestrator({ db, services, client: ai, log, loadCourseVersion });
  const limitAnalysis = rateLimiter(6, 60_000);
  const limitProposal = rateLimiter(4, 60_000);
  const limitCoach = rateLimiter(12, 60_000);

  add('POST', '/employer/roles/:id/semantic-proposals', async ({ principal, params, body }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    assertVersion(row.version, body.expectedVersion);
    if (row.status !== 'draft') fail(409, 'ROLE_CONFIRMED', 'Semantic review is available before employer confirmation.');
    limitProposal(principal.userId);
    const feature = await db.query("SELECT enabled FROM capx_intel.feature_flags WHERE name='semantic'");
    if (feature.rows[0]?.enabled !== true) return { mode: 'deterministic', reason: 'Semantic review is disabled in settings.', proposals: [], latencyMs: 0 };
    const capabilities = await services.getCapabilities();
    const result = await semantic.propose({ courseId: row.course_id ?? row.id, source: row.compilation.sourceText, capabilities });
    const checked = validateSemanticProposal({ requirements: result.proposals.map(({ start, end, ...proposal }) => ({
      ...proposal, span: { start, end }, priority: 'must', level: 'working',
    })) }, row.compilation.sourceText, capabilities);
    if (checked.accepted.length) {
      await db.transaction(async tx => {
        const latest = await roleRow(tx, row.id, { lock: true });
        if (!latest || latest.version !== row.version || latest.status !== 'draft') {
          fail(409, 'VERSION_CONFLICT', 'This role changed while the second opinion was running.');
        }
        await tx.query("UPDATE capx_intel.role_versions SET compilation=jsonb_set(compilation,'{semanticProposals}',$3::jsonb) WHERE role_id=$1 AND version=$2",
          [row.id, row.version, json(checked.accepted)]);
      });
    }
    return { ...result, proposals: checked.accepted, rejected: checked.rejected };
  });

  // A1 requirement analysis: work units and unsupported terms as proposals for the employer's G1 confirmation.
  add('POST', '/employer/roles/:id/ai-analysis', async ({ principal, params, body }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    assertVersion(row.version, body.expectedVersion);
    if (row.status !== 'draft') fail(409, 'ROLE_CONFIRMED', 'Requirement analysis is available before employer confirmation.');
    limitAnalysis(principal.userId);
    const capabilities = await services.getCapabilities();
    const result = await ai.invoke({ stage: 'A1', courseId: row.course_id ?? row.id, context: {
      sourceText: row.compilation.sourceText, capabilities, compiledCapabilityIds: row.compilation.capabilityIds ?? [] } });
    // Accepted mappings become selectable proposals for this exact draft version, like the semantic second opinion.
    const proposals = (result.semantic?.accepted ?? []).map(({ capabilityId, quote, start, end, confidence, priority, level }) =>
      ({ capabilityId, quote, span: { start, end }, confidence, priority, level }));
    const checked = validateSemanticProposal({ requirements: proposals }, row.compilation.sourceText, capabilities);
    if (checked.accepted.length) {
      await db.transaction(async tx => {
        const latest = await roleRow(tx, row.id, { lock: true });
        if (!latest || latest.version !== row.version || latest.status !== 'draft') fail(409, 'VERSION_CONFLICT', 'This role changed while the analysis was running.');
        const existing = latest.compilation.semanticProposals ?? [];
        const keys = new Set(existing.map(item => item.capabilityId + ':' + item.span?.start + ':' + item.span?.end));
        const merged = [...existing, ...checked.accepted.filter(item => !keys.has(item.capabilityId + ':' + item.span.start + ':' + item.span.end))];
        await tx.query("UPDATE capx_intel.role_versions SET compilation=jsonb_set(compilation,'{semanticProposals}',$3::jsonb) WHERE role_id=$1 AND version=$2",
          [row.id, row.version, json(merged)]);
      });
    }
    return { mode: result.mode, status: result.status, reason: result.reason ?? null, invocationId: result.invocationId,
      workUnits: result.semantic?.accepted ?? [], proposals: checked.accepted.map(({ capabilityId, quote, span, confidence, priority, level }) => ({ capabilityId, quote, span, confidence, priority, level })),
      pending: result.semantic?.pending ?? [], rejected: [...(result.semantic?.rejected ?? []), ...checked.rejected], errors: result.errors ?? [] };
  });
  add('GET', '/admin/ai/config', ({ principal }) => {
    operationsScope(principal);
    return publicAiConfig(loadAiConfig(env));
  });
  add('GET', '/admin/ai/invocations', async ({ principal, query }) => {
    operationsScope(principal);
    const limit = limitOf(query.limit);
    const result = await db.query(`SELECT id,stage,prompt_id AS "promptId",prompt_version AS "promptVersion",model,location,mode,status,course_id AS "courseId",job_id AS "jobId",
      validation,usage,reservations,attempts,latency_ms AS "latencyMs",reason,redaction_categories AS "redactionCategories",injection_flags AS "injectionFlags",created_at AS "createdAt"
      FROM capx_intel.ai_invocations WHERE ($1::text IS NULL OR job_id=$1) ORDER BY created_at DESC, id LIMIT $2`, [query.jobId ?? null, limit]);
    return page(result.rows);
  });
  add('GET', '/admin/pipelines/:id/stages', async ({ principal, params }) => {
    operationsScope(principal);
    return page(await orchestrator.stageRows(params.id));
  });
  add('POST', '/admin/pipelines/:id/ai-stages', ({ principal, params, body }) => orchestrator.run({ principal, jobId: params.id,
    stages: body.stages ?? undefined, signal: AbortSignal.timeout(10 * 60_000) }));
  add('POST', '/admin/pipelines/:id/ai-stages/reset', ({ principal, params, body }) => orchestrator.reset({ principal, jobId: params.id, stage: body.stage }));

  add('GET', '/admin/runs', async ({ principal, query }) => {
    operationsScope(principal);
    const limit = limitOf(query.limit);
    const result = await db.query('SELECT id,job_id AS "jobId",actor,stage,status,prompt_version AS "promptVersion",duration_ms AS "durationMs",detail,created_at AS "createdAt" FROM capx_intel.runs WHERE id>$1 AND ($2::text IS NULL OR job_id=$2) ORDER BY id LIMIT $3', [query.cursor ?? '', query.jobId ?? null, limit + 1]);
    return paged(result.rows, limit);
  });
  add('GET', '/admin/resources', async ({ principal, query }) => {
    operationsScope(principal);
    const limit = limitOf(query.limit);
    const result = await db.query('SELECT id,document,status,updated_at AS "updatedAt" FROM capx_intel.resource_catalog WHERE id>$1 AND ($2::text IS NULL OR status=$2) ORDER BY id LIMIT $3', [query.cursor ?? '', query.status ?? null, limit + 1]);
    return paged(result.rows, limit);
  });
  add('POST', '/admin/resources/discover', async ({ principal, body }) => {
    operationsScope(principal);
    const courseId = shortText(body.courseId, 'Course');
    const unitId = shortText(body.unitId, 'Unit');
    const courseVersion = expectedVersion(body.courseVersion);
    const resultRow = (await db.query("SELECT document,status FROM capx_intel.course_versions WHERE course_id=$1 AND version=$2 AND status IN ('draft','published')",
      [courseId, courseVersion])).rows[0];
    const course = resultRow ? { ...resultRow.document, status: resultRow.status } : null;
    if (!course?.modules.some(module => module.units.some(unit => unit.id === unitId))) {
      fail(404, 'UNIT_NOT_FOUND', 'Published unit not found.');
    }
    const result = await discoverUnitResources({ db, scouts, course, unitId, capabilities: await services.getCapabilities(), signal: AbortSignal.timeout(20_000) });
    await audit(services, log, { principal, action: 'intel.resource.discover', subjectId: unitId, details: { courseId, queued: result.queued.length } });
    return result;
  });
  add('GET', '/admin/resources/evaluations', async ({ principal, query }) => {
    operationsScope(principal);
    const courseId = shortText(query.courseId, 'Course');
    const courseVersion = expectedVersion(Number(query.courseVersion));
    const unitId = query.unitId === undefined ? undefined : shortText(query.unitId, 'Unit');
    return page(await listEvaluations(db, { courseId, courseVersion, unitId }));
  });
  add('POST', '/admin/resources/select', async ({ principal, body }) => {
    operationsScope(principal);
    const courseId = shortText(body.courseId, 'Course');
    const courseVersion = expectedVersion(body.courseVersion);
    const unitId = shortText(body.unitId, 'Unit');
    const resourceId = shortText(body.resourceId, 'Resource');
    const result = await selectResource({ db, courseId, courseVersion, unitId, resourceId, expectedVersion: expectedVersion(body.expectedVersion) });
    await audit(services, log, { principal, action: 'intel.resource.select', subjectId: resourceId, details: { courseId, courseVersion, unitId } });
    return result;
  });
  add('POST', '/admin/resources/:id/action', async ({ principal, params, body }) => {
    operationsScope(principal);
    if (!['delist', 'restore', 'opt_out'].includes(body.action)) fail(400, 'INVALID_RESOURCE_ACTION', 'Choose a valid resource action.');
    const comment = redactKnownPatterns(shortText(body.comment, 'Action reason', 800)).sourceText;
    const result = await db.transaction(async tx => {
      const item = (await tx.query('SELECT * FROM capx_intel.resource_catalog WHERE id=$1 FOR UPDATE', [params.id])).rows[0];
      if (!item) fail(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
      const canonicalUrl = item.document.canonicalUrl;
      if (body.action === 'opt_out') {
        if (typeof canonicalUrl !== 'string' || !canonicalUrl.startsWith('https://')) fail(422, 'SOURCE_URL_REQUIRED', 'A canonical external URL is required for opt-out.');
        await tx.query('INSERT INTO capx_intel.source_opt_outs (url,reason,actor_id) VALUES ($1,$2,$3) ON CONFLICT (url) DO NOTHING', [canonicalUrl, comment, principal.userId]);
      }
      if (body.action === 'restore') {
        const optedOut = (await tx.query('SELECT url FROM capx_intel.source_opt_outs WHERE url=$1 LIMIT 1', [canonicalUrl])).rows[0];
        if (optedOut) fail(409, 'RESOURCE_OPTED_OUT', 'This resource has an active creator opt-out.');
        const placement = (await tx.query('SELECT 1 FROM capx_intel.resource_placements p JOIN capx_intel.course_versions v USING (course_id) WHERE p.resource_id=$1 AND p.course_version=v.version AND v.published_at IS NOT NULL LIMIT 1', [item.id])).rows[0];
        if (!placement) fail(422, 'RESOURCE_NOT_REVIEWED', 'Restore requires a previously approved placement.');
      }
      return (await tx.query('UPDATE capx_intel.resource_catalog SET status=$2,updated_at=now() WHERE id=$1 RETURNING id,document,status,updated_at AS "updatedAt"',
        [params.id, body.action === 'restore' ? 'published' : 'unavailable'])).rows[0];
    });
    await audit(services, log, { principal, action: 'intel.resource.' + body.action, subjectId: params.id, details: { comment } });
    return result;
  });
  add('GET', '/admin/budget', async ({ principal, query }) => {
    operationsScope(principal);
    const summary = await ledger.summary(query.courseId);
    const anthropic = await ledger.summary(query.courseId, 'anthropic');
    return { ...summary, capMicrodollars: summary.globalCapMicrodollars, ...semantic.status(), elevenLabs: publicAiConfig(loadAiConfig(env)).elevenLabs.mode,
      anthropic: { capMicrodollars: anthropic.globalCapMicrodollars, committedMicrodollars: anthropic.committedMicrodollars, estimatedMicrodollars: anthropic.estimatedMicrodollars, remainingMicrodollars: anthropic.remainingMicrodollars, uncertainReservations: anthropic.uncertainReservations } };
  });
  add('GET', '/admin/source-health', async ({ principal }) => {
    operationsScope(principal);
    const sources = await scouts.health();
    return page(sources.map(source => ({ ...source, detail: source.code ?? '' })));
  });

  async function settings() {
    const result = await db.query('SELECT name,enabled FROM capx_intel.feature_flags');
    const flags = new Map(result.rows.map(item => [item.name, item.enabled]));
    const ai = publicAiConfig(loadAiConfig(env));
    return { pipelineEnabled: flags.get('pipeline') !== false, semanticEnabled: flags.get('semantic') === true, aiStagesEnabled: flags.get('ai_stages') !== false,
      provider: semantic.status(), ai, hardCapMicrodollars: HARD_CAP_MICRODOLLARS, elevenLabs: ai.elevenLabs.mode };
  }
  add('GET', '/admin/settings', ({ principal }) => {
    operationsScope(principal);
    return settings();
  });
  add('POST', '/admin/settings', async ({ principal, body }) => {
    operationsScope(principal);
    const fields = { pipelineEnabled: 'pipeline', semanticEnabled: 'semantic', aiStagesEnabled: 'ai_stages' };
    const entries = Object.entries(body);
    if (!entries.length || entries.some(([name, value]) => !Object.hasOwn(fields, name) || typeof value !== 'boolean')) {
      fail(400, 'INVALID_SETTINGS', 'Supply a supported feature switch and a boolean value.');
    }
    await db.transaction(async tx => {
      for (const [name, value] of entries.sort(([left], [right]) => left.localeCompare(right))) {
        await tx.query('INSERT INTO capx_intel.feature_flags (name,enabled) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=now()', [fields[name], value]);
      }
    });
    await audit(services, log, { principal, action: 'intel.settings.change', subjectId: 'intelligence', details: Object.fromEntries(entries) });
    return settings();
  });
  add('POST', '/coach/ask', async ({ principal, body }) => {
    localRole(principal, ['learner']);
    limitCoach(principal.userId);
    const question = shortText(body.question, 'Question', 600);
    const courseId = shortText(body.courseId, 'Course');
    const unitId = shortText(body.unitId, 'Unit');
    const course = await pipeline.getPublishedCourse(courseId, body.version === undefined ? undefined : expectedVersion(body.version));
    const unit = course?.modules.flatMap(module => module.units).find(item => item.id === unitId);
    if (!unit) fail(404, 'UNIT_NOT_FOUND', 'Published unit not found.');
    const fallback = coachFromPublishedUnit({ courseId, courseVersion: course.version, unit, question });
    if (fallback.kind === 'assessment_redirect' || ai.configuration().stages.MENTOR.mode === 'unavailable') return { ...fallback, mode: 'deterministic' };
    const result = await ai.invoke({ stage: 'MENTOR', courseId, context: { unit: { ...unit, notes: unit.resources?.find(item => item.notes)?.notes?.summary }, question } });
    if (result.status !== 'succeeded') return { ...fallback, mode: 'deterministic', aiStatus: result.status };
    const passages = mentorPassages(unit);
    return { ...fallback, kind: 'mentor', mode: result.mode, model: result.model ?? null, promptVersion: result.promptVersion ?? null, invocationId: result.invocationId,
      answer: result.output.answer, workedExample: result.output.workedExample, followUpQuestion: result.output.followUpQuestion,
      recommendedActivity: result.output.recommendedActivity, confidence: result.output.confidence, escalateToMentor: result.output.escalateToMentor,
      citations: result.output.citations.map(citation => ({ ...citation, text: String(passages[citation.field]?.[citation.index] ?? '').slice(0, 240) })),
      notice: 'Practice help only. It does not grade or award anything.' };
  });

  add('POST', '/admin/moderation/advice', ({ principal, body }) => {
    operationsScope(principal);
    return suggestModeration(shortText(body.text, 'Comment', 1500));
  });

  async function seedDemo(tx, capabilities) {
    for (const fixture of DEMO_ROLES) {
      const existing = (await tx.query('SELECT demo FROM capx_intel.roles WHERE id=$1', [fixture.id])).rows[0];
      if (existing) {
        if (!existing.demo) fail(409, 'DEMO_ID_IN_USE', 'A demo fixture ID is already assigned.');
        continue;
      }
      // The comparison examples are explicitly curated fixture roles. Paylane begins at G1.
      const showcase = fixture.id !== 'role-paylane-backend' && !fixture.beginsInReview;
      const compiled = compileInput(fixture, capabilities);
      await tx.query('INSERT INTO capx_intel.roles (id,org_id,company_name,demo,version,published_version,course_id) VALUES ($1,$2,$3,true,1,$4,$5)',
        [fixture.id, fixture.orgId, fixture.companyName, showcase ? 1 : null, fixture.beginsInReview ? fixture.courseId : null]);
      await insertRoleVersion(tx, { id: fixture.id, version: 1, title: fixture.title, status: showcase ? 'published' : 'draft', compiled });
    }
    return { demo: true, seedVersion: 1 };
  }

  async function demoOperation(principal, reset) {
    operationsScope(principal);
    if (principal.demo !== true) fail(403, 'DEMO_ONLY', 'Demo maintenance requires a demo administrator.');
    const capabilities = await services.getCapabilities();
    return db.transaction(async tx => {
      await tx.query('SELECT pg_advisory_xact_lock(129827132)');
      if (reset) await tx.query('DELETE FROM capx_intel.roles WHERE demo AND id=ANY($1::text[])', [DEMO_ROLES.map(role => role.id)]);
      return seedDemo(tx, capabilities);
    });
  }

  return {
    ...roles,
    getPublishedCourse: pipeline.getPublishedCourse,
    listPublishedCourses: pipeline.listPublishedCourses,
    getPendingGates: pipeline.getPendingGates,
    decideGate: pipeline.decideGate,
    getUnitCheckpoint: pipeline.getUnitCheckpoint,
    runNext: pipeline.runNext,
    seedDemo: ({ principal }) => demoOperation(principal, false),
    resetDemo: ({ principal }) => demoOperation(principal, true),
  };
}
