import { NextRequest, NextResponse } from 'next/server'

import createIntlMiddleware from 'next-intl/middleware'
import {
    createPreprMiddleware,
    resolvePreprBucket,
} from '@preprio/toolkit/nextjs'
import { getEnvAccessToken, getEnvGraphqlUrl } from '@/lib/access-token'
import { SUPPORTED_LOCALES, DEFAULT_LOCALE } from '@/constants/locales'
import { env } from '@/config/env'

const handleI18nRouting = createIntlMiddleware({
    locales: SUPPORTED_LOCALES,
    defaultLocale: DEFAULT_LOCALE,
    localePrefix: 'always',
    localeDetection: false,
})

const AB_SEGMENT = 'ab'
// First path segments (after the locale) that are not CMS pages.
const NON_CMS = new Set(['blog', 'products', 'producten'])

export async function proxy(request: NextRequest) {
    // First run internationalization middleware
    const i18nResponse = handleI18nRouting(request)

    // If it's a redirect, return it immediately
    if (
        i18nResponse &&
        i18nResponse.status >= 300 &&
        i18nResponse.status < 400
    ) {
        return i18nResponse
    }

    // Create a new response or use the existing one
    const newResponse = i18nResponse || NextResponse.next()

    const accessTokenFromQuery = request.nextUrl.searchParams
        .get('access_token')
        ?.trim()
    const accessTokenFromCookie = request.cookies.get('access_token')?.value
    const accessTokenFromEnv = getEnvAccessToken()

    let activeAccessToken: string | undefined

    if (accessTokenFromQuery) {
        activeAccessToken = accessTokenFromQuery
        newResponse.cookies.set('access_token', accessTokenFromQuery, {
            httpOnly: true,
            sameSite: 'lax',
            secure: env.NODE_ENV === 'production',
            path: '/',
        })
    } else if (accessTokenFromCookie) {
        activeAccessToken = accessTokenFromCookie
    } else {
        activeAccessToken = accessTokenFromEnv
    }

    if (activeAccessToken) {
        newResponse.headers.set('x-access-token', activeAccessToken)
        newResponse.headers.set(
            'x-middleware-request-x-access-token',
            activeAccessToken
        )
    }

    // Check if preview bar is toggled off via cookie
    const showPreviewbar = request.cookies.get('show-previewbar')?.value
    const isPreviewEnabled =
        env.PREPR_ENV === 'preview' && showPreviewbar !== 'false'

    // Then chain with Prepr middleware
    const response = createPreprMiddleware(request, newResponse, {
        preview: isPreviewEnabled,
    })

    // CMS pages render from /<locale>/ab/<bucket>/<slug>. The bucket is part
    // of the path so both buckets can be prerendered and cached.
    const [, locale, first, ...rest] = request.nextUrl.pathname.split('/')
    if (!(SUPPORTED_LOCALES as readonly string[]).includes(locale)) {
        return response
    }
    if (first === AB_SEGMENT) {
        // Internal route: never reachable directly.
        const publicPath = ['', locale, ...rest.slice(1)].join('/')
        return NextResponse.redirect(new URL(publicPath, request.url), 308)
    }
    if (first !== undefined && NON_CMS.has(first)) return response

    // The visitor's A/B bucket: asked from Prepr once, then kept in a cookie.
    const bucket = await resolvePreprBucket(request, response, {
        url: getEnvGraphqlUrl()!,
        preview: isPreviewEnabled,
    })
    const target = new URL(
        response.headers.get('x-middleware-rewrite') ?? request.url
    )
    target.pathname = ['', locale, AB_SEGMENT, bucket, first, ...rest]
        .filter((part, i) => i === 0 || part)
        .join('/')
    response.headers.set('x-middleware-rewrite', target.toString())
    response.headers.delete('x-middleware-next')
    return response
}

export const config = {
    // Match only internationalized pathnames
    matcher: [
        // Match root
        '/',
        // Match all paths except api routes, static files, and specific routes
        '/((?!api|sitemap\\.xml$|clear-cookie$|clear-token$|_next|_vercel|favicon\\.ico|.*\\..*).*)',
    ],
}
