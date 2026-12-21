import { Header } from '@/components/layout/header'
import { Hero } from '@/components/hero/hero-section'
import { Services } from '@/components/services/services-showcase'
import { Gallery } from '@/components/gallery/gallery-grid'
import { Contact } from '@/components/layout/contact'
import { Footer } from '@/components/layout/footer'
import { getDynamicHeroImages } from '@/services/galleryService'
import { LegacyBookingRedirect } from '@/components/booking/legacy-booking-redirect'

export default function Home() {
  const heroImages = getDynamicHeroImages()

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <LegacyBookingRedirect />
      <Header />
      <main className="flex-1">
        <Hero initialImages={heroImages} />
        <Services />
        <Gallery />
        <Contact />
      </main>
      <Footer />
    </div>
  )
}

