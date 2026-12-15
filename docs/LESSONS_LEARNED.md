# LESSONS_LEARNED.md — luật đang hiệu lực

- **18/11/2026 — Kiểm kê 05/11:** mốc cuối ngày VN = `2026-11-05 17:00:00` UTC; chỉ sửa 87 mã có trong file, cộng/trừ giao dịch sau mốc và giữ nguyên mã ngoài file. OTB01 −42 đã được CEO xác nhận. Quyền xác nhận vượt tồn dùng thời hạn tuyệt đối và đọc DB khi thao tác, không nâng role.

Đọc file này trước khi code (RULE 3). **Cố tình ngắn**: mỗi bài học 1–3 dòng,
đủ để không lặp lỗi. Cần diễn giải đầy đủ (bối cảnh, số liệu, cách fix từng
bước) thì mở đúng mục trong
[archive/LESSONS_2026-05_2026-08.md](archive/LESSONS_2026-05_2026-08.md).

> **Vì sao gọn:** bản cũ phình 63 → 661 dòng (~14.000 token) và bị nạp lại mỗi
> phiên → phiên nào cũng chậm dần. Gọn hoá 15/08/2026. **Thêm bài học mới thì
> viết 1–3 dòng vào đây + diễn giải dài vào archive**, đừng để file này phình lại.

---

## 🔢 Tiền & giá vốn

- **Tiền LUÔN là số nguyên đồng.** Ô nhập `type="number"` + `v-model.number` coi
  dấu chấm là dấu thập phân → gõ `94.250` kiểu VN ra **94,25đ** (chia 1000). Đã
  làm sai công nợ NCC + giá vốn registry + lãi gộp (phiếu NK-202608-016, 11/08).
  Backend `validateItem` giờ chặn; đừng bỏ chặn đó.
- **Giá vốn `1,00đ` tròn = HÀNG TẶNG cố ý**, không phải lỗi — backend chặn
  `unitCost > 0` nên người nhập không ghi được 0. Đừng "sửa" thành giá đầy đủ:
  lãi gộp 100% của hàng tặng là đúng. Chia-1000 thì số lẻ khớp giá thật ÷ 1000.
- **Nguồn giá vốn chuẩn = cost registry `products.cost_price` trong CRM**, KHÔNG
  tin Excel MISA; lệch >5% thì cảnh báo, đừng tự ghi đè.
- **Lô thiếu `import_cost` là mìn:** `fifo-service.ts` coi null là **0** → bán ra
  ghi giá vốn 0 → lãi gộp thổi phồng bằng cả doanh thu. Truy quét định kỳ:
  `import_cost IS NULL` · `import_cost <> round(import_cost)` ·
  `import_cost < 10% giá bán thấp nhất`.
- **Doanh thu tính lãi gộp dùng số CÓ VAT** (registry đã gồm VAT đầu vào).
- **SQL parameter không dùng chung cho cột khác kiểu.** Một `$n` gán đồng thời
  vào `numeric` và `double precision` gây PostgreSQL `42P08`; tách placeholder
  hoặc cast tường minh, và luôn bọc script sửa production trong transaction.

## 📦 Tồn kho

- **`products.total_stock` là cột LƯU SẴN** — sale-app đọc nó, không tính sống từ
  lô. Mọi thao tác đụng lô **phải resync**. Đối soát bắt buộc trả **0 dòng**:
  `total_stock <> SUM(lô active)`.
- Chỉ lô **`status='active'`** được tính vào tồn và được FIFO cấp hàng. Lô
  `expired`/`recalled` là hàng **vô hình** với toàn hệ thống.
- **Kiểm kê "đầu ngày" phải cộng/trừ giao dịch trong ngày**, áp thẳng số kiểm sẽ
  xoá phiếu nhập vừa nhập + cộng lại hàng đã bán. Lệch lớn → hỏi anh Philip.
