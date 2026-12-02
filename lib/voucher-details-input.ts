import { z } from 'zod';
import { dateDay } from './pricing';
import { voucherStayDays, type VoucherDetails } from './voucher-details';

const fields = z.object({
  validFrom: z.string().trim().optional(),
  stayDays: z.array(z.enum(voucherStayDays)).max(7).optional(),
  stayExclusions: z.string().trim().max(1000).optional(),
  bookingEmail: z.string().trim().max(254).optional(),
});

function invalid(message: string): never {
  throw Object.assign(new Error(message), { status: 400 });
}

export function readVoucherDetails(input: Record<string, unknown>, expires: string): VoucherDetails {
  const result = fields.safeParse(input);
  if (!result.success) invalid('กรุณาตรวจสอบช่วงใช้สิทธิ์ วันที่เข้าพัก ข้อยกเว้น และอีเมลสำหรับจอง');
  const { validFrom, stayDays = [], stayExclusions, bookingEmail } = result.data;
  if (validFrom && (!Number.isFinite(dateDay(validFrom)) || validFrom > expires)) {
    invalid('วันเริ่มใช้สิทธิ์ต้องถูกต้องและไม่เกินวันหมดอายุ');
  }
  if (new Set(stayDays).size !== stayDays.length) invalid('กรุณาเลือกวันที่เข้าพักโดยไม่ซ้ำกัน');
  if (bookingEmail && !z.email().safeParse(bookingEmail).success) invalid('อีเมลสำหรับจองไม่ถูกต้อง');
  return {
    ...(validFrom ? { validFrom } : {}),
    ...(stayDays.length ? { stayDays: voucherStayDays.filter(day => stayDays.includes(day)) } : {}),
    ...(stayExclusions ? { stayExclusions } : {}),
    ...(bookingEmail ? { bookingEmail } : {}),
  };
}
