# SESSION_HANDOFF.md — trạng thái hiện tại

**Cập nhật: 15/08/2026.** Cố tình ngắn — chỉ những gì phiên sau cần biết ngay.
Chi tiết lịch sử: `git log`, và memory của Claude Code (tự nạp mỗi phiên).

> Bản handoff Phase 1 (tháng 5, 558 dòng) và bản FIFO đã chuyển vào
> [archive/](archive/). Chúng còn ghi repo ở `~/Desktop` và branch `main` —
> **thông tin đã sai**, đừng đọc để lấy đường dẫn hay branch.

---

## Sự thật hiện tại (đừng tra ở chỗ khác)

| | |
|---|---|
| Repo | `/Users/tranhien1897/dev/zalo-crm/CRM-Med-main` (đã rời khỏi Desktop/iCloud 14/07) |
| Branch làm việc | `feature/sale-app-nhom1` — backend + CRM deploy từ đây |
| Branch sale-app | `main` — chỉ nhận commit sale-app qua cherry-pick |
| DB production | Supabase (session pooler). `DATABASE_URL` trong `backend/.env.prod` (đã gitignore) |
| DB local | `postgres://localhost/zalocrm` |

## Đang chạy trên production

Nhập kho · POS bán hàng · công nợ KH (FIFO + ảnh chứng từ) · công nợ NCC ·
kiểm kê · sửa phiếu nhập đã chốt · dashboard CEO · Zalo messaging.

Tồn kho: **3,14 tỷ**, đối soát `total_stock` vs lô active = **0 mã lệch** (15/08).

## Việc đang treo — cần anh Philip, không phải cần code

1. **Giá nhập RETIN A 30ml** (`USL_49`, 4 đv) — lô đang thiếu giá vốn, bán ra sẽ
   ghi giá vốn 0. Đã ghi chú vào lô. `USL_0333` (quà tặng) để 0 là **cố ý**.
2. **Hoá đơn BTH của phiếu `NK-202608-016`** — 2 lô PBB nhập sai giá (chia 1000,
   đã sửa lô + registry). Tổng phiếu vẫn là 51.068.424đ tính theo giá sai →
   **nghi công nợ NCC thiếu ~8,4 triệu**. Chưa sửa phiếu/công nợ vì cần đối chiếu
   hoá đơn thật.
3. **2 đơn huỷ MH_02** (429 đv, `DH-202607-0089` + `DH-202607-0156`) — hàng đã
   giao nhưng đơn bị huỷ khi dọn trạng thái 3/8. Anh chốt: giữ tồn 0 + treo công
   nợ, anh check với kế toán.

## Việc code còn lại (ưu tiên theo giá trị)

1. Gộp lại **12 cặp lô bị xẻ mã** trước đây về đúng 1 lô mỗi lô hàng thật — để
   kiểm kê khớp mã in trên vỏ thùng.
2. Thêm nút **"Sửa thông tin phiếu"** vào CRM đầy đủ (backend dùng chung, chỉ cần UI).
3. `/api/v1/inventory/alerts` gộp 5 loại cảnh báo + banner dashboard (defer từ 3.5D-2).

## Không có

Test suite · linter · `prisma/migrations/` (schema-first `db push`).
"Xong" định nghĩa thủ công — xem RULE 4 trong [CLAUDE.md](../CLAUDE.md).

## Deploy 25/08/2026 — 5 nhóm thay đổi (ĐÃ push cả 2 nhánh)

`feature/sale-app-nhom1` → 63af24c (backend) + 67ead57 (sale-app) · `main` → c79de2c + b0b5957.

1. **Tra cứu MST** — `GET /api/v1/tax-lookup` (VietQR → dữ liệu Cục Thuế), nút "Tra cứu"
   ở form Yêu cầu xuất VAT, Tuỳ chọn nâng cao (POS) và form tạo KH mới.
2. **Ô Tên đơn vị + Địa chỉ hoá đơn mặc định KHOÁ**, bấm "Sửa" mới gõ được. Tick
   "Lưu thông tin cho lần sau" mặc định BẬT (⚠️ mỗi lần gửi là ghi đè hồ sơ VAT của khách).
