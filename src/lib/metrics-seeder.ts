/**
 * Synthetic demo traffic for the Acme Lease Prepr environments (PR-9689).
 *
 * The demo sites get no real visitors, so the content loop (metrics, goals,
 * impact) stays empty. Prepr only processes events as they happen, so a cron
 * job calls `seedMetrics` every hour and it posts a small, realistic batch of
 * current View and conversion events to Prepr's tracking API.
 *
 * DEMO ENVIRONMENTS ONLY: seeded visitors cannot be told apart from real ones.
 */

const TRACKING_URL = 'https://tracking.prepr.io/events'

export type SeedOptions = {
    /** Tracking/GraphQL access tokens, one per Prepr environment. */
    tokens: string[]
    /** Visitors to simulate per environment in this run. */
    visitors: number
    /** Size of the visitor id pool; a smaller pool means more returning visitors. */
    visitorPool: number
    /** Custom event sent on a product when a visitor converts; null to skip. */
    conversionLabel: string | null
    /** Share of visitors that convert. */
    conversionRate: number
    /** Prefix for synthetic visitor ids, so they are easy to recognise. */
    prefix: string
    /** Build the events but send nothing. */
    dryRun?: boolean
}

export type SeedResult = {
    environment: string
    items: number
    visitors: number
    events: number
    accepted: number
    failed: number
    error?: string
}

type Item = { _id: string; _slug: string | null; _locale: string }
type Weighted = { item: Item; weight: number }
type TrackingEvent = {
    label: string
    customer: { id: string }
    content_item: { id: string; locale: string }
    utm_source?: string
    utm_medium?: string
    utm_campaign?: string
}

const UTM_SOURCES: (Partial<TrackingEvent> | null)[] = [
    null,
    null,
    null, // direct traffic
    { utm_source: 'google', utm_medium: 'organic' },
    { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'lease-deals' },
    { utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'business-lease' },
    { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'monthly' },
]

/** Visitors per hour, as a share of the day, peaking in (Dutch) office hours. */
const HOURLY_SHARE = [
    0.5, 0.3, 0.2, 0.2, 0.3, 0.6, 1.5, 3, 5, 6.5, 7, 7, 6.5, 6.5, 6.5, 6, 5.5, 5, 4.5,
    5, 5.5, 5, 3.5, 1.5,
].map((v, _, all) => v / all.reduce((a, b) => a + b, 0))

/** Fewer visitors at the weekend (Sunday first). */
const WEEKDAY_FACTOR = [0.55, 1.1, 1.1, 1.05, 1, 0.9, 0.6]

/**
 * Visitors for this hour, from a daily target, following the time of day and
 * the day of the week in Europe/Amsterdam. Randomised so the graph isn't flat.
 */
export function visitorsForNow(dailyVisitors: number, now = new Date()): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Amsterdam',
        hour: 'numeric',
        weekday: 'short',
        hourCycle: 'h23',
    }).formatToParts(now)
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 12)
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
        parts.find((p) => p.type === 'weekday')?.value ?? 'Wed'
    )
    const expected = dailyVisitors * HOURLY_SHARE[hour] * WEEKDAY_FACTOR[weekday]
    return Math.max(0, Math.round(expected * (0.7 + Math.random() * 0.6)))
}

export async function seedMetrics(options: SeedOptions): Promise<SeedResult[]> {
    return Promise.all(options.tokens.map((token) => seedEnvironment(token, options)))
}

async function seedEnvironment(token: string, options: SeedOptions): Promise<SeedResult> {
    const result: SeedResult = {
        environment: `…${token.slice(-6)}`,
        items: 0,
        visitors: options.visitors,
        events: 0,
        accepted: 0,
        failed: 0,
    }

    try {
        const items = await fetchItems(token)
        result.items = items.pages.length + items.products.length + items.posts.length
        if (result.items === 0) throw new Error('No items found in this environment')

        const visitors = buildVisitors(items, options)
        result.events = visitors.reduce((n, events) => n + events.length, 0)
        if (options.dryRun) return result

        // Visitors in parallel; one visitor's events in order, like a real session.
        await Promise.all(
            visitors.map(async (events) => {
                for (const event of events) {
                    if (await send(token, event)) result.accepted++
                    else result.failed++
                }
            })
        )
    } catch (error) {
        result.error = error instanceof Error ? error.message : String(error)
    }

    return result
}

