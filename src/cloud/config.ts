// The production branch's public addresses. Not secrets: they're in the browser bundle
// either way; who may read or write what is decided by the database's row-level security.
// The dev server (npm run dev, port 5174) sets VITE_NEON_AUTH_URL and VITE_NEON_DATA_API_URL
// in the git-ignored .env.development.local to a test branch, so tests stay off production.
const NEON_HOST = 'ep-damp-mouse-bfryr32v'
const REGION = 'c-5.us-west-2.aws.neon.tech'

export const AUTH_URL: string =
  import.meta.env.VITE_NEON_AUTH_URL || `https://${NEON_HOST}.neonauth.${REGION}/neondb/auth`
export const DATA_API_URL: string =
  import.meta.env.VITE_NEON_DATA_API_URL || `https://${NEON_HOST}.apirest.${REGION}/neondb/rest/v1`
