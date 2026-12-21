'use client'

import * as React from 'react'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Booking } from '@/components/booking/booking-form'
import { Footer } from '@/components/layout/footer'

function BookingContent() {
  const searchParams = useSearchParams()
  const tabParam = searchParams.get('tab')
  const packageParam = searchParams.get('package')

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })

    if (tabParam === 'advance') {
      window.dispatchEvent(
        new CustomEvent('booking-tab-change', { detail: 'advance' })
      )
    } else if (tabParam === 'booking') {
      window.dispatchEvent(
        new CustomEvent('booking-tab-change', { detail: 'booking' })
      )
    }

    if (packageParam) {
      window.dispatchEvent(
        new CustomEvent('booking-select-package', {
          detail: {
            packageKey: packageParam,
            tab: tabParam === 'advance' ? 'advance' : 'booking',
          },
        })
      )
    }
  }, [tabParam, packageParam])

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 pt-14 sm:pt-16 pb-16">
        {/* Page Hero Header - Matches Gallery & Services styling */}
        <section className="relative py-7 sm:py-9 bg-secondary/30 border-b border-border/80 text-center">
          <div className="container mx-auto max-w-4xl px-4 sm:px-6 text-center">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gold/15 border border-gold/30 text-gold text-[11px] font-semibold uppercase tracking-wider mb-2">
              <Sparkles className="h-3 w-3" />
              Official Studio Reservation
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-foreground mb-2.5">
              Book Your <span className="text-gold italic">Session</span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Reserve your photoshoot date with Wedding Moment Nepal — Pokhara&apos;s premier photography team. Choose your package, pick your preferred date &amp; time slot with real-time studio availability.
            </p>
          </div>
        </section>

        {/* Booking Form Content */}
        <section className="py-8 sm:py-12">
          <div className="container mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Booking isStandalonePage={true} />
          </div>
        </section>
      </main>

      <Footer />
    </div>
  )
}

export default function BookingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <BookingContent />
    </Suspense>
  )
}
