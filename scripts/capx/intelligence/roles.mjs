import { randomUUID } from 'node:crypto';
import { buildCapabilityGraph, compileWorkProfile, compareRoleGraphs, diffRoleVersions, quoteMatches, redactKnownPatterns } from './compiler.mjs';
import { buildAssessmentPreview } from './curriculum.mjs';
import { assertVersion, audit, authorizeOrg, fail, hash, json, limitOf, localRole, paged, shortText } from './support.mjs';

const ROLE_COLUMNS = 'r.id,r.org_id,r.company_name,r.demo,r.course_id,r.version AS current_version,r.published_version,v.version,v.title,v.status,v.work_profile,v.compilation,v.change_summary';

export async function roleRow(db, id, { published = false, lock = false, version } = {}) {
  if (lock) {
    const locked = await db.query('SELECT id FROM capx_intel.roles WHERE id=$1 FOR UPDATE', [id]);
    if (!locked.rowCount) return null;
  }
  const pointer = version !== undefined ? '$2' : published ? 'r.published_version' : 'r.version';
  const result = await db.query(
    'SELECT ' + ROLE_COLUMNS + ' FROM capx_intel.roles r JOIN capx_intel.role_versions v ON v.role_id=r.id AND v.version=' + pointer +
      ' WHERE r.id=$1',
    version === undefined ? [id] : [id, version],
  );
  return result.rows[0] ?? null;
}

export function roleDto(row, detail = false, comparison) {
  if (!row) return null;
  const compiled = row.compilation;
  const projection = comparison?.roles.find(role => role.roleId === row.id);
  const value = {
    id: row.id, orgId: row.org_id, title: row.title, companyName: row.company_name,
    version: row.version, status: row.status, requirements: compiled.requirements,
    capabilityIds: compiled.capabilityIds, sharedFoundationIds: projection?.sharedFoundationIds ?? [],
    branchIds: projection?.branchIds ?? compiled.capabilityIds, awaitingValidation: compiled.awaitingValidation,
    workProfile: row.work_profile, courseId: row.course_id, demo: row.demo,
  };
  if (!detail) {
    const { scarNotes: _omit, ...publicProfile } = value.workProfile;
    return { ...value, workProfile: publicProfile };
  }
  return {
    ...value, sourceText: compiled.sourceText, jobDescription: compiled.jobDescription, redactions: compiled.redactions,
    graph: compiled.graph, tasks: compiled.tasks, diagnostics: compiled.diagnostics, latencyMs: compiled.latencyMs,
  };
}

export function sanitizedShort(value, name) {
  return redactKnownPatterns(shortText(value, name)).sourceText;
}

export function compileInput(input, capabilities) {
  try {
    return compileWorkProfile(input, capabilities);
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError || error.code === 'INVALID_INPUT') {
      fail(422, 'PROFILE_INVALID', 'Use plain text and keep the work profile within its size limits.');
    }
    throw error;
  }
}

export async function insertRoleVersion(tx, { id, version, title, status, compiled, diff = null }) {
  await tx.query(
    'INSERT INTO capx_intel.role_versions (role_id,version,title,status,source_hash,work_profile,compilation,change_summary) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb)',
    [id, version, title, status, compiled.sourceHash ?? hash(compiled.sourceText), json(compiled.workProfile), json(compiled), diff === null ? null : json(diff)],
  );
}

function sourceFrom(body, old, append) {
  const provided = body.source ?? body.jobDescription ?? body.sourceText;
  const original = provided ?? old?.compilation.jobDescription ?? '';
  if (typeof original !== 'string') fail(400, 'INVALID_SOURCE', 'Paste the job description as plain text.');
  if (append) {
    const required = new Set(old?.compilation.requirements.filter(entry => entry.priority === 'must').map(entry => entry.capabilityId));
    const terms = [];
    if (!required.has('containers')) terms.push('package services with Docker');
    if (!required.has('ci-cd')) terms.push('maintain CI/CD');
    if (terms.length) return original.trimEnd() + '\n\nMust ' + terms.join(' and ') + '.';
  }
  return original;
}

