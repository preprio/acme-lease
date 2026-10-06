import { createPreprDraftRoute } from '@preprio/toolkit/nextjs'
import { env } from '@/config/env'

// Preview visitors pass through here once (see src/proxy.ts): draft mode
// makes Next skip cached entries, so edits show on the next load.
export const GET = createPreprDraftRoute({
    preview: env.PREPR_ENV === 'preview',
})
