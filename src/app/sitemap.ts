import { getApolloClient } from '@/apollo-client'
import { SeoFragment, SitemapDocument, SitemapQuery } from '@/gql/graphql'

type ChangeFrequency =
    | 'always'
    | 'hourly'
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'yearly'
    | 'never'

type SitemapEntry = {
    url: string
    changeFrequency: ChangeFrequency
    priority: number
    lastModified: string
} & Partial<Pick<SeoFragment, 'meta_description' | 'meta_title' | 'meta_image'>>

const SITE_URL = process.env.SITE_URL + '/'

export default async function sitemap(): Promise<SitemapEntry[]> {
    return [...(await getPages())]
}

async function getPages(): Promise<SitemapEntry[]> {
    const client = await getApolloClient()
    const { data } = await client.query<SitemapQuery>({
        query: SitemapDocument,
    })

    const pages: SitemapEntry[] = []

    type Localization = {
        _slug?: string | null
        _locale: string
        seo?: SeoFragment | null
    }

    const addEntries = (
        localizations: Localization[],
        toPath: (slug: string) => string
    ) => {
        localizations.forEach((localization) => {
            const { seo, _locale: locale } = localization

            // Editors can hide items from search engines with "No index".
            if (seo?.no_index) return

            pages.push({
                url: SITE_URL + locale + toPath(localization._slug ?? ''),
                changeFrequency: 'monthly',
                priority: 0.7,
                lastModified: new Date().toISOString(),
                ...seo,
            })
        })
    }

    data?.Pages?.items.forEach((item) =>
        addEntries(item._localizations, (slug) =>
            slug.startsWith('/') ? slug : '/' + slug
        )
    )

    // Slugs may already carry their section prefix (e.g. "blog/my-post")
    // so the Prepr content tree can nest them under their overview page.
    data?.Posts?.items.forEach((item) =>
        addEntries(
            item._localizations,
            (slug) => '/blog/' + slug.replace(/^blog\//, '')
        )
    )

    data?.Products?.items.forEach((item) =>
        addEntries(
            item._localizations,
            (slug) => '/products/' + slug.replace(/^products\//, '')
        )
    )

    return pages
}
