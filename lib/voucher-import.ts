import { dateDay } from './pricing';
import { voucherStayDays, type VoucherStayDay } from './voucher-details';
export type { VoucherStayDay } from './voucher-details';

export type VoucherSuggestions = Partial<{
  hotelId: string;
  room: string;
  nights: number;
  guests: number;
  breakfast: boolean;
  weekend: boolean;
  validFrom: string;
  expires: string;
  stayDays: VoucherStayDay[];
  stayExclusions: string;
  bookingEmail: string;
  bookingNotice: string;
  terms: string;
  transfer: string;
}>;

type CatalogHotel = { id: string; name: string; thai?: string; nameTh?: string };

const words = [
  ['one', 'หนึ่ง'], ['two', 'สอง'], ['three', 'สาม'], ['four', 'สี่'],
  ['five', 'ห้า'], ['six', 'หก'], ['seven', 'เจ็ด'], ['eight', 'แปด'],
  ['nine', 'เก้า'], ['ten', 'สิบ'], ['eleven', 'สิบเอ็ด'], ['twelve', 'สิบสอง'],
];
const count = '(\\d{1,2}|' + words.flat().join('|') + ')';

function quantity(match: string | undefined, limit: number) {
  if (!match) return;
  const value = /^\d+$/.test(match) ? Number(match) : words.findIndex(pair => pair.includes(match.toLowerCase())) + 1;
  return value > 0 && value <= limit ? value : undefined;
}

const calendarMonths = [
  ['january', 'jan', 'มกราคม', 'มค'], ['february', 'feb', 'กุมภาพันธ์', 'กพ'],
  ['march', 'mar', 'มีนาคม', 'มีค'], ['april', 'apr', 'เมษายน', 'เมย'],
  ['may', 'พฤษภาคม', 'พค'], ['june', 'jun', 'มิถุนายน', 'มิย'],
  ['july', 'jul', 'กรกฎาคม', 'กค'], ['august', 'aug', 'สิงหาคม', 'สค'],
  ['september', 'sep', 'sept', 'กันยายน', 'กย'], ['october', 'oct', 'ตุลาคม', 'ตค'],
  ['november', 'nov', 'พฤศจิกายน', 'พย'], ['december', 'dec', 'ธันวาคม', 'ธค'],
];
const dateText = '(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+[\\p{L}\\p{M}.]+\\s+(?:พ\\.?ศ\\.?\\s*)?\\d{4})(?!\\d)';

function parseDate(source: string): string | undefined {
  if (/^\d{4}-\d\d-\d\d$/.test(source)) return Number.isFinite(dateDay(source)) ? source : undefined;
  const match = /^(\d{1,2})\s+([\p{L}\p{M}.]+)\s+(?:พ\.?ศ\.?\s*)?(\d{4})$/iu.exec(source);
  if (!match) return;
  const month = calendarMonths.findIndex(list => list.includes(match[2].toLowerCase().replace(/\./g, ''))) + 1;
  const year = Number(match[3]);
  const gregorianYear = year >= 2500 && year <= 2699 ? year - 543 : year;
  if (month < 1 || gregorianYear < 1900 || gregorianYear > 2199) return;
  const iso = [gregorianYear, String(month).padStart(2, '0'), match[1].padStart(2, '0')].join('-');
  return Number.isFinite(dateDay(iso)) ? iso : undefined;
}

