import { NextRequest, NextResponse } from "next/server";
import { db } from '@/database/client';

export const runtime = "nodejs";

/**
 * Public Payment Status Query API
 * Returns transaction & booking summary for the customer status page.
 */
export async function GET(req: NextRequest) {
  try {
    const uuid = req.nextUrl.searchParams.get("uuid");

    if (!uuid) {
      return NextResponse.json(
        { success: false, message: "Transaction UUID is required." },
        { status: 400 }
      );
    }

    const paymentOrder = await db.paymentOrder.findUnique({
      where: { transactionUuid: uuid },
      select: {
        id: true,
        gateway: true,
        customerName: true,
        customerPhone: true,
        packageName: true,
        amount: true,
        transactionUuid: true,
        pidx: true,
        status: true,
        rawResponse: true,
        createdAt: true,
      },
    });

    if (!paymentOrder) {
      return NextResponse.json(
        { success: false, message: "Transaction not found." },
        { status: 404 }
      );
    }

    let metadata: {
      customerEmail?: string;
      bookingDate?: string;
      timeSlotId?: string;
      serviceDetails?: string;
      message?: string;
    } = {};

    if (paymentOrder.rawResponse) {
      try {
        metadata = JSON.parse(paymentOrder.rawResponse);
      } catch {
        metadata = {};
      }
    }

    let timeSlotInfo: {
      id: string;
      key: string;
      name: string;
      startTime: string;
      endTime: string;
    } | null = null;
    if (metadata.timeSlotId) {
      timeSlotInfo = await db.timeSlot.findUnique({
        where: { id: metadata.timeSlotId },
        select: { id: true, key: true, name: true, startTime: true, endTime: true },
      });
    }

    return NextResponse.json({
      success: true,
      order: {
        id: paymentOrder.id,
        gateway: paymentOrder.gateway,
        customerName: paymentOrder.customerName,
        customerPhone: paymentOrder.customerPhone,
        customerEmail: metadata.customerEmail || null,
        bookingDate: metadata.bookingDate || null,
        timeSlot: timeSlotInfo,
        packageName: paymentOrder.packageName,
        serviceDetails: metadata.serviceDetails || paymentOrder.packageName,
        amount: paymentOrder.amount,
        transactionUuid: paymentOrder.transactionUuid,
        refId: paymentOrder.pidx,
        status: paymentOrder.status,
        createdAt: paymentOrder.createdAt,
      },
    });
  } catch (err) {
    console.error("[GET /api/payment/status] error:", err);
    return NextResponse.json(
      { success: false, message: "Internal server error." },
      { status: 500 }
    );
  }
}