- **Nạp kiểm kê phải zero/dọn lô cũ trước** khi thêm lô đếm mới, tránh cộng dồn.
- **Trùng mã lô + CÙNG HSD → gộp vào lô đang có** (giá vốn = TB gia quyền theo
  tồn còn lại). HSD khác → chặn, đó là 2 lô khác nhau thật. Chặn cứng như trước
  làm thủ kho bịa mã (`L027844A`, `1440326AB`) → 1 lô hàng thật bị xẻ nhiều mã.
- **"Vừa kiểm kê xong lại lệch" → nghi CODE trước, đừng nghi người kiểm.**

## 🕐 Ngày tháng (đọc kèm mục LUẬT MÚI GIỜ trong CLAUDE.md)

- Cột `@db.Date` phải ghi `new Date('YYYY-MM-DDT00:00:00Z')` — **có `Z`**. Gắn
  `+07:00` thành 17:00Z hôm trước → Postgres cắt DATE **lùi 1 ngày**.
- **Validate khoảng năm 2000–2100 ở backend.** Browser cho gõ năm 2 chữ số:
  HSD `0029` (đúng ra 2029) làm cron đánh lô `expired` ngay đêm nhập → **262 hộp
  MH_01 biến mất khỏi kho**, sale báo hết hàng dù kho còn hàng (13–14/08).
- Ngày mặc định đừng dùng `new Date()` trơ cho cột `@db.Date`: tạo lúc 1–7h sáng
  VN sẽ ghi **lùi 1 ngày** (có thể lùi sang tháng trước). Dùng `vnTodayDateOnly()`.
- Lọc khoảng ngày: BE `new Date(from+'T00:00:00')` và `new Date(to+'T23:59:59')`;
  FE tự format từ `getFullYear/getMonth/getDate`, **đừng `toISOString()`**.
- Anchor "N ngày qua" phải tính từ **00:00 hôm nay giờ VN**, không phải "lúc này".

## 🔐 Quyền

- **Tách "quyền xem phạm vi" khỏi "quyền xem tiền".** Đừng nâng ai lên `admin`
  chỉ để cho xem thêm đơn — admin kéo theo giá vốn/lãi gộp. Dùng cờ
  `users.can_view_all_orders`.
- Cờ nằm trong JWT → **đổi cờ trong DB thì user phải đăng xuất/đăng nhập lại**.
  Luôn dặn anh Philip việc này.
- Phiếu nhập đã chốt: `PATCH /imports/:id` chỉ mở field **không tham gia số học**
  (mã lô, NSX, HSD, số HĐ, ghi chú, ngày nhập). Số lượng/giá vốn bất biến.

## 🏷️ Dữ liệu & vocabulary

- Status đơn là **`shipping` / `completed`**, KHÔNG phải `shipped`/`paid`. Nguồn
  chuẩn: `ORDER_STATUSES` trong `order-service.ts`. Hardcode sai từng làm
  dashboard ra **doanh số 0** dù có đơn (17/07). Dashboard trắng ≠ thiếu data.
- Hiển thị catalog do **`hasSales`** quyết định, KHÔNG phải `status`. Có tồn thì
  auto hiện. Nhưng `status='discontinued'` vẫn bị loại khỏi báo cáo tồn + cảnh
  báo tồn thấp → bật bán lại phải sửa **cả hai**.
- Đừng nhầm `contact.assignedUserId` (ai chăm KH) với `order.assignedSaleId` (ai
  chốt đơn) — từng làm DS nhân viên sai 92%.
- Tạo user mới **phải check trùng TÊN**, không chỉ email — trùng tên chia đôi
  doanh số.

## 🧪 Verify (đây là chỗ hay ăn đòn nhất)

- **`tsc --noEmit` sạch KHÔNG phải bằng chứng.** Repo chưa `prisma generate` nên
  type Prisma suy biến thành `any` — sai kiểu ở tầng query lọt hết. `batchId:
  { not: null }` (cột bắt buộc) từng làm **GET /imports/:id trả 500 với MỌI
  phiếu** mà tsc báo 0 lỗi.
- Test endpoint phải **assert `status === 200`** trước khi assert nội dung.
  `data?.x || []` biến lỗi 500 thành mảng rỗng im lặng.
