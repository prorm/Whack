import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { registerIntelligence } from '../../../scripts/capx/intelligence/index.mjs';
import { createPipeline } from '../../../scripts/capx/intelligence/pipeline.mjs';
import { migratePreview } from '../../../scripts/capx/intelligence/preview/database.mjs';
import { demoPrincipal, fixtureServices, previewTransport, routeTable } from '../../../scripts/capx/intelligence/preview/transport.mjs';

import { disposableDatabase } from './database-fixture.mjs';

const url = process.env.CAPX_INTEL_TEST_DATABASE_URL;
const employer = demoPrincipal('employer');
const admin = demoPrincipal('admin');
const mentor = demoPrincipal('mentor');
const learner = demoPrincipal('learner');
const roleId = 'role-paylane-backend';
const rolePath = '/employer/roles/' + roleId;

test('PostgreSQL contract, review, immutable publication, lease recovery and real stack diff', { skip: !url && 'Set CAPX_INTEL_TEST_DATABASE_URL to a loopback admin database' }, async t => {
  const db = await disposableDatabase(t, url);
  assert.deepEqual(await migratePreview(db), ['intelligence:001_domain.sql', 'intelligence:002_providers.sql', 'intelligence:003_resource_evaluations.sql', 'intelligence:004_ai_stages.sql', 'intelligence:006_release_provider_budget.sql', 'intelligence:007_scribe_usage.sql', 'intelligence:008_topic_clips.sql']);
  assert.deepEqual(await migratePreview(db), []);
  const audits = [];
  const services = fixtureServices({
    audit: event => audits.push(event),
    getMentorAssignments: principal => principal.userId === mentor.userId ? [roleId] : [],
  });
  const table = routeTable();
  const intel = await registerIntelligence({ route: table.route, db, services, env: {}, log: console });
  await intel.seedDemo({ principal: admin });
  await intel.seedDemo({ principal: admin });
  const invoke = (method, path, principal, body, query) => table.execute(method, path, { principal, body, query });
  const get = (path, principal = employer, query) => invoke('GET', path, principal, {}, query);
  const post = (path, principal, body) => invoke('POST', path, principal, body);
  const assertError = (result, status, code) => {
    assert.equal(result.status, status, JSON.stringify(result));
    assert.equal(result.error.code, code);
  };

  await t.test('tenant checks, fixture comparison and source span privacy', async () => {
    assertError(await get(rolePath, null), 401, 'UNAUTHENTICATED');
    assertError(await get(rolePath, demoPrincipal('employer', 'demo-kiranacart')), 404, 'ROLE_NOT_FOUND');
    assertError(await get('/admin/pipelines', employer), 403, 'FORBIDDEN');
    assertError(await get('/admin/pipelines', { ...admin, scopes: [] }), 403, 'FORBIDDEN');
    const comparison = (await get(rolePath + '/compare')).data;
    assert.equal(comparison.comparedRoles.length, 3);
    assert.ok(comparison.sharedFoundationIds.length > 0);
    assert.ok(comparison.comparedRoles.every(role => role.branchIds.length > 0));
    assert.equal(await intel.getRole(roleId), null);
    const canary = 'synthetic-credential-for-test-only';
    const created = await post('/employer/roles', employer, { title: 'QA Analyst', companyName: 'DEMO', source: '🧪 Write unit tests.\nAPI_KEY=' + canary + '\nUse Temporal.', workProfile: {} });
    assert.ok(created.data, JSON.stringify(created));
    assert.ok(!JSON.stringify(created).includes(canary));
    assert.ok(!JSON.stringify((await db.query('SELECT compilation FROM capx_intel.role_versions WHERE role_id=$1', [created.data.id])).rows).includes(canary));
    for (const requirement of created.data.requirements) {
      assert.equal(created.data.sourceText.slice(requirement.span.start, requirement.span.end), requirement.quote);
    }
    assert.ok(created.data.awaitingValidation.some(item => /temporal/i.test(item.label)));
  });

  await t.test('only a validated proposal attached to the current draft can enter G1', async () => {
    const created = await post('/employer/roles', employer, { title: 'Reviewer fixture', companyName: 'DEMO', source: 'Write unit tests.', workProfile: {} });
    assert.ok(created.data, JSON.stringify(created));
    const createdPath = '/employer/roles/' + created.data.id;
    const proposal = { capabilityId: 'containers', quote: 'Write unit tests', span: { start: 0, end: 16 },
      confidence: 0.91, priority: 'nice', level: 'awareness' };
    const defaultMode = await post(createdPath + '/semantic-proposals', employer, { expectedVersion: 1 });
    assert.equal(defaultMode.data.mode, 'deterministic');
    assertError(await post(createdPath + '/confirm', employer, { expectedVersion: 1, semanticRequirements: [proposal] }), 422, 'INVALID_SEMANTIC_SELECTION');
    await db.query("UPDATE capx_intel.role_versions SET compilation=jsonb_set(compilation,'{semanticProposals}',$2::jsonb) WHERE role_id=$1 AND version=1",
      [created.data.id, JSON.stringify([proposal])]);
    assert.equal(created.data.sourceText.slice(proposal.span.start, proposal.span.end), proposal.quote);
    const confirmed = await post(createdPath + '/confirm', employer, { expectedVersion: 1, semanticRequirements: [proposal] });
    const accepted = confirmed.data?.requirements.find(requirement => requirement.id.startsWith('semantic-'));
    assert.equal(accepted?.priority, 'nice', JSON.stringify(confirmed));
    assert.ok(confirmed.data.capabilityIds.includes('containers'));
  });

  let pipelineId;
  let jobVersion;
  await t.test('employer confirmation, idempotent enqueue, restart and kill switch', async () => {
    assertError(await post(rolePath + '/generate', employer, { expectedVersion: 1 }), 422, 'G1_REQUIRED');
    const confirmed = await post(rolePath + '/confirm', employer, { expectedVersion: 1, comment: 'Fixture employer confirmed.' });
    assert.equal(confirmed.data?.status, 'confirmed', JSON.stringify(confirmed));
    const enqueued = await post(rolePath + '/generate', employer, { expectedVersion: 1 });
    assert.equal(enqueued.data?.pipeline.status, 'queued', JSON.stringify(enqueued));
    assert.deepEqual((await post(rolePath + '/generate', employer, { expectedVersion: 1 })).data, enqueued.data);
    pipelineId = enqueued.data.pipeline.id;
    await post('/admin/settings', admin, { pipelineEnabled: false });
    assertError(await post('/admin/pipelines/' + pipelineId + '/action', admin, { expectedVersion: 1, action: 'run' }), 409, 'PIPELINE_DISABLED');
    await post('/admin/settings', admin, { pipelineEnabled: true });
    const [first, second] = await Promise.all([createPipeline({ db, services }).claim(), createPipeline({ db, services }).claim()]);
    assert.equal([first, second].filter(Boolean).length, 1);
    await db.query("UPDATE capx_intel.jobs SET lease_until=now()-interval '1 second' WHERE id=$1", [pipelineId]);
    const restarted = await registerIntelligence({ route: routeTable().route, db, services, env: {}, log: console });
    const prepared = await restarted.runNext(pipelineId);
    assert.equal(prepared?.status, 'review');
    assert.equal(prepared.attempts, 2);
    jobVersion = prepared.version;
    assert.equal(await restarted.runNext(pipelineId), null);
  });

  await t.test('publication is gated and public course JSON has no private keys', async () => {
    const actionPath = '/admin/pipelines/' + pipelineId + '/action';
    assertError(await post(actionPath, admin, { expectedVersion: jobVersion, action: 'publish' }), 422, 'GATES_REQUIRED');
    const gateResult = await get('/admin/gates', admin);
    const gates = gateResult.data.items.filter(gate => gate.subjectId === roleId);
    assert.deepEqual(gates.map(gate => gate.kind), ['G1', 'G2', 'G3', 'G4', 'G5']);
    // The Payments draft now carries compiled motion explainers, so G4 media review applies.
    assert.equal(gates.find(gate => gate.kind === 'G4').applicable, true);
    assert.deepEqual(gates.find(gate => gate.kind === 'G4').reviewPayload.resources.map(item => item.media.lessonId).sort(), ['explainer-duplicate-charge', 'explainer-refund-invariant']);
    assert.deepEqual(await intel.getPendingGates(mentor).then(rows => rows.map(row => row.kind)), ['G2', 'G3', 'G4', 'G5']);
    assert.deepEqual(await intel.getPendingGates({ ...mentor, userId: 'other' }), []);
    for (const gate of gates.filter(row => row.applicable && row.kind !== 'G1')) {
      const decisionPath = '/admin/gates/' + encodeURIComponent(gate.id) + '/decision';
      assertError(await post(decisionPath, employer, { expectedVersion: gate.version, decision: 'approved', comment: 'Invalid actor.' }), 403, 'FORBIDDEN');
      const decision = await post(decisionPath, admin, { expectedVersion: gate.version, decision: 'approved', comment: 'Reviewed fixture curriculum and public practice.' });
      assert.equal(decision.data?.status, 'approved', JSON.stringify(decision));
      assertError(await post(decisionPath, admin, { expectedVersion: gate.version, decision: 'approved', comment: 'Stale decision.' }), 409, 'VERSION_CONFLICT');
    }
    const published = await post(actionPath, admin, { expectedVersion: jobVersion, action: 'publish' });
    assert.equal(published.data?.status, 'published', JSON.stringify(published));
    assert.equal((await intel.getRole(roleId)).status, 'published');
    const course = await intel.getPublishedCourse('course-pay-101');
    assert.equal(course.status, 'published');
    const unit = course.modules.flatMap(module => module.units).find(unit => unit.checkpointId);
    assert.ok(unit);
    assert.ok((await intel.getUnitCheckpoint(unit.id, 1)).answers);
    assert.ok(!/"(answers|hiddenTests|seed|variants)"/.test(JSON.stringify(course)));
    assert.deepEqual((await get('/courses/course-pay-101', learner)).data, course);
  });

  await t.test('concurrent version updates produce one delta and preserve the pinned course', async () => {
    const updates = await Promise.all([1, 2].map(() => post(rolePath + '/update', employer, { expectedVersion: 1, appendDockerCi: true })));
    const updated = updates.find(item => item.data);
    assert.equal(updated?.data.version, 2, JSON.stringify(updates));
    assertError(updates.find(item => item.error), 409, 'VERSION_CONFLICT');
    const diff = await get(rolePath + '/diff');
    assert.ok(diff.data.addedIds.includes('containers'));
    assert.ok(diff.data.addedIds.includes('ci-cd'));
    assert.ok(diff.data.newEffortMinutes > 0);
    assert.equal(updated.data.draftCourse.status, 'draft');
    assert.equal((await intel.getPublishedCourse('course-pay-101')).version, 1);
    assert.equal(await intel.getPublishedCourse('course-pay-101', 2), null);
    const same = await post(rolePath + '/update', employer, { expectedVersion: 2, appendDockerCi: true });
    assert.equal(same.data?.noOp, true, JSON.stringify(same));
    assert.deepEqual((await get(rolePath + '/versions')).data.items.map(item => item.version), [2, 1]);
    await post(rolePath + '/confirm', employer, { expectedVersion: 2 });
    const generated = await post(rolePath + '/generate', employer, { expectedVersion: 2 });
    const nextPipeline = await intel.runNext(generated.data.pipeline.id);
    for (const gate of (await get('/admin/gates', admin)).data.items.filter(gate => gate.subjectId === roleId && gate.applicable && gate.kind !== 'G1')) {
      const reviewed = await post('/admin/gates/' + encodeURIComponent(gate.id) + '/decision', admin, {
        expectedVersion: gate.version, decision: 'approved', comment: 'Review version 2 of the fictional role.',
      });
      assert.equal(reviewed.data?.status, 'approved', JSON.stringify(reviewed));
    }
    const nextPublication = await post('/admin/pipelines/' + encodeURIComponent(nextPipeline.id) + '/action', admin, { expectedVersion: nextPipeline.version, action: 'publish' });
    assert.equal(nextPublication.data?.status, 'published', JSON.stringify(nextPublication));
    assert.equal((await intel.getPublishedCourse('course-pay-101')).version, 2);
    assert.equal((await intel.getPublishedCourse('course-pay-101', 1)).status, 'stale');
    assert.equal((await intel.getPublishedCourse('course-pay-101', 1)).version, 1);
    const restored = await post(rolePath + '/update', employer, { expectedVersion: 2, restoreVersion: 1 });
    assert.equal(restored.data.version, 3);
    assert.ok(!(restored.data.capabilityIds.includes('containers')));
    assert.ok(audits.some(event => event.action === 'intel.pipeline.publish'));
  });

  await t.test('loopback HTTP envelopes and fixture CSRF', async () => {
    let handle;
    const server = createServer((request, response) => handle(request, response, () => response.writeHead(404).end()));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    handle = await previewTransport(db, origin);
    try {
      const api = '/api/capx/v1';
      const blocked = await fetch(origin + api + rolePath);
      assert.equal(blocked.status, 401);
      assert.equal((await blocked.json()).error.code, 'UNAUTHENTICATED');
      const headers = { Origin: origin, 'Content-Type': 'application/json' };
      const switched = await fetch(origin + api + '/preview/switch', { method: 'POST', headers, body: '{"role":"employer"}' });
      const cookie = switched.headers.get('set-cookie').split(';')[0];
      assert.equal((await switched.json()).data.role, 'employer');
      const denied = await fetch(origin + api + rolePath + '/update', { method: 'POST', headers: { ...headers, Cookie: cookie }, body: '{"expectedVersion":3}' });
      assert.equal((await denied.json()).error.code, 'INVALID_CSRF');
      const envelope = await fetch(origin + api + rolePath, { headers: { Cookie: cookie } });
      assert.equal((await envelope.json()).ok, true);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });

  await t.test('demo reset is scoped and reproducible, provider status stays at zero', async () => {
    await assert.rejects(intel.resetDemo({ principal: { ...admin, demo: false } }), { code: 'DEMO_ONLY' });
    await intel.resetDemo({ principal: admin });
    assert.equal((await get(rolePath)).data.version, 1);
    assert.equal((await get(rolePath)).data.status, 'draft');
    assert.equal(await intel.getPublishedCourse('course-pay-101'), null);
    const budget = (await get('/admin/budget', admin)).data;
    assert.equal(budget.committedMicrodollars, 0);
    assert.equal(budget.mode, 'deterministic');
    assert.equal(budget.elevenLabs, 'disabled');
  });
});
