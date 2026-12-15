const bcrypt = require('bcryptjs');
const { getKnex, destroy } = require('../db/knex');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const PHOTO_POOLS = {
  phone: [
    'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1580910051074-3eb694886505?auto=format&fit=crop&w=1000&q=80',
  ],
  laptop: [
    'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1525547719571-a2d4ac8945e2?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?auto=format&fit=crop&w=1000&q=80',
  ],
  camera: [
    'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1452780212940-6f5c0d14d848?auto=format&fit=crop&w=1000&q=80',
  ],
  audio: [
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=1000&q=80',
  ],
  sneaker: [
    'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=1000&q=80',
  ],
  watch: [
    'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=1000&q=80',
  ],
  bag: [
    'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=80',
  ],
  art: [
    'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1578926375605-eaf7559b1458?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1561214115-f2f134cc4912?auto=format&fit=crop&w=1000&q=80',
  ],
  collectible: [
    'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1610701596007-11502861dcfa?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=1000&q=80',
  ],
  furniture: [
    'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1592078615290-033ee584e267?auto=format&fit=crop&w=1000&q=80',
  ],
  coffee: [
    'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1000&q=80',
  ],
  bike: [
    'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1507035895480-2b3156c31fc8?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1576435728678-68d0fbf94e91?auto=format&fit=crop&w=1000&q=80',
  ],
};

function rotate(arr, offset = 0) {
  const n = arr.length;
  return arr.map((_, i) => arr[(i + offset) % n]);
}

async function ensureUser(db, passwordHash, spec) {
  const email = spec.email.trim().toLowerCase();
  const existing = await db('users').whereRaw('LOWER(email) = ?', [email]).first();
  if (existing) {
    return { user: existing, created: false };
  }
  const [inserted] = await db('users')
    .insert({
      full_name: spec.fullName,
      email,
      password_hash: passwordHash,
      address: spec.address,
      date_of_birth: spec.dateOfBirth || null,
      role: spec.role,
      rating_pos: spec.ratingPos ?? 0,
      rating_neg: spec.ratingNeg ?? 0,
      status: 'active',
    })
    .returning('*');
  return { user: inserted, created: true };
}

async function ensureCategory(db, { name, parentId = null, description = '' }) {
  const query = db('categories').whereRaw('LOWER(name) = ?', [name.trim().toLowerCase()]);
  if (parentId == null) {
    query.whereNull('parent_id');
  } else {
    query.andWhere('parent_id', parentId);
  }
  const existing = await query.first();
  if (existing) {
    return { category: existing, created: false };
  }
  const [inserted] = await db('categories')
    .insert({
      name: name.trim(),
      parent_id: parentId,
      description: description || null,
    })
    .returning('*');
  return { category: inserted, created: true };
}

