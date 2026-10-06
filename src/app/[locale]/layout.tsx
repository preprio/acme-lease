import { Ubuntu } from 'next/font/google'
import type { Metadata } from 'next'

import './globals.css'
import React from 'react'
import ToastProvider from '@/components/providers/toast-provider'
import HubspotTracking from '@/components/tracking/hubspot-tracking'
import { PreprTrackingPixel } from '@preprio/toolkit/nextjs'
import { notFound } from 'next/navigation'
import { routing } from '@/i18n/routing'
import { getMessages, setRequestLocale } from 'next-intl/server'
import { NextIntlClientProvider } from 'next-intl'
import type { Locale } from '@/types/locale'
import { getEnvAccessToken } from '@/lib/access-token'

const ubuntu = Ubuntu({ weight: ['400', '500', '700'], subsets: ['latin'] })

export const metadata: Metadata = {
    title: 'Acme Lease',
    description: 'Prepr example implementation on how to use personalization',
}

// Cache Components needs at least one value for this root parameter; other
// locales render on first request.
export function generateStaticParams() {
    return [{ locale: 'en-US' }]
}

export default async function LocaleLayout({
    children,
    params,
}: Readonly<{
    children: React.ReactNode
    params: Promise<{ locale: string }>
}>) {
    const { locale } = await params

    if (!routing.locales.includes(locale as Locale)) {
        notFound()
    }

    // Static rendering: tell next-intl the locale instead of letting it read
    // request headers.
    setRequestLocale(locale)
    const messages = await getMessages()

    // The env token, not the per-request ?access_token= override: reading the
    // override is request data and would make every page dynamic.
    const accessToken = getEnvAccessToken()

    return (
        <html
            className='h-full'
            lang={locale}
        >
            <head>
                <PreprTrackingPixel id={accessToken!} />
            </head>
            <body
                className={`${ubuntu.className} flex h-screen min-h-screen flex-col`}
            >
                <NextIntlClientProvider messages={messages}>
                    <ToastProvider>
                        <HubspotTracking />
                        <div className='flex flex-1 flex-col'>{children}</div>
                    </ToastProvider>
                </NextIntlClientProvider>
            </body>
        </html>
    )
}
