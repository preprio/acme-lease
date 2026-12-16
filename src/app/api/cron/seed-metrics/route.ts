import { NextRequest, NextResponse } from 'next/server'
import { seedMetrics, visitorsForNow } from '@/lib/metrics-seeder'
import { getEnvAccessToken } from '@/lib/access-token'

/**
 * Hourly Vercel cron (see vercel.json) that sends synthetic demo traffic to
 * the Acme Lease Prepr environments, so metrics, goals and impact have data
 * to show (PR-9689).
 *
 * Off unless CRON_SECRET is set. Env:
 *   CRON_SECRET                     required; Vercel sends it as a Bearer token
 *   SEED_METRICS_TOKENS             comma-separated tokens, one per environment;
 *                                   defaults to this project's own Prepr token
 *                                   (PREPR_GRAPHQL_TOKEN or PREPR_GRAPHQL_URL)
 *   SEED_METRICS_DAILY_VISITORS     visitors per environment per day (150)
 *   SEED_METRICS_VISITOR_POOL       distinct visitor ids (3000)
 *   SEED_METRICS_CONVERSION         conversion event label (LeaseRequest; "none")
 *   SEED_METRICS_CONVERSION_RATE    share of visitors that convert (0.08)
 *
 * Manual run: GET /api/cron/seed-metrics?visitors=20&dry_run=1
 * with header `Authorization: Bearer $CRON_SECRET`.
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
    const secret = process.env.CRON_SECRET
    if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const configured = (process.env.SEED_METRICS_TOKENS ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    const ownToken = getEnvAccessToken()
    const tokens = configured.length > 0 ? configured : ownToken ? [ownToken] : []
    if (tokens.length === 0) {
        return NextResponse.json({ skipped: 'No Prepr token configured' })
    }

    const params = request.nextUrl.searchParams
    const dailyVisitors = number(process.env.SEED_METRICS_DAILY_VISITORS, 150)
    const visitors = params.has('visitors')
        ? Math.min(number(params.get('visitors'), 0), 500)
        : visitorsForNow(dailyVisitors)
    const conversion = process.env.SEED_METRICS_CONVERSION ?? 'LeaseRequest'

    const results = await seedMetrics({
        tokens,
        visitors,
        visitorPool: number(process.env.SEED_METRICS_VISITOR_POOL, 3000),
        conversionLabel: conversion === 'none' ? null : conversion,
        conversionRate: number(process.env.SEED_METRICS_CONVERSION_RATE, 0.08),
        prefix: 'acme-seed',
        dryRun: params.get('dry_run') === '1',
    })

    const failed = results.some((r) => r.error || r.failed > 0)
    console.log('[seed-metrics]', JSON.stringify(results))
    return NextResponse.json({ visitors, results }, { status: failed ? 207 : 200 })
}

function number(value: string | null | undefined, fallback: number): number {
    const n = Number(value)
    return value != null && value !== '' && Number.isFinite(n) ? n : fallback
}