async function main() {
  const db = getKnex();
  const now = Date.now();
  const summary = {
    usersCreated: 0,
    categoriesCreated: 0,
    activeProductsCreated: 0,
    activeProductsSkipped: 0,
    bidsInserted: 0,
    appendedDescriptionsInserted: 0,
    questionsInserted: 0,
    answersInserted: 0,
    autoBidsUpserted: 0,
    watchlistsUpserted: 0,
    bidRequestsUpserted: 0,
    upgradeRequestsInserted: 0,
    demoOrdersCreated: 0,
  };

  try {
    const passwordHash = await bcrypt.hash('123456', 10);

    // 1. Ensure sample users (keep all existing accounts untouched)
    const userSpecs = {
      sellerMain: {
        fullName: 'Phan Minh Khoa',
        email: 'seller@example.com',
        address: 'Quận 1, TP. Hồ Chí Minh',
        dateOfBirth: '1991-05-14',
        role: 'seller',
        ratingPos: 64,
        ratingNeg: 2,
      },
      sellerGallery: {
        fullName: 'Đặng Thu Hà',
        email: 'seller.gallery@example.com',
        address: 'Ba Đình, Hà Nội',
        dateOfBirth: '1993-09-22',
        role: 'seller',
        ratingPos: 42,
        ratingNeg: 1,
      },
      bidderVip: {
        fullName: 'Hoàng Quốc Bảo',
        email: 'bidder.vip@example.com',
        address: 'Hải Châu, Đà Nẵng',
        dateOfBirth: '1994-03-11',
        role: 'bidder',
        ratingPos: 18,
        ratingNeg: 2,
      },
      bidderPro: {
        fullName: 'Trịnh Thanh Thảo',
        email: 'bidder.pro@example.com',
        address: 'Cầu Giấy, Hà Nội',
        dateOfBirth: '1996-11-08',
        role: 'bidder',
        ratingPos: 15,
        ratingNeg: 1,
      },
      bidderLow: {
        fullName: 'Lý Quốc Trung',
        email: 'bidder.low@example.com',
        address: 'Quận 7, TP. Hồ Chí Minh',
        dateOfBirth: '1997-01-19',
        role: 'bidder',
        ratingPos: 3,
        ratingNeg: 3,
      },
      bidderNew: {
        fullName: 'Vũ Ngọc Ánh',
        email: 'bidder.new@example.com',
        address: 'Ninh Kiều, Cần Thơ',
        dateOfBirth: '1999-08-25',
        role: 'bidder',
        ratingPos: 0,
        ratingNeg: 0,
      },
    };

    const users = {};
    for (const [key, spec] of Object.entries(userSpecs)) {
      const { user, created } = await ensureUser(db, passwordHash, spec);
      users[key] = user;
      if (created) summary.usersCreated += 1;
    }

    // Look up existing well-known accounts if present
    const existingSeller = await db('users').whereRaw('LOWER(email) = ?', ['dungpro2409@gmail.com']).first();
    const existingHighBidder = await db('users').whereRaw('LOWER(email) = ?', ['dungx2409@gmail.com']).first();
    const existingDefaultBidder = await db('users').whereRaw('LOWER(email) = ?', ['bidder@example.com']).first();

    users.sellerLegacy = existingSeller || users.sellerMain;
    users.bidderLegacy = existingHighBidder || users.bidderVip;
    users.bidderDefault = existingDefaultBidder || users.bidderNew;

    // 2. Ensure 2-level categories (5 parent categories, 12 child categories)
    const categoryTree = [
      {
        key: 'electronics',
        name: 'Điện tử',
        description: 'Thiết bị công nghệ và điện tử chính hãng',
        children: [
          { key: 'phone', name: 'Điện thoại di động', description: 'Smartphone flagship và bản giới hạn' },
          { key: 'laptop', name: 'Máy tính xách tay', description: 'Laptop đồ họa, lập trình và doanh nhân' },
          { key: 'camera', name: 'Máy ảnh & Ống kính', description: 'Máy ảnh mirrorless, rangefinder và lens cao cấp' },
          { key: 'audio', name: 'Âm thanh Hi-Fi', description: 'Tai nghe audiophile, loa kiểm âm và DAC/AMP' },
        ],
      },
      {
        key: 'fashion',
        name: 'Thời trang',
        description: 'Thời trang cao cấp, phụ kiện và đồng hồ sưu tầm',
        children: [
          { key: 'sneaker', name: 'Giày sneaker', description: 'Sneaker giới hạn và bản collab' },
          { key: 'watch', name: 'Đồng hồ', description: 'Đồng hồ cơ tự động, chronograph và vintage' },
          { key: 'bag', name: 'Túi xách & Phụ kiện', description: 'Túi da thủ công và phụ kiện hàng hiệu' },
        ],
      },
      {
        key: 'collectibles',
        name: 'Sưu tầm & Nghệ thuật',
        description: 'Tác phẩm nghệ thuật, gốm thủ công và vật phẩm sưu tầm',
        children: [
          { key: 'collectible', name: 'Mô hình & Đồ cổ', description: 'Gốm nghệ thuật, đồ cổ và ấn bản sưu tầm' },
          { key: 'art', name: 'Tranh & Ấn phẩm giới hạn', description: 'Tranh sơn dầu, bản in nghệ thuật có chữ ký' },
        ],
      },
      {
        key: 'living',
        name: 'Không gian sống',
        description: 'Nội thất thiết kế đương đại và dụng cụ pha chế',
        children: [
          { key: 'furniture', name: 'Nội thất thiết kế', description: 'Ghế lounge, đèn bàn và nội thất kiến trúc' },
          { key: 'coffee', name: 'Thiết bị pha chế', description: 'Máy pha espresso, máy xay cà phê specialty' },
        ],
      },
      {
        key: 'sports',
        name: 'Thể thao & Dã ngoại',
        description: 'Thiết bị thể thao hiệu năng cao',
        children: [
          { key: 'bike', name: 'Xe đạp & Phụ kiện', description: 'Xe đạp đường trường carbon và touring cao cấp' },
        ],
      },
    ];

    const catIds = {};
    for (const parent of categoryTree) {
      const { category: parentRow, created: pCreated } = await ensureCategory(db, {
        name: parent.name,
        parentId: null,
        description: parent.description,
      });
      if (pCreated) summary.categoriesCreated += 1;
      catIds[parent.key] = parentRow.id;

      for (const child of parent.children) {
        const { category: childRow, created: cCreated } = await ensureCategory(db, {
          name: child.name,
          parentId: parentRow.id,
          description: child.description,
        });
        if (cCreated) summary.categoriesCreated += 1;
        catIds[child.key] = childRow.id;
      }
    }

    // Ensure system settings exist
    await db('system_settings')
      .insert([
        { key: 'auto_extend_threshold_minutes', value: '5' },
        { key: 'auto_extend_amount_minutes', value: '10' },
      ])
      .onConflict('key')
      .ignore();

    // 3. Define 24 rich active auction lots across all 5 parent categories & 12 subcategories
    const activeBidders = [users.bidderVip, users.bidderPro, users.bidderLegacy];

    const productDefs = [
      // --- 6 Ending Soon Lots (< 24h) ---
      {
        slug: 'leica-q3',
        seller: users.sellerGallery,
        categoryKey: 'camera',
        title: 'Leica Q3 Full-Frame 60MP kèm Ống kính Summilux 28mm f/1.7',
        shortDescription: 'Máy ảnh compact full-frame Leica Q3 tình trạng sưu tầm 99%, mới chụp dưới 1.200 shot, đầy đủ hộp Đức.',
        fullDescription:
          '<p><strong>Leica Q3</strong> chính hãng phân phối tại Việt Nam, tình trạng ngoại hình như mới không vết xước, cảm biến 60MP BSI CMOS và ống kính cố định Summilux 28mm f/1.7 ASPH sắc nét.</p><ul><li>Số shot thực tế: 1.140 shot, hoạt động hoàn hảo mọi chức năng</li><li>Phụ kiện đi kèm: Hộp zin trùng serial, hood kim loại, sạc rời, 2 pin BP-SCL6, dây đeo da thủ công</li><li>Bảo hành chính hãng còn 14 tháng, hỗ trợ kiểm tra trực tiếp tại TP.HCM hoặc ship bảo hiểm</li></ul>',
        startPrice: 118000000,
        stepPrice: 1000000,
        buyNowPrice: 145000000,
        autoExtend: true,
        startOffsetMs: -4 * DAY,
        endOffsetMs: 35 * MINUTE,
        bidCountTarget: 9,
        photos: rotate(PHOTO_POOLS.camera, 0),
        appends: [
          '<p>Đã bổ sung thêm ảnh chụp thực tế vòng khẩu độ và giấy bảo hành chính hãng Leica Boutique. Tặng kèm filter UV B+W 49mm cho người thắng phiên.</p>',
        ],
        qa: [
          {
            asker: users.bidderPro,
            q: 'Máy có hỗ trợ xuất hóa đơn mua hàng gốc từ Leica Boutique không ạ?',
            a: 'Có đầy đủ hóa đơn và phiếu bảo hành chính hãng kèm theo hộp bạn nhé.',
          },
        ],
        setupAutoBid: true,
      },
      {
        slug: 'omega-speedmaster',
        seller: users.sellerMain,
        categoryKey: 'watch',
        title: 'Omega Speedmaster Professional Moonwatch Calibre 3861 Sapphire',
        shortDescription: 'Đồng hồ cơ lên cót tay huyền thoại Moonwatch bản kính sapphire lộ đáy, fullset hộp sổ thẻ 2025.',
        fullDescription:
          '<p><strong>Omega Speedmaster Professional Moonwatch 3861</strong> phiên bản kính sapphire trước và sau, bộ máy Co-Axial Master Chronometer đạt chuẩn METAS kháng từ 15.000 Gauss.</p><ul><li>Đường kính vỏ 42mm, dây thép cải tiến ôm tay cực kỳ thoải mái</li><li>Tình trạng: Lướt nhẹ 98.5%, kính không trầy, chạy sai số +1s/ngày</li><li>Fullset gồm hộp lớn phiên bản Moonwatch, 3 thẻ chính hãng, mắt dây thừa đầy đủ</li></ul>',
        startPrice: 132000000,
        stepPrice: 1500000,
        buyNowPrice: 168000000,
        autoExtend: true,
        startOffsetMs: -5 * DAY,
        endOffsetMs: 95 * MINUTE,
        bidCountTarget: 8,
        photos: rotate(PHOTO_POOLS.watch, 0),
        appends: [
          '<p>Cập nhật kiểm tra tại trung tâm kỹ thuật: độ chống nước và biên độ máy đạt chuẩn xuất xưởng, không cần bảo dưỡng trong 4 năm tới.</p>',
        ],
        qa: [
          {
            asker: users.bidderVip,
            q: 'Dây thép còn đủ mắt cho cổ tay 18.5cm không shop?',
            a: 'Còn đủ 100% mắt zin theo hộp, lắp thoải mái tới cổ tay 20cm ạ.',
          },
        ],
        setupAutoBid: true,
      },
      {
        slug: 'iphone-16-pro-max',
        seller: users.sellerLegacy,
        categoryKey: 'phone',
        title: 'iPhone 16 Pro Max 512GB Titan Sa Mạc Chính Hãng VN/A',
        shortDescription: 'Bản VN/A dung lượng 512GB, pin 100% mới sạc 18 chu kỳ, còn bảo hành Apple Care+ đến cuối 2027.',
        fullDescription:
          '<p><strong>iPhone 16 Pro Max 512GB màu Titan Sa Mạc</strong> hàng chính hãng VN/A, giữ gìn kỹ trong ốp từ ngày đầu khui hộp.</p><ul><li>Tình trạng pin: 100% (18 chu kỳ sạc), màn hình đã dán cường lực chống chói</li><li>Gói bảo vệ AppleCare+ chính hãng đi kèm theo máy, an tâm sử dụng</li><li>Hộp zin trùng IMEI, cáp sạc USB-C bện dù chưa qua sử dụng</li></ul>',
        startPrice: 25500000,
        stepPrice: 300000,
        buyNowPrice: 33500000,
        autoExtend: true,
        startOffsetMs: -3 * DAY,
        endOffsetMs: 4 * HOUR,
        bidCountTarget: 8,
        photos: rotate(PHOTO_POOLS.phone, 0),
        qa: [
          {
            asker: users.bidderPro,
            q: 'Máy đã từng thay thế linh kiện hay sửa chữa lần nào chưa ạ?',
            a: 'Cam kết nguyên zin 100%, chưa từng mở máy, bao kiểm tra tại Apple Authorized Service Provider.',
          },
        ],
        setupAutoBid: true,
      },
      {
        slug: 'macbook-pro-m4-max',
        seller: users.sellerMain,
        categoryKey: 'laptop',
        title: 'MacBook Pro 16 inch M4 Max 48GB RAM 1TB SSD Space Black',
        shortDescription: 'Cấu hình đồ họa và AI chuyên sâu chip M4 Max 16-core CPU, 40-core GPU, phím US nguyên seal phụ kiện.',
        fullDescription:
          '<p><strong>MacBook Pro 16 inch M4 Max</strong> cấu hình mạnh mẽ dành cho dựng phim 8K, thiết kế 3D và phát triển mô hình AI cục bộ.</p><ul><li>Chip Apple M4 Max (16-core CPU / 40-core GPU), 48GB Unified Memory, 1TB SSD tốc độ cao</li><li>Màn hình Liquid Retina XDR 120Hz không điểm chết, pin 100% (9 lần sạc)</li><li>Kèm sạc MagSafe 140W zin, cáp bọc dù đen và túi chống sốc da thật</li></ul>',
        startPrice: 74000000,
        stepPrice: 1000000,
        buyNowPrice: 92000000,
        autoExtend: true,
        startOffsetMs: -3 * DAY,
        endOffsetMs: 9 * HOUR,
        bidCountTarget: 7,
        photos: rotate(PHOTO_POOLS.laptop, 0),
        appends: [
          '<p>Bổ sung thông tin: Đã đăng xuất hoàn toàn iCloud và cài sẵn macOS phiên bản mới nhất để người mua kiểm tra ngay khi nhận máy.</p>',
        ],
        setupAutoBid: true,
      },
      {
        slug: 'nike-travis-scott',
        seller: users.sellerGallery,
        categoryKey: 'sneaker',
        title: 'Air Jordan 1 Retro Low OG x Travis Scott Olive Size 42.5 VN',
        shortDescription: 'Giày sneaker phiên bản giới hạn DSWT (mới 100% chưa chạm đất), đầy đủ dây phụ và giấy kiểm định Legit.',
        fullDescription:
          '<p><strong>Air Jordan 1 Low OG x Travis Scott Olive</strong> size EU 42.5 (US 9), hàng Deadstock mới 100% bảo quản trong hộp chống ẩm.</p><ul><li>Chất liệu da lộn cao cấp kết hợp dấu Swoosh ngược đặc trưng</li><li>Phụ kiện fullbox: hộp gốc, giấy gói hồng, 4 bộ dây thay thế (đen, trắng, đỏ, olive)</li><li>Kèm chứng nhận kiểm định chính hãng CheckCheck & LegitApp trùng mã SKU</li></ul>',
        startPrice: 14500000,
        stepPrice: 250000,
        buyNowPrice: 21500000,
        autoExtend: true,
        startOffsetMs: -4 * DAY,
        endOffsetMs: 16 * HOUR,
        bidCountTarget: 7,
        photos: rotate(PHOTO_POOLS.sneaker, 0),
        qa: [
          {
            asker: users.bidderVip,
            q: 'Hộp giày có bị móp góc trong quá trình vận chuyển không bạn?',
            a: 'Hộp vuông vắn đẹp 9.5/10, khi giao mình sẽ bọc double-box chống sốc cẩn thận.',
          },
        ],
      },
      {
        slug: 'la-marzocco-linea-micra',
        seller: users.sellerMain,
        categoryKey: 'coffee',
        title: 'Máy pha Espresso La Marzocco Linea Micra Đỏ Ý Dual Boiler',
        shortDescription: 'Máy pha cà phê espresso cao cấp thủ công tại Florence, nồi hơi kép PID ổn định, mới sử dụng 6 tháng tại gia.',
        fullDescription:
          '<p><strong>La Marzocco Linea Micra</strong> mang hiệu năng quán specialty vào không gian bếp gia đình với thời gian làm nóng chỉ 5 phút.</p><ul><li>Hệ thống Dual Boiler độc lập, bơm rotary êm ái, kết nối ứng dụng điều chỉnh nhiệt độ PID chính xác</li><li>Tình trạng: Rất mới, luôn dùng nước lọc tiêu chuẩn BWT nên không đóng cặn</li><li>Đi kèm tay cầm convertible portafilter, tamper inox 58mm, ca đánh sữa và khay gõ bã gỗ óc chó</li></ul>',
        startPrice: 68000000,
        stepPrice: 1000000,
        buyNowPrice: 86000000,
        autoExtend: true,
        startOffsetMs: -3 * DAY,
        endOffsetMs: 23 * HOUR,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.coffee, 0),
      },

      // --- 4 Newly Listed Lots (<= 45 mins ago -> "Mới đăng" badge!) ---
      {
        slug: 'sony-a7rv-body',
        seller: users.sellerGallery,
        categoryKey: 'camera',
        title: 'Sony Alpha A7R V (61MP) Body Chính Hãng kèm Pin FZ100 & Thẻ CFexpress',
        shortDescription: 'Vừa lên sàn: Sony A7R V màn hình xoay lật 4 trục, chip AI lấy nét mắt siêu tốc, dưới 2.500 shot.',
        fullDescription:
          '<p><strong>Sony Alpha A7R V</strong> độ phân giải 61MP dành cho nhiếp ảnh thương mại, kiến trúc và phong cảnh với chống rung 8 stop trên thân máy.</p><ul><li>Tình trạng: Ngoại hình đẹp 99%, sensor sạch bóng, mới chụp 2.380 shot</li><li>Tặng kèm thẻ nhớ CFexpress Type A 160GB tốc độ cao và 2 pin Sony NP-FZ100</li><li>Fullbox chính hãng Sony Việt Nam, đầy đủ hóa đơn mua hàng</li></ul>',
        startPrice: 62000000,
        stepPrice: 500000,
        buyNowPrice: 76000000,
        autoExtend: true,
        startOffsetMs: -12 * MINUTE,
        endOffsetMs: 4 * DAY,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.camera, 1),
      },
      {
        slug: 'focal-utopia-headphone',
        seller: users.sellerMain,
        categoryKey: 'audio',
        title: 'Tai nghe Hi-End Focal Utopia 2022 Open-Back Beryllium Pháp',
        shortDescription: 'Vừa lên sàn: Flagship audiophile driver Beryllium nguyên chất chế tác thủ công tại Pháp, kèm dây Balanced XLR.',
        fullDescription:
          '<p><strong>Focal Utopia phiên bản 2022</strong> sở hữu màng loa hình chữ M bằng Beryllium tinh khiết mang lại độ động và chi tiết chuẩn phòng thu tham chiếu.</p><ul><li>Tình trạng: Như mới, pad da cừu đục lỗ sạch đẹp, gọng carbon siêu nhẹ</li><li>Phụ kiện: Hộp da cứng cao cấp, dây XLR 4-pin 3m, dây 6.35mm và dây 3.5mm</li><li>Hỗ trợ nghe thử trực tiếp cho khách tại TP.HCM trước khi thanh toán</li></ul>',
        startPrice: 58000000,
        stepPrice: 1000000,
        buyNowPrice: 74000000,
        autoExtend: true,
        startOffsetMs: -18 * MINUTE,
        endOffsetMs: 5 * DAY,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.audio, 0),
      },
      {
        slug: 'eames-lounge-chair',
        seller: users.sellerGallery,
        categoryKey: 'furniture',
        title: 'Ghế Thư Giãn Lounge Chair & Ottoman Gỗ Óc Chó Da Bò Ý Nguyên Tấm',
        shortDescription: 'Vừa lên sàn: Bộ ghế Lounge Chair biểu tượng thiết kế thế kỷ 20, vân gỗ óc chó Bắc Mỹ và da aniline cao cấp.',
        fullDescription:
          '<p><strong>Bộ ghế Lounge Chair kèm đôn để chân Ottoman</strong> hoàn thiện theo tiêu chuẩn kiến trúc phòng khách và phòng nghe nhạc Hi-Fi.</p><ul><li>Khung gỗ plywood 7 lớp phủ veneer óc chó Bắc Mỹ hoàn thiện dầu lau tự nhiên</li><li>Đệm mút đàn hồi cao bọc da bò Ý nguyên tấm mềm mịn, chân hợp kim nhôm đúc sơn tĩnh điện</li><li>Chưa qua sử dụng, đóng kiện gỗ giao toàn quốc có bảo hiểm vận chuyển</li></ul>',
        startPrice: 28000000,
        stepPrice: 500000,
        buyNowPrice: 39000000,
        autoExtend: true,
        startOffsetMs: -25 * MINUTE,
        endOffsetMs: 6 * DAY,
        bidCountTarget: 0, // 0 bids so bidder can test opening bid & seller can test edit/delete
        photos: rotate(PHOTO_POOLS.furniture, 0),
      },
      {
        slug: 'specialized-tarmac-sl8',
        seller: users.sellerLegacy,
        categoryKey: 'bike',
        title: 'Xe đạp đua Carbon Specialized Tarmac SL8 Pro Ultegra Di2 Size 52',
        shortDescription: 'Vừa lên sàn: Khung carbon FACT 10r siêu nhẹ 7.1kg, bộ truyền động điện tử Shimano Ultegra Di2 12 tốc độ.',
        fullDescription:
          '<p><strong>Specialized Tarmac SL8 Pro</strong> size 52 phù hợp chiều cao 1m65 – 1m75, tối ưu khí động học cho các cung đường trường và leo dốc.</p><ul><li>Bộ truyền động điện tử Shimano Ultegra Di2 12-speed chính xác mượt mà, kèm đồng hồ công suất Power Meter</li><li>Cặp bánh carbon Roval Rapide CL II tubeless ready, lốp Continental GP5000</li><li>Đã đi khoảng 600km, chưa từng va quẹt hay ngã xe</li></ul>',
        startPrice: 105000000,
        stepPrice: 1500000,
        buyNowPrice: 135000000,
        autoExtend: true,
        startOffsetMs: -32 * MINUTE,
        endOffsetMs: 7 * DAY,
        bidCountTarget: 0,
        photos: rotate(PHOTO_POOLS.bike, 0),
      },

      // --- 14 Multi-Day Active Lots (2..12 days, varied categories, bids >= 5 & 2 zero-bid lots) ---
      {
        slug: 'grand-seiko-snowflake',
        seller: users.sellerMain,
        categoryKey: 'watch',
        title: 'Grand Seiko Heritage SBGA211 Snowflake Spring Drive Titanium',
        shortDescription: 'Mặt số tuyết rơi thủ công Shinshu nổi tiếng, vỏ Titanium siêu nhẹ, kim giây trôi mượt tuyệt đối Spring Drive.',
        fullDescription:
          '<p><strong>Grand Seiko SBGA211 "Snowflake"</strong> là mẫu đồng hồ biểu tượng của chế tác Nhật Bản với mặt số mô phỏng tuyết mùa đông vùng núi Shinshu.</p><ul><li>Bộ máy Calibre 9R65 Spring Drive trữ cót 72 giờ, độ chính xác ±1 giây/ngày</li><li>Vỏ và dây bằng High-Intensity Titanium nhẹ hơn 30% so với thép không gỉ, đánh bóng Zaratsu sắc sảo</li><li>Tình trạng 98%, hộp sổ giấy bảo hành quốc tế đầy đủ</li></ul>',
        startPrice: 92000000,
        stepPrice: 1000000,
        buyNowPrice: 118000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 2 * DAY + 4 * HOUR,
        bidCountTarget: 7,
        photos: rotate(PHOTO_POOLS.watch, 1),
        appends: [
          '<p>Đã chụp thêm video macro chuyển động kim giây Spring Drive, bạn nào cần xem kỹ có thể nhắn ở mục Hỏi & Đáp.</p>',
        ],
        qa: [
          {
            asker: users.bidderVip,
            q: 'Đồng hồ sản xuất năm nào và còn bảo hành toàn cầu bao lâu ạ?',
            a: 'Thẻ mua tháng 08/2024 tại Tokyo, bảo hành quốc tế 5 năm đến 08/2029 bạn nhé.',
          },
        ],
      },
      {
        slug: 'samsung-s25-ultra',
        seller: users.sellerLegacy,
        categoryKey: 'phone',
        title: 'Samsung Galaxy S25 Ultra 1TB Titanium Jetblack Chính Hãng SSVN',
        shortDescription: 'Phiên bản dung lượng cao nhất 1TB, bút S-Pen tích hợp, camera zoom quang học 100x, mới kích hoạt 3 tuần.',
        fullDescription:
          '<p><strong>Samsung Galaxy S25 Ultra 1TB</strong> phân phối chính hãng Samsung Việt Nam, khung viền Titanium nguyên khối chống va đập.</p><ul><li>Màn hình Dynamic AMOLED 2X 6.9 inch phủ lớp chống phản chiếu thế hệ mới</li><li>Tặng kèm ốp lưng da chính hãng Samsung và củ sạc nhanh 45W</li><li>Không khóa mạng, không dính trả góp, khôi phục cài đặt gốc sạch sẽ</li></ul>',
        startPrice: 27000000,
        stepPrice: 400000,
        buyNowPrice: 36000000,
        autoExtend: true,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 2 * DAY + 14 * HOUR,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.phone, 2),
      },
      {
        slug: 'thinkpad-x1-carbon',
        seller: users.sellerMain,
        categoryKey: 'laptop',
        title: 'Lenovo ThinkPad X1 Carbon Gen 12 OLED 2.8K Core Ultra 7 32GB 1TB',
        shortDescription: 'Ultrabook doanh nhân vỏ sợi carbon siêu nhẹ 1.09kg, màn hình OLED 120Hz chuẩn màu, bàn phím gõ cực thích.',
        fullDescription:
          '<p><strong>ThinkPad X1 Carbon Gen 12</strong> trang bị chip Intel Core Ultra 7 có NPU AI, RAM 32GB LPDDR5x và SSD 1TB PCIe Gen 4.</p><ul><li>Màn hình 14 inch 2.8K OLED chống lóa 120Hz, 100% DCI-P3</li><li>Đạt độ bền tiêu chuẩn quân đội MIL-STD-810H, pin 57Wh dùng thực tế 10 tiếng</li><li>Fullbox, còn bảo hành Premier Support tận nơi 24 tháng</li></ul>',
        startPrice: 34000000,
        stepPrice: 500000,
        buyNowPrice: 45000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 3 * DAY + 6 * HOUR,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.laptop, 2),
      },
      {
        slug: 'tranh-son-dau-ha-noi',
        seller: users.sellerGallery,
        categoryKey: 'art',
        title: 'Tranh Sơn Dầu Nguyên Bản "Phố Cổ Chiều Thu" (80x100cm) Có Giấy Chứng Nhận',
        shortDescription: 'Tác phẩm sơn dầu trên toan linen sáng tác độc bản bởi họa sĩ Nguyễn Hoàng Lâm, kèm khung gỗ sồi tự nhiên.',
        fullDescription:
          '<p><strong>Tác phẩm "Phố Cổ Chiều Thu"</strong> kích thước 80x100cm (cả khung 92x112cm), chất liệu sơn dầu Old Holland trên toan bố Bỉ cao cấp.</p><ul><li>Tác phẩm độc bản duy nhất, có chữ ký trực tiếp của họa sĩ ở mặt trước và mặt sau</li><li>Kèm Giấy chứng nhận xuất xứ (Certificate of Authenticity) do Gallery cấp</li><li>Đóng thùng gỗ chống ẩm chuyên dụng khi vận chuyển liên tỉnh</li></ul>',
        startPrice: 18000000,
        stepPrice: 500000,
        buyNowPrice: 29000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 4 * DAY + 8 * HOUR,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.art, 0),
        appends: [
          '<p>Bổ sung ánh sáng trưng bày: Tranh phù hợp treo dưới đèn rọi nhiệt độ màu 3000K–3500K để nổi bật chiều sâu lớp màu vàng hổ phách.</p>',
        ],
        qa: [
          {
            asker: users.bidderPro,
            q: 'Mình ở Hà Nội có thể đến gallery xem tranh trực tiếp trước khi kết thúc phiên không?',
            a: 'Hoàn toàn được ạ, gallery mở cửa 9h–18h hàng ngày tại Ba Đình, bạn có thể ghé xem trực tiếp.',
          },
        ],
      },
      {
        slug: 'binh-gom-chu-dau',
        seller: users.sellerGallery,
        categoryKey: 'collectible',
        title: 'Bình Gốm Hút Lộc Men Rạn Vẽ Vàng 24K Thủ Công Nghệ Nhân Bát Tràng',
        shortDescription: 'Chế tác vuốt tay hoàn toàn, vẽ tay họa tiết tùng hạc diên niên bằng vàng 24K nung 3 lửa, phiên bản đánh số 04/15.',
        fullDescription:
          '<p><strong>Bình gốm nghệ thuật men rạn cổ vẽ vàng 24K</strong> cao 42cm, đường kính bụng 34cm, là phiên bản giới hạn chỉ sản xuất 15 tác phẩm có đánh số dưới đáy.</p><ul><li>Chất men rạn tự nhiên tinh tế, họa tiết vẽ tay tỉ mỉ từng nét lông chim hạc</li><li>Đi kèm đế gỗ hương nguyên khối và hộp lụa bảo quản sang trọng</li><li>Thích hợp trưng bày phòng khách, phòng trà hoặc làm quà tặng sưu tầm</li></ul>',
        startPrice: 12000000,
        stepPrice: 300000,
        buyNowPrice: 18500000,
        autoExtend: false,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 5 * DAY,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.collectible, 2),
      },
      {
        slug: 'bottega-veneta-bag',
        seller: users.sellerGallery,
        categoryKey: 'bag',
        title: 'Túi Xách Da Đan Thủ Công Intrecciato Messenger Màu Đen Ý',
        shortDescription: 'Túi đeo chéo da bê mềm dẻo đan thủ công tinh xảo, đựng vừa iPad Pro 13 inch, kèm túi dustbag và thẻ mua hàng.',
        fullDescription:
          '<p><strong>Túi Messenger da bê đan Intrecciato</strong> chế tác thủ công tại Ý với đường đan đều tay, phom túi mềm nhưng vẫn đứng dáng thanh lịch.</p><ul><li>Kích thước: 32 x 24 x 8 cm, ngăn chính rộng kèm ngăn khóa kéo bảo vệ laptop/tablet</li><li>Tình trạng: Lướt 98%, các góc da không sờn, khóa kim loại sáng bóng</li><li>Bao gồm dustbag cotton chính hãng và biên lai mua tại Milan</li></ul>',
        startPrice: 36000000,
        stepPrice: 500000,
        buyNowPrice: 49000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 5 * DAY + 12 * HOUR,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.bag, 0),
        qa: [
          {
            asker: users.bidderVip,
            q: 'Dây đeo vai có thể điều chỉnh độ dài tối đa bao nhiêu cm ạ?',
            a: null, // Unanswered so seller can test answering Q&A!
          },
        ],
      },
      {
        slug: 'beosound-a5-speaker',
        seller: users.sellerMain,
        categoryKey: 'audio',
        title: 'Loa Di Động Hi-Fi Bang & Olufsen Beosound A5 Nordic Weave',
        shortDescription: 'Loa không dây cao cấp bọc sợi giấy đan Bắc Âu và quai gỗ sồi tự nhiên, công suất 280W hỗ trợ AirPlay 2 & Tidal.',
        fullDescription:
          '<p><strong>Bang & Olufsen Beosound A5</strong> phiên bản Nordic Weave kết hợp hoàn hảo giữa âm thanh 360 độ uy lực và thiết kế nội thất Bắc Âu.</p><ul><li>4 củ loa khuếch đại độc lập tổng công suất 280W, tự động cân chỉnh âm học theo phòng</li><li>Pin tích hợp lên tới 12 giờ, mặt trên có sạc không dây Qi tiện lợi</li><li>Hàng chính hãng phân phối tại Việt Nam, đầy đủ hộp và phiếu bảo hành</li></ul>',
        startPrice: 22500000,
        stepPrice: 400000,
        buyNowPrice: 31000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 6 * DAY,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.audio, 3),
      },
      {
        slug: 'fujifilm-x100vi',
        seller: users.sellerLegacy,
        categoryKey: 'camera',
        title: 'Fujifilm X100VI Màu Bạc (Silver) 40MP IBIS Fullbox Ít Dùng',
        shortDescription: 'Máy ảnh street-photography đang cực hiếm, tích hợp 20 giả lập màu phim Fujifilm và chống rung thân máy IBIS.',
        fullDescription:
          '<p><strong>Fujifilm X100VI Silver</strong> cảm biến X-Trans CMOS 5 HR 40.2MP, giả lập phim Reala Ace nổi tiếng cùng kính ngắm lai OVF/EVF độc đáo.</p><ul><li>Tình trạng: 99%, mới chụp 850 shot, đã dán màn hình và gắn vòng adapter chống bụi</li><li>Phụ kiện: Hộp zin, dây đeo, cáp USB-C, hood vuông Haoge và nút bấm chụp đỏ</li><li>Hoạt động hoàn hảo, lấy nét nhanh, quay video 6.2K sắc nét</li></ul>',
        startPrice: 39000000,
        stepPrice: 500000,
        buyNowPrice: 48500000,
        autoExtend: true,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 3 * DAY + 18 * HOUR,
        bidCountTarget: 8,
        photos: rotate(PHOTO_POOLS.camera, 2),
        appends: [
          '<p>Bổ sung quà tặng: Tặng thêm 1 pin dự phòng chính hãng NP-W126S và half-case da bò màu nâu cổ điển.</p>',
        ],
      },
      {
        slug: 'new-balance-990v6',
        seller: users.sellerLegacy,
        categoryKey: 'sneaker',
        title: 'New Balance 990v6 Made in USA Grey Castlerock Size 42 Fullbox',
        shortDescription: 'Dòng Made in USA êm ái bậc nhất với đệm FuelCell + ENCAP, phối màu xám di sản dễ phối mọi trang phục.',
        fullDescription:
          '<p><strong>New Balance 990v6 Made in USA</strong> kết hợp da lộn heo cao cấp và lưới thoáng khí, mang lại cảm giác êm chân suốt cả ngày dài.</p><ul><li>Size EU 42 (US 8.5), mới 100% nguyên tag và hộp chính hãng nhập Mỹ</li><li>Đế FuelCell phản hồi lực tốt, hỗ trợ vòm chân tối ưu cho người đi bộ nhiều</li><li>Cam kết chính hãng 100%, phát hiện hàng giả hoàn tiền gấp đôi</li></ul>',
        startPrice: 4200000,
        stepPrice: 100000,
        buyNowPrice: 6500000,
        autoExtend: false,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 4 * DAY + 2 * HOUR,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.sneaker, 1),
      },
      {
        slug: 'niche-zero-grinder',
        seller: users.sellerMain,
        categoryKey: 'coffee',
        title: 'Máy Xay Cà Phê Đơn Liều Niche Zero 63mm Mazzer Conical Burr Trắng',
        shortDescription: 'Máy xay single-dose huyền thoại từ Anh Quốc, lưỡi côn Mazzer 63mm gần như không đọng bột, phù hợp Espresso & Pour-over.',
        fullDescription:
          '<p><strong>Niche Zero White (220V EU/VN)</strong> là lựa chọn hàng đầu cho home barista nhờ thiết kế nhỏ gọn, xay cực êm và độ giữ bột gần bằng 0.</p><ul><li>Lưỡi xay thép cứng Mazzer Kony 63mm mới xay khoảng 12kg hạt rang vừa</li><li>Chỉnh cỡ xay vô cấp mượt mà từ Turkish, Espresso tới V60/French Press</li><li>Fullbox gồm cốc đong inox 58mm, nắp gỗ sồi tự nhiên và chổi vệ sinh</li></ul>',
        startPrice: 13500000,
        stepPrice: 250000,
        buyNowPrice: 18500000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 6 * DAY + 5 * HOUR,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.coffee, 2),
        qa: [
          {
            asker: users.bidderPro,
            q: 'Máy dùng điện 220V cắm trực tiếp ở Việt Nam hay cần biến áp vậy shop?',
            a: 'Bản xuất thị trường châu Âu dùng trực tiếp điện 220V–240V của Việt Nam, không cần đổi nguồn bạn nhé.',
          },
        ],
      },
      {
        slug: 'tudor-black-bay-58',
        seller: users.sellerGallery,
        categoryKey: 'watch',
        title: 'Tudor Black Bay 58 Navy Blue 39mm M79030B-0001 Fullset',
        shortDescription: 'Đồng hồ lặn cổ điển size 39mm cực dễ đeo, bộ máy In-House MT5402 trữ cót 70 giờ chứng nhận COSC.',
        fullDescription:
          '<p><strong>Tudor Black Bay 58 Navy Blue</strong> sở hữu tỷ lệ vỏ 39mm mỏng 11.9mm gợi nhớ các mẫu đồng hồ lặn thập niên 1950.</p><ul><li>Bộ máy In-house Calibre MT5402 đạt chuẩn Chronometer COSC, chống nước 200m</li><li>Tình trạng 97%, có vài vết xước dăm nhẹ ở khóa dây thép do sử dụng hàng ngày</li><li>Đầy đủ hộp, sổ, thẻ bảo hành chính hãng Tudor</li></ul>',
        startPrice: 64000000,
        stepPrice: 1000000,
        buyNowPrice: 79000000,
        autoExtend: true,
        startOffsetMs: -2 * DAY,
        endOffsetMs: 8 * DAY,
        bidCountTarget: 6,
        photos: rotate(PHOTO_POOLS.watch, 2),
      },
      {
        slug: 'asus-rog-zephyrus-g16',
        seller: users.sellerLegacy,
        categoryKey: 'laptop',
        title: 'ASUS ROG Zephyrus G16 2025 OLED 240Hz RTX 4080 32GB 2TB Nhôm CNC',
        shortDescription: 'Laptop đồ họa & gaming mỏng nhẹ nhất phân khúc vỏ nhôm CNC nguyên khối, màn hình Nebula OLED 240Hz.',
        fullDescription:
          '<p><strong>ASUS ROG Zephyrus G16</strong> kết hợp vẻ ngoài tối giản thanh lịch với sức mạnh GPU NVIDIA GeForce RTX 4080 12GB GDDR6.</p><ul><li>Màn hình ROG Nebula OLED 16 inch 2.5K 240Hz, hỗ trợ G-SYNC và Pantone Validated</li><li>Hệ thống 6 loa Dolby Atmos ấn tượng, tản nhiệt buồng hơi kết hợp keo kim loại lỏng</li><li>Tình trạng 99%, đầy đủ hộp, sạc 240W zin và sạc phụ Type-C 100W</li></ul>',
        startPrice: 54000000,
        stepPrice: 800000,
        buyNowPrice: 68000000,
        autoExtend: true,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 9 * DAY,
        bidCountTarget: 5,
        photos: rotate(PHOTO_POOLS.laptop, 3),
        qa: [
          {
            asker: users.bidderVip,
            q: 'Máy còn bảo hành chính hãng ASUS Việt Nam không ạ?',
            a: null, // Unanswered for Seller testing
          },
        ],
      },
      {
        slug: 'den-ban-bauhaus',
        seller: users.sellerGallery,
        categoryKey: 'furniture',
        title: 'Đèn Bàn Thiết Kế Bauhaus Chụp Kính Opal Thổi Tay Chân Thép Chrome',
        shortDescription: 'Đèn bàn nội thất phong cách Bauhaus tối giản, ánh sáng ấm dịu không chói mắt cho góc làm việc và phòng ngủ.',
        fullDescription:
          '<p><strong>Đèn bàn Bauhaus Opal</strong> chế tác với chao kính trắng sữa thổi thủ công cho ánh sáng tán đều mềm mại cùng thân thép mạ chrome sáng gương.</p><ul><li>Chiều cao 38cm, đường kính chao 24cm, công tắc dimmer xoay điều chỉnh độ sáng mượt mà</li><li>Đi kèm bóng LED E27 CRI 95+ ánh sáng vàng ấm 2700K</li><li>Hàng trưng bày showroom tình trạng như mới 100%</li></ul>',
        startPrice: 4800000,
        stepPrice: 150000,
        buyNowPrice: 7500000,
        autoExtend: false,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 10 * DAY,
        bidCountTarget: 0,
        photos: rotate(PHOTO_POOLS.furniture, 2),
      },
      {
        slug: 'an-ban-sach-artbook',
        seller: users.sellerMain,
        categoryKey: 'collectible',
        title: 'Bộ Ấn Bản Artbook Kiến Trúc Đông Dương Bìa Vải Bố Đánh Số Giới Hạn',
        shortDescription: 'Sách ảnh kiến trúc khổ lớn in giấy mỹ thuật Nhật Bản, bìa vải bố ép kim, kèm 3 bản vẽ mặt đứng khổ A3.',
        fullDescription:
          '<p><strong>Tuyển tập Artbook Kiến Trúc Đông Dương</strong> dày 360 trang in màu chất lượng cao, tổng hợp hơn 200 công trình di sản tại Hà Nội, Sài Gòn và Huế.</p><ul><li>Phiên bản sưu tầm đánh số #088/300, có hộp cứng trượt bảo vệ</li><li>Tình trạng mới 99%, nguyên vẹn 3 tờ bản vẽ kiến trúc khổ lớn gấp kèm</li><li>Phù hợp cho kiến trúc sư, nhà thiết kế và người yêu lịch sử đô thị</li></ul>',
        startPrice: 2800000,
        stepPrice: 100000,
        buyNowPrice: 4900000,
        autoExtend: true,
        startOffsetMs: -1 * DAY,
        endOffsetMs: 11 * DAY,
        bidCountTarget: 0,
        photos: rotate(PHOTO_POOLS.collectible, 0),
        qa: [
          {
            asker: users.bidderPro,
            q: 'Sách song ngữ Việt - Anh hay chỉ tiếng Việt vậy shop?',
            a: null, // Unanswered for Seller testing
          },
        ],
      },
    ];

    const createdActiveProducts = new Map();

    for (const def of productDefs) {
      const existing = await db('products')
        .where({ title: def.title, status: 'active' })
        .andWhere('end_time', '>', new Date(now))
        .first();

      if (existing) {
        summary.activeProductsSkipped += 1;
        createdActiveProducts.set(def.slug, { id: existing.id, def, existing: true });
        continue;
      }

      const startTime = new Date(now + def.startOffsetMs);
      const endTime = new Date(now + def.endOffsetMs);
      const bidCount = def.bidCountTarget;
      const finalPrice = bidCount > 0 ? def.startPrice + (bidCount - 1) * def.stepPrice : def.startPrice;

      const productId = await db.transaction(async (trx) => {
        const [prod] = await trx('products')
          .insert({
            seller_id: def.seller.id,
            category_id: catIds[def.categoryKey],
            title: def.title,
            short_description: def.shortDescription,
            full_description: def.fullDescription,
            start_price: def.startPrice,
            current_price: finalPrice,
            step_price: def.stepPrice,
            buy_now_price: def.buyNowPrice || null,
            auto_extend: Boolean(def.autoExtend),
            start_time: startTime,
            end_time: endTime,
            status: 'active',
            bid_count: bidCount,
          })
          .returning('id');

        const pid = typeof prod === 'object' ? prod.id : prod;

        // Product images (3-4 photos each)
        const imageRows = def.photos.map((url, idx) => ({
          product_id: pid,
          image_url: url,
          alt_text: `${def.title} - ảnh ${idx + 1}`,
          is_thumbnail: idx === 0,
          position: idx + 1,
        }));
        await trx('product_images').insert(imageRows);

        // Chronological bids (5..9 bids when bidCount > 0)
        if (bidCount > 0) {
          const spanMs = Math.max(10 * MINUTE, Math.min(now - startTime.getTime() - 2 * MINUTE, 2 * DAY));
          for (let i = 0; i < bidCount; i += 1) {
            const bidder = activeBidders[i % activeBidders.length];
            const bidPrice = def.startPrice + i * def.stepPrice;
            const bidTime = new Date(now - spanMs + Math.floor(((i + 1) / (bidCount + 1)) * spanMs));
            await trx('bids').insert({
              product_id: pid,
              bidder_id: bidder.id,
              bid_price: bidPrice,
              is_auto: i > 0 && i % 3 === 0,
              created_at: bidTime,
            });
            summary.bidsInserted += 1;
          }
        }

        // Appended descriptions (append-only timeline)
        if (Array.isArray(def.appends)) {
          for (let i = 0; i < def.appends.length; i += 1) {
            await trx('product_append_descriptions').insert({
              product_id: pid,
              content: def.appends[i],
              created_by: def.seller.id,
              created_at: new Date(now - (def.appends.length - i) * 3 * HOUR),
            });
            summary.appendedDescriptionsInserted += 1;
          }
        }

        // Q&A threads
        if (Array.isArray(def.qa)) {
          for (const item of def.qa) {
            const [qRow] = await trx('questions')
              .insert({
                product_id: pid,
                buyer_id: item.asker.id,
                question_text: item.q,
                created_at: new Date(now - 5 * HOUR),
              })
              .returning('id');
            summary.questionsInserted += 1;
            const qid = typeof qRow === 'object' ? qRow.id : qRow;

            if (item.a) {
              await trx('answers').insert({
                question_id: qid,
                seller_id: def.seller.id,
                answer_text: item.a,
                created_at: new Date(now - 4 * HOUR),
              });
              summary.answersInserted += 1;
            }
          }
        }

        // Proxy auto-bid setup
        if (def.setupAutoBid) {
          await trx('auto_bids')
            .insert({
              product_id: pid,
              bidder_id: users.bidderVip.id,
              max_price: finalPrice + 4 * def.stepPrice,
              created_at: new Date(now - 30 * MINUTE),
            })
            .onConflict(['product_id', 'bidder_id'])
            .merge({ max_price: finalPrice + 4 * def.stepPrice });
          summary.autoBidsUpserted += 1;
        }

        return pid;
      });

      summary.activeProductsCreated += 1;
      createdActiveProducts.set(def.slug, { id: productId, def, existing: false });
    }

    // 4. Seed Watchlists
    const watchSlugs = ['leica-q3', 'omega-speedmaster', 'iphone-16-pro-max', 'macbook-pro-m4-max', 'grand-seiko-snowflake', 'fujifilm-x100vi'];
    const watchUsers = [users.bidderDefault, users.bidderVip, users.sellerMain];
    for (const u of watchUsers) {
      for (const slug of watchSlugs.slice(0, 4)) {
        const entry = createdActiveProducts.get(slug);
        if (!entry || String(entry.def.seller.id) === String(u.id)) continue;
        await db('watchlists')
          .insert({ user_id: u.id, product_id: entry.id })
          .onConflict(['user_id', 'product_id'])
          .ignore();
        summary.watchlistsUpserted += 1;
      }
    }

    // 5. Seed Pending Unrated Bid Requests (for Seller Console testing)
    const bidReqPairs = [
      { slug: 'omega-speedmaster', bidder: users.bidderNew, msg: 'Chào shop, mình là người chơi đồng hồ mới tạo tài khoản, cam kết thanh toán nhanh trong 2 giờ nếu thắng phiên.' },
      { slug: 'iphone-16-pro-max', bidder: users.bidderNew, msg: 'Xin phép người bán cho mình tham gia đấu giá chiếc iPhone 16 Pro Max này ạ.' },
    ];
    for (const pair of bidReqPairs) {
      const entry = createdActiveProducts.get(pair.slug);
      if (!entry) continue;
      await db('bid_requests')
        .insert({
          product_id: entry.id,
          bidder_id: pair.bidder.id,
          status: 'pending',
          message: pair.msg,
        })
        .onConflict(['product_id', 'bidder_id'])
        .ignore();
      summary.bidRequestsUpserted += 1;
    }

    // 6. Seed 1 Pending Seller Upgrade Request (for Admin Console testing)
    const existingUpgrade = await db('user_upgrade_requests')
      .where({ user_id: users.bidderPro.id, status: 'pending' })
      .first();
    if (!existingUpgrade) {
      await db('user_upgrade_requests').insert({
        user_id: users.bidderPro.id,
        status: 'pending',
      });
      summary.upgradeRequestsInserted += 1;
    }

    // 7. Seed 1 Fresh Ended Product with Active Order Fulfillment + Chat (for Order Workflow demo)
    const demoOrderTitle = 'Tai nghe Sony WH-1000XM5 Midnight Blue Chính Hãng (Phiên Demo Hoàn Tất Đơn)';
    const existingDemoProd = await db('products').where({ title: demoOrderTitle }).first();
    if (!existingDemoProd) {
      await db.transaction(async (trx) => {
        const buyer = users.bidderDefault; // bidder@example.com
        const seller = users.sellerMain; // seller@example.com
        const startPrice = 5200000;
        const stepPrice = 200000;
        const winPrice = 6000000;

        const [prod] = await trx('products')
          .insert({
            seller_id: seller.id,
            category_id: catIds.audio,
            title: demoOrderTitle,
            short_description: 'Phiên đấu giá vừa kết thúc để trải nghiệm trực tiếp quy trình Hoàn tất đơn hàng 4 bước và Chat.',
            full_description:
              '<p><strong>Sony WH-1000XM5 Midnight Blue</strong> chống ồn chủ động hàng đầu, đầy đủ hộp đựng vải cứng, cáp sạc và cáp 3.5mm zin.</p><ul><li>Tình trạng đẹp 99%, pin sử dụng liên tục 30 giờ</li><li>Bảo hành chính hãng Sony Việt Nam</li></ul>',
            start_price: startPrice,
            current_price: winPrice,
            step_price: stepPrice,
            buy_now_price: 7500000,
            auto_extend: true,
            start_time: new Date(now - 3 * DAY),
            end_time: new Date(now - 2 * HOUR),
            status: 'ended',
            bid_count: 5,
          })
          .returning('id');
        const pid = typeof prod === 'object' ? prod.id : prod;

        await trx('product_images').insert(
          PHOTO_POOLS.audio.slice(0, 3).map((url, idx) => ({
            product_id: pid,
            image_url: url,
            alt_text: `${demoOrderTitle} - ảnh ${idx + 1}`,
            is_thumbnail: idx === 0,
            position: idx + 1,
          }))
        );

        const bidSequence = [
          { bidder: users.bidderVip, price: 5200000 },
          { bidder: buyer, price: 5400000 },
          { bidder: users.bidderPro, price: 5600000 },
          { bidder: users.bidderVip, price: 5800000 },
          { bidder: buyer, price: 6000000 },
        ];
        for (let i = 0; i < bidSequence.length; i += 1) {
          await trx('bids').insert({
            product_id: pid,
            bidder_id: bidSequence[i].bidder.id,
            bid_price: bidSequence[i].price,
            is_auto: false,
            created_at: new Date(now - (10 - i) * HOUR),
          });
          summary.bidsInserted += 1;
        }

        const [orderRow] = await trx('orders')
          .insert({
            product_id: pid,
            seller_id: seller.id,
            buyer_id: buyer.id,
            total_price: winPrice,
            status: 'awaiting_payment_details',
          })
          .returning('id');
        const orderId = typeof orderRow === 'object' ? orderRow.id : orderRow;

        await trx('order_chats').insert([
          {
            order_id: orderId,
            sender_id: seller.id,
            message: 'Chúc mừng bạn đã thắng phiên đấu giá Sony WH-1000XM5! Bạn gửi giúp mình hóa đơn chuyển khoản và địa chỉ nhận hàng ở Bước 1 nhé.',
            created_at: new Date(now - 90 * MINUTE),
          },
          {
            order_id: orderId,
            sender_id: buyer.id,
            message: 'Cảm ơn shop, mình đang chuẩn bị chuyển khoản và tải ảnh biên lai lên ngay đây ạ.',
            created_at: new Date(now - 60 * MINUTE),
          },
        ]);

        summary.demoOrdersCreated += 1;
      });
    }

    console.log('SEED_COMPLETE:', JSON.stringify(summary, null, 2));
  } finally {
    await destroy();
  }
}

main().catch((err) => {
  console.error('SEED_FAILED:', err);
  process.exit(1);
});
