import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { sampledCounter } from '../../../app/src/capx/motion/observability.ts'
import { verifySigned } from '../platform/signing.mjs'

const roleId = 'role-beacon-observability'
const courseId = 'course-beacon-101'
const rehearsal = 'Scripted Astra fixture rehearsal. Review and publication are test actions.'
const prefix = '/api/capx/v1'
const expectNarration = process.env.CAPX_VERIFY_NARRATION === '1'

async function verifyAudio(video) {
  await video.evaluate(async element => {
    element.muted = false
    await element.play()
    const until = performance.now() + 4000
    while (element.webkitAudioDecodedByteCount === 0 && performance.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 75))
    }
    if (element.muted || !(element.webkitAudioDecodedByteCount > 0)) throw new Error('This player did not decode an unmuted audio track.')
  })
}

export async function verifyBeacon({ browser, base, out, password }) {
  async function actor(email) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
    const page = await context.newPage()
    let csrf
    async function call(path, body) {
      const response = body === undefined ? await context.request.get(base + prefix + path)
        : await context.request.post(base + prefix + path, { headers: { Origin: base, 'X-CSRF-Token': csrf }, data: body })
      const payload = await response.json()
      assert.ok(response.ok(), `${path} failed: ${response.status()} ${JSON.stringify(payload.error)}`)
      return payload.data
    }
    async function signIn() {
      csrf = (await call('/auth/csrf')).csrfToken
      await call('/auth/login', { email: `${email}@capable.test`, password })
      csrf = (await call('/session')).csrfToken
    }
    return { page, context, call, signIn }
  }
  const [admin, employer, mentor, learner] = await Promise.all([
    actor('demo-admin'), actor('demo-employer'), actor('demo-mentor'), actor('demo-ananya'),
  ])
  try {
    await admin.signIn()
    await admin.call('/demo/reset', { confirmation: 'reset demo' })
    await Promise.all([employer.signIn(), mentor.signIn(), learner.signIn()])
    const rolePath = '/employer/roles/' + roleId
    const before = await employer.call(rolePath)
    assert.equal(before.status, 'draft')
    assert.ok(before.requirements.some(item => item.capabilityId === 'obs-prom-rate'))
    const confirmed = await employer.call(rolePath + '/confirm', { expectedVersion: before.version, comment: rehearsal })
    const { pipeline } = await employer.call(rolePath + '/generate', { expectedVersion: confirmed.version })
    const job = '/admin/pipelines/' + pipeline.id
    const review = await admin.call(job + '/action', { action: 'run', expectedVersion: pipeline.version })
    assert.equal(review.status, 'review')
    await admin.call(job + '/ai-stages', { stages: ['A2', 'A3'] })
    const gateRows = () => mentor.call('/mentor/gates').then(({ items }) => items.filter(gate => gate.subjectId === roleId))
    const decide = (gate, acceptedAi) => mentor.call('/mentor/gates/' + encodeURIComponent(gate.id) + '/decision',
      { expectedVersion: gate.version, decision: 'approved', comment: rehearsal, ...(acceptedAi ? { acceptedAi } : {}) })
    const g2 = (await gateRows()).find(gate => gate.kind === 'G2')
    assert.equal(g2?.reviewPayload?.aiProposals?.A2?.items?.[0]?.mode, 'fixture', 'Beacon G2 must contain a validated staged fixture curriculum.')
    await decide(g2, [{ stage: 'A2', index: 0 }])
    const g3 = (await gateRows()).find(gate => gate.kind === 'G3')
    const draftTemplate = g3.reviewPayload.assignment
    await admin.page.goto(base + '/#/admin')
    await admin.page.getByRole('button', { name: 'Review backlog', exact: true }).click()
    await admin.page.getByRole('button', { name: 'G3 · Practice checkpoints and resources', exact: true }).click()
    await admin.page.getByText('Assignment builder', { exact: true }).click()
    await admin.page.getByLabel('Assignment title', { exact: true }).fill(draftTemplate.title + ' · DEMO')
    const stagedResponse = admin.page.waitForResponse(result => result.url().endsWith('/beacon-assignment/stage'))
    await admin.page.getByRole('button', { name: 'Stage assignment for G3', exact: true }).click()
    const staged = (await (await stagedResponse).json()).data
    assert.equal(staged.gateVersion, g3.version + 1)

    const page = mentor.page
    await page.goto(base + '/#/mentor')
    await page.getByRole('button', { name: 'Publication gates' }).click()
    await page.getByLabel('Select a gate').selectOption(g3.id)
    await page.getByText('Topic Clip Studio', { exact: true }).click()
    const studio = page.locator('.cx-topic-studio')
    const names = ['Counter resets and sampled rates', 'Grafana panels and error ratios', 'Cache TTL and LRU']
    const timepoints = [0, 52, expectNarration ? 104 : 105]
    for (const [index, title] of names.entries()) {
      await studio.getByLabel('Learning unit').selectOption({ label: title })
      await studio.getByRole('button', { name: 'Find topic clips' }).click()
      const preview = studio.getByRole('button', { name: /^Preview/ }).first()
      await preview.click()
      if (index === 2) {
        await studio.getByText('Adjust the clip boundaries', { exact: true }).click()
        if (expectNarration) await studio.getByLabel('End in seconds').fill('155')
        else await studio.getByLabel('Start in seconds').fill('105')
        await studio.getByRole('button', { name: 'Preview adjusted boundaries' }).click()
        await studio.getByText('Reviewer-adjusted chapter interval.', { exact: true }).waitFor()
      }
      const video = studio.locator('video')
      await video.evaluate(async element => {
        element.muted = true
        await element.play()
      })
      await page.waitForFunction(({ start }) => {
        const element = document.querySelector('.cx-topic-studio video')
        return element?.readyState >= 2 && element.currentTime >= start && element.currentTime <= start + 1
      }, { start: timepoints[index] })
      await video.evaluate(element => element.pause())
      if (index === 1) await page.screenshot({ path: resolve(out, 'astra-review.png'), fullPage: false })
      await studio.getByLabel('Why this clip fits the objective').fill(rehearsal + ' The clip covers the worked example and ends after its conclusion.')
      await studio.getByRole('button', { name: 'Select clip for G3' }).click()
      await studio.getByText('Clip selected. Review the updated gate before approval.').waitFor({ timeout: 30_000 })
    }
    for (const gate of await gateRows()) {
      if (gate.kind === 'G4') {
        const drafts = gate.reviewPayload.aiProposals.A9_AUTHORED.items
        for (const { spec } of drafts) await writeFile(resolve(out, spec.id + '.json'), JSON.stringify(spec))
        await decide(gate, drafts.map((_, index) => ({ stage: 'A9_AUTHORED', index })))
      } else await decide(gate)
    }
    const pipelineState = (await admin.call('/admin/pipelines')).items.find(item => item.id === pipeline.id)
    assert.equal((await admin.call(job + '/action', { action: 'publish', expectedVersion: pipelineState.version })).status, 'published')
    const course = await learner.call('/courses/' + courseId)
    assert.equal(course.aiPlan.provenance.mode, 'fixture')
    assert.equal(course.assignment.title, staged.template.title)
    const units = course.modules.flatMap(module => module.units)
    const unit = units.find(item => item.capabilityIds.includes('obs-grafana-panels'))
    const rate = units.find(item => item.capabilityIds.includes('obs-prom-rate'))
    const cache = units.find(item => item.capabilityIds.includes('obs-cache-ttl-lru'))
    const capstone = course.modules.find(module => module.level === 'capstone').units[0]
    const clip = unit.resources.find(resource => resource.media?.kind === 'topic-clip')
    assert.equal(clip.media.startMs, 52_000)
    assert.equal(clip.media.endMs, 104_000)
    const cacheClip = cache.resources.find(resource => resource.media?.kind === 'topic-clip')
    assert.equal(cacheClip.media.startMs, expectNarration ? 104_000 : 105_000)
    if (expectNarration) assert.equal(cacheClip.media.endMs, 155_000)
    const location = new URLSearchParams({ courseId, courseVersion: String(course.version), unitId: unit.id })
    const videoPath = base + prefix + `/learner/topic-clips/${clip.id}/video?${location}`
    assert.equal((await learner.context.request.get(videoPath)).status(), 410)
    assert.equal((await mentor.context.request.get(videoPath)).status(), 403)
    await learner.call('/learner/enrollments', { courseId, version: course.version })
    const range = await learner.context.request.get(videoPath, { headers: { Range: 'bytes=0-31' } })
    assert.equal(range.status(), 206)
    assert.equal((await range.body()).length, 32)
    assert.equal((await learner.context.request.get(videoPath, { headers: { Range: 'bytes=999999999-' } })).status(), 416)
    assert.equal((await learner.context.request.head(videoPath)).status(), 200)
    const caption = await learner.context.request.get(videoPath.replace('/video?', '/captions?'))
    assert.match(await caption.text(), expectNarration ? /00:00:00\.080 --> 00:00:[0-2]\d\.\d{3}/ : /00:00:00\.000 --> 00:00:26\.000/)

    for (const width of [1440, 360]) {
      const tab = learner.page
      await tab.setViewportSize({ width, height: 900 })
      await tab.goto(base + '/#/courses/' + courseId)
      const article = tab.locator('article').filter({ has: tab.getByRole('heading', { name: unit.title, exact: true }) })
      await article.getByRole('button', { name: 'watch', exact: true }).click()
      const video = article.locator('video')
      await video.scrollIntoViewIfNeeded()
      const duration = await video.evaluate(async element => {
        element.muted = true
        await element.play()
        return element.duration
      })
      assert.ok(Math.abs(duration - 52) <= 0.25, `Clip duration is ${duration}`)
      if (expectNarration) await verifyAudio(video)
      await video.evaluate(element => new Promise((done, fail) => {
        const timeout = setTimeout(() => fail(new Error('Selected clip did not stop at its end.')), 4000)
        element.addEventListener('ended', () => { clearTimeout(timeout); done() }, { once: true })
        element.currentTime = element.duration - 0.5
      }))
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await tab.screenshot({ path: resolve(out, `astra-watch-${width}.png`), fullPage: false })
    }
    const tab = learner.page
    const rateArticle = tab.locator('article').filter({ has: tab.getByRole('heading', { name: rate.title, exact: true }) })
    await rateArticle.getByRole('button', { name: 'explain', exact: true }).click()
    await rateArticle.getByRole('heading', { name: 'What a counter reset does to a rate' }).waitFor()
    const motion = rate.reviewedAi.motion.find(artifact => artifact.spec.kind === 'explainer')
    const motionPath = base + `/media/capx/reviewed-motion/${courseId}/${course.version}/${motion.spec.id}/${motion.contentHash}`
    assert.equal((await learner.context.request.get(motionPath + '.json')).status(), 200)
    if (process.env.CAPX_VERIFY_RENDERED_MOTION === '1') {
      const sample = await learner.context.request.get(motionPath + '.mp4', { headers: { Range: 'bytes=0-31' } })
      assert.ok([200, 206].includes(sample.status()), 'The exact approved Beacon explainer render must be available.')
    }
    if (expectNarration) {
      for (const artifact of [motion, ...[rate, cache].flatMap(item => item.reviewedAi.motion.filter(artifact => artifact.spec.kind === 'revision-reel'))]) {
        const status = await learner.context.request.get(base + `/media/capx/reviewed-motion/${courseId}/${course.version}/${artifact.spec.id}/${artifact.contentHash}.json`)
        assert.equal((await status.json()).narration, 'elevenlabs-aligned')
      }
      await rateArticle.getByRole('button', { name: 'Watch with narration', exact: true }).click()
      await verifyAudio(rateArticle.locator('video'))
      await tab.screenshot({ path: resolve(out, 'astra-narrated-explainer.png'), fullPage: false })
    }
    await rateArticle.getByRole('button', { name: 'practice', exact: true }).click()
    const placement = { courseId, version: course.version, unitId: rate.id }
    const ticket = await learner.call('/learner/beacon-practice?' + new URLSearchParams(placement))
    await rateArticle.getByLabel('Reset-adjusted count').fill('0')
    await rateArticle.getByRole('radio', { name: /health probe/ }).check()
    await rateArticle.getByRole('button', { name: 'Check practice' }).click()
    await rateArticle.getByText(/Review the reset and log evidence/).waitFor()
    await rateArticle.getByLabel('Reset-adjusted count').fill(String(sampledCounter(ticket.samples).increase))
    await rateArticle.getByRole('radio', { name: /started a new process/ }).check()
    await rateArticle.getByRole('button', { name: 'Check practice' }).click()
    await rateArticle.getByText(/Practice check passed/).waitFor()
    const recalls = await learner.call('/learner/reviews')
    const due = recalls.items.find(card => card.conceptId === 'obs.counter-reset')
    assert.ok(due)
    assert.equal(recalls.reviewedToday, 0)
    const recall = { eventId: randomUUID(), expectedVersion: due.expectedVersion, option: 0, rating: 'Again' }
    const recallPath = `/learner/reviews/${due.id}/rate`
    const rated = await learner.call(recallPath, recall)
    assert.equal((await learner.call(recallPath, recall)).dueAt, rated.dueAt)
    assert.equal((await learner.call('/learner/reviews')).reviewedToday, 1)
    await tab.screenshot({ path: resolve(out, 'astra-practice-360.png'), fullPage: false })
    if (expectNarration) {
      const cachePlacement = { courseId, version: course.version, unitId: cache.id }
      const checkpointPath = '/learner/checkpoints/' + encodeURIComponent(cache.checkpointId)
      const checkpoint = await learner.call(checkpointPath + '?' + new URLSearchParams(cachePlacement))
      const answers = Object.fromEntries(checkpoint.items.map(item => [item.id, { confidence: 'not_sure',
        ...(item.options.length ? { optionId: item.options.at(-1).id } : { text: '999999' }) }]))
      assert.equal((await learner.call(checkpointPath + '/attempts', { ...cachePlacement, answers, idempotencyKey: randomUUID() })).passed, false)
      await tab.goto(base + '/#/reels')
      for (const title of ['Spot the counter reset', 'Read at the expiry boundary']) {
        const reel = tab.locator('.cx-reel-item').filter({ has: tab.getByRole('heading', { name: title, exact: true }) })
        await reel.getByRole('button', { name: /^Play reel/ }).click()
        await verifyAudio(reel.getByRole('group', { name: 'Playback mode' }).locator('..').locator('video'))
      }
      await tab.screenshot({ path: resolve(out, 'astra-narrated-reel.png'), fullPage: false })
      await tab.goto(base + '/#/courses/' + courseId)
    }

    const capstoneArticle = tab.locator('article').filter({ has: tab.getByRole('heading', { name: capstone.title, exact: true }) })
    await capstoneArticle.getByRole('button', { name: 'practice', exact: true }).click()
    await capstoneArticle.getByLabel('Metric window and observation').fill('Checkout had an error increase during the aligned first-minute window.')
    await capstoneArticle.getByLabel('Supporting log evidence').fill('Checkout-1 emitted a rollout restart at the same time as the counter dropped.')
    await capstoneArticle.getByLabel('Diagnosis, remediation and handoff').fill('Confirm the rollout timestamp, compare counter rates by instance and verify recovery.')
    await capstoneArticle.getByRole('button', { name: 'Submit for mentor review' }).click()
    await capstoneArticle.getByText(/Awaiting mentor review/).waitFor()
    await mentor.page.getByRole('button', { name: 'Assignments', exact: true }).click()
    await mentor.page.getByLabel('Feedback').fill(rehearsal + ' Checked the cited metric window and log evidence.')
    await mentor.page.getByRole('button', { name: 'Accept revision' }).click()
    await mentor.page.getByRole('heading', { name: 'No assignments awaiting review' }).waitFor()

    const credentialPath = '/learner/certificates'
    const certificate = await learner.call(credentialPath, { courseId, courseVersion: course.version })
    assert.deepEqual(verifySigned(certificate.envelope)?.provenCapabilityIds, [])
    assert.equal(verifySigned({ ...certificate.envelope, bytes: certificate.envelope.bytes + ' ' }), null)
    const repeated = await learner.call(credentialPath, { courseId, courseVersion: course.version })
    assert.equal(repeated.id, certificate.id)
    const pdf = await learner.context.request.get(base + prefix + `${credentialPath}/${certificate.id}/pdf`)
    assert.equal(pdf.status(), 200)
    const pdfBytes = await pdf.body()
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-')
    await writeFile(resolve(out, 'astra-completion.pdf'), pdfBytes)
    const share = await learner.call(`${credentialPath}/${certificate.id}/share`, { publishDisplayName: true })
    const token = share.publicUrl.split('/cert-').at(-1)
    const publicPath = base + prefix + '/public/certificates/' + token
    await tab.goto(share.publicUrl)
    await tab.getByText('Completion signature verified.', { exact: true }).waitFor()
    await tab.screenshot({ path: resolve(out, 'astra-certificate-360.png'), fullPage: false })
    await learner.call(`${credentialPath}/${certificate.id}/shares/${share.id}/revoke`, {})
    assert.equal((await learner.context.request.get(publicPath)).status(), 410)
    assert.equal((await learner.call('/learner/evidence')).receipts.length, 0)
    console.log('Beacon scripted fixture review, clips, G4 motion, practice, mentor assignment, certificate PDF/signature and revocation passed.')
  } finally {
    await Promise.all([admin, employer, mentor, learner].map(({ context }) => context.close()))
  }
}
