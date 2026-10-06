import React, { Suspense } from 'react'
import { setRequestLocale } from 'next-intl/server'
import Navbar from '@/components/layout/navbar'
import { routing } from '@/i18n/routing'
import { notFound } from 'next/navigation'
import AccessTokenIndicator from '@/components/access-token-indicator'
import PreprPreviewToolbar from '@/components/prepr-preview-wrapper'
import type { Locale } from '@/types/locale'

export default async function PagesLayout({
    children,
    params,
}: Readonly<{
    children: React.ReactNode
    params: Promise<{ locale: string }>
}>) {
    const { locale } = await params

    // Ensure that the incoming `locale` is valid
    if (!routing.locales.includes(locale as Locale)) {
        notFound()
    }
    setRequestLocale(locale)

    // The toolbar and the token indicator read request headers, so each sits
    // in its own <Suspense> boundary instead of making every page dynamic.
    return (
        <>
            <Suspense fallback={null}>
                <PreprPreviewToolbar />
            </Suspense>
            <div className='flex min-h-screen flex-col'>
                <Navbar locale={locale} />
                <main className='flex-1'>{children}</main>
                <footer className='py-7'>
                    <Suspense fallback={null}>
                        <AccessTokenIndicator />
                    </Suspense>
                </footer>
            </div>
        </>
    )
}
