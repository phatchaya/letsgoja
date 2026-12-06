import { stayDayLabels, type VoucherDetails } from '../lib/voucher-details';
import { date, money, type Offer } from './ui';

export function VoucherDetailsRows({ offer }: { offer: VoucherDetails & Pick<Offer,'expires'|'rooms'|'childCount'|'inclusions'|'bookBy'|'cancellationTerms'> & Partial<Pick<Offer,'weekendSurcharge'|'extraBedCharge'|'childSurcharge'>> }) {
  const mailto = offer.bookingEmail ? encodeURIComponent(offer.bookingEmail).replace('%40', '@') : '';
  return <>
    {offer.rooms ? <p><b>จำนวนห้องต่อใบ</b> {offer.rooms}{offer.childCount ? ` · เด็ก ${offer.childCount} คน` : ''}</p> : null}
    {offer.inclusions && <p><b>สิ่งที่รวม</b> {offer.inclusions}</p>}
    {offer.bookBy && <p><b>จองได้ถึง</b> {date(offer.bookBy)}</p>}
    {offer.cancellationTerms && <p><b>การยกเลิก</b> {offer.cancellationTerms}</p>}
    {Boolean(offer.weekendSurcharge) && <p><b>ค่าเสริมคืนวันหยุด</b> {money(offer.weekendSurcharge??0)}</p>}
    {Boolean(offer.extraBedCharge) && <p><b>ค่าเตียงเสริม</b> {money(offer.extraBedCharge??0)}</p>}
    {Boolean(offer.childSurcharge) && <p><b>ค่าใช้จ่ายสำหรับเด็ก</b> {money(offer.childSurcharge??0)}</p>}
    <p><b>ช่วงใช้สิทธิ์</b> {offer.validFrom ? `${date(offer.validFrom)} – ${date(offer.expires)}` : `ถึง ${date(offer.expires)}`}</p>
    {offer.stayDays?.length ? <p><b>คืนที่เข้าพักได้</b> {offer.stayDays.map(day => stayDayLabels[day]).join(', ')}</p> : null}
    {offer.stayExclusions ? <p><b>ช่วงที่งดใช้</b> {offer.stayExclusions}</p> : null}
    {offer.bookingEmail ? <p><b>อีเมลสำหรับจอง</b> <a className="text-link" href={`mailto:${mailto}`}>{offer.bookingEmail}</a></p> : null}
  </>;
}