export function decorateRoleDiff(diff) {
  if (!diff) return null;
  const hasInfraChange = diff.addedIds.some(id => id === 'ci-cd' || id === 'containers');
  return { ...diff, effortMinutes: diff.newEffortMinutes, ...(hasInfraChange ? { practiceRoute: '#/infralab' } : {}) };
}

async function rowsFor(db, { published, orgs, cursor = '', limit = 101 } = {}) {
  const pointer = published ? 'r.published_version' : 'r.version';
  return (await db.query(
    'SELECT ' + ROLE_COLUMNS + ' FROM capx_intel.roles r JOIN capx_intel.role_versions v ON v.role_id=r.id AND v.version=' + pointer +
      ' WHERE r.id>$1 AND ($2::text[] IS NULL OR r.org_id=ANY($2)) ORDER BY r.id LIMIT $3',
    [cursor, orgs ?? null, limit],
  )).rows;
}

export async function currentEmployerRole(db, services, principal, id, options) {
  localRole(principal, ['employer']);
  if (!principal.orgIds?.length) fail(404, 'ROLE_NOT_FOUND', 'Role not found.');
  const membership = (await db.query('SELECT org_id FROM capx_intel.roles WHERE id=$1 AND org_id=ANY($2::text[])', [id, principal.orgIds])).rows[0];
  if (!membership) fail(404, 'ROLE_NOT_FOUND', 'Role not found.');
  await authorizeOrg(services, principal, membership.org_id);
  const row = await roleRow(db, id, options);
  if (!row) fail(404, 'ROLE_NOT_FOUND', 'Role not found.');
  return row;
}

export async function confirmRoleGate(tx, row, principal, comment) {
  const id = row.id + ':' + row.version + ':G1';
  const compilationHash = hash({
    sourceHash: row.compilation.sourceHash,
    requirements: row.compilation.requirements,
    workProfile: row.work_profile,
  });
  const payload = { requirementCount: row.compilation.requirements.length };
  await tx.query(
    "INSERT INTO capx_intel.gates (id,role_id,role_version,kind,version,status,title,summary,review_payload,subject_hash) VALUES ($1,$2,$3,'G1',2,'approved','Employer confirmation','Employer confirmed the exact requirements.',$4::jsonb,$5)",
    [id, row.id, row.version, json(payload), compilationHash],
  );
  await tx.query(
    "INSERT INTO capx_intel.gate_decisions (gate_id,gate_version,actor_id,decision,comment,subject_hash) VALUES ($1,2,$2,'approved',$3,$4)",
    [id, principal.userId, comment, compilationHash],
  );
}

export function semanticIdentity(proposal) {
  return hash([proposal.capabilityId, proposal.quote, proposal.span?.start, proposal.span?.end, proposal.confidence]);
}

function confirmedRequirements(row, allowed, selection, capabilities) {
  if (selection === undefined) return [...allowed.values()];
  if (!Array.isArray(selection) || selection.length > 40) fail(400, 'INVALID_SEMANTIC_SELECTION', 'Choose up to 40 semantic proposals.');
  const stored = new Map((row.compilation.semanticProposals ?? []).map(proposal => [semanticIdentity(proposal), proposal]));
  const registry = new Map(capabilities.map(capability => [capability.id, capability]));
  for (const edit of selection) {
    const key = edit && semanticIdentity(edit);
    const proposal = key && stored.get(key);
    const capability = proposal && registry.get(proposal.capabilityId);
    if (!capability || !['must', 'nice'].includes(edit.priority) || !['awareness', 'working', 'proficient'].includes(edit.level)) {
      fail(422, 'INVALID_SEMANTIC_SELECTION', 'Only proposals reviewed for this exact work profile are eligible.');
    }
    const id = 'semantic-' + key.slice(0, 18);
    const duplicate = [...allowed.values()].find(req =>
      req.capabilityId === proposal.capabilityId && req.span.start === proposal.span.start && req.span.end === proposal.span.end,
    );
    if (duplicate) {
      allowed.set(duplicate.id, { ...duplicate, priority: edit.priority, level: edit.level });
      continue;
    }
    allowed.set(id, {
      id, quote: proposal.quote, span: proposal.span, capabilityId: proposal.capabilityId,
      priority: edit.priority, level: edit.level, status: 'mapped', prerequisiteIds: capability.prerequisiteIds,
      reason: 'Semantic proposal reviewed and confirmed by the employer.',
    });
  }
  return [...allowed.values()];
}