- Luôn có 1 ca **"đường đi bình thường vẫn chạy"**, không chỉ ca tính năng mới.
- **"Push xong" ≠ "đã deploy".** Verify TỪNG dịch vụ bằng cách tải artefact
  production về: route mới trả 401 (route ảo trả 404 để đối chứng) · bundle FE
  grep chuỗi mới. Vercel `crm-halo` đã từng **bỏ sót 1 push** 13 phút.
  ⚠️ Vercel trả **200 + index.html** cho file `/assets/` không tồn tại (SPA
  rewrite) → grep nội dung, đừng tin mã 200.
- Khi test fail, **đọc log backend**: `PrismaClientValidationError` hiện rõ ở đó
  dù HTTP chỉ trả 500 chung chung.

## 🎨 UI

- **Đừng đặt class trùng utility Tailwind cho thẻ HTML:** `class="grid"` biến
  `<table>` thành CSS grid → `colspan`/`colgroup` vô nghĩa. Check
  `getComputedStyle().display === 'table'`.
- Nhãn theo `type` dùng **MAP, không ternary** — ternary 2 nhánh làm loại thứ 3
  hiện sai nhãn.
- Chứng từ A4: chữ ký bị cắt do height cứng + `overflow:hidden` + flex shrink →
  `flex:none`, nén vừa 297mm, verify bằng đo DOM.
- PWA `autoUpdate`: sau deploy phải dặn anh **hard-refresh 1 lần**.

## ⚙️ Quy trình

- **AMIS Kế toán khác meInvoice:** token AMISKT dùng ClientID của đúng sản phẩm
  AMIS Kế toán + access_code lấy trong Actapp + org_company_code. MISA có thể
  nhúng lại access_code sai vào ErrorMessage → luôn che secret trước khi log/trả lỗi.
- **1 việc / 1 phiên.** Phiên dài làm mọi lượt sau chậm dần vì phải nạp lại toàn
  bộ hội thoại. Xong 1 việc → `/clear`.
- `main` và `feature/sale-app-nhom1` **đã DIVERGED**: backend + CRM → `feature`;
  sale-app → phải tới `main` (cherry-pick).
- **“Push online” phải làm thẳng ở repo thật `~/dev/zalo-crm/CRM-Med-main`.**
  Không deploy từ workspace Desktop không có `.git`; test 1 lần, push feature,
  cherry-pick sale-app sang main, rồi verify đúng 1 chu kỳ Render/Vercel.
  Nếu buộc clone tạm: tránh `--shared` hoặc đặt lại GitHub origin ngay; không
  symlink `node_modules` cho Vite vì `.vite-temp` có thể lỗi EPERM.
- Script sửa dữ liệu production: **dry-run trước · backup ra `scripts/backups/`
  · idempotent · verify sau khi ghi**. Lọc theo **ĐIỀU KIỆN**, đừng lọc theo
  prefix mã — script 3/8 lọc `KK20260803-*` nên bỏ sót 26 lô của kiểm kê 14/07.
- Người dùng báo lỗi kèm danh sách sản phẩm → **đó không phải danh sách SP lỗi**.
  Một dòng hàng thiếu tồn là **cả đơn tắc**, nên họ kể tên hết cả đơn.
- Sửa 1 cột dữ liệu → **kiểm hệ quả dây chuyền**: cron nào đọc nó, cột lưu sẵn
  nào phái sinh từ nó, báo cáo nào dùng nó.
- **Mã API cho người ngoài app: khoá phạm vi theo `userId`, KHÔNG theo `role`.**
  Đức là admin — nếu mã "mượn" quyền role thì đọc luôn khách cả công ty + giá vốn.
  Namespace `/api/ext/v1` bắt buộc `assignedUserId = ctx.userId` + whitelist field.
- **Kiểm chứng SQL: cột Prisma là `timestamp without time zone` (naive UTC).**
  So sánh với literal có offset (`'2026-07-16 00:00:00+07'`) thì Postgres quy đổi
  theo TZ *phiên psql* → lệch 7h, ra số sai. Muốn mốc 00:00 giờ VN thì viết literal
  naive đã trừ 7h (`'2026-07-15 17:00:00'`), hoặc `col AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'`.
