import { db } from '@/database/client'

export interface TimeSlotDto {
  id: string
  key: string
  name: string
  startTime: string
  endTime: string
  timeRange: string
  order: number
}

export type SlotStatus = 'available' | 'booked' | 'held' | 'blocked' | 'past'

export interface SlotAvailabilityItem {
  slotId: string
  slotKey: string
  name: string
  startTime: string
  endTime: string
  timeRange: string
  available: boolean
  status: SlotStatus
  label: string
}

export interface DayAvailabilityDto {
  date: string // YYYY-MM-DD
  isPast: boolean
  isFullyBooked: boolean
  isPartiallyBooked: boolean
  slots: Record<string, SlotAvailabilityItem> // keyed by slotKey e.g. "morning"
}

export interface AvailabilityRangeResponse {
  slots: TimeSlotDto[]
  availability: Record<string, DayAvailabilityDto>
}

export const DEFAULT_SLOTS = [
  {
    key: 'morning',
    name: 'Morning Slot',
    startTime: '09:00 AM',
    endTime: '01:00 PM',
    order: 1,
  },
  {
    key: 'afternoon',
    name: 'Afternoon Slot',
    startTime: '01:30 PM',
    endTime: '05:00 PM',
    order: 2,
  },
  {
    key: 'evening',
    name: 'Evening Slot',
    startTime: '05:30 PM',
    endTime: '08:30 PM',
    order: 3,
  },
]

/**
 * Get current date string in Asia/Kathmandu timezone (YYYY-MM-DD).
 */
export function getTodayInNepal(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(new Date()) // Returns YYYY-MM-DD
}

/**
 * Parse an incoming date string or Date into canonical YYYY-MM-DD.
 */
