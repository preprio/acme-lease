import { Kind, parse, print, visit } from 'graphql'
import { logger } from '@/lib/logger'

/**
 * Fields the site asks for that older Prepr environments may not have yet.
 *
 * One code base serves several Prepr environments (the access token picks
 * one), and their schemas are not always in step. When an environment
 * rejects one of these fields, the query is sent again without it, so the
 * page renders as if the field were empty instead of failing.
 */
const OPTIONAL_FIELDS = ['no_index']

/** How long to remember that an environment lacks a field. */
const MISSING_TTL_MS = 10 * 60 * 1000

/** GraphQL URL (one per environment) → field name → until when it is missing. */
const missing = new Map<string, Map<string, number>>()

function missingFields(url: string): string[] {
    const fields = missing.get(url)
    if (!fields) return []
    const now = Date.now()
    for (const [field, until] of fields) {
        if (until <= now) fields.delete(field)
    }
    return [...fields.keys()]
}

function markMissing(url: string, field: string) {
    if (!missing.has(url)) missing.set(url, new Map())
    missing.get(url)!.set(field, Date.now() + MISSING_TTL_MS)
    // The URL holds the access token, so it is never logged.
    logger.warn(
        `Prepr schema has no "${field}" field; querying without it for ${MISSING_TTL_MS / 60000} minutes`
    )
}

/** Field names from "Cannot query field" errors that we know how to drop. */
function rejectedFields(body: unknown): string[] {
    const errors = (body as { errors?: { message?: string }[] })?.errors
    if (!Array.isArray(errors)) return []
    const found = new Set<string>()
    for (const { message } of errors) {
        const match = /Cannot query field "([^"]+)"/.exec(message ?? '')
        if (match && OPTIONAL_FIELDS.includes(match[1])) found.add(match[1])
    }
    return [...found]
}

/** Removes every selection of the given fields from a query. */
export function withoutFields(query: string, fields: string[]): string {
    if (fields.length === 0) return query
    const document = visit(parse(query), {
        [Kind.FIELD](node) {
            return fields.includes(node.name.value) ? null : undefined
        },
    })
    return print(document)
}

function stripBody(body: string, fields: string[]): string {
    const payload = JSON.parse(body)
    if (typeof payload?.query !== 'string') return body
    return JSON.stringify({
        ...payload,
        query: withoutFields(payload.query, fields),
    })
}

/**
 * A fetch for Apollo's HttpLink that drops optional fields the target
 * environment does not have, and retries once when Prepr rejects one.
 */
export const optionalFieldsFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString()
    const body = typeof init?.body === 'string' ? init.body : undefined
    if (!body) return fetch(input, init)

    const known = missingFields(url)
    const firstBody = known.length ? stripBody(body, known) : body
    const response = await fetch(input, { ...init, body: firstBody })

    // Validation errors come back as JSON; anything else passes through.
    const text = await response.text()
    let parsed: unknown
    try {
        parsed = JSON.parse(text)
    } catch {
        parsed = undefined
    }

    const rejected = rejectedFields(parsed).filter((f) => !known.includes(f))
    if (rejected.length === 0) {
        return new Response(text, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
        })
    }

    rejected.forEach((field) => markMissing(url, field))
    return fetch(input, {
        ...init,
        body: stripBody(body, [...known, ...rejected]),
    })
}
