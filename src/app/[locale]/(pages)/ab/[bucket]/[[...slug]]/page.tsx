import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { PreprStack } from '@preprio/toolkit/nextjs/graphql'
import Sections from '@/components/sections/sections'
import { Locale } from '@/types/locale'
import type { SectionData } from '@/types/sections'
import { prepr } from '@/lib/prepr'
import { PageDocument } from '@/gql/graphql'

/**
 * Every variant of every personalization and A/B group: the same for every
 * visitor, so it is cached. The toolkit derives the variants query from
 * PageDocument itself.
 */
async function getPage(locale: string, slug: string) {
    'use cache'
    const { data } = await prepr(locale).query(
        PageDocument,
        { slug },
        { variants: true }
    )
    return data.Page
}

// The middleware rewrites every CMS path to /<locale>/ab/<bucket>/<slug>, with
// the visitor's A/B bucket from Prepr. Prerender the home page for both.
export function generateStaticParams() {
    return [
        { locale: 'en-US', bucket: 'A', slug: [] },
        { locale: 'en-US', bucket: 'B', slug: [] },
    ]
}

export default async function Page({
    params,
}: {
    params: Promise<{ locale: Locale; bucket: string; slug?: string[] }>
}) {
    const { locale, bucket, slug: segments } = await params
    setRequestLocale(locale)
    const slug = segments?.join('/') || '/'

    const page = await getPage(locale, slug)
    if (!page) notFound()

    return (
        <main>
            <meta
                property='prepr:id'
                content={page._id}
            />
            <PreprStack
                items={page.content}
                decisions={prepr(locale).decide(PageDocument, { slug })}
                bucket={bucket}
                render={(items) => (
                    <Sections sections={items as SectionData[]} />
                )}
            />
        </main>
    )
}
