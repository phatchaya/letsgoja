(() => {
  'use strict';

  // Hotel locations and descriptions are based on the linked official property pages.
  // Listings, sellers' review samples, stock, prices and voucher terms are mock data.
  const hotels = [
    {
      id: 'movenpick', name: 'Mövenpick Siam Na Jomtien Pattaya',
      thai: 'เมอเวนพิค สยาม นาจอมเทียน พัทยา', city: 'พัทยา', area: 'นาจอมเทียน',
      aliases: 'เมอเว่นพิค เมอเวนพิค เมอเวนปิค เมอเวนพิก โมเวนพิค โมเวนพิก เมอเวนพิคพัทยา โมเวนพิคพัทยา movenpick moevenpick pattaya siam hotel na jomtien สัตหีบ ชลบุรี chonburi',
      region: 'ชายทะเล', feature: 'ติดหาดนาจอมเทียน',
      description: 'ใช้เวลาริมทะเลได้เต็มวันบนหาดนาจอมเทียน จากสระลากูนเดินต่อถึงผืนทรายได้เลย ช่วงบ่ายมี Chocolate Hour ที่เป็นเอกลักษณ์ของเมอเวนพิค',
      official: 'https://www.movenpickpattayanajomtien.com/'
    },
    {
      id: 'amari-phuket', name: 'Amari Phuket', thai: 'อมารี ภูเก็ต',
      city: 'ภูเก็ต', area: 'หาดป่าตอง', aliases: 'ป่าตอง กะทู้ ภูเกต amari phuket patong',
      region: 'ชายทะเล', feature: 'วิวอ่าวป่าตอง',
      description: 'รีสอร์ตบนแหลมทางใต้ของหาดป่าตอง มีระเบียงให้มองออกไปเห็นแนวอ่าว และสะพานริมทะเลสำหรับเดินรับลมช่วงเย็น',
      official: 'https://www.amari.com/phuket'
    },
    {
      id: 'salil', name: 'The Salil Hotel Riverside Bangkok', thai: 'เดอะสลิล โฮเทล ริเวอร์ไซด์ กรุงเทพฯ',
      city: 'กรุงเทพฯ', area: 'เจริญกรุง', aliases: 'สลิล สลิลล์ เดอะสลิล ริเวอร์ไซด์ กรุงเทพมหานคร บางคอแหลม เจ้าพระยา salil riverside bangkok bkk',
      region: 'ในเมือง', feature: 'ริมแม่น้ำเจ้าพระยา',
      description: 'พักริมเจ้าพระยาในซอยเจริญกรุง 72/1 เดินจากลานกลางโรงแรมไปดูเรือแล่นผ่าน แล้วออกไปหาของกินต่อในย่านเมืองเก่า',
      official: 'https://thesalilriverside.com/'
    },
    {
      id: 'amari-huahin', name: 'Amari Hua Hin', thai: 'อมารี หัวหิน',
      city: 'หัวหิน', area: 'เขาตะเกียบ', aliases: 'เขาตะเกียบ หนองแก ประจวบคีรีขันธ์ เขาตะเกียบ หัวหิน huahin hua hin',
      region: 'ชายทะเล', feature: 'ใกล้ตลาดซิเคด้า',
      description: 'พักย่านเขาตะเกียบ มีทั้งห้องวิวสระและวิวเขา จัดวันเที่ยวสบาย ๆ ได้ด้วยการเล่นน้ำช่วงบ่ายแล้วค่อยเดินตลาดซิเคด้าตอนเย็น',
      official: 'https://www.amari.com/huahin'
    },
    {
      id: 'amari-pattaya', name: 'Amari Pattaya', thai: 'อมารี พัทยา',
      city: 'พัทยา', area: 'พัทยาเหนือ', aliases: 'amari pattaya north นาเกลือ ชลบุรี chonburi พัทยาเหนือ',
      region: 'ชายทะเล', feature: 'สวนน้ำสำหรับเด็ก',
      description: 'พักปลายอ่าวพัทยาฝั่งเหนือ ช่วงเช้าพาเด็ก ๆ เล่นสไลเดอร์ในสวนน้ำ ช่วงเย็นออกไปเดินเล่นตามถนนเลียบชายหาด',
      official: 'https://www.amari.com/pattaya'
    },
    {
      id: 'amari-bangsaen', name: 'Amari Bangsaen', thai: 'อมารี บางแสน',
      city: 'บางแสน', area: 'หาดบางแสน', aliases: 'บางแสน ชลบุรี แสนสุข ชลบุรี chonburi bangsaen bang saen',
      region: 'ชายทะเล', feature: 'ตรงข้ามหาดบางแสน',
      description: 'นอนใกล้ทะเลในย่านแสนสุข มีสระว่ายน้ำและคิดส์คลับสำหรับวันพักผ่อน ข้ามถนนหน้าโรงแรมก็เดินเล่นบนหาดบางแสนได้',
      official: 'https://www.amari.com/bangsaen'
    },
    {
      id: 'horizon', name: 'Horizon Village & Resort Chiang Mai', thai: 'ฮอไรซัน วิลเลจ แอนด์ รีสอร์ท เชียงใหม่',
      city: 'เชียงใหม่', area: 'ดอยสะเก็ด', aliases: 'ฮอไรซั่น ฮอไรซอน ฮอไรซัน สวนพฤกษศาสตร์ทวีชล เชียงใหม่ ดอยสะเก็ด chiang mai chiangmai doisaket',
      region: 'ธรรมชาติ', feature: 'สวนพฤกษศาสตร์ทวีชล',
      description: 'เปลี่ยนบรรยากาศไปพักท่ามกลางสวนพฤกษศาสตร์ในดอยสะเก็ด มีทางเดินใต้ร่มไม้และเส้นทางปั่นจักรยานสำหรับเที่ยวกันทั้งครอบครัว',
      official: 'https://www.horizonvillage.net/'
    },
    {
      id: 'pullman-phuket', name: 'Pullman Phuket Arcadia Naithon Beach', thai: 'พูลแมน ภูเก็ต อาร์เคเดีย ในทอน บีช',
      city: 'ภูเก็ต', area: 'หาดในทอน', aliases: 'พูลแมน พูลล์แมน อาคาเดีย อาร์คาเดีย ในทอน ถลาง อันดามัน phuket naithon nai thon',
      region: 'ชายทะเล', feature: 'วิวอันดามันจากเนินเขา',
      description: 'รีสอร์ตบนแหลมเหนือหาดในทอน มีสระอินฟินิตี้เปิดรับวิวอันดามัน จากจุดชมวิวบนเนินเดินลงไปสัมผัสทรายได้',
      official: 'https://www.pullmanphuketarcadia.com/'
    },
    {
      id: 'sofitel-krabi', name: 'Sofitel Krabi Phokeethra Golf & Spa Resort', thai: 'โซฟิเทล กระบี่ โภคีธรา กอล์ฟ แอนด์ สปา รีสอร์ท',
      city: 'กระบี่', area: 'หาดคลองม่วง', aliases: 'โซฟิเทล โซฟิเทลกระบี่ โภคีธรา โภคีตรา คลองม่วง หนองทะเล krabi klong muang',
      region: 'ชายทะเล', feature: 'สระลากูนที่หาดคลองม่วง',
      description: 'ห้องพักล้อมสระลากูนยาวท่ามกลางสวนเมืองร้อน ใกล้ทั้งชายหาดคลองม่วงและสนามกอล์ฟของรีสอร์ต',
      official: 'https://www.sofitelkrabiphokeethra.com/'
    },
    {
      id: 'amari-samui', name: 'Amari Koh Samui', thai: 'อมารี เกาะสมุย',
      city: 'เกาะสมุย', area: 'หาดเฉวง', aliases: 'เฉวง บ่อผุด สุราษฎร์ธานี สุราษฎร์ สมุย samui koh samui chaweng',
      region: 'ชายทะเล', feature: 'หาดเฉวงตอนเหนือ',
      description: 'เลือกพักได้ทั้งโซนสวน หมู่บ้านไทย และฝั่งชายหาด บนหาดเฉวงตอนเหนือที่เหมาะกับการออกมาเดินเล่นรับแสงเช้า',
      official: 'https://www.amari.com/koh-samui'
    }
  ].map(hotel => ({ ...hotel, img: 'images/' + hotel.id + '.webp' }));

  const creators = {
    hello: ['HelloWorld', 'HW'],
    day: ['ออกไปสักวัน', 'OD'],
    bag: ['กระเป๋าสองใบ', 'GB'],
    sea: ['ทะเลข้างทาง', 'TL'],
    kid: ['พาลูกออกเที่ยว', 'PK']
  };

  const weekdays = 'เข้าพักคืนอาทิตย์–พฤหัสบดี ยกเว้นวันหยุดนักขัตฤกษ์';
  const anyDay = 'เข้าพักได้ทุกวัน รวมคืนวันเสาร์ ยกเว้นวันหยุดนักขัตฤกษ์';
  const extraSaturday = 'คืนวันเสาร์จ่ายเพิ่มที่โรงแรม 500 บาทต่อห้อง ยกเว้นวันหยุดนักขัตฤกษ์';
  // Anchor example dates once per browser so developers can start a fresh demo any time.
  const dayMs = 86400000;
  function demoStart() {
    const today = Math.floor((Date.now() + 7 * 3600000) / dayMs);
    try {
      const key = 'letsgoja-fixture-day-v1';
      const stored = localStorage.getItem(key);
      if (stored && /^\d{1,7}$/.test(stored)) return Number(stored);
      localStorage.setItem(key, String(today));
    } catch { /* Storage may be disabled when opening the demo from disk. */ }
    return today;
  }
  const firstDay = demoStart();
  const fixtureDate = offset => new Date((firstDay + offset) * dayMs);
  const thaiDates = new Intl.DateTimeFormat('th-TH-u-ca-buddhist-nu-latn', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const expiry = [210, 272, 302].map(offset => thaiDates.format(fixtureDate(offset)));

  // Each row is a separate seller-owned offer. Availability shown on hotel cards is the sum.
  const inventory = {
    movenpick: [
      ['hello', 'Deluxe Sea View', 2990, 3, 'digital', weekdays, 'ถ้าพาลูกมา ลองเผื่อช่วงบ่ายไว้ให้สระลากูนกับ Chocolate Hour แล้วค่อยเดินไปหามุมดูพระอาทิตย์ตกตรงหาดนาจอมเทียน'],
      ['day', 'Deluxe Sea View', 3290, 2, 'paper', anyDay, 'อยากได้ทริปพัทยาที่เดินเล่นริมหาดได้นาน ๆ เราชอบฝั่งนาจอมเทียนตรงที่เดินจากบริเวณสระลงไปแตะทรายได้เลย'],
      ['bag', 'Premium Sea View', 3690, 2, 'digital', extraSaturday, 'ถ้าจัดทริปพักสองคน ห้องวิวทะเลกับเวลานั่งริมระเบียงตอนเย็นน่าจะเป็นไฮไลต์ของทริปนี้'],
      ['sea', 'Premium Sea View', 3890, 2, 'paper', anyDay, 'มุมทะเลจากห้องกับมุมริมสระให้ภาพคนละแบบ ถ้าอยากเก็บบรรยากาศทั้งสองมุม ควรเผื่อช่วงเย็นไว้สักชั่วโมง'],
      ['kid', 'Junior Suite Sea View', 4890, 1, 'digital', anyDay, 'สำหรับทริปที่เด็กอยากเล่นน้ำแต่ผู้ใหญ่อยากนั่งรับลม การมีสระกับหาดอยู่ใกล้กันทำให้จัดวันง่ายขึ้น']
    ],
    'amari-phuket': [
      ['sea', 'Superior Balcony', 3190, 2, 'digital', weekdays, 'ปลายแหลมฝั่งใต้เปิดให้เห็นแนวโค้งของอ่าวป่าตอง แค่เดินเล่นตามทางริมน้ำช่วงเย็นก็คุ้มกับการเผื่อเวลาไว้ที่โรงแรม'],
      ['bag', 'Superior Ocean Front Balcony', 3890, 2, 'paper', anyDay, 'ถ้าวางแผนพักแบบช้า ๆ ห้องที่มีระเบียงหันออกทะเลเหมาะกับการใช้ช่วงเช้ากับหนังสือและกาแฟสักแก้ว'],
      ['day', 'Deluxe Ocean Front Balcony', 4490, 1, 'digital', extraSaturday, 'คนชอบถ่ายวิวอ่าวลองเดินไปแถวสะพานริมทะเลช่วงที่แดดเริ่มอ่อน แล้วค่อยกลับมาดูแสงบนผิวน้ำจากระเบียงห้อง']
    ],
    salil: [
      ['hello', 'Deluxe Atelier', 2990, 3, 'paper', weekdays, 'ถ้าอยากพักในกรุงเทพฯ สักคืน ลองทิ้งช่วงเย็นให้ว่างไว้เดินจากลานโรงแรมไปดูเรือล่องเจ้าพระยา'],
      ['day', 'Club Grand Deluxe Balcony', 4290, 2, 'digital', anyDay, 'เจริญกรุงเหมาะกับคนชอบเดินกิน พอกลับถึงโรงแรมก็เปลี่ยนบรรยากาศมานั่งริมแม่น้ำได้ในทริปเดียว']
    ],
    'amari-huahin': [
      ['bag', 'Deluxe', 1990, 3, 'paper', weekdays, 'พักย่านเขาตะเกียบแล้วแวะตลาดซิเคด้าตอนเย็นง่าย ถ้าตั้งใจเดินตลาดให้เช็กวันเปิดตรงกับวันเข้าพักด้วย'],
      ['kid', 'Deluxe Pool View', 2390, 2, 'digital', anyDay, 'ห้องวิวสระเป็นตัวเลือกที่เด็ก ๆ น่าจะชอบ เพราะมองลงไปเห็นบรรยากาศก่อนลงไปเล่นน้ำจริง']
    ],
    'amari-pattaya': [
      ['kid', 'Deluxe', 2790, 3, 'digital', weekdays, 'สำหรับบ้านที่มีเด็ก สวนน้ำกับคิดส์คลับช่วยให้จัดวันง่ายขึ้น เก็บช่วงเย็นไว้เดินเล่นหาดพัทยาเหนือกำลังดี'],
      ['bag', 'Deluxe Family', 3790, 1, 'paper', anyDay, 'ไฮไลต์ของห้องแฟมิลี่คือเตียงสองชั้น ลองดูว่าการจัดเตียงเหมาะกับอายุลูกก่อนเลือกใบนี้']
    ],
    'amari-bangsaen': [
      ['hello', 'Deluxe Garden View', 1890, 2, 'digital', weekdays, 'บางแสนเหมาะกับทริปครอบครัวสั้น ๆ เช้าไปเดินเล่นหน้าหาด บ่ายกลับมาเล่นน้ำในสระ แล้วออกไปหาซีฟู้ดแถวอ่างศิลา'],
      ['day', 'Deluxe Pool View', 2290, 2, 'paper', anyDay, 'ชอบจังหวะที่เดินข้ามถนนออกไปถึงหาดได้เลย ถ้าอยากได้แสงนุ่ม ๆ สำหรับถ่ายรูปให้เผื่อเวลาเดินเล่นช่วงเย็น']
    ],
    horizon: [
      ['hello', 'Deluxe Twin', 2590, 3, 'paper', weekdays, 'ทริปดอยสะเก็ดน่าลองเว้นเช้าไว้ปั่นจักรยานในสวนพฤกษศาสตร์ เด็ก ๆ จะได้หยุดดูต้นไม้ตามจังหวะของตัวเอง', 2],
      ['kid', 'Deluxe Room', 1690, 2, 'digital', anyDay, 'พื้นที่สวนกว้าง น่าเผื่อเวลาออกไปเดินมากกว่าหนึ่งรอบ บ้านที่มีลูกเล็กเลือกช่วงแดดอ่อนจะเดินกันสบายกว่า']
    ],
    'pullman-phuket': [
      ['sea', 'Deluxe', 3290, 2, 'digital', weekdays, 'อยู่บนเนินจึงได้เห็นหาดในทอนจากมุมสูง ใครถ่ายวิวอันดามันน่าลองแวะสระอินฟินิตี้ช่วงแสงเย็น'],
      ['day', 'Ocean', 4390, 1, 'paper', anyDay, 'ถ้าแผนคือพักแล้วดูทะเลยาว ๆ ห้อง Ocean ทำให้มีอีกมุมมองนอกเหนือจากวิวที่สระหลักของรีสอร์ต']
    ],
    'sofitel-krabi': [
      ['bag', 'Superior Room', 2990, 2, 'paper', weekdays, 'สระลากูนทอดยาวจนเลือกมุมเล่นน้ำได้หลายแบบ พอแดดร่มค่อยเดินไปริมหาดคลองม่วงอีกฝั่ง'],
      ['sea', 'Luxury Room', 3790, 2, 'digital', anyDay, 'ทริปกระบี่ใบนี้เหมาะกับคนที่อยากมีวันพักจากการนั่งเรือ ลองแบ่งเช้าไว้เดินชายหาดแล้วเก็บช่วงบ่ายไว้ที่สระ']
    ],
    'amari-samui': [
      ['day', 'Superior Garden View', 2590, 2, 'digital', weekdays, 'ถ้าอยากเดินหาดเฉวงเช้า ๆ เลือกพักย่านเหนือแล้วค่อยออกไปหาอาหารเย็นในย่านคึกคักก็จัดทริปได้ลงตัว'],
      ['kid', 'Deluxe Family', 3490, 2, 'paper', anyDay, 'อมารีสมุยมีห้องอยู่หลายโซน ถ้าพาลูกเล็กไป ลองถามว่าห้องที่เลือกอยู่ฝั่งไหน จะได้วางแผนเดินไปหาดสะดวก']
    ]
  };

  const offers = Object.entries(inventory).flatMap(([hotelId, rows]) =>
    rows.map(([creator, room, price, qty, type, days, review, nights = 1], index) => ({
      id: hotelId + '-' + (index + 1),
      hotelId, seller: creators[creator][0], initials: creators[creator][1],
      room, price, qty, type, nights,
      expires: expiry[index % expiry.length],
      terms: days + ' กรุณาโทรจองกับโรงแรมล่วงหน้าอย่างน้อย 7 วัน การจองขึ้นอยู่กับห้องว่าง ค่าเตียงเสริมและอาหารเช้าเด็กขึ้นอยู่กับอายุ กรุณาสอบถามโรงแรมก่อนจอง',
      review, guests: 2, breakfast: true, weekend: days !== weekdays
    }))
  );

  window.Catalog = { hotels, offers, fixtureDate };
})();
