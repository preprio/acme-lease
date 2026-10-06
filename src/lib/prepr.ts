import {
    createPreprClient,
    type PreprNextClient,
} from '@preprio/toolkit/nextjs/graphql'
import { getEnvGraphqlUrl } from '@/lib/access-token'

const clients = new Map<string, PreprNextClient>()

/**
 * One client per locale. The locale is a client-level header, so queries stay
 * cacheable: client headers are fixed per client and never force no-store.
 */
export function prepr(locale: string): PreprNextClient {
    let client = clients.get(locale)
    if (!client) {
        client = createPreprClient({
            url: getEnvGraphqlUrl()!,
            headers: { 'Prepr-Locale': locale },
            preview: process.env.PREPR_ENV === 'preview',
        })
        clients.set(locale, client)
    }
    return client
}
