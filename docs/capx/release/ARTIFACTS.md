# Release artifacts (media and QA)

The rendered videos and screenshots are not in git. They were packaged from commit `bcc079b951e1dd7e958f51486e51542a24208a04` and stored outside the cloud container on 2026-12-01.

## Where they are

- **Private Claude artifact "CAPABLE X RC media"** in the operator's claude.ai account (owner-only; the link was given in the session that made it). It plays every video with captions, shows the contact sheets and dashboards, lists every file with its SHA-256, and offers a Save button per file and per restore zip.
- A draft GitHub release was attempted and refused by the session's policy (`HTTP 403: Creating, editing, or deleting releases is not permitted for this session type`). The files were not committed to the repository.
- Every file can be regenerated from this commit: `cd remotion && node scripts/motion.mjs render` and `node scripts/motion.mjs stills <lessonId>`; dashboards with `scripts/capx/experience/capture_dashboards.mjs`.

## Restore zips

Unzipping all four into one folder rebuilds `capx-rc-bcc079b/` (139 files, 95,556,063 bytes) with `README-RESTORE.md`, `MEDIA_MANIFEST.json` and `SHA256SUMS`.

| File | Bytes | SHA-256 | Contents |
| --- | ---: | --- | --- |
| `capx-rc-bcc079b-part1-media-a.zip` | 23,521,141 | `f409d9679d734a188d507f9efc3bb39ea599b61235f436d013e7a166b28d4ad8` | Docs, both manifests, captions, transcripts, posters, explainer 1, A9 draft |
| `capx-rc-bcc079b-part2-media-b.zip` | 30,741,667 | `5b36d827c47aa04c574acd20a2e3d9efc3e9c82c0b4f69b34a144d704e0e83fd` | Explainer 2 and the three reels |
| `capx-rc-bcc079b-part3-qa-a.zip` | 12,619,698 | `6af7086a713d56d6ece7fce2de3184fd2ad62ac04882328ad100a97f2783706a` | Contact sheets, dashboards (1280 and 360 px), journey and motion/AI screenshots |
| `capx-rc-bcc079b-part4-qa-b.zip` | 28,699,574 | `8a10dcb58a87cff4201fea9415cc315749623a0052e38dc00d3041728e9ecd55` | Scene stills behind the contact sheets |

## Videos

| File | Format | Duration | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| `explainer-duplicate-charge.mp4` | 1920×1080 h264 30 fps | 111.00 s | 18,496,404 | `9f6f1123dfd3251eaacb0b547405b5add0c532ad4a6e20c11e2c7a59a17498c5` |
| `explainer-refund-invariant.mp4` | 1920×1080 h264 30 fps | 105.00 s | 15,172,670 | `72cda98a41c10aac1d829bfdcac52d865cfd842b6755913e09d39e3a7f174221` |
| `reel-timeout-not-failure.mp4` | 1080×1920 h264 30 fps | 32.00 s | 6,124,111 | `740688c5ba411836bd80b2f973df2765cbc7ef581c31922c4e3cf777684babb2` |
| `reel-key-scope.mp4` | 1080×1920 h264 30 fps | 27.00 s | 4,612,713 | `4c2b93ea2d2af012c7ce97b1dcb8e78a3fc61d98f5aa2f38afc0516ddf690245` |
| `reel-cumulative-refunds.mp4` | 1080×1920 h264 30 fps | 27.00 s | 4,831,465 | `9499892168d3b58368059981665e09519eaa60531c7b2c461c238f828a580b0e` |
| `drafts/draft-reel-094079b368.mp4` | 1080×1920 h264 30 fps | 26.00 s | 4,823,995 | `4e6eb15fedc3757d12a62d4fbdc9f0c350dcb5a271efcd59498d5d2ae95c127a` |

The draft reel came from the labelled synthetic fixture transport (not a model output) and is unreviewed; it is never served to learners. The five lesson spec hashes in `media/manifest.json` match the lesson code at `bcc079b`, so the server will play these renders.

On the artifact page, captions are stored as `.vtt.txt` because the host does not serve `.vtt`; rename after saving, or take them from the zips, which keep `.vtt`.

## Restore on a laptop

Windows PowerShell:

```powershell
cd $HOME\Downloads
Get-FileHash .\capx-rc-bcc079b-part*.zip -Algorithm SHA256          # compare with the table above
Get-ChildItem .\capx-rc-bcc079b-part*.zip | ForEach-Object { Expand-Archive $_ -DestinationPath .\capx-release -Force }
cd .\capx-release\capx-rc-bcc079b
Get-Content SHA256SUMS | ForEach-Object { $h,$p = $_ -split '  ',2; if ((Get-FileHash $p -Algorithm SHA256).Hash.ToLower() -ne $h) { "MISMATCH $p" } }
cd <your Whack checkout>
git fetch origin; git checkout capable-x/cloud-completion; git pull
New-Item -ItemType Directory -Force outputs\capx-media | Out-Null
Copy-Item -Recurse -Force $HOME\Downloads\capx-release\capx-rc-bcc079b\media\* outputs\capx-media\
npm.cmd ci --prefix app
npm.cmd run capx:dev --prefix app                                    # after the env and database steps in DEMO_RUNBOOK
Invoke-RestMethod http://127.0.0.1:4173/media/capx/motion/status | ConvertTo-Json -Depth 4
```

macOS or Linux:

```sh
cd ~/Downloads
shasum -a 256 capx-rc-bcc079b-part*.zip
mkdir -p capx-release && for z in capx-rc-bcc079b-part*.zip; do unzip -oq "$z" -d capx-release; done
cd capx-release/capx-rc-bcc079b && shasum -a 256 -c SHA256SUMS
cd <your Whack checkout> && git fetch origin && git checkout capable-x/cloud-completion && git pull
mkdir -p outputs/capx-media && cp -R ~/Downloads/capx-release/capx-rc-bcc079b/media/. outputs/capx-media/
npm ci --prefix app && npm run capx:dev --prefix app
curl -s http://127.0.0.1:4173/media/capx/motion/status
```

All five lessons must report `"rendered": true`. Instead of copying, you can set `CAPX_MEDIA_DIR` in your private env file to the extracted `media` folder. Database and env setup are in [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md).

## What is not included

No credentials, `.env` files, signing keys, databases, exam vault content or activation reports. The bundle was scanned for the demo password, session secret, database password, private-key headers and common token patterns before upload; none were found.
