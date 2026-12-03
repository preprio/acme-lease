import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'
import Sections from '@/components/sections/sections'
import { Locale } from '@/types/locale'
import { PagesService } from '@/services/pages'
import Loading from '@/components/loading'
import { seoToMetadata } from '@/lib/seo'

export const revalidate = 0
export const dynamic = 'force-dynamic'

type PageParams = Promise<{ slug?: string | string[]; locale: Locale }>

// Deduplicates the page fetch between generateMetadata and the page render.
const getPage = cache((slug: string, locale: Locale) =>
    PagesService.getPageBySlug({ slug, locale })
)

function toSlug(slug: string | string[] | undefined) {
    if (!slug) return '/'
    return Array.isArray(slug) ? slug.join('/') : slug
}

export async function generateMetadata({
    params,
}: {
    params: PageParams
}): Promise<Metadata> {
    const { slug, locale } = await params
    const page = await getPage(toSlug(slug), locale)

    return page ? seoToMetadata(page.seo, page.title) : {}
}

export default async function Page({ params }: { params: PageParams }) {
    const { slug, locale } = await params

    const page = await getPage(toSlug(slug), locale)

    if (!page) {
        return notFound()
    }

    return (
        <main>
            <meta
                property='prepr:id'
                content={page._id}
            />
            {page.content && (
                <Suspense fallback={<Loading />}>
                    <Sections sections={page.content} />
                </Suspense>
            )}
        </main>
    )
}
