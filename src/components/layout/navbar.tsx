import { NavigationDocument } from '@/gql/graphql'
import { prepr } from '@/lib/prepr'
import NavbarClient from '@/components/layout/navbar-client'
import ErrorBoundaryWrapper from '@/components/error-boundary-wrapper'

/** Same for every visitor: cached, and refreshed by revalidateTag('prepr'). */
async function getNavbar(locale: string) {
    'use cache'
    const { data } = await prepr(locale).query(NavigationDocument)
    return data.Navigation ?? null
}

export default async function Navbar({ locale }: { locale: string }) {
    const navbar = await getNavbar(locale)

    if (!navbar) {
        return null
    }

    return (
        <ErrorBoundaryWrapper>
            <NavbarClient items={navbar.top_navigation} />
        </ErrorBoundaryWrapper>
    )
}
