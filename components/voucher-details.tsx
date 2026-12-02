import { stayDayLabels, type VoucherDetails } from '../lib/voucher-details';
import { date } from './ui';

export function VoucherDetailsRows({ offer }: { offer: VoucherDetails & { expires: string } }) {
  const mailto = offer.bookingEmail ? encodeURIComponent(offer.bookingEmail).replace('%40', '@') : '';
  return <>
    <p><b>ช่วงใช้สิทธิ์</b> {offer.validFrom ? `${date(offer.validFrom)} – ${date(offer.expires)}` : `ถึง ${date(offer.expires)}`}</p>
    {offer.stayDays?.length ? <p><b>คืนที่เข้าพักได้</b> {offer.stayDays.map(day => stayDayLabels[day]).join(', ')}</p> : null}
    {offer.stayExclusions ? <p><b>ช่วงที่งดใช้</b> {offer.stayExclusions}</p> : null}
    {offer.bookingEmail ? <p><b>อีเมลสำหรับจอง</b> <a className="text-link" href={`mailto:${mailto}`}>{offer.bookingEmail}</a></p> : null}
  </>;
}
