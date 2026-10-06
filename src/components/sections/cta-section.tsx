import Container from '@/components/layout/container'
import CtaCard from '@/components/cards/cta-card'
import { CtaFragment } from '@/gql/graphql'
export default function CtaSection({ item }: { item: CtaFragment }) {
    return (
        <section
            className='bg-primary-50'
        >
            <Container className='py-10 lg:py-20'>
                <CtaCard item={item} />
            </Container>
        </section>
    )
}
