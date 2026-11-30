import assert from 'node:assert/strict';
import test from 'node:test';
import { registerIntelligence } from '../../../scripts/capx/intelligence/index.mjs';
import { migratePreview } from '../../../scripts/capx/intelligence/preview/database.mjs';
import { demoPrincipal, fixtureServices, routeTable } from '../../../scripts/capx/intelligence/preview/transport.mjs';
import { listEvaluations, selectResource } from '../../../scripts/capx/intelligence/resource-review.mjs';
import { hash } from '../../../scripts/capx/intelligence/support.mjs';

import { disposableDatabase } from './database-fixture.mjs';

const adminUrl = process.env.CAPX_INTEL_TEST_DATABASE_URL;
const roleId = 'role-paylane-backend';
const courseId = 'course-pay-101';
const selection = { courseId, courseVersion: 1 };

test('resource selection pins one draft, changes G3 review version, and keeps publication gated',
  { skip: !adminUrl && 'Set CAPX_INTEL_TEST_DATABASE_URL to a loopback admin database' }, async t => {
    const db = await disposableDatabase(t, adminUrl);
    await migratePreview(db);
    const table = routeTable();
    const employer = demoPrincipal('employer');
    const admin = demoPrincipal('admin');
    const operations = await registerIntelligence({ route: table.route, db, services: fixtureServices(), env: {}, log: console });
    const post = (path, principal, body) => table.execute('POST', path, { principal, body });
    await operations.seedDemo({ principal: admin });
    assert.equal((await post(`/employer/roles/${roleId}/confirm`, employer, { expectedVersion: 1, comment: 'Confirmed fixture.' })).data.status, 'confirmed');
    const generated = (await post(`/employer/roles/${roleId}/generate`, employer, { expectedVersion: 1 })).data;
    const run = await operations.runNext(generated.pipeline.id);
    assert.equal(run.status, 'review');
    const courseRow = (await db.query('SELECT status,document FROM capx_intel.course_versions WHERE course_id=$1 AND version=1', [courseId])).rows[0];
    const unit = courseRow.document.modules[0].units[0];
    const secondUnit = courseRow.document.modules.flatMap(module => module.units)[1];
    const firstId = 'dev:review-candidate';
    const secondId = 'dev:opted-out';
    const thirdId = 'dev:other-candidate';
    const resource = id => ({ id, title: `Fixture guide ${id}`, lane: 'read', source: 'dev', creatorName: 'Fixture Author',
      creatorUrl: 'https://dev.to/capx-fixture', canonicalUrl: `https://dev.to/capx-fixture/${id.replace(':', '-')}`,
      duration: 'unapproved extra', language: 'en', minutes: 6, licence: null, provenance: 'dev:official-metadata', status: 'unavailable' });
    for (const [id, score] of [[firstId, 89], [secondId, 91], [thirdId, 50]]) {
      await db.query("INSERT INTO capx_intel.resource_catalog (id,document,status) VALUES ($1,$2::jsonb,'draft')", [id, JSON.stringify(resource(id))]);
      await db.query("INSERT INTO capx_intel.resource_evaluations (course_id,course_version,unit_id,resource_id,points,rationale) VALUES ($1,1,$2,$3,$4,'[\"Fixture evaluated.\"]'::jsonb)", [courseId, unit.id, id, score]);
    }
    const vote = (id, expectedVersion = 1, unitId = unit.id) => selectResource({ db, ...selection, resourceId: id, unitId, expectedVersion });
    const before = (await operations.getPendingGates(admin)).find(gate => gate.kind === 'G3');
    assert.deepEqual((await listEvaluations(db, { ...selection, unitId: unit.id })).map(({ resourceId }) => resourceId), [secondId, firstId, thirdId]);
    const routes = await table.execute('GET', '/admin/resources/evaluations', { principal: admin, query: { courseId, courseVersion: '1', unitId: unit.id } });
    assert.equal(routes.data.items.length, 3);
    const forbidden = await post('/admin/resources/select', employer, { ...selection, unitId: unit.id, resourceId: firstId, expectedVersion: 1 });
    assert.equal(forbidden.status, 403);
    await assert.rejects(vote(firstId, 1, secondUnit.id), { code: 'RESOURCE_NOT_FOUND' });
    await db.query("INSERT INTO capx_intel.source_opt_outs (url,reason,actor_id) VALUES ($1,'Fixture request','fixture')", [resource(secondId).canonicalUrl]);
    await assert.rejects(vote(secondId), { code: 'RESOURCE_UNAVAILABLE' });
    assert.deepEqual((await listEvaluations(db, { ...selection, unitId: unit.id })).map(({ resourceId }) => resourceId), [firstId, thirdId]);
    const [picked, outdated] = await Promise.allSettled([vote(firstId), vote(firstId)]);
    const result = [picked, outdated].find(outcome => outcome.status === 'fulfilled').value;
    assert.equal([picked, outdated].find(outcome => outcome.status === 'rejected').reason.code, 'VERSION_CONFLICT');
    assert.deepEqual(result, { ...selection, unitId: unit.id, resourceId: firstId, selected: true, gateVersion: before.version + 1 });
    assert.deepEqual(await vote(firstId, result.gateVersion), result);
    const after = (await operations.getPendingGates(admin)).find(gate => gate.kind === 'G3');
    assert.equal(after.status, 'pending');
    assert.equal(after.version, 2);
    assert.equal(after.reviewPayload.resources.find(item => item.id === firstId).status, 'unavailable');
    assert.ok(!JSON.stringify(after.reviewPayload).includes('answerKey'));
    assert.ok(!Object.hasOwn(after.reviewPayload.checkpoints[0], 'answers'));
    const draft = (await db.query('SELECT status,document,published_at FROM capx_intel.course_versions WHERE course_id=$1 AND version=1', [courseId])).rows[0];
    const units = draft.document.modules.flatMap(module => module.units);
    const checkpointRows = (await db.query('SELECT unit_id,spec FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=1', [courseId])).rows;
    const checkpoints = units.map(({ id }) => checkpointRows.find(row => row.unit_id === id).spec);
    const gate = (await db.query('SELECT subject_hash FROM capx_intel.gates WHERE id=$1', [after.id])).rows[0];
    assert.equal(gate.subject_hash, hash({ payload: after.reviewPayload, checkpoints }));
    assert.equal(draft.status, 'draft');
    assert.equal(draft.published_at, null);
    assert.equal(await operations.getPublishedCourse(courseId), null);
    const pinned = (await db.query('SELECT approved_document FROM capx_intel.resource_placements WHERE resource_id=$1', [firstId])).rows[0].approved_document;
    assert.deepEqual(pinned, units[0].resources.find(item => item.id === firstId));
    assert.equal(pinned.duration, undefined);
    await db.query("UPDATE capx_intel.resource_catalog SET document=jsonb_set(document,'{title}', '\"Changed after selection\"'::jsonb) WHERE id=$1", [firstId]);
    const snapshot = (await db.query('SELECT approved_document FROM capx_intel.resource_placements WHERE resource_id=$1', [firstId])).rows[0].approved_document;
    assert.deepEqual(snapshot, pinned);
    assert.equal((await listEvaluations(db, selection)).find(({ resourceId }) => resourceId === firstId).selected, true);
    const pipelineAction = `/admin/pipelines/${run.id}/action`;
    const early = await post(pipelineAction, admin, { action: 'publish', expectedVersion: run.version });
    assert.equal(early.error.code, 'GATES_REQUIRED');
    await operations.decideGate({ principal: admin, gateId: after.id, expectedVersion: 2, decision: 'approved', comment: 'Reviewed fixture guide.' });
    await assert.rejects(vote(thirdId, 3), { code: 'GATE_CLOSED' });
    for (const other of await operations.getPendingGates(admin)) {
      await operations.decideGate({ principal: admin, gateId: other.id, expectedVersion: other.version,
        decision: 'approved', comment: 'Verified fixture requirements.' });
    }
    const done = await post(pipelineAction, admin, { action: 'publish', expectedVersion: run.version });
    assert.equal(done.data?.status, 'published', JSON.stringify(done));
    const course = await operations.getPublishedCourse(courseId);
    const published = course.modules.flatMap(module => module.units).flatMap(item => item.resources);
    assert.deepEqual(published.find(item => item.id === firstId), { ...pinned, status: 'published' });
    assert.equal(published.some(item => item.id === secondId || item.id === thirdId), false);
  });
