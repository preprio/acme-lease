import type { Metadata } from 'next'
import type { SeoFragment } from '@/gql/graphql'

/**
 * Builds page metadata from the Prepr SEO component.
 *
 * Falls back to the given title when no meta title is set, and adds a
 * noindex robots tag when editors switch on "No index".
 */
export function seoToMetadata(
    seo: SeoFragment | null | undefined,
    fallbackTitle?: string | null
): Metadata {
    const title = seo?.meta_title || fallbackTitle || undefined
    const description = seo?.meta_description || undefined
    const image = seo?.meta_image?.url

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            images: image ? [image] : undefined,
        },
        robots: seo?.no_index ? { index: false, follow: true } : undefined,
    }
}
