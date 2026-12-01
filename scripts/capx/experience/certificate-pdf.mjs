import { createRequire } from 'node:module'

const require = createRequire(new URL('../../../app/package.json', import.meta.url))

export async function makeCertificatePdf(record, verificationUrl) {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')
  const qrCode = require('qrcode')
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([841.89, 595.28])
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const ink = rgb(0.090, 0.176, 0.137)
  const paper = rgb(0.982, 0.975, 0.947)
  const muted = rgb(0.28, 0.34, 0.30)
  const gold = rgb(0.96, 0.77, 0.32)
  const draw = (value, x, y, maxSize, font = regular, color = ink, width = 720) => {
    const safe = Array.from(String(value), character => {
      try { font.encodeText(character); return character } catch { return '?' }
    }).join('')
    const size = Math.min(maxSize, maxSize * width / Math.max(width, font.widthOfTextAtSize(safe, maxSize)))
    page.drawText(safe, { x, y, size, font, color })
  }
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 596, color: paper })
  page.drawRectangle({ x: 0, y: 515, width: 842, height: 81, color: ink })
  page.drawRectangle({ x: 56, y: 485, width: 42, height: 4, color: gold })
  draw('CAPABLE', 56, 546, 22, bold, paper)
  if (record.demo) draw('DEMO', 720, 548, 14, bold, gold, 75)
  draw('Course completion', 56, 420, 34, bold)
  draw(record.learnerName, 56, 348, 42, bold, ink, 710)
  draw(record.courseTitle, 56, 290, 22, regular, muted, 710)
  draw(`Edition ${record.courseVersion}   /   Issued ${record.issuedAt.slice(0, 10)}`, 56, 251, 14, regular, muted)
  page.drawLine({ start: { x: 56, y: 220 }, end: { x: 786, y: 220 }, thickness: 1, color: gold })
  draw('Completed the metric investigation and passed the mentor-reviewed handoff.', 56, 172, 14, regular, ink, 590)
  draw('Learning completion. No professional capability award.', 56, 145, 13, regular, muted)
  draw('The signature verifies issuance and record integrity. Identity is unverified.', 56, 117, 12, regular, muted)
  draw(record.serial, 56, 62, 12, bold, ink)
  const qr = await pdf.embedPng(await qrCode.toBuffer(verificationUrl, { width: 270, margin: 2, errorCorrectionLevel: 'M' }))
  page.drawImage(qr, { x: 686, y: 63, width: 101, height: 101 })
  draw('Verify record', 691, 46, 11, bold)
  pdf.setTitle('CAPABLE course completion')
  pdf.setAuthor('CAPABLE')
  pdf.setCreationDate(new Date(record.issuedAt))
  pdf.setModificationDate(new Date(record.issuedAt))
  return Buffer.from(await pdf.save())
}