3. **Form tạo KH mới** khai luôn hồ sơ hoá đơn; bỏ ô Tỉnh/TP (backend tự tách tỉnh);
   trùng MST → 409.
4. **"Khách của ai người ấy lên đơn"** — chặn ở 3 chỗ (search + POST /orders + PUT
   /customers). Khách chưa ai phụ trách thì ai lên đơn người đó nhận. Admin đổi được
   sale phụ trách ở màn Khách hàng.
5. **Tab "Lịch sử update công nợ"** (`/debt/update-log`) + đưa luôn tab "Chi tiết công nợ"
   (sót từ 16/7, chưa từng lên `main`) lên production.

⚠️ **Việc còn treo:** chưa ai click thử trên production. Cần anh Philip test 3 luồng:
tra MST trên đơn thật · sale thường (member) thử lên đơn cho khách người khác (phải bị
chặn) · tab Lịch sử update công nợ có ra đúng người nhập.

## Deploy 26/08/2026 — dựng lại màn Danh sách đơn hàng

`feature/sale-app-nhom1` → 8ff8a90 · `main` → 84119b6 (chỉ sale-app, backend không đổi).

- Máy tính: **bảng 7 cột** (Mã đơn · Khách hàng · Trạng thái · Ngày tạo · Tổng tiền ·
  Xuất VAT · Thao tác). Điện thoại **giữ kiểu thẻ** — đừng bỏ khối thẻ khi dọn code.
- Chân trang có chọn số dòng/trang; nút **"Bộ lọc"** mở khoảng ngày tự chọn + lọc
  theo nhân viên sale (`?saleId=`).
- Sửa lỗi bố cục: `justify-between` có 3 con làm nút "Quản lý Xuất VAT" nhảy ra giữa.
- TopBar: khối tài khoản 2 dòng. ⚠️ Mockup có dấu ⌄ nhưng CHƯA làm menu — nếu làm
  thì phải là menu thật, đừng để mũi tên mà bấm vào là đăng xuất.

## DB local đang trỏ vào bản sao PRODUCTION (26/08/2026)

`backend/.env` → `zalocrm_prod` (bản sao data thật kéo về 26/8, 47 bảng khớp mã băm).
DB dev cũ `zalocrm` vẫn còn nguyên; đổi lại bằng cách bỏ ghi chú dòng `DATABASE_URL` cũ.
⚠️ Mọi thao tác trên localhost giờ chạy trên dữ liệu thật (bản sao) — đừng nhầm với
production. Kéo lại: pg_dump KHÔNG dùng được (local v16, Supabase v17) → copy từng
bảng bằng `psql \copy` **có liệt kê cột tường minh** (thứ tự cột 2 bên KHÁC nhau,
copy thẳng là lệch cột mà không báo lỗi).

## Notification Service — ĐÃ LIVE (27/08/2026)

Nền thông báo dùng chung + việc đầu tiên: nhắc kế toán xuất VAT **10:00 & 16:00** giờ VN
(gộp cả `requested` + `partial`). Hàng chờ trống thì cron IM, không spam nhóm.

**Đang chạy trên production:** Lark nhóm "Xuất Nhập Kho" + email `tranhien1897@gmail.com`.
3 commit: `bf8737c` (nền + Lark) · `206bd83` (email Brevo + chẩn đoán kênh) · `6df79e1` (gửi thử tin mẫu).

- Code: `backend/src/modules/notifications/` (types · config · service · retry-cron · admin-routes ·
  providers/lark · providers/email · providers/log · templates/vat-pending · format-vn) +
  `modules/orders/vat-digest.ts` + `vat-notify-cron.ts`. Bảng `notification_logs`.
- **Env trên Render (đã đặt):** `LARK_WEBHOOK_ACCOUNTING` · `BREVO_API_KEY` · `EMAIL_FROM`
  (`lieuphidinh92@gmail.com`, đã xác thực trong Brevo) · `NOTIFY_ACCOUNTING_EMAILS` · `SALE_APP_URL`.
