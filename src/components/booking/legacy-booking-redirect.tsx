'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'

export function LegacyBookingRedirect() {
  const router = useRouter()

  React.useEffect(() => {
    if (typeof window === 'undefined') return

    const checkHash = () => {
      const hash = window.location.hash
      const search = window.location.search

      if (
        hash === '#booking' ||
        hash === '#advance-booking' ||
        hash === '#payment' ||
        hash.startsWith('#booking?')
      ) {
        let tab = 'booking'
        if (hash === '#advance-booking' || hash === '#payment') {
          tab = 'advance'
        }

        // Parse any embedded query params in hash or search
        const urlParams = new URLSearchParams(search)
        if (hash.includes('?')) {
          const hashParams = new URLSearchParams(hash.split('?')[1])
          hashParams.forEach((val, key) => urlParams.set(key, val))
        }

        if (!urlParams.has('tab')) {
          urlParams.set('tab', tab)
        }

        router.replace(`/booking?${urlParams.toString()}`)
      }
    }

    checkHash()
    window.addEventListener('hashchange', checkHash)
    return () => window.removeEventListener('hashchange', checkHash)
  }, [router])

  return null
}

