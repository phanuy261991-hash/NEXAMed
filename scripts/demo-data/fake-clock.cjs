/**
 * CHỈ DÙNG ĐỂ DỰNG DỮ LIỆU MẪU: nạp vào một tiến trình API PHỤ (không phải API đang phục vụ người dùng) để `new Date()`/`Date.now()` trả về
 * một mốc quá khứ, nhờ đó các mốc do máy chủ tự ghi (giờ duyệt kết quả xét nghiệm, giờ ký đơn, giờ đo sinh hiệu...) rơi đúng ngày khám cũ.
 * Mốc giả đọc từ tệp JSON `FAKE_CLOCK_FILE` = { "fakeMs": <mốc giả>, "realMs": <mốc thật lúc đặt> }; thời gian vẫn trôi bình thường từ mốc đó.
 *
 *   FAKE_CLOCK_FILE=/đường/dẫn/clock.json NODE_ENV=production PORT=3002 node --require ./scripts/demo-data/fake-clock.cjs apps/api/dist/main.js
 */
const fs = require('node:fs');

const FILE = process.env.FAKE_CLOCK_FILE;
const RealDate = Date;
let cache = { at: 0, offset: 0 };

function offset() {
  const t = RealDate.now();
  if (t - cache.at > 100) {
    let next = 0;
    try {
      const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      if (Number.isFinite(j.fakeMs) && Number.isFinite(j.realMs)) next = j.fakeMs - j.realMs;
    } catch { /* chưa có tệp: dùng giờ thật */ }
    cache = { at: t, offset: next };
  }
  return cache.offset;
}

class FakeDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(RealDate.now() + offset());
    else super(...args);
  }
  static now() { return RealDate.now() + offset(); }
}

if (FILE) globalThis.Date = FakeDate;
