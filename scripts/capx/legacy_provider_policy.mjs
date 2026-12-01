/** The release uses PostgreSQL reservations. Separate legacy SQLite ledgers stay read-only for provider use. */
export function legacyProviderBlocked(env = process.env) {
  return env.CAPX_RELEASE_LIVE === '1' || env.CAPX_AI_MODE === 'live' || env.CAPX_VERTEX_LIVE === '1' ||
    env.CAPX_ELEVENLABS_LIVE === '1' || env.CAPX_ELEVENLABS_STT_LIVE === '1';
}