async function fetchItems(token: string) {
    const query = `{
        Pages(limit: 100) { items { _id _slug _locale } }
        Products(limit: 100) { items { _id _slug _locale } }
        Posts(limit: 100) { items { _id _slug _locale } }
    }`
    const res = await fetch(`https://graphql.prepr.io/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query }),
        cache: 'no-store',
    })
    if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}`)
    const json = await res.json()
    if (json.errors?.length) throw new Error(`GraphQL: ${json.errors[0].message}`)
    return {
        pages: (json.data?.Pages?.items ?? []) as Item[],
        products: (json.data?.Products?.items ?? []) as Item[],
        posts: (json.data?.Posts?.items ?? []) as Item[],
    }
}

function buildVisitors(
    { pages, products, posts }: { pages: Item[]; products: Item[]; posts: Item[] },
    options: SeedOptions
): TrackingEvent[][] {
    // Uneven, stable popularity so metrics show clear winners and losers.
    // The homepage always leads; the rest is ordered by id so the ranking
    // stays the same from one hourly run to the next.
    const byId = (a: Item, b: Item) => a._id.localeCompare(b._id)
    const home = pages.filter((p) => p._slug === '/')
    const pagePool = weighted([...home, ...pages.filter((p) => p._slug !== '/').sort(byId)])
    const productPool = weighted([...products].sort(byId))
    const postPool = weighted([...posts].sort(byId))

    return Array.from({ length: options.visitors }, () => {
        const n = 1 + Math.floor(Math.random() * options.visitorPool)
        const customer = { id: `${options.prefix}-${String(n).padStart(5, '0')}` }
        const utm = pick(UTM_SOURCES)

        const session = new Map<string, Item>()
        const add = (item?: Item) => item && session.set(item._id, item)
        add(weightedPick(pagePool))
        if (Math.random() < 0.7) add(weightedPick(productPool))
        if (Math.random() < 0.4) add(weightedPick(productPool))
        if (Math.random() < 0.35) add(weightedPick(postPool))

        const events: TrackingEvent[] = [...session.values()].map((item, i) => ({
            label: 'View',
            customer,
            content_item: { id: item._id, locale: item._locale },
            ...(i === 0 && utm ? utm : {}),
        }))

        if (options.conversionLabel && Math.random() < options.conversionRate) {
            const product = weightedPick(productPool)
            if (product) {
                events.push({
                    label: options.conversionLabel,
                    customer,
                    content_item: { id: product._id, locale: product._locale },
                })
            }
        }
        return events
    })
}

async function send(token: string, event: TrackingEvent): Promise<boolean> {
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetch(TRACKING_URL, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(event),
                cache: 'no-store',
            })
            if (res.ok) return true
            if (res.status !== 429 && res.status < 500) return false
        } catch {
            // network error: retry
        }
        await new Promise((r) => setTimeout(r, 500 * attempt))
    }
    return false
}

function weighted(list: Item[]): Weighted[] {
    return list.map((item, i) => ({ item, weight: 1 / (i + 1) ** 0.8 }))
}

function weightedPick(pool: Weighted[]): Item | undefined {
    const total = pool.reduce((sum, p) => sum + p.weight, 0)
    let r = Math.random() * total
    for (const p of pool) if ((r -= p.weight) <= 0) return p.item
    return pool[pool.length - 1]?.item
}

function pick<T>(list: T[]): T {
    return list[Math.floor(Math.random() * list.length)]
}
