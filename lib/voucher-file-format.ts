export const voucherImageLimitMB = 20;
export const voucherPdfLimitMB = 10;

const limits = new Map([
  ['application/pdf', voucherPdfLimitMB],
  ['image/jpeg', voucherImageLimitMB],
  ['image/png', voucherImageLimitMB],
  ['image/webp', voucherImageLimitMB],
]);

export const voucherFileTypes = Array.from(limits.keys());

export function voucherFileLimitMB(type: string) {
  return limits.get(type);
}
