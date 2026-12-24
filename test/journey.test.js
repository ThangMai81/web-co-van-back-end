const test = require("node:test");
const assert = require("node:assert/strict");
const { programYear, buildJourney, isSlug } = require("../src/utils/journey");

const programs = [
  { slug: "fansipan-t12", title: "Fansipan - Tháng 12/2026", schedule: "10/12/2026 – 13/12/2026", category: "leo-nui", status: "past" },
  { slug: "kinabalu", title: "Kinabalu", schedule: "Đã diễn ra tháng 7/2026", category: "leo-nui" },
  { slug: "trai-he", title: "Trại Hè 2027", schedule: "15/06/2027 - 20/06/2027", category: "trai-he" },
  { slug: "workshop", title: "Workshop", schedule: "19h00 Thứ 5 hàng tuần", category: "workshop" },
];

test("năm của chương trình", () => {
  assert.equal(programYear(programs[0]), 2026);
  assert.equal(programYear(programs[3]), null);
  // 1/1/2027 giờ Việt Nam vẫn là 31/12 theo UTC.
  assert.equal(programYear({ dateStart: "2026-12-31T18:00:00Z" }), 2027);
});

test("gửi đăng ký không bị tính là đã đi; đã đi thì thắng đăng ký", () => {
  const trips = buildJourney({
    programs,
    members: [{ programSlug: "kinabalu" }],
    inquiries: [
      { concernDetail: "Hỏi về: chương trình Kinabalu" },
      { concernDetail: "Hỏi về: chương trình Trại Hè 2027\nNgày mong muốn: x" },
      { concernDetail: "Hỏi về: chuyến leo núi tiếp theo" },
      { concernDetail: "Hỏi về: chương trình Fansipan - Tháng 12/2026" },
      {},
    ],
  });
  assert.deepEqual(trips.map((t) => [t.programSlug, t.status]), [["kinabalu", "joined"], ["trai-he", "registered"]]);
});

test("slug hợp lệ", () => {
  for (const ok of ["leo-nui", "trai-he-khai-tam-2027"]) assert.ok(isSlug(ok));
  for (const bad of ["", "A b", "-x", { $ne: null }, null, "a".repeat(121)]) assert.ok(!isSlug(bad));
});
