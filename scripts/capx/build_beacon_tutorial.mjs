import { execFileSync } from 'node:child_process'
import { copyFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const output = process.argv[2]
if (!output) throw new Error('Pass a private output directory.')
const directory = resolve(output)
await mkdir(directory, { recursive: true })
const stage = await mkdtemp(join(tmpdir(), 'capx-beacon-'))
const slideSeconds = 26
const chapters = [
  { title: 'Counter resets and sampled rates', slides: [
    ['Read the rollout samples', 'COUNTER    90  ->  110  ->  5  ->  25',
      'The process restarted between 110 and 5.\nThe new process begins counting from zero.',
      'A cumulative request counter drops from 110 to 5 after a restart. That drop does not represent negative traffic. Use the process restart log as a separate check.'],
    ['Count within each process', 'INCREASE    20  +  5  +  20  =  45',
      'We observed 45 requests in 30 seconds.\nThe sample-based average is 1.5 requests/s.',
      'Add the two positive differences and the first value after the reset. Divide the increase of 45 by the 30 second span. This simplified estimator does not extrapolate to range boundaries.'],
  ] },
  { title: 'Grafana panels and error ratios', slides: [
    ['Keep the denominator aligned', 'SAME ROUTE, SAME WINDOW',
      '/checkout   6 errors out of 120 requests\n/search      3 errors out of 600 requests',
      'Use the request count for the same route and interval as the error count. The checkout route has six errors among 120 requests, giving five percent.'],
    ['Combine counts before dividing', 'ALL ROUTES    9 / 720  =  1.25%',
      'The routes have different traffic volumes.\nIf requests are zero, the ratio is undefined.',
      'For the combined error ratio, add the nine errors and 720 requests before dividing. Averaging route percentages would weight both routes equally. The panel should show no data for a zero denominator.'],
  ] },
  { title: 'Cache TTL, expiry and LRU', slides: [
    ['Check freshness at the boundary', 'STORED    t=10s       TTL    30s',
      'At t=39s the entry is still fresh.\nAt t=40s it is expired and must miss.',
      'The expiry deadline is the write time plus the time to live. A read at exactly 40 seconds must miss in this cache policy. Reload the value from the system of record.'],
    ['Keep expiry and eviction separate', 'CAPACITY    2       ACCESS ORDER    B, A',
      'A was read most recently. Adding C evicts B.\nEither entry can still expire on its own deadline.',
      'With capacity two and no expired entry, adding C evicts B because A was used more recently. A cache hit can update recency without extending the original expiry deadline.'],
  ] },
]

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], { cwd: stage, timeout: 120_000, windowsHide: true })
}
try {
  await copyFile(new URL('../../remotion/public/fonts/JetBrainsMono-Bold.ttf', import.meta.url), join(stage, 'type.ttf'))
  let slideIndex = 0
  const clips = []
  const index = []
  for (const chapter of chapters) {
    const startMs = slideIndex * slideSeconds * 1000
    const captions = []
    for (const [title, formula, body, caption] of chapter.slides) {
      const start = slideIndex * slideSeconds * 1000
      const lines = body.split('\n')
      await Promise.all([['section', chapter.title], ['title', title], ['formula', formula],
        ...lines.map((line, index) => ['body-' + index, line])]
        .map(([name, content]) => writeFile(join(stage, name + '.txt'), content)))
      const video = 'slide-' + ++slideIndex + '.mp4'
      const text = (name, size, color, y) => `drawtext=fontfile=type.ttf:textfile=${name}.txt:expansion=none:fontsize=${size}:fontcolor=${color}:x=64:y=${y}:line_spacing=14`
      const layout = [text('section', 24, '0xffce66', 50), text('title', 43, '0xfff9e9', 122),
        'drawbox=x=64:y=216:w=832:h=78:color=0x29372e:t=fill', text('formula', 31, '0xffce66', 238),
        ...lines.map((_, index) => text('body-' + index, 28, '0xfff9e9', 348 + index * 51))].join(',')
      ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x172820:s=960x540:r=10', '-vf', layout, '-t', String(slideSeconds),
        '-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video])
      clips.push(`file '${video}'`)
      captions.push({ startMs: start, endMs: start + slideSeconds * 1000, text: caption })
    }
    index.push({ title: chapter.title, startMs, endMs: slideIndex * slideSeconds * 1000,
      text: captions.map(cue => cue.text).join(' '), captions })
  }
  await writeFile(join(stage, 'concat.txt'), clips.join('\n'))
  ffmpeg(['-f', 'concat', '-safe', '1', '-i', 'concat.txt', '-c', 'copy', '-movflags', '+faststart', '-y', join(directory, 'beacon-observability.mp4')])
  await writeFile(join(directory, 'beacon-observability.json'), JSON.stringify({
    title: 'Beacon Cloud DEMO: Read the signal', creator: 'CAPABLE', language: 'en',
    rights: { allowProcessing: true, allowExcerptPlayback: true, allowDerivative: true,
      basis: 'Original tutorial authored for this CAPABLE implementation',
      reference: 'Source script scripts/capx/build_beacon_tutorial.mjs in the Astra V2 branch' },
    chapters: index,
  }, null, 2))
  console.log(`Created ${slideIndex * slideSeconds} seconds of original captioned observability instruction.`)
} finally {
  await rm(stage, { recursive: true, force: true })
}
