import { NextRequest, NextResponse } from 'next/server'
import {
  getAvailabilityForRange,
  getTodayInNepal,
} from '@/services/availabilityService'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams
    const month = searchParams.get('month')
    let start = searchParams.get('start')
    let end = searchParams.get('end')

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      start = `${month}-01`
      const [y, m] = month.split('-').map(Number)
      const lastDay = new Date(y, m, 0).getDate()
      end = `${month}-${String(lastDay).padStart(2, '0')}`
    }

    if (!start || !end) {
      const today = getTodayInNepal()
      start = today
      const endDateObj = new Date()
      endDateObj.setDate(endDateObj.getDate() + 60)
      const y = endDateObj.getFullYear()
      const m = String(endDateObj.getMonth() + 1).padStart(2, '0')
      const d = String(endDateObj.getDate()).padStart(2, '0')
      end = `${y}-${m}-${d}`
    }

    const data = await getAvailabilityForRange(start, end)
    return NextResponse.json({
      success: true,
      ...data,
    })
  } catch (error: any) {
    console.error('[GET /api/availability] Error:', error)
    return NextResponse.json(
      { success: false, message: 'Failed to retrieve availability.' },
      { status: 500 }
    )
  }
}

