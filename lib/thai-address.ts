export type ThaiAddressParts = {
  houseNo: string;
  soi: string;
  road: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
};

const BANGKOK_RE = /^(?:จ\.|จังหวัด)?\s*(?:กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\.?)$/;

function isBangkok(province: string): boolean {
  return BANGKOK_RE.test(province.trim());
}

export function formatThaiAddress(parts: Partial<ThaiAddressParts>): string {
  const houseNo = (parts.houseNo || '').trim().replace(/\s+/g, ' ');
  const soiRaw = (parts.soi || '').trim().replace(/\s+/g, ' ');
  const roadRaw = (parts.road || '').trim().replace(/\s+/g, ' ');
  const subdistrictRaw = (parts.subdistrict || '').trim().replace(/\s+/g, ' ');
  const districtRaw = (parts.district || '').trim().replace(/\s+/g, ' ');
  const provinceRaw = (parts.province || '').trim().replace(/\s+/g, ' ');
  const postalCode = (parts.postalCode || '').replace(/\D/g, '').slice(0, 5);

  const bkk = isBangkok(provinceRaw);

  const soi = soiRaw
    ? /^(?:ซอย|ซ\.|หมู่|ม\.)/.test(soiRaw)
      ? soiRaw
      : `ซอย${soiRaw}`
    : '';
  const road = roadRaw
    ? /^(?:ถนน|ถ\.)/.test(roadRaw)
      ? roadRaw
      : `ถนน${roadRaw}`
    : '';
  const subdistrict = subdistrictRaw
    ? /^(?:แขวง|ตำบล|ต\.)/.test(subdistrictRaw)
      ? subdistrictRaw
      : `${bkk ? 'แขวง' : 'ตำบล'}${subdistrictRaw}`
    : '';
  const district = districtRaw
    ? /^(?:เขต|อำเภอ|อ\.)/.test(districtRaw)
      ? districtRaw
      : `${bkk ? 'เขต' : 'อำเภอ'}${districtRaw}`
    : '';
  const province = provinceRaw
    ? bkk
      ? provinceRaw.replace(/^(?:จ\.|จังหวัด)\s*/, '')
      : /^(?:จังหวัด|จ\.)/.test(provinceRaw)
        ? provinceRaw
        : `จ.${provinceRaw}`
    : '';

  return [houseNo, soi, road, subdistrict, district, province, postalCode]
    .filter(Boolean)
    .join(' ');
}

function stripTail(text: string, re: RegExp): { rest: string; value: string } {
  const match = text.match(re);
  if (!match) return { rest: text, value: '' };
  const idx = match.index ?? 0;
  return {
    rest: text.slice(0, idx).trim(),
    value: (match[1] || '').trim(),
  };
}

export function parseThaiAddress(raw?: string | null): ThaiAddressParts {
  const empty: ThaiAddressParts = {
    houseNo: '',
    soi: '',
    road: '',
    subdistrict: '',
    district: '',
    province: '',
    postalCode: '',
  };
  let rest = (raw || '').trim().replace(/\s+/g, ' ');
  if (!rest) return empty;

  let postalCode = '';
  ({ rest, value: postalCode } = stripTail(rest, /(?:^|\s)(\d{5})$/));

  let province = '';
  const bkkTail = stripTail(rest, /(?:^|\s)(?:จ\.|จังหวัด)?\s*(กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\.?)$/);
  if (bkkTail.value) {
    rest = bkkTail.rest;
    province = bkkTail.value;
  } else {
    ({ rest, value: province } = stripTail(rest, /(?:^|\s)(?:จังหวัด|จ\.)\s*(.+)$/));
  }

  let district = '';
  ({ rest, value: district } = stripTail(rest, /(?:^|\s)(?:เขต|อำเภอ|อ\.)\s*(.+)$/));

  let subdistrict = '';
  ({ rest, value: subdistrict } = stripTail(rest, /(?:^|\s)(?:แขวง|ตำบล|ต\.)\s*(.+)$/));

  let road = '';
  ({ rest, value: road } = stripTail(rest, /(?:^|\s)(?:ถนน|ถ\.)\s*(.+)$/));

  let soi = '';
  const soiMatch = stripTail(rest, /(?:^|\s)(?:ซอย|ซ\.)\s*(.+)$/);
  if (soiMatch.value) {
    rest = soiMatch.rest;
    soi = soiMatch.value;
  } else {
    const mooMatch = stripTail(rest, /(?:^|\s)((?:หมู่ที่|หมู่(?!บ้าน)|ม\.)\s*\d+(?:\s+.*)?)$/);
    if (mooMatch.value) {
      rest = mooMatch.rest;
      soi = mooMatch.value;
    }
  }

  return {
    houseNo: rest,
    soi,
    road,
    subdistrict,
    district,
    province,
    postalCode,
  };
}
