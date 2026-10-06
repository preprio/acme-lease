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
    return data
}

// Prerender the home page; other slugs render on first request.
export function generateStaticParams() {
    return [{ locale: 'en-US', slug: [] }]
}

export default async function Page({
    params,
}: {
    params: Promise<{ locale: Locale; slug?: string[] }>
}) {
    const { locale, slug: segments } = await params
    setRequestLocale(locale)
    const slug = segments?.join('/') || '/'

    const data = await getPage(locale, slug)
    const page = data.Page
    if (!page) notFound()

    return (
        <main>
            <meta
                property='prepr:id'
                content={page._id}
            />
            <PreprStack
                items={page.content}
                decisions={prepr(locale).decide(
                    PageDocument,
                    { slug },
                    { from: data }
                )}
                trackVariants
                render={(items) => (
                    <Sections sections={items as SectionData[]} />
                )}
            />
        </main>
    )
}