function dateSuggestions(text: string) {
  const from = '(?:\\bvalid(?:ity)?\\s+from|ใช้ได้ตั้งแต่|ใช้สิทธิ์ได้ตั้งแต่|มีผลตั้งแต่)';
  const to = '(?:to\\b|until\\b|through\\b|ถึง|จนถึง|[-–—])';
  const ranges = [...text.matchAll(new RegExp(from + '\\s*(' + dateText + ')\\s*' + to + '\\s*(' + dateText + ')', 'giu'))];
  if (ranges.length) {
    const uniqueRanges = new Map<string, { validFrom: string; expires: string }>();
    for (const range of ranges) {
      const validFrom = parseDate(range[1]), expires = parseDate(range[2]);
      if (!validFrom || !expires || expires < validFrom) return {};
      uniqueRanges.set(validFrom + expires, { validFrom, expires });
    }
    return uniqueRanges.size === 1 ? uniqueRanges.values().next().value ?? {} : {};
  }
  const expiration = '(?:\\bvalid (?:until|through)|\\bexpires(?: on)?|\\bexpiry date|วันหมดอายุ|ใช้ได้ถึง|ใช้ได้จนถึง)';
  const endDates = new Set([...text.matchAll(new RegExp(expiration + '\\s*[:：]?\\s*(' + dateText + ')', 'giu'))].map(m => parseDate(m[1])));
  const expires = endDates.size === 1 ? endDates.values().next().value : undefined;
  return expires ? { expires } : {};
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hotelNames(hotel: CatalogHotel) {
  return [hotel.name, hotel.thai, hotel.nameTh]
    .filter((name): name is string => Boolean(name?.trim()))
    .map(name => name.normalize('NFKC').trim())
    .map(name => hotel.id.startsWith('webdemo-') ? name.replace(/^\[(DEMO|สาธิต)\]\s*/u, '') : name)
    .filter(Boolean)
    .map(name => escapeRegExp(name).replace(/\s+/g, '\\s*').replace(/Bangsaen/gi, 'Bang\\s*Saen'));
}

function roomSuggestion(main: string, hotel?: CatalogHotel): string | undefined {
  const label = /(?:^|\n)\s*(?:room type|ประเภทห้อง|รูมไทป์)\s*[:：]\s*([^\n]+)/iu.exec(main)?.[1];
  const names = hotel ? hotelNames(hotel).join('|') : '';
  const entitlement = names ? new RegExp(
    '(?:you are entitled to|สิทธิ์ที่ได้รับ|สิทธิ์เข้าพัก)\\s*[:：–-]?\\s*([^\\n]{1,100})\\s+(?:at|ที่|ณ)\\s*(?:' + names + ')(?![\\p{L}\\p{M}\\p{N}])', 'iu',
  ).exec(main.replace(/\s+/g, ' '))?.[1] : undefined;
  const room = (label || entitlement)?.trim().replace(/^(?:a|an)\s+/i, '');
  if (room && /^(?=.{2,100}$)[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} &’'()/.-]*$/u.test(room)
    && !/\b(?:voucher|recipient|booking|signature|serial|email|code)\b/i.test(room)) return room;
}

const weekdays = [
  ['sunday', 'วันอาทิตย์'], ['monday', 'วันจันทร์'], ['tuesday', 'วันอังคาร'],
  ['wednesday', 'วันพุธ'], ['thursday', 'วันพฤหัสบดี', 'วันพฤหัส'],
  ['friday', 'วันศุกร์'], ['saturday', 'วันเสาร์'],
];
const day = '(?:' + weekdays.flat().join('|') + ')';

function daySuggestions(text: string): VoucherSuggestions {
  const eligible = '(?:\\bvalid for stays|\\bvalid for accommodation|\\bvalid|\\bstay days|เข้าพักได้(?:เฉพาะ)?|ใช้ได้(?:เฉพาะ)?|วันเข้าพักที่ใช้ได้)';
  const range = new RegExp(eligible + '\\s*(?:from\\b|on\\b|ตั้งแต่)?\\s*(' + day + ')\\s*(?:to\\b|through\\b|until\\b|ถึง|[-–—])\\s*(' + day + ')', 'giu');
  const ranges = [...text.matchAll(range)];
  if (!ranges.length) return {};
  const keys = new Set(ranges.map(match => match[1].toLowerCase() + '|' + match[2].toLowerCase()));
  if (keys.size !== 1) return {};
  const dayOfWeek = (label: string) => weekdays.findIndex(names => names.includes(label.toLowerCase()));
  const start = dayOfWeek(ranges[0][1]), end = dayOfWeek(ranges[0][2]);
  const days = Array.from({ length: (end - start + 7) % 7 + 1 }, (_, index) => voucherStayDays[(start + index) % 7]);
  return { stayDays: days, weekend: days.includes('sat') };
}

const exclusions: [RegExp, string][] = [
  [/(?<!long )\bweekends?\b|วันหยุดสุดสัปดาห์|วันเสาร์และอาทิตย์/iu, 'วันหยุดสุดสัปดาห์'],
  [/public holidays?|วันหยุดนักขัตฤกษ์/iu, 'วันหยุดนักขัตฤกษ์'],
  [/long weekends?|วันหยุดยาว/iu, 'วันหยุดยาว'],
  [/\b(?:bang\s*saen|local|special) events?\b|งานกิจกรรม|วันจัดงาน/iu, 'วันจัดงานกิจกรรม'],
  [/festive seasons?|เทศกาล/iu, 'ช่วงเทศกาล'],
];
const bookingRules: [RegExp, string][] = [
  [/subject to (?:room )?availability|ขึ้นอยู่กับห้องว่าง|ตามห้องว่าง/iu, 'การเข้าพักขึ้นอยู่กับห้องว่าง'],
  [/advance (?:booking|reservations?)|book(?:ing)? in advance|จองล่วงหน้า/iu, 'ต้องจองล่วงหน้า'],
  [/credit[ -]card guarantee|(?:ประกัน|ค้ำประกัน)ด้วยบัตรเครดิต/iu, 'ต้องรับประกันด้วยบัตรเครดิต'],
];
const voucherRules: [RegExp, string][] = [
  [/non[ -]?refundable|ไม่สามารถขอคืนเงิน/i, 'วอยเชอร์ไม่สามารถขอคืนเงินได้'],
  [/non.exchangeable for cash|cannot be (?:exchanged|redeemed) for cash|ไม่สามารถแลกเป็นเงินสด/i, 'ไม่สามารถแลกเป็นเงินสดได้'],
  [/cannot be combined with (?:any )?other promotions|ใช้ร่วมกับโปรโมชั่นอื่นไม่ได้/i, 'ใช้ร่วมกับโปรโมชั่นอื่นไม่ได้'],
  [/validity[^.\n]{0,100}cannot be extended|ไม่สามารถขยายอายุ/i, 'อายุวอยเชอร์กำหนดตายตัวและไม่สามารถขยายได้'],
  [/one[ -]time use only|valid for (?:a )?single use|ใช้(?:ได้)?(?:เพียง)?ครั้งเดียว/i, 'วอยเชอร์ใช้ได้ครั้งเดียว'],
  [/must present the original voucher|ต้องแสดงวอยเชอร์ต้นฉบับ/i, 'ต้องแสดงวอยเชอร์ต้นฉบับเมื่อเช็กอิน'],
  [/copies will not be accepted|ไม่รับสำเนา/i, 'โรงแรมไม่รับสำเนาวอยเชอร์'],
  [/voucher is not presented[^.\n]{0,100}best available rate/i, 'หากไม่แสดงวอยเชอร์ตอนเช็กอิน จะคิดอัตราราคาห้องพัก ณ วันเข้าพัก'],
  [/the voucher can be used for a future stay/i, 'หากยังไม่ได้ใช้วอยเชอร์ สามารถนำมาใช้ในการเข้าพักครั้งถัดไปตามเงื่อนไข'],
  [/reserves the right to change[^.\n]{0,90}without prior notice|สงวนสิทธิ์.{0,80}ไม่แจ้งล่วงหน้า/i, 'โรงแรมสงวนสิทธิ์เปลี่ยนเงื่อนไขโดยไม่แจ้งล่วงหน้า'],
];

export function parseVoucherText(rawText: string, hotels: readonly CatalogHotel[]): VoucherSuggestions {
  const suggestions: VoucherSuggestions = {};
  const text = rawText.normalize('NFKC').replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0e50)).replace(/_{2,}/g, ' ');
  const main = text.split(/terms\s*(?:&|and)\s*conditions|เงื่อนไขการใช้|ข้อกำหนด|\bvalid from\b|ใช้ได้ตั้งแต่/iu)[0];
  const candidates = hotels.filter(hotel => hotelNames(hotel).some(name =>
    new RegExp('(?:^|[^\\p{L}\\p{M}\\p{N}])' + name + '(?![\\p{L}\\p{M}\\p{N}])', 'iu').test(main),
  ));
  const hotel = candidates.length === 1 ? candidates[0] : undefined;
  if (hotel) suggestions.hotelId = hotel.id;

  const room = roomSuggestion(main, hotel);
  if (room) suggestions.room = room;

  const nights = quantity(new RegExp('(?:\\b|พัก\\s*)' + count + '\\s*(?:nights?\\b|คืน)', 'iu').exec(main)?.[1], 30);
  const guests = quantity(new RegExp('(?:\\b|สำหรับ(?:ผู้เข้าพัก)?\\s*)' + count + '\\s*(?:persons?\\b|guests?\\b|adults?\\b|ท่าน|คน)', 'iu').exec(main)?.[1], 12);
  if (nights) suggestions.nights = nights;
  if (guests) suggestions.guests = guests;

  if (/without breakfast|breakfast (?:is )?not included|ไม่รวมอาหารเช้า/iu.test(main)) suggestions.breakfast = false;
  else if (/includ(?:ing|es?) breakfast|with (?:daily )?breakfast|breakfast (?:is )?included|รวมอาหารเช้า|พร้อมอาหารเช้า/iu.test(main)) suggestions.breakfast = true;

  const rules = text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ');
  Object.assign(suggestions, dateSuggestions(rules), daySuggestions(rules));
  const exclusionClauses = [...rules.matchAll(/\(([^)]{1,300}(?:excluded|not valid)[^)]{0,100})\)|(?:\bexclud(?:e|es|ing)|\bexcept(?: for)?|ยกเว้น)\s*([^.!•]{1,160})/giu)]
    .map(m => m[1] ?? m[2]).join(' ');
  const exceptions = exclusions.filter(([pattern]) => pattern.test(exclusionClauses)).map(([, label]) => label);
  if (exceptions.length) suggestions.stayExclusions = exceptions.join(', ');

  const reservationEmails = [...rules.matchAll(
    /(?:make a reservation|for reservations?|book(?:ing)? via(?: email)?|reservation(?:s)? email|จองผ่านอีเมล|อีเมลสำหรับจอง)\s*[^@•;]{0,100}?([a-z0-9][a-z0-9._%+-]*\s*@\s*[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]{2,})\b/gi,
  )].map(match => match[1].replace(/\s+/g, '').toLowerCase());
  if (new Set(reservationEmails).size === 1) suggestions.bookingEmail = reservationEmails[0];
  const booking = bookingRules.filter(([pattern]) => pattern.test(rules)).map(([, label]) => label);
  if (booking.length) suggestions.bookingNotice = booking.join(' และ ');
  const terms = voucherRules.filter(([pattern]) => pattern.test(rules)).map(([, label]) => label);
  if (terms.length) suggestions.terms = terms.join('\n');
  if (/\bnon[ -]?transferable\b|\bnot transferable\b|ไม่สามารถโอนสิทธิ์|ห้ามโอนสิทธิ์/iu.test(rules)) {
    suggestions.transfer = 'ไม่สามารถโอนสิทธิ์ได้';
  }

  return suggestions;
}