- **Tự kiểm bất cứ lúc nào (owner/admin):** `GET /api/v1/notifications/vat-preview` xem kênh nào sẵn
  sàng (không gửi) · `POST /api/v1/notifications/test` gửi thử (hàng chờ trống thì gửi tin MẪU có nhãn
  `[THỬ NGHIỆM]`) · `GET /api/v1/notifications/logs` nhật ký.
- Đã verify từ production 19:54 27/8: cả 2 kênh `sent`, ghi đúng vào `notification_logs`.
- ⚠️ **Brevo đang TẮT ràng buộc IP** (bật lại ở app.brevo.com/security/authorised_ips nếu muốn siết —
  nhớ khai IP outbound của Render, xem tab Connect của service). Nên xoay `BREVO_API_KEY` khi tiện.
- **Phase 3A (27/8):** tab **"Thông báo"** trong Cài đặt CRM — bật/tắt kênh cho từng nhóm + nút Gửi thử +
  nhật ký 20 tin gần nhất. Backend `GET/PUT /api/v1/notifications/settings`. Đã test bằng trình duyệt
  (công tắc khớp DB cả 2 chiều). ⚠️ Frontend CRM có cửa ải `vue-tsc` — push là Vercel build, lỗi TS = FAIL.
- **Phase 3B (27/8):** tin 10:00/16:00 giờ là **1 tin gộp 3 mục** (VAT · công nợ quá hạn KH+NCC · tồn kho),
  gửi nhóm Lark "Xuất Nhập Kho" + email. File mới: `orders/debt-digest.ts` · `inventory/inventory-digest.ts` ·
  `notifications/daily-digest-cron.ts` · `templates/daily-digest.ts` (`vat-notify-cron.ts` đã xoá, thay bằng
  daily-digest-cron). Sự kiện log đổi thành `DAILY_DIGEST` (giữ template `VAT_PENDING` cho dòng log cũ retry được).
  ⚠️ **Đợt này có sửa sale-app** (`views/Inventory.vue`, `composables/useInventory.js` — đọc `?filter=`/`?days=`)
  → phải cherry-pick sang nhánh **`main`**, không chỉ push `feature/sale-app-nhom1`.
- ⏳ **Chưa xảy ra lần nào với dữ liệu THẬT:** 1070 đơn đều `not_issued`, chưa sale nào bấm "Yêu cầu
  xuất VAT". Lần đầu có đơn thật, 10:00 hoặc 16:00 sẽ tự bắn.

## Session 16/09/2026 — đã hoàn tất

- VAT đang dùng luồng thủ công; nút xuất MISA đã ẩn và backend cho phép xác nhận kèm file. Đã deploy cả hai nhánh đúng dịch vụ.
- Đã bàn giao 56 khách cho nhân viên mới, đối chiếu 1.231 đơn không đổi doanh số lịch sử.
- Đã đối soát một khách theo xác nhận chủ doanh nghiệp: đảo 4 phiếu nhập thừa, sửa liên kết phiếu thu; công nợ và sổ chi tiết bằng 0.
- Các thay đổi dữ liệu đã thực hiện trên production, không chạy lại khi deploy. Chi tiết không chứa dữ liệu nhạy cảm: [SESSION_2026-09-16](archive/SESSION_2026-09-16.md).

## 21/10/2026 — Xuất Excel công nợ từng khách

- Nút “Xuất Excel công nợ” trong drawer KH, dùng ở cả 3 tab.
- `GET /api/v1/sale-app/debt/customers/:id/ledger?format=xlsx` dùng cùng dữ liệu/phân quyền với sổ JSON; file gồm “Sổ chi tiết” + “Đơn còn nợ”. Số tiền/ngày là ô Excel có kiểu, tên file theo KH và ngày VN.
- Builder: `backend/src/modules/sale-app/debt-export.ts`, dùng ExcelJS sẵn có. Không đổi schema, không cần migration hay biến môi trường mới.
- Kiểm tra: backend TypeScript + sale-app Vite build; `cd backend && node --import tsx scripts/test-debt-export.ts` (auth, org/member scope, số dư, kiểu ô, khách không nợ, ngày VN); UI desktop/mobile 390px, tải thành công và lỗi riêng không làm mất đơn; đối chiếu bản chụp 36 giao dịch của BM CARE còn nợ 48.852.000đ.
- Triển khai cần backend nhánh `feature/sale-app-nhom1` và giao diện nhánh `main`.

