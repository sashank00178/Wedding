'use client'

import * as React from 'react'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/utils/common'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  bsToAd,
  bsToAdDateString,
  formatBsDate,
  getBsDetails,
  getDaysInBsMonth,
  getCurrentBsYear,
  NEPALI_MONTHS_EN,
  NEPALI_MONTHS_NP,
  NEPALI_DAYS_EN,
  NEPALI_DAYS_NP,
  toDevanagariNumerals,
} from '@/utils/nepaliDate'
import type { TimeSlotDto, DayAvailabilityDto, SlotAvailabilityItem } from '@/services/availabilityService'

export interface BookingCalendarProps {
  dateValue?: string // YYYY-MM-DD (canonical AD)
  timeSlotIdValue?: string // ID of TimeSlot
  onChange?: (adDate: string, timeSlotId: string, timeSlotKey: string, bsFormatted: string) => void
  disabled?: boolean
  required?: boolean
  id?: string
  name?: string
  className?: string
  refreshTrigger?: number // Increment to re-fetch availability from server
}

export function BookingCalendar({
  dateValue,
  timeSlotIdValue,
  onChange,
  disabled = false,
  required = false,
  id,
  name,
  className,
  refreshTrigger = 0,
}: BookingCalendarProps) {
  const [isOpen, setIsOpen] = React.useState(false)

  // Current BS context for Today
  const todayBs = React.useMemo(() => {
    return (
      getBsDetails(new Date()) || {
        year: getCurrentBsYear(),
        month: 0,
        date: 1,
        day: 0,
        monthNameEn: 'Baisakh',
        monthNameNp: 'बैशाख',
        dayNameEn: 'Sunday',
        dayNameNp: 'आइतबार',
      }
    )
  }, [])

  // Today in AD YYYY-MM-DD (Asia/Kathmandu)
  const todayAdStr = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kathmandu',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())
    } catch {
      const d = new Date()
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
  }, [])

  // Selected BS details
  const selectedBs = React.useMemo(() => {
    if (!dateValue) return null
    return getBsDetails(dateValue)
  }, [dateValue])

  // Active view (Year & Month being browsed)
  const [viewYear, setViewYear] = React.useState<number>(() => {
    return selectedBs ? selectedBs.year : todayBs.year
  })

  const [viewMonth, setViewMonth] = React.useState<number>(() => {
    return selectedBs ? selectedBs.month : todayBs.month
  })

  // Synchronize calendar view if dateValue changes externally
  React.useEffect(() => {
    if (selectedBs) {
      setViewYear(selectedBs.year)
      setViewMonth(selectedBs.month)
    }
  }, [selectedBs])

  // Local draft selection while popover is open
  const [draftDate, setDraftDate] = React.useState<string>(dateValue || '')
  const [draftSlotId, setDraftSlotId] = React.useState<string>(timeSlotIdValue || '')
  const [draftSlotKey, setDraftSlotKey] = React.useState<string>('')

  // Sync draft selection with incoming props
  React.useEffect(() => {
    setDraftDate(dateValue || '')
    setDraftSlotId(timeSlotIdValue || '')
  }, [dateValue, timeSlotIdValue])

  // Availability cache from server
  const [isLoadingAvailability, setIsLoadingAvailability] = React.useState(false)
  const [availabilityError, setAvailabilityError] = React.useState<string | null>(null)
  const [slotsList, setSlotsList] = React.useState<TimeSlotDto[]>([])
  const [availabilityMap, setAvailabilityMap] = React.useState<Record<string, DayAvailabilityDto>>({})

  // Fetch availability for current month range
  const fetchAvailability = React.useCallback(async () => {
    try {
      setIsLoadingAvailability(true)
      setAvailabilityError(null)
      // Determine AD start and end of this BS month
      const totalDays = getDaysInBsMonth(viewYear, viewMonth)
      const startAd = bsToAdDateString(viewYear, viewMonth, 1)
      const endAd = bsToAdDateString(viewYear, viewMonth, totalDays)

      const res = await fetch(`/api/availability?start=${startAd}&end=${endAd}`)
      if (!res.ok) {
        throw new Error('Could not load live schedule')
      }
      const data = await res.json()
      if (data.success) {
        setSlotsList(data.slots || [])
        setAvailabilityMap(data.availability || {})
      } else {
        throw new Error(data.message || 'Could not load live schedule')
      }
    } catch (err) {
      console.error('[BookingCalendar] Failed to fetch availability:', err)
      setAvailabilityError('Unable to load live availability.')
    } finally {
      setIsLoadingAvailability(false)
    }
  }, [viewYear, viewMonth])

  // Fetch on month view change, opening popover, or refreshTrigger update
  React.useEffect(() => {
    if (isOpen) {
      fetchAvailability()
    }
  }, [isOpen, viewYear, viewMonth, refreshTrigger, fetchAvailability])

  // BS Year options
  const yearOptions = React.useMemo(() => {
    const current = todayBs.year
    const years: number[] = []
    for (let y = Math.max(2075, current - 3); y <= current + 6; y++) {
      years.push(y)
    }
    return years
  }, [todayBs.year])

  // Days in current BS month
  const totalDaysInMonth = React.useMemo(() => {
    return getDaysInBsMonth(viewYear, viewMonth)
  }, [viewYear, viewMonth])

  // First day of week (0 = Sun, 6 = Sat)
  const firstDayOfWeek = React.useMemo(() => {
    try {
      const adFirst = bsToAd(viewYear, viewMonth, 1)
      return adFirst.getDay()
    } catch {
      return 0
    }
  }, [viewYear, viewMonth])

  // Check if a BS day is disabled
  const checkDayStatus = React.useCallback(
    (day: number) => {
      try {
        const adDateStr = bsToAdDateString(viewYear, viewMonth, day)
        const isPast = adDateStr < todayAdStr
        const dayAvail = availabilityMap[adDateStr]
        const isFullyBooked = !!dayAvail?.isFullyBooked
        const isPartiallyBooked = !!dayAvail?.isPartiallyBooked

        return {
          adDateStr,
          isPast,
          isFullyBooked,
          isPartiallyBooked,
          disabled: isPast || isFullyBooked,
        }
      } catch {
        return {
          adDateStr: '',
          isPast: false,
          isFullyBooked: false,
          isPartiallyBooked: false,
          disabled: false,
        }
      }
    },
    [viewYear, viewMonth, todayAdStr, availabilityMap]
  )

  // Navigation handlers
  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((prev) => prev - 1)
      setViewMonth(11)
    } else {
      setViewMonth((prev) => prev - 1)
    }
  }

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((prev) => prev + 1)
      setViewMonth(0)
    } else {
      setViewMonth((prev) => prev + 1)
    }
  }

  const handleJumpToday = () => {
    setViewYear(todayBs.year)
    setViewMonth(todayBs.month)
  }

  // Day click handler
  const handleDayClick = (day: number) => {
    const status = checkDayStatus(day)
    if (status.disabled) return

    setDraftDate(status.adDateStr)
    // If current draft slot is not available on this day, reset draft slot
    const dayAvail = availabilityMap[status.adDateStr]
    if (dayAvail && draftSlotId) {
      const currentSlotAvail = Object.values(dayAvail.slots).find((s) => s.slotId === draftSlotId)
      if (!currentSlotAvail || !currentSlotAvail.available) {
        setDraftSlotId('')
        setDraftSlotKey('')
      }
    }
  }

  // Slot click handler
  const handleSlotClick = (slotItem: SlotAvailabilityItem) => {
    if (!slotItem.available) return
    setDraftSlotId(slotItem.slotId)
    setDraftSlotKey(slotItem.slotKey)
  }

  // Confirm selection
  const handleConfirm = () => {
    if (!draftDate || !draftSlotId) return
    const bsFormatted = formatBsDate(draftDate)
    onChange?.(draftDate, draftSlotId, draftSlotKey, bsFormatted)
    setIsOpen(false)
  }

  // Clear date & slot
  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDraftDate('')
    setDraftSlotId('')
    setDraftSlotKey('')
    onChange?.('', '', '', '')
  }

  // Computed display text for trigger button
  const displayFormatted = React.useMemo(() => {
    if (!dateValue) return ''
    const bsDate = formatBsDate(dateValue)
    const slot = slotsList.find((s) => s.id === timeSlotIdValue)
    if (slot) {
      return `${bsDate} · ${slot.name} (${slot.startTime} - ${slot.endTime})`
    }
    return bsDate
  }, [dateValue, timeSlotIdValue, slotsList])

  // Get active day's slots
  const activeDaySlots = React.useMemo(() => {
    if (!draftDate) return []
    const dayAvail = availabilityMap[draftDate]
    if (dayAvail && dayAvail.slots) {
      return Object.values(dayAvail.slots).sort((a, b) => {
        const orderA = a.slotKey === 'morning' ? 1 : a.slotKey === 'afternoon' ? 2 : 3
        const orderB = b.slotKey === 'morning' ? 1 : b.slotKey === 'afternoon' ? 2 : 3
        return orderA - orderB
      })
    }
    // Fallback if slotsList is loaded but date wasn't in map yet
    return slotsList.map((s) => ({
      slotId: s.id,
      slotKey: s.key,
      name: s.name,
      startTime: s.startTime,
      endTime: s.endTime,
      timeRange: `${s.startTime} - ${s.endTime}`,
      available: true,
      status: 'available' as const,
      label: 'Available',
    }))
  }, [draftDate, availabilityMap, slotsList])

  return (
    <div className={cn('relative w-full', className)}>
      {name && <input type="hidden" name={name} value={dateValue || ''} required={required} />}

      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id={id}
            disabled={disabled}
            className={cn(
              'flex w-full items-center justify-between rounded-lg border border-border/80 bg-background/90 px-3.5 py-2.5 text-left text-sm transition-all focus:outline-none focus:ring-2 focus:ring-gold/40 focus:border-gold hover:border-gold/40 shadow-sm cursor-pointer',
              !dateValue && 'text-muted-foreground',
              disabled && 'opacity-50 cursor-not-allowed',
              isOpen && 'border-gold ring-2 ring-gold/20'
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CalendarIcon className="h-4 w-4 text-gold shrink-0" />
              {dateValue ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 truncate">
                  <span className="font-semibold text-foreground tracking-wide text-xs sm:text-sm">
                    {displayFormatted}
                  </span>
                </div>
              ) : (
                <span className="text-muted-foreground/80 truncate text-xs sm:text-sm">
                  Select Date &amp; Time Slot (BS Calendar)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0 ml-2">
              {dateValue && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={handleClear}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  title="Clear selection"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold border border-gold/30">
                BS
              </span>
            </div>
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={8}
          className="w-[95vw] sm:w-[420px] max-w-[440px] p-4 bg-card/98 backdrop-blur-md border border-border rounded-2xl shadow-2xl z-50 animate-in fade-in-50 zoom-in-95 max-h-[85vh] overflow-y-auto"
        >
          {/* Calendar Header with Year & Month Selectors */}
          <div className="space-y-3 pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-gold" />
                <span className="text-xs font-bold uppercase tracking-wider text-gold flex items-center gap-1">
                  <span>नेपाली पात्रो</span>
                  <span className="text-[10px] text-muted-foreground font-normal">· Real-Time Availability</span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleJumpToday}
                className="text-[11px] font-medium text-gold hover:text-gold/80 flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold/10 border border-gold/20 hover:bg-gold/20 transition-all cursor-pointer"
                title="Jump to today's date"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Today (आज)</span>
              </button>
            </div>

            {/* Navigation & Selectors */}
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="p-1.5 rounded-lg border border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1.5 flex-1 justify-center">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="bg-background/90 text-foreground font-semibold text-xs border border-border/80 rounded-lg px-2 py-1.5 focus:border-gold focus:outline-none cursor-pointer"
                >
                  {NEPALI_MONTHS_EN.map((monthEn, idx) => (
                    <option key={idx} value={idx}>
                      {monthEn} ({NEPALI_MONTHS_NP[idx]})
                    </option>
                  ))}
                </select>

                <select
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="bg-background/90 text-foreground font-semibold text-xs border border-border/80 rounded-lg px-2 py-1.5 focus:border-gold focus:outline-none cursor-pointer"
                >
                  {yearOptions.map((year) => (
                    <option key={year} value={year}>
                      {year} BS ({toDevanagariNumerals(year)})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="p-1.5 rounded-lg border border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Loading / Error State */}
          {isLoadingAvailability && (
            <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground py-1">
              <Loader2 className="h-3 w-3 animate-spin text-gold" />
              <span>Refreshing live slot availability...</span>
            </div>
          )}
          {availabilityError && !isLoadingAvailability && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 border border-destructive/20 px-2.5 py-1.5 text-[11px] text-destructive">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {availabilityError}
              </span>
              <button
                type="button"
                onClick={fetchAvailability}
                className="underline font-semibold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-1 mt-3 text-center">
            {NEPALI_DAYS_EN.map((day, idx) => {
              const isSaturday = idx === 6
              return (
                <div
                  key={day.short}
                  className={cn(
                    'text-[10px] uppercase font-bold py-1 flex flex-col items-center',
                    isSaturday ? 'text-destructive font-black' : 'text-muted-foreground'
                  )}
                  title={`${day.long} (${NEPALI_DAYS_NP[idx]?.long || ''})`}
                >
                  <span>{day.short}</span>
                  <span className={cn('text-[9px] leading-none', isSaturday ? 'text-destructive/70' : 'text-muted-foreground/60')}>
                    {NEPALI_DAYS_NP[idx]?.short}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Month Grid */}
          <div className="grid grid-cols-7 gap-1 mt-1 text-center">
            {/* Blank offset tiles */}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`blank-${i}`} className="h-9 w-full rounded-lg opacity-0 pointer-events-none" />
            ))}

            {/* Days in Month */}
            {Array.from({ length: totalDaysInMonth }).map((_, i) => {
              const day = i + 1
              const { adDateStr, isPast, isFullyBooked, isPartiallyBooked, disabled: isDayDisabled } = checkDayStatus(day)
              const isSelected = draftDate === adDateStr
              const isToday = viewYear === todayBs.year && viewMonth === todayBs.month && day === todayBs.date
              const dayOfWeek = (firstDayOfWeek + i) % 7
              const isSaturday = dayOfWeek === 6

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isDayDisabled}
                  onClick={() => handleDayClick(day)}
                  className={cn(
                    'h-10 w-full rounded-lg text-xs font-medium flex flex-col items-center justify-center relative transition-all cursor-pointer',
                    // Selected state
                    isSelected && 'bg-gold text-black font-bold shadow-md hover:bg-gold/90',
                    // Today not selected
                    !isSelected && isToday && 'border-2 border-gold/70 font-bold text-foreground',
                    // Available normal day
                    !isSelected && !isDayDisabled && 'hover:bg-accent text-foreground',
                    // Saturday
                    !isSelected && !isDayDisabled && isSaturday && 'text-destructive font-semibold',
                    // Disabled / Past / Fully Booked
                    isDayDisabled && 'opacity-40 text-muted-foreground cursor-not-allowed hover:bg-transparent line-through'
                  )}
                  title={
                    isPast
                      ? 'Past date'
                      : isFullyBooked
                      ? 'Fully booked'
                      : isPartiallyBooked
                      ? 'Slots available'
                      : 'Available'
                  }
                >
                  <span className="leading-tight">{day}</span>
                  <span className="text-[9px] opacity-75 leading-none">
                    {toDevanagariNumerals(day)}
                  </span>

                  {/* Indicator dot */}
                  {!isSelected && isFullyBooked && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-destructive" />
                  )}
                  {!isSelected && !isFullyBooked && isPartiallyBooked && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-amber-500" />
                  )}
                  {!isSelected && !isFullyBooked && !isPartiallyBooked && !isPast && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-emerald-500/70" />
                  )}
                </button>
              )
            })}
          </div>

          {/* Legend */}
          <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-3 pt-2 border-t border-border/50">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Available
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Partial
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-destructive" /> Fully Booked
            </span>
          </div>

          {/* Time Slot Selection Step */}
          {draftDate && (
            <div className="mt-4 pt-3 border-t border-border/70 space-y-2.5 animate-in fade-in-50 duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-gold" />
                  <span>Choose Time Slot</span>
                </span>
                <span className="text-[11px] font-medium text-gold">
                  {formatBsDate(draftDate)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {activeDaySlots.map((slot) => {
                  const isSlotSelected = draftSlotId === slot.slotId
                  const isAvailable = slot.available

                  return (
                    <button
                      key={slot.slotId}
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => handleSlotClick(slot)}
                      className={cn(
                        'w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between text-xs',
                        // Selected slot
                        isSlotSelected &&
                          'bg-gold/15 border-gold text-foreground font-semibold shadow-sm ring-1 ring-gold/40',
                        // Available but not selected
                        !isSlotSelected &&
                          isAvailable &&
                          'border-border/80 bg-background/60 hover:bg-accent/60 hover:border-gold/40 cursor-pointer',
                        // Unavailable
                        !isAvailable &&
                          'border-border/40 bg-muted/30 text-muted-foreground cursor-not-allowed opacity-60'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        {isSlotSelected ? (
                          <CheckCircle2 className="h-4 w-4 text-gold shrink-0" />
                        ) : (
                          <div className="h-4 w-4 rounded-full border border-border shrink-0" />
                        )}
                        <div>
                          <div className="font-semibold text-foreground text-xs">{slot.name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {slot.startTime} – {slot.endTime}
                          </div>
                        </div>
                      </div>

                      <div>
                        {slot.status === 'booked' && (
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-destructive/15 text-destructive border border-destructive/20">
                            Booked
                          </span>
                        )}
                        {slot.status === 'held' && (
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/20">
                            Hold (In Checkout)
                          </span>
                        )}
                        {slot.status === 'blocked' && (
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                            Unavailable
                          </span>
                        )}
                        {slot.status === 'available' && !isSlotSelected && (
                          <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/20">
                            Available
                          </span>
                        )}
                        {slot.status === 'available' && isSlotSelected && (
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-gold text-black shadow-sm">
                            Selected
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Confirm selection button */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!draftDate || !draftSlotId}
                  onClick={handleConfirm}
                  className={cn(
                    'px-4 py-1.5 text-xs font-bold rounded-lg uppercase tracking-wider transition-all',
                    draftDate && draftSlotId
                      ? 'bg-gold text-black hover:bg-gold/90 shadow cursor-pointer'
                      : 'bg-muted text-muted-foreground cursor-not-allowed opacity-50'
                  )}
                >
                  Confirm Selection
                </button>
              </div>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}

export default BookingCalendar
