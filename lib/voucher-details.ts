export const voucherStayDays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type VoucherStayDay = typeof voucherStayDays[number];

export const stayDayLabels: Record<VoucherStayDay, string> = {
  sun: 'อาทิตย์', mon: 'จันทร์', tue: 'อังคาร', wed: 'พุธ',
  thu: 'พฤหัสบดี', fri: 'ศุกร์', sat: 'เสาร์',
};

export type VoucherDetails = {
  validFrom?: string;
  stayDays?: VoucherStayDay[];
  stayExclusions?: string;
  bookingEmail?: string;
};
