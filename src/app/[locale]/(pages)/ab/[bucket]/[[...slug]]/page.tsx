import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'
import { setRequestLocale } from 'next-intl/server'
import Sections from '@/components/sections/sections'
import { Locale } from '@/types/locale'
import type { SectionData } from '@/types/sections'
import { prepr } from '@/lib/prepr'
import { PageDecisionDocument, PageVariantsDocument } from '@/gql/graphql'
import {
    DEFAULT_VARIANT,
    decisionsByGroup,
    pickVariants,
    toBlocks,
    type VariantElement,
} from '@/lib/personalization'

/**
 * Every variant of every group (`personalize: false`): the same for every
 * visitor, so it is cached and tagged 'prepr' by the client.
 */
async function getPageVariants(locale: string, slug: string) {
    'use cache'
    const { data } = await prepr(locale).query(PageVariantsDocument, { slug })
    return data.Page
}

/**
 * Which variant of each group this visitor gets. Tiny (ids only) and shared
 * by every group on the page through React's request cache.
 */
const getDecisions = cache(async (locale: string, slug: string) => {
    const { data } = await prepr(locale).query(
        PageDecisionDocument,
        { slug },
        { personalize: true }
    )
    return decisionsByGroup(data.Page?.content ?? [])
})

function Render({ elements }: { elements: VariantElement[] }) {
    return <Sections sections={elements as unknown as SectionData[]} />
}

async function PersonalizedGroup({
    locale,
    slug,
    groupId,
    elements,
}: {
    locale: string
    slug: string
    groupId: string
    elements: VariantElement[]
}) {
    const decisions = await getDecisions(locale, slug)
    const chosen = decisions.get(groupId) ?? [DEFAULT_VARIANT]
    return <Render elements={pickVariants(elements, chosen)} />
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

    const page = await getPageVariants(locale, slug)
    if (!page) notFound()

    return (
        <main>
            <meta
                property='prepr:id'
                content={page._id}
            />
            {toBlocks(page.content).map((block, index) => {
                if (block.kind === 'plain') {
                    return (
                        <Render
                            key={`plain-${index}`}
                            elements={block.elements}
                        />
                    )
                }
                // A/B tests resolve from the bucket in the URL: part of the
                // prerendered page, never streamed, so no variant swaps in.
                if (block.kind === 'AB_TEST') {
                    return (
                        <Render
                            key={block.groupId}
                            elements={pickVariants(block.elements, [bucket])}
                        />
                    )
                }
                // Segment personalization streams in per group; the default
                // variant is the static fallback.
                return (
                    <Suspense
                        key={block.groupId}
                        fallback={
                            <Render
                                elements={pickVariants(block.elements, [
                                    DEFAULT_VARIANT,
                                ])}
                            />
                        }
                    >
                        <PersonalizedGroup
                            locale={locale}
                            slug={slug}
                            groupId={block.groupId}
                            elements={block.elements}
                        />
                    </Suspense>
                )
            })}
        </main>
    )
}
