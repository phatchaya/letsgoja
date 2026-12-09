// Only terms that affect the buyer's purchase belong in this key.
export function batchPackageKey(o: Record<string, any>) {
  return JSON.stringify([o.hotelId,o.room,o.price,o.type,o.nights,o.guests,o.breakfast,o.weekend,
    o.validFrom,o.expires,o.stayDays,o.stayExclusions,o.blackouts,o.mandatoryFees,
    o.shippingFee,o.shippingFeeType,o.children,o.bookingNotice,o.transfer,o.inclusions,
    o.bookBy,o.cancellationTerms,o.weekendSurcharge,o.extraBedCharge,o.childSurcharge,o.terms]);
}

// Pairs digital and paper sibling lots of the exact same room, price, terms, and expiry.
export function variantGroupKey(o: Record<string, any>) {
  return JSON.stringify([o.hotelId,o.room,o.price,o.nights,o.guests,o.breakfast,o.weekend,
    o.validFrom,o.expires,o.stayDays,o.stayExclusions,o.blackouts,o.mandatoryFees,
    o.children,o.bookingNotice,o.transfer,o.inclusions,
    o.bookBy,o.cancellationTerms,o.weekendSurcharge,o.extraBedCharge,o.childSurcharge,o.terms]);
}
