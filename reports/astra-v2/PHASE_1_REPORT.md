# Phase 1 foundations

The PostgreSQL baseline job/lease and guarded staged AI pipeline were reused. HTTPS source requests now check official endpoint prefixes, reject redirects and pin checked public DNS results. The existing scout quota, cache and retry policy still apply. Fixture mode suppresses external metadata requests.

Private H.264 MP4 import is bounded and content addressed. Authenticated media tests exercised HEAD, 206 partial content, 416 invalid range and denial before enrollment. Source-transport tests rejected private DNS and unapproved paths. Provider calls, object storage and a second queue were unnecessary for the local slice.