- **Lọc phạm vi phải ở BACKEND — comment "frontend ẩn rồi" là không đủ.**
  `/contacts/export` lọc member đúng kèm ghi chú "frontend ẩn KH khác", nhưng
  frontend không hề lọc và list/detail/pipeline thì quên → mọi user CRM đọc được
  khách cả công ty (fix 24/8/2026, `modules/contacts/contact-scope.ts`).
- **Ép phạm vi SAU khi build xong `where`.** Route nào có
  `if (assignedUserId) where.assignedUserId = <query>` mà ép phạm vi trước thì
  member chỉ cần truyền `?assignedUserId=<người khác>` là ghi đè được (export dính thật).
- **Chậm là do gọi nhiều lần, không phải do code chậm.** Đo 25/8/2026: mỗi lần
  gọi API tới Singapore ~85ms, app không cache → mỗi lần chuyển màn trả giá lại
  từ đầu. Giữ màn bằng `<KeepAlive>` + làm mới ngầm cắt 58% thời gian chờ.
- **Deep-link vào màn đang `<KeepAlive>` phải đồng bộ lại `route.query`.** Chỉ đọc
  query lúc setup làm lần bấm nhân viên thứ hai vẫn giữ bộ lọc người trước; khởi
  tạo từ query cho lần đầu và watch `route.fullPath` cho các lần quay lại.
- **`include` của Prisma kéo về TOÀN BỘ cột.** Danh sách đơn từng chở 73 cột/đơn
  (ghi chú, lý do huỷ, ảnh giao hàng) — đổi sang `select` giảm 37% dữ liệu.
- **`nulls last` trong orderBy làm Postgres bỏ index.** Cùng truy vấn: 36,7ms quét
  toàn bảng → 0,2ms dùng index sau khi bỏ `nulls last` + khai index đúng chiều sắp xếp.
- **Trước khi tối ưu phải ĐO.** Nghi Vercel là nút thắt (đo lần đầu +250ms), giữ
  kết nối đo lại thì gần bằng nhau — nút thắt thật nằm ở chỗ khác. Nếu tin số đo
  đầu tiên thì đã đi sửa nhầm chỗ.
- **`errorResponseBuilder` của @fastify/rate-limit: hình dạng trả về quyết định cả
  status lẫn body.** Plugin `throw` thẳng thứ hàm này trả ra và lỗi đó KHÔNG đi qua
  `setErrorHandler` của app: object thuần `{ error }` → HTTP **500**; `new Error(msg)`
  + `statusCode` → 429 nhưng body `{ error:'Too Many Requests', message: <câu Việt> }`
  nên frontend (đọc `data.error`) vẫn hiện chữ Anh. Đúng là `{ statusCode: 429, error }`
  (đo 25/8/2026 ở `/api/v1/tax-lookup`) — đổi thì phải bấm thử vượt hạn mức lại.
- **API ngoài chỉ được ĐIỀN GIÚP, không được chặn.** Nút tra cứu MST (VietQR) hỏng,
  quá tải hay mất mạng thì form vẫn phải gửi được như cũ; header `x-ratelimit-limit: 2`
  của họ cũng không phản ánh thực tế (4 lượt song song vẫn qua) → cứ cache + lỗi mềm,
  đừng thiết kế dựa vào hạn mức nhà cung cấp công bố.
- **Endpoint map tay response thì `select` thêm cột là vô nghĩa.**
  `PUT /sale-app/customers/:id` build lại object snake_case bằng tay → thêm
  `assignedUser` vào `select` mà quên thêm vào khối `return` là FE không bao giờ
  thấy (25/8/2026). Sửa response shape phải xem CẢ `select` lẫn chỗ map.
- **Chặn phạm vi phải chặn ở endpoint GHI, không chỉ ở endpoint TÌM.** Ẩn khách khỏi
  ô tìm kiếm là chưa đủ: ai biết `contactId` (đơn cũ, F12) vẫn POST được đơn. Luật
  "khách của ai người ấy lên đơn" (25/8/2026) phải cắm ở 3 chỗ: search + POST /orders
  + PUT /customers (đổi người phụ trách) — thiếu 1 chỗ là lách được cả 3.