export function registerRoleRoutes({ add, db, services, log, enqueue, loadCourseVersion, stageDrift }) {
  async function comparisonFor(rows) {
    return compareRoleGraphs(rows.map(row => roleDto(row)), await services.getCapabilities());
  }

  async function publishedRoles(query = {}) {
    const limit = limitOf(query.limit);
    const rows = await rowsFor(db, { published: true, cursor: query.cursor ?? '', limit: limit + 1 });
    const comparison = await comparisonFor(await rowsFor(db, { published: true, limit: 1000 }));
    return paged(rows.map(row => roleDto(row, false, comparison)), limit);
  }

  add('GET', '/roles', ({ principal, query }) => {
    localRole(principal, ['learner', 'employer', 'mentor', 'admin']);
    return publishedRoles(query);
  });
  add('GET', '/roles/:id', async ({ principal, params }) => {
    localRole(principal, ['learner', 'employer', 'mentor', 'admin']);
    const row = await roleRow(db, params.id, { published: true });
    if (!row) fail(404, 'ROLE_NOT_FOUND', 'Published role not found.');
    const comparison = await comparisonFor(await rowsFor(db, { published: true, limit: 1000 }));
    return roleDto(row, false, comparison);
  });

  add('GET', '/employer/roles', async ({ principal, query }) => {
    localRole(principal, ['employer']);
    const limit = limitOf(query.limit);
    const rows = await rowsFor(db, { orgs: principal.orgIds ?? [], cursor: query.cursor ?? '', limit: limit + 1 });
    return paged(rows.map(row => roleDto(row)), limit);
  });
  add('GET', '/employer/roles/:id', async ({ principal, params }) => roleDto(await currentEmployerRole(db, services, principal, params.id), true));
  add('GET', '/employer/roles/:id/versions', async ({ principal, params, query }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    const limit = limitOf(query.limit);
    const cursor = query.cursor === undefined ? row.version + 1 : Number(query.cursor);
    if (!Number.isSafeInteger(cursor) || cursor < 1) fail(400, 'INVALID_CURSOR', 'Refresh the role history.');
    const result = await db.query('SELECT version,status,title,created_at AS "createdAt" FROM capx_intel.role_versions WHERE role_id=$1 AND version<$2 ORDER BY version DESC LIMIT $3', [row.id, cursor, limit + 1]);
    return paged(result.rows, limit, 'version');
  });
  add('GET', '/employer/roles/:id/compare', async ({ principal, params }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    const candidates = await rowsFor(db, { published: true, limit: 1000 });
    const peerRows = candidates.filter(peer => peer.demo === row.demo && peer.id !== row.id && (row.demo || principal.orgIds.includes(peer.org_id)));
    const rows = [row, ...peerRows];
    const comparison = await comparisonFor(rows);
    return { ...comparison, comparedRoles: rows.map(peer => roleDto(peer, false, comparison)), capabilities: await services.getCapabilities() };
  });
  add('GET', '/employer/roles/:id/assessment-preview', async ({ principal, params }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    const [capabilities, catalog] = await Promise.all([services.getCapabilities(), services.getAssessmentCatalog()]);
    return buildAssessmentPreview(roleDto(row), capabilities, catalog);
  });
  add('GET', '/employer/roles/:id/diff', async ({ principal, params, query }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    const fromVersion = query.from === undefined ? row.version - 1 : Number(query.from);
    const toVersion = query.to === undefined ? row.version : Number(query.to);
    if (row.version < 2 && query.from === undefined) return null;
    if (!Number.isSafeInteger(fromVersion) || !Number.isSafeInteger(toVersion) || fromVersion < 1 || toVersion <= fromVersion || toVersion > row.version) {
      fail(400, 'INVALID_RANGE', 'Choose two existing role versions in ascending order.');
    }
    const [before, after, beforeCourse, afterCourse] = await Promise.all([
      roleRow(db, row.id, { version: fromVersion }), roleRow(db, row.id, { version: toVersion }),
      loadCourseVersion(db, row.id, fromVersion), loadCourseVersion(db, row.id, toVersion),
    ]);
    if (!before || !after) fail(404, 'ROLE_VERSION_NOT_FOUND', 'Role version not found.');
    if (after.change_summary && !afterCourse && fromVersion + 1 === toVersion) return decorateRoleDiff(after.change_summary);
    return decorateRoleDiff(diffRoleVersions(roleDto(before), roleDto(after, true), { beforeCourse, afterCourse }));
  });

  add('POST', '/employer/roles', async ({ principal, body }) => {
    localRole(principal, ['employer']);
    const orgId = shortText(body.orgId ?? principal?.orgIds?.[0], 'Organization');
    await authorizeOrg(services, principal, orgId);
    const title = sanitizedShort(body.title, 'Role title');
    const companyName = sanitizedShort(body.companyName, 'Company name');
    const compiled = compileInput({ sourceText: sourceFrom(body), workProfile: body.workProfile ?? {} }, await services.getCapabilities());
    const id = 'role-' + randomUUID();
    const result = await db.transaction(async tx => {
      await tx.query('INSERT INTO capx_intel.roles (id,org_id,company_name,demo,version) VALUES ($1,$2,$3,$4,1)', [id, orgId, companyName, !!principal.demo]);
      await insertRoleVersion(tx, { id, version: 1, title, status: 'draft', compiled });
      return roleDto(await roleRow(tx, id), true);
    });
    await audit(services, log, { principal, action: 'intel.role.create', subjectId: id, details: { version: 1 } });
    return result;
  });

  async function update({ principal, params, body }, drift) {
    await currentEmployerRole(db, services, principal, params.id);
    const capabilities = await services.getCapabilities();
    const result = await db.transaction(async tx => {
      const row = await currentEmployerRole(tx, services, principal, params.id, { lock: true });
      assertVersion(row.version, body.expectedVersion);
      if (!drift && row.status !== 'draft') fail(409, 'ROLE_CONFIRMED', 'Use the role update action to create the next version.');
      let restored = null;
      if (body.restoreVersion !== undefined) {
        if (!drift || !Number.isSafeInteger(body.restoreVersion) || body.restoreVersion < 1 || body.restoreVersion >= row.version) {
          fail(400, 'INVALID_RESTORE_VERSION', 'Choose an earlier role version to restore.');
        }
        restored = await roleRow(tx, row.id, { version: body.restoreVersion });
        if (!restored) fail(404, 'ROLE_VERSION_NOT_FOUND', 'Role version not found.');
      }
      const title = restored?.title ?? (body.title === undefined ? row.title : sanitizedShort(body.title, 'Role title'));
      const compiled = restored?.compilation ?? compileInput({
        sourceText: sourceFrom(body, row, drift && body.appendDockerCi === true),
        workProfile: body.workProfile === undefined ? row.work_profile : body.workProfile,
      }, capabilities);
      if (!restored) {
        const previous = new Map(row.compilation.requirements.map(req => [req.id, req]));
        compiled.requirements = compiled.requirements.map(req => {
          const earlier = previous.get(req.id);
          return earlier && earlier.quote === req.quote ? { ...req, priority: earlier.priority, level: earlier.level } : req;
        });
        const registryIds = new Set(capabilities.map(capability => capability.id));
        const retained = row.compilation.requirements.filter(req =>
          req.id.startsWith('semantic-') && registryIds.has(req.capabilityId) && quoteMatches(compiled.sourceText, req.quote, req.span) &&
          !compiled.requirements.some(candidate => candidate.capabilityId === req.capabilityId && candidate.span.start === req.span.start),
        );
        if (retained.length) {
          compiled.requirements.push(...retained);
          compiled.graph = buildCapabilityGraph(compiled.requirements, capabilities);
          compiled.capabilityIds = compiled.graph.orderedIds;
        }
      }
      const same = title === row.title && compiled.sourceText === row.compilation.sourceText && hash(compiled.workProfile) === hash(row.work_profile) && hash(compiled.requirements) === hash(row.compilation.requirements);
      if (same) return { ...roleDto(row, true), noOp: true };
      const version = row.version + 1;
      await insertRoleVersion(tx, { id: row.id, version, title, status: 'draft', compiled });
      await tx.query('UPDATE capx_intel.roles SET version=$2 WHERE id=$1', [row.id, version]);
      const next = await roleRow(tx, row.id);
      const updated = roleDto(next, true);
      const { diff, draftCourse } = await stageDrift(tx, row, updated, capabilities);
      await tx.query('UPDATE capx_intel.role_versions SET change_summary=$3::jsonb WHERE role_id=$1 AND version=$2', [row.id, version, json(diff)]);
      return { ...updated, diff: decorateRoleDiff(diff), ...(draftCourse ? { draftCourse } : {}) };
    });
    if (!result.noOp) await audit(services, log, { principal, action: 'intel.role.update', subjectId: result.id, details: { version: result.version } });
    return result;
  }

  add('POST', '/employer/roles/:id/compile', request => update(request, false));
  add('POST', '/employer/roles/:id/update', request => update(request, true));
  add('POST', '/employer/roles/:id/confirm', async ({ principal, params, body }) => {
    await currentEmployerRole(db, services, principal, params.id);
    const capabilities = await services.getCapabilities();
    const result = await db.transaction(async tx => {
      const row = await currentEmployerRole(tx, services, principal, params.id, { lock: true });
      assertVersion(row.version, body.expectedVersion);
      if (row.status !== 'draft') fail(409, 'ROLE_CONFIRMED', 'This role version is already confirmed.');
      const allowed = new Map(row.compilation.requirements.map(req => [req.id, req]));
      if (body.requirements !== undefined && !Array.isArray(body.requirements)) fail(400, 'INVALID_REQUIREMENTS', 'Requirement edits must be an array.');
      for (const edit of body.requirements ?? []) {
        if (!edit || !allowed.has(edit.id) || (edit.priority !== undefined && !['must', 'nice'].includes(edit.priority)) ||
            (edit.level !== undefined && !['awareness', 'working', 'proficient'].includes(edit.level))) {
          fail(422, 'INVALID_REQUIREMENT_EDIT', 'Edit the priority or level of an existing requirement.');
        }
        const previous = allowed.get(edit.id);
        allowed.set(edit.id, { ...previous, priority: edit.priority ?? previous.priority, level: edit.level ?? previous.level });
      }
      const requirements = confirmedRequirements(row, allowed, body.semanticRequirements, capabilities);
      if (!requirements.length) fail(422, 'REQUIREMENTS_EMPTY', 'Compile at least one clear requirement before confirming.');
      const graph = buildCapabilityGraph(requirements, capabilities);
      delete row.compilation.semanticProposals;
      row.compilation.requirements = requirements;
      row.compilation.graph = graph;
      row.compilation.capabilityIds = graph.orderedIds;
      await tx.query("UPDATE capx_intel.role_versions SET status='confirmed',compilation=$3::jsonb WHERE role_id=$1 AND version=$2", [row.id, row.version, json(row.compilation)]);
      row.status = 'confirmed';
      const comment = body.comment === undefined ? 'Employer confirmed this requirement set.' : redactKnownPatterns(shortText(body.comment, 'Review comment', 800)).sourceText;
      await confirmRoleGate(tx, row, principal, comment);
      return roleDto(row, true);
    });
    await audit(services, log, { principal, action: 'intel.role.confirm', subjectId: result.id, details: { version: result.version } });
    return result;
  });
  add('POST', '/employer/roles/:id/generate', async ({ principal, params, body }) => {
    const row = await currentEmployerRole(db, services, principal, params.id);
    return enqueue(row.id, body.expectedVersion);
  });

  return {
    getRole: async id => roleDto(await roleRow(db, id, { published: true })),
    listRoles: async () => (await publishedRoles({ limit: 100 })).items,
  };
}