export function toCanonicalAdDate(input: string | Date | null | undefined): string {
  if (!input) return getTodayInNepal()
  if (input instanceof Date) {
    const y = input.getFullYear()
    const m = String(input.getMonth() + 1).padStart(2, '0')
    const d = String(input.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const str = String(input).trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str)
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`
  }

  const parsed = new Date(str)
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear()
    const m = String(parsed.getMonth() + 1).padStart(2, '0')
    const d = String(parsed.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  return getTodayInNepal()
}

/**
 * Ensure the default time slots exist in the database.
 */
export async function getOrSeedTimeSlots() {
  const existing = await db.timeSlot.findMany({
    where: { isActive: true },
    orderBy: { order: 'asc' },
  })

  if (existing.length > 0) {
    return existing
  }

  // Seed default slots
  for (const s of DEFAULT_SLOTS) {
    await db.timeSlot.upsert({
      where: { key: s.key },
      create: {
        key: s.key,
        name: s.name,
        startTime: s.startTime,
        endTime: s.endTime,
        order: s.order,
        isActive: true,
      },
      update: {},
    })
  }

  return await db.timeSlot.findMany({
    where: { isActive: true },
    orderBy: { order: 'asc' },
  })
}

/**
 * Check if a specific date and time slot is available right now.
 */
export async function checkSlotAvailability(params: {
  date: string
  timeSlotId: string
  excludeTransactionUuid?: string
}): Promise<{
  available: boolean
  reason?: string
  status: SlotStatus
  timeSlot?: any
}> {
  const canonicalDate = toCanonicalAdDate(params.date)
  const today = getTodayInNepal()

  if (canonicalDate < today) {
    return {
      available: false,
      reason: 'Cannot select a date in the past.',
      status: 'past',
    }
  }

  const timeSlot = await db.timeSlot.findUnique({
    where: { id: params.timeSlotId },
  })

  if (!timeSlot || !timeSlot.isActive) {
    return {
      available: false,
      reason: 'The selected time slot is inactive or not found.',
      status: 'blocked',
    }
  }

  // 1. Check if date is blocked by studio
  const blocked = await db.blockedDate.findFirst({
    where: {
      date: canonicalDate,
      OR: [{ timeSlotId: null }, { timeSlotId: params.timeSlotId }],
    },
  })

  if (blocked) {
    return {
      available: false,
      reason: blocked.reason || 'This date/slot has been blocked by the studio.',
      status: 'blocked',
      timeSlot,
    }
  }

  // 2. Check for confirmed or completed booking
  const confirmedBooking = await db.booking.findFirst({
    where: {
      date: canonicalDate,
      timeSlotId: params.timeSlotId,
      status: { in: ['confirmed', 'completed'] },
    },
  })

  if (confirmedBooking) {
    return {
      available: false,
      reason: 'This time slot is already booked.',
      status: 'booked',
      timeSlot,
    }
  }

  // 3. Check for active unexpired payment holds
  const now = new Date()
  const activeHold = await db.slotHold.findFirst({
    where: {
      date: canonicalDate,
      timeSlotId: params.timeSlotId,
      status: 'active',
      expiresAt: { gt: now },
      ...(params.excludeTransactionUuid
        ? { transactionUuid: { not: params.excludeTransactionUuid } }
        : {}),
    },
  })

  if (activeHold) {
    return {
      available: false,
      reason: 'Another customer is currently completing payment for this slot. Please choose another slot or try again in a few minutes.',
      status: 'held',
      timeSlot,
    }
  }

  return {
    available: true,
    status: 'available',
    timeSlot,
  }
}

/**
 * Creates an atomic hold on a date + time slot for 15 minutes during eSewa payment checkout.
 */
export async function createSlotHold(params: {
  date: string
  timeSlotId: string
  transactionUuid: string
  holdMinutes?: number
}) {
  const canonicalDate = toCanonicalAdDate(params.date)
  const holdMinutes = params.holdMinutes || 15
  const expiresAt = new Date(Date.now() + holdMinutes * 60 * 1000)

  return await db.$transaction(async (tx) => {
    // 1. Release any prior hold with the exact same transactionUuid if re-initiating
    await tx.slotHold.updateMany({
      where: { transactionUuid: params.transactionUuid },
      data: { status: 'released' },
    })

    // 2. Check availability inside transaction
    const now = new Date()

    // Check confirmed booking
    const existingBooking = await tx.booking.findFirst({
      where: {
        date: canonicalDate,
        timeSlotId: params.timeSlotId,
        status: { in: ['confirmed', 'completed'] },
      },
    })

    if (existingBooking) {
      throw new Error('This time slot is already booked. Please choose another.')
    }

    // Check blocked date
    const blocked = await tx.blockedDate.findFirst({
      where: {
        date: canonicalDate,
        OR: [{ timeSlotId: null }, { timeSlotId: params.timeSlotId }],
      },
    })

    if (blocked) {
      throw new Error('This time slot has been reserved or blocked by the studio.')
    }

    // Check active unexpired hold
    const existingHold = await tx.slotHold.findFirst({
      where: {
        date: canonicalDate,
        timeSlotId: params.timeSlotId,
        status: 'active',
        expiresAt: { gt: now },
      },
    })

    if (existingHold) {
      throw new Error(
        'This slot is currently being checked out by another customer. Please choose another slot.'
      )
    }

    // 3. Create active hold
    return await tx.slotHold.create({
      data: {
        date: canonicalDate,
        timeSlotId: params.timeSlotId,
        transactionUuid: params.transactionUuid,
        expiresAt,
        status: 'active',
      },
    })
  })
}

/**
 * Release a payment hold (e.g. on cancellation, payment failure).
 */
export async function releaseSlotHold(transactionUuid: string) {
  try {
    await db.slotHold.updateMany({
      where: { transactionUuid, status: 'active' },
      data: { status: 'released' },
    })
  } catch (err) {
    console.error('[releaseSlotHold] Error:', err)
  }
}

/**
 * Mark a slot hold as successfully converted upon verified payment.
 */
export async function convertSlotHold(transactionUuid: string) {
  try {
    await db.slotHold.updateMany({
      where: { transactionUuid },
      data: { status: 'converted' },
    })
  } catch (err) {
    console.error('[convertSlotHold] Error:', err)
  }
}

/**
 * Query availability across a date range (e.g., a month or 45 days forward).
 */
export async function getAvailabilityForRange(startDate: string, endDate: string): Promise<AvailabilityRangeResponse> {
  const slots = await getOrSeedTimeSlots()
  const today = getTodayInNepal()
  const now = new Date()

  const [blockedDates, confirmedBookings, activeHolds] = await Promise.all([
    db.blockedDate.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
      },
    }),
    db.booking.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        status: { in: ['confirmed', 'completed'] },
      },
      select: {
        date: true,
        timeSlotId: true,
      },
    }),
    db.slotHold.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        status: 'active',
        expiresAt: { gt: now },
      },
      select: {
        date: true,
        timeSlotId: true,
      },
    }),
  ])

  // Build lookups
  const blockedMap = new Set<string>() // "date" or "date:slotId"
  for (const b of blockedDates) {
    if (b.timeSlotId) {
      blockedMap.add(`${b.date}:${b.timeSlotId}`)
    } else {
      blockedMap.add(b.date) // Entire day blocked
    }
  }

  const bookedMap = new Set<string>() // "date:slotId"
  for (const bk of confirmedBookings) {
    if (bk.timeSlotId) {
      bookedMap.add(`${bk.date}:${bk.timeSlotId}`)
    }
  }

  const heldMap = new Set<string>() // "date:slotId"
  for (const h of activeHolds) {
    heldMap.add(`${h.date}:${h.timeSlotId}`)
  }

  const slotDtos: TimeSlotDto[] = slots.map((s) => ({
    id: s.id,
    key: s.key,
    name: s.name,
    startTime: s.startTime,
    endTime: s.endTime,
    timeRange: `${s.startTime} – ${s.endTime}`,
    order: s.order,
  }))

  const availability: Record<string, DayAvailabilityDto> = {}

  // Helper to iterate dates from startDate to endDate safely in UTC (no local TZ drift)
  const [startY, startM, startD] = toCanonicalAdDate(startDate).split('-').map(Number)
  const [endY, endM, endD] = toCanonicalAdDate(endDate).split('-').map(Number)
  const curr = new Date(Date.UTC(startY, startM - 1, startD))
  const end = new Date(Date.UTC(endY, endM - 1, endD))

  while (curr <= end) {
    const y = curr.getUTCFullYear()
    const m = String(curr.getUTCMonth() + 1).padStart(2, '0')
    const d = String(curr.getUTCDate()).padStart(2, '0')
    const dateStr = `${y}-${m}-${d}`

    const isPast = dateStr < today
    const dayBlocked = blockedMap.has(dateStr)

    const daySlots: Record<string, SlotAvailabilityItem> = {}
    let availableCount = 0

    for (const slot of slotDtos) {
      const key = `${dateStr}:${slot.id}`
      let status: SlotStatus = 'available'
      let label = 'Available'
      let available = true

      if (isPast) {
        status = 'past'
        label = 'Past'
        available = false
      } else if (dayBlocked || blockedMap.has(key)) {
        status = 'blocked'
        label = 'Unavailable'
        available = false
      } else if (bookedMap.has(key)) {
        status = 'booked'
        label = 'Booked'
        available = false
      } else if (heldMap.has(key)) {
        status = 'held'
        label = 'Holding'
        available = false
      }

      if (available) {
        availableCount++
      }

      daySlots[slot.key] = {
        slotId: slot.id,
        slotKey: slot.key,
        name: slot.name,
        startTime: slot.startTime,
        endTime: slot.endTime,
        timeRange: slot.timeRange,
        available,
        status,
        label,
      }
    }

    const totalSlots = slotDtos.length
    const isFullyBooked = !isPast && availableCount === 0
    const isPartiallyBooked = !isPast && availableCount > 0 && availableCount < totalSlots

    availability[dateStr] = {
      date: dateStr,
      isPast,
      isFullyBooked,
      isPartiallyBooked,
      slots: daySlots,
    }

    curr.setUTCDate(curr.getUTCDate() + 1)
  }

  return {
    slots: slotDtos,
    availability,
  }
}

export class SlotConflictError extends Error {
  statusCode = 409
  constructor(message = 'This slot was just booked. Please choose another.') {
    super(message)
    this.name = 'SlotConflictError'
  }
}

/**
 * Validate slot availability inside a SQLite transaction and create an inquiry booking.
 * Pending inquiries do not block other users, but inquiries cannot be placed on
 * past, blocked, confirmed/completed, or actively held slots.
 */
export async function createInquiryBookingWithCheck(params: {
  name: string
  email: string
  phone: string
  service: string
  date: string
  timeSlotId?: string | null
  message?: string | null
}) {
  const canonicalDate = toCanonicalAdDate(params.date)
  const today = getTodayInNepal()

  if (canonicalDate < today) {
    throw new SlotConflictError('Cannot select a date in the past.')
  }

  return await db.$transaction(async (tx) => {
    const now = new Date()

    if (params.timeSlotId) {
      const slot = await tx.timeSlot.findUnique({
        where: { id: params.timeSlotId },
      })
      if (!slot || !slot.isActive) {
        throw new SlotConflictError('The selected time slot is not available.')
      }

      const blocked = await tx.blockedDate.findFirst({
        where: {
          date: canonicalDate,
          OR: [{ timeSlotId: null }, { timeSlotId: params.timeSlotId }],
        },
      })
      if (blocked) {
        throw new SlotConflictError(
          blocked.reason || 'This date/slot is unavailable.'
        )
      }

      const existingBooking = await tx.booking.findFirst({
        where: {
          date: canonicalDate,
          timeSlotId: params.timeSlotId,
          status: { in: ['confirmed', 'completed'] },
        },
      })
      if (existingBooking) {
        throw new SlotConflictError(
          'This slot was just booked. Please choose another.'
        )
      }

      const activeHold = await tx.slotHold.findFirst({
        where: {
          date: canonicalDate,
          timeSlotId: params.timeSlotId,
          status: 'active',
          expiresAt: { gt: now },
        },
      })
      if (activeHold) {
        throw new SlotConflictError(
          'This slot is currently held by another customer. Please choose another.'
        )
      }
    } else {
      const dayBlocked = await tx.blockedDate.findFirst({
        where: {
          date: canonicalDate,
          timeSlotId: null,
        },
      })
      if (dayBlocked) {
        throw new SlotConflictError(
          dayBlocked.reason || 'This date is unavailable.'
        )
      }
    }

    return await tx.booking.create({
      data: {
        name: String(params.name).trim(),
        email: String(params.email).trim().toLowerCase(),
        phone: String(params.phone).trim(),
        service: String(params.service),
        date: canonicalDate,
        timeSlotId: params.timeSlotId || null,
        message: params.message ? String(params.message) : null,
        status: 'pending',
      },
      include: {
        timeSlot: true,
      },
    })
  })
}