## 🔔 Thông báo ra ngoài (Lark/email)

- **Lark báo lỗi bằng HTTP 200 + `code != 0`** (token sai, bot bị gỡ khỏi nhóm). Chỉ kiểm `res.ok` là
  ghi "đã gửi" trong khi nhóm không nhận được gì — phải đọc `code` trong body (verify 27/8 với token giả:
  `code 19001 param invalid`).
- **Chống gửi trùng phải bằng ràng buộc UNIQUE trong DB**, không bằng biến trong RAM: Render deploy kiểu
  rolling chạy chồng 2 instance vài chục giây, mỗi tiến trình có RAM riêng.
- **Khoá chống trùng theo ngày phải tính giờ VN** (`Intl`, không `toISOString`) — nếu không, tin lúc rạng
  sáng mang khoá của ngày hôm trước. Nút "gửi thử" phải dùng khoá riêng, không thì ăn mất tin cron thật.

- **Lọc "quá hạn" trên cột `@db.Date` phải tự dựng mốc theo giờ VN.** `debt_due_date` /
  `payment_due_date` là cột DATE nên Prisma CẮT mốc so sánh về ngày: viết `{ lt: new Date() }` thì từ
  00:00–07:00 giờ VN mốc lùi 1 ngày → **sót đơn quá hạn của hôm qua** (đo thật 27/8: chạy lúc 02:00 sáng
  ra 20 đơn thay vì 24). Đúng: `new Date(`${vnDateKey()}T00:00:00Z`)`. Đơn đến hạn HÔM NAY chưa phải quá
  hạn nên dùng `lt`, không phải `lte`. ⏳ 5 chỗ cũ trong repo vẫn viết `lt: new Date()`
  (`order-routes.ts` ×2, `notification-routes.ts`, `sale-app-routes.ts`, `order-cron.ts`) — chưa sửa.
- **Cảnh báo phải lọc theo hàng ĐANG BÁN, không thì thành rác.** `warning_stock` mặc định 30 cho cả 977 mã
  → cảnh báo tồn thấp ra 931 mã. Lọc `hasSales && sellable && status='active'` còn ~30 mã dùng được.

## 📱 Điện thoại (sale-app)

- **Chính sách công nợ không tham gia luồng lên đơn.** Không cảnh báo và không chặn
  theo hạn mức/số ngày; chỉ thiếu hàng hoặc thiếu thông tin vận hành mới chặn sale.

- **iOS huỷ cú bấm ở thanh nav sát mép dưới.** 27/8 anh báo không ấn được tab Sản phẩm / Đơn hàng.
  3 thứ cộng lại: `<button>` + `@click` bị iOS huỷ khi ngón trượt nhẹ; không có `touch-action: manipulation`
  nên iOS chờ xem có phải double-tap-zoom; nút nằm sát mép dưới nơi Chrome iOS giành cú bấm.
  Cách viết đúng cho nav/thẻ trên mobile: **`<RouterLink>` (thẻ `<a>`) + `touch-action: manipulation`
  + đệm đáy ≥ 8px**. Và `style.css` tắt `-webkit-tap-highlight-color` cho MỌI nút → nút mobile **bắt buộc**
  có `active:` riêng, không thì bấm xong không thấy gì, người dùng tưởng nút chết.
- **Đừng bê layout bảng desktop xuống điện thoại.** Màn Đơn hàng cũ nhồi 7 cột + 5 nút vào 1 hàng ngang
  (`flex items-center`) → chữ xuống dòng từng từ, và 2 nút VAT bị `hidden sm:flex` = **mất chức năng trên
  điện thoại**. Tách `MobileOrderCard.vue` (thẻ dọc, ô bấm 44px) và để hàm hiển thị dùng chung ở
  `composables/useOrderRow.js` để bảng desktop + thẻ mobile không lệch nhãn.
