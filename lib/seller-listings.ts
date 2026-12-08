import { AppError } from './security';

const textFields = [
  'hotelId', 'room', 'expires', 'validFrom', 'stayExclusions', 'bookingEmail',
  'terms', 'review', 'reviewOwner', 'source', 'blackouts', 'children',
  'bookingNotice', 'transfer', 'inclusions', 'bookBy', 'cancellationTerms',
  'requestedHotel', 'requestedRoom', 'deliveryMode', 'shippingFeeType',
] as const;
const numberFields = [
  'price', 'quantity', 'nights', 'guests', 'shippingFee', 'rooms', 'childCount',
  'weekendSurcharge', 'extraBedCharge', 'childSurcharge', 'cost', 'dispatchDays',
] as const;

export function readDraft(input: Record<string, unknown>) {
  const draft: Record<string, unknown> = {};
  for (const key of textFields) {
    if (typeof input[key] === 'string') draft[key] = input[key].slice(0, key === 'room' ? 200 : 4000);
  }
  for (const key of numberFields) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) draft[key] = input[key];
  }
  for (const key of ['breakfast', 'weekend', 'resaleConfirmed', 'publishOnApproval'] as const) {
    if (typeof input[key] === 'boolean') draft[key] = input[key];
  }
  draft.type = input.type === 'paper' ? 'paper' : 'digital';
  if (Array.isArray(input.stayDays)) draft.stayDays = input.stayDays.filter(day => ['sun','mon','tue','wed','thu','fri','sat'].includes(day)).slice(0,7);
  if (typeof input.mandatoryFees === 'string' && /^\d{0,7}(\.\d{0,2})?$/.test(input.mandatoryFees)) draft.mandatoryFees = input.mandatoryFees;
  return draft;
}

export function sellerListingStatus(action: string, status: string) {
  if (action === 'offer.pause' && status === 'approved') return 'paused';
  if (action === 'offer.resume' && ['paused','ready'].includes(status)) return 'approved';
  if (action === 'offer.archive' && ['draft','paused','ready','changes','rejected','approved'].includes(status)) return 'archived';
  if (action === 'offer.unarchive' && status === 'archived') return 'paused';
  throw new AppError('สถานะประกาศไม่รองรับการดำเนินการนี้', 409);
}