## 15/12/2026 — Tab "Doanh số nhân sự" trong Báo cáo (deploy 15/12/2026)

- Nhánh `feature/staff-sales-report` (tách từ `feature/sale-app-nhom1`), worktree `~/dev/zalo-crm/staff-sales-report`.
- API: `GET /api/v1/sale-app/reports/staff-sales?month=YYYY-MM` (`&format=xlsx`) và `/staff-sales/:saleId`. Owner/admin xem tất cả, member chỉ của mình.
- Code: `backend/src/modules/reports/staff-sales-{service,routes,export}.ts` · `sale-app/src/components/StaffSales{Report,Detail}.vue` · tab ở `views/Reports.vue`.
- Không đổi schema, không cần biến môi trường. Deploy: backend lên `feature/sale-app-nhom1` TRƯỚC, rồi sale-app sang `main`.
- Kiểm tra: `cd backend && node --import tsx --test tests/staff-sales.test.ts`; đã đối chiếu 8 tháng (01–08/2026) trên bản sao dữ liệu, khớp báo cáo `/reports/order-sales`.
- Anh Philip chốt 15/12/2026: 5 đơn chưa gán sale (PT00261, PT00274, PT00350, PT00497, PT00501) → gán Lê Huỳnh Đức (**đã ghi trên production**, trước đó `assigned_sale_id` = NULL). Đơn đứng tên "Admin" đúng là của Admin, không chuyển.
- 8 đơn lệch đã thu + còn nợ so với tổng đơn: giữ nguyên số, báo cáo tự gắn nhãn "Cần đối soát".

## 15/12/2026 — Lương tạm tính trên màn hình chính (nhánh `feature/staff-payroll`)

- Thẻ "Lương tạm tính" ở Home (tự tải lại mỗi phút; ai không có cơ chế thì không hiện) + bảng cả đội và ô nhập giờ làm / ngày nghỉ ở Báo cáo → Doanh số nhân sự (owner/admin).
- API: `GET /api/v1/sale-app/payroll/me`, `GET /api/v1/sale-app/payroll`, `PUT /api/v1/sale-app/payroll/attendance` (`field`: `hours` | `days_off`). Code: `backend/src/modules/reports/payroll-{service,routes}.ts`.
- **Mức lương nằm ở DB, KHÔNG ở code/docs**: `app_settings.setting_key = 'payroll_plans'`, JSON `{ userId: [cơ chế theo effective_from 'YYYY-MM'] }` (kiểu dữ liệu ở `payroll-service.ts`). Đổi mức: THÊM một cơ chế có tháng hiệu lực mới, đừng sửa cái cũ. Chấm công: `payroll_hours:<tháng>:<userId>`, `payroll_days_off:<tháng>:<userId>`.
- Deploy: backend → ghi `payroll_plans` vào production → sale-app sang `main`. Không đổi schema.
- Anh Philip chốt: đơn đầu của khách mới tính vào doanh số như đơn thường; lương cơ bản theo ngày đi làm thực tế. Cách hiểu đã duyệt: BA NGƯỜI BA CƠ CHẾ KHÁC NHAU — Đạt: % TỔNG doanh số mọi thương hiệu (đối chiếu T11 309.430.000 × 0,5% = 1.547.150đ); Đức: % doanh số Manhae + 15% lợi nhuận hàng khác (`brand` + `other_profit_rate`); Thu: bảng bậc; cơ chế theo bậc tính mọi thương hiệu; đơn đang xử lý vẫn tính tạm.
- Em tự hiểu, CHƯA được anh xác nhận: ngày công chuẩn = thứ 2–thứ 7 (chưa trừ ngày lễ); với cơ chế theo bậc chỉ P1 tính theo ngày công (`prorate: true`), P2/X3/bảo hiểm/P3 giữ nguyên.
- Test: `cd backend && node --import tsx --test tests/payroll.test.ts`.