- **Ô nhập tiền/số lượng: dùng `components/MoneyInput.vue`, KHÔNG `type="number"`.** `parseInt("94.250")` = 94 →
  đơn giá/giá vốn thành 94đ (đo thật 27/8: gõ "94.250" vào giá vốn, SL 2 → thành tiền 188đ thay vì 188.500đ).
  MoneyInput = `type="text" inputmode="numeric"`, lấy mọi chữ số làm giá trị, format lại khi rời ô. Đã đổi 9 ô
  (POS: đơn giá/chiết khấu/trả trước/phí ship/SL · phiếu nhập: giá vốn/SL/chiết khấu/phí VC/đặt cọc). Ô "số
  NGÀY nợ" vẫn `type="number"` — ngày không bao giờ có dấu phân cách.
- **Thanh nút cố định `bottom-0` trên mobile bị BottomNav (z-40, 64px + safe-area) CHE.** Nút "Lưu nháp" của
  phiếu nhập (z-30) đã bị vô hiệu: hit-test tâm nút trả về tab của thanh điều hướng. Kê thanh lên
  `bottom: calc(4rem + max(env(safe-area-inset-bottom), 8px))`, `lg:` về 0. Kiểm bằng `elementFromPoint`.
- **Lỗi phụ (xuất Excel…) phải có biến RIÊNG, đừng ghi chung vào `errorMsg` của danh sách** — `errorMsg` là
  nhánh `v-else-if` nên xuất lỗi 1 cái là cả danh sách biến mất (gặp ở Customers.vue, Products.vue làm đúng).
- **Ô tìm của thanh trên là desktop-only (`hidden lg:flex`) nhưng vẫn nằm trong DOM** — script test phải lọc
  `getBoundingClientRect().width > 0`, không thì gõ vào ô vô hình rồi kết luận sai là "không có kết quả".
- **Hàng tab / hàng nút trên mobile phải `overflow-x-auto` + `whitespace-nowrap` + `shrink-0`.** Để `flex`
  thường là cả TRANG tràn ngang, không chỉ hàng đó: Công nợ tràn 104px ở 390px (4 tab lớn), Sản phẩm tràn
  41px (4 nút admin trên header). Nhãn dài thì cho bản ngắn ở mobile (`<span class="lg:hidden">`), và gom
  việc ít dùng vào 1 bảng trồi lên thay vì nhồi hết lên header.
- **Lưới ảnh 2 cột KHÔNG dùng được cho danh sách SP trên điện thoại:** phần lớn SKU chưa có ảnh nên ô xám
  trống ăn ~60% chiều cao, 1 màn xem được 2 SP. Đổi sang thẻ dòng (ảnh 64px) = ~6 SP/màn.
- **Test mobile bằng Chrome headless phải CHẶN `/sw.js` + `/registerSW.js`.** PWA `autoUpdate` tự reload
  trang khi service worker nhận quyền → phép đo vỡ giữa chừng ("Execution context destroyed", danh sách
  rỗng, số đo sai). Kèm profile riêng mỗi khổ màn (SW cache `/api` của lần trước).
- **Kiểm layout mobile bằng Chrome headless được, không cần điện thoại:** puppeteer-core + Chrome của máy,
  chặn `/api/*` trả dữ liệu giả, đo `scrollWidth > clientWidth` (tràn ngang) và `getBoundingClientRect`
  của mọi `<button>` (< 44px). Nhớ **profile riêng mỗi lần** — service worker PWA cache `/api` làm lần sau
  nhận dữ liệu cũ.

## Đối soát và bàn giao — 16/09/2026

- Bàn giao khách chỉ đổi `contacts.assigned_user_id`; kiểm đơn thiếu `assigned_sale_id` trước vì một số báo cáo suy người bán từ chủ khách. Đối chiếu đơn trước–sau để giữ doanh số lịch sử.
- Sổ công nợ âm có thể đồng thời do phiếu trùng, phân bổ trỏ tới đơn đã mất và phiếu thu của đơn đã huỷ. Đảo có audit, kiểm từng liên kết; không ép số dư về 0 khi chưa xác minh khoản thu.
- Cấu hình MISA không được tự khoá luồng xác nhận thủ công đã được chủ doanh nghiệp cho phép; chỉ chặn đơn đang có lượt đồng bộ chưa kết thúc.

## Báo cáo doanh số nhân viên — 17/09/2026

- Tổng báo cáo và bảng nhân viên phải tính trên toàn bộ bộ lọc, không chỉ trang đơn đang xem; dùng cùng snapshot và phạm vi `orderScopeWhere`.
- Doanh số theo ngày đặt đơn (fallback ngày tạo), mốc VN với đầu cuối exclusive; đã thu/còn nợ là trạng thái hiện tại của đơn trong kỳ, không phải dòng tiền thu trong kỳ.

- 15/10/2026 — Đối soát leaderboard: danh sách đơn và bảng doanh số phải dùng cùng tháng giờ Việt Nam, trạng thái và `assignedSaleId`; gửi tháng rõ ràng khi mở đơn hoặc lưu KPI.

- **21/10/2026 — Xuất sổ công nợ:** dùng chung handler JSON và Excel để giữ nguyên cách tính Nợ/Có và phạm vi tài khoản; lỗi `responseType: blob` cần đọc JSON từ Blob và hiện trong biến lỗi riêng. Bản Desktop cũ hơn repo `dev/zalo-crm/CRM-Med-main`: áp patch lên bản triển khai mới nhất và build/test ở đó trước khi phát hành.

- **03/11/2026 — Kho tách phiên và dữ liệu.** Singapore tách org tránh FIFO cũ lấy nhầm lô. Đọc DATE thành chuỗi theo từng query pg, không thay parser toàn cục; kiểm chứng bằng PostgreSQL thật ở múi giờ VN.

- 03/11/2026 — Cross-subdomain warehouse exclusivity needs server revocation plus shared parent-domain cookies; BroadcastChannel/localStorage alone cannot synchronize sing and sale origins. Bind sessions to HttpOnly device cookies, serialize successful logins, and keep the active-warehouse signal non-authoritative. Remember sessions, never plaintext passwords. Reapply only the targeted Prisma field/index to the newer deployment schema instead of copying the older Desktop schema.

- 03/11/2026 — When reproducing an import form, persist invoice and charge fields and recompute totals on the server rather than adding decorative inputs. Keep foreign-currency amounts in minor units, hide all summary totals as well as unit costs from restricted users, and validate supplier organization. Import drafts must remain stock-neutral until the existing warehouse confirmation gate.

## Doanh số nhân sự để tính lương — 15/12/2026

- Số tính lương chỉ dùng `assignedSaleId` (sale đứng tên đơn), KHÔNG dùng `orderScopeWhere`: hàm đó gộp cả đơn do mình tạo hộ và đơn của khách mình phụ trách → đội doanh số. Cờ `canViewAllOrders` cũng không mở được tab này.
- Khách chung nhiều sale chỉ gắn nhãn, không nhân đôi tiền; tổng nhân viên phải bằng tổng công ty. Số KHÁCH thì tổng có thể nhỏ hơn cộng từng người (khách chung đếm 1 lần).
- Khách cũ/mới phải xét đơn của cả công ty, kể cả khi nhân viên xem; khách mang `opening_balance` luôn là khách cũ. CRM chỉ có đơn từ 01/2026 nên các tháng đầu năm bị dư khách "mới".
- Service worker của sale-app cache mọi `/api` theo URL, không phân biệt tài khoản → API có số nhạy cảm phải thêm luật `NetworkOnly` trong `vite.config.js`.

- **15/12/2026 — Công thức lương hiểu sai:** "sale cứ tính tổng doanh số" = tổng mọi thương hiệu, em lại chỉ gộp đơn đầu. Câu chốt về tiền phải quy ra một con số cụ thể của một người để đối chiếu trước khi đưa lên.
- **15/12/2026 — Thử code với production ở chế độ chỉ đọc:** node-postgres + cổng Supabase bỏ qua cả `PGOPTIONS` lẫn `?options=`, nên tưởng là chỉ đọc mà không phải. Chặn ghi ở tầng Prisma (`$extends` ném lỗi với mọi thao tác ngoài find/count/aggregate/groupBy) và thử một lệnh ghi phải bị chặn trước khi chạy tiếp.
