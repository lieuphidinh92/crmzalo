import ExcelJS from 'exceljs';
import type { StaffSalesReport } from './staff-sales-service.js';

const MONEY = '#,##0;[Red]-#,##0;0';
const STATUS: Record<string, string> = {
  draft: 'Sale lên đơn', confirmed: 'Kho xác nhận đủ hàng', packing: 'Đang đóng gói',
  shipping: 'Giao cho vận chuyển', completed: 'Hoàn tất', returned: 'Đơn hoàn', cancelled: 'Đã huỷ',
};
type Column = { header: string; width: number; money?: boolean; date?: boolean };
type Cell = string | number | Date | null;

export async function buildStaffSalesExport(report: StaffSalesReport, month: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HaloVN';
  const label = month.split('-').reverse().join('/');

  function addSheet(name: string, title: string, note: string, columns: Column[], rows: Cell[][], total?: Cell[]) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }] });
    sheet.columns = columns.map(({ width }) => ({ width }));
    sheet.getCell('A1').value = `${title} — tháng ${label}`;
    sheet.getCell('A1').font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF173658' } };
    sheet.getCell('A2').value = note;
    sheet.getCell('A2').font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF64748B' } };
    const header = sheet.getRow(4);
    header.values = columns.map((c) => c.header);
    header.height = 32;
    header.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF173658' } };
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
    for (const values of [...rows, ...(total ? [total] : [])]) {
      const row = sheet.addRow(values);
      row.font = { name: 'Arial', size: 10, bold: values === total };
      columns.forEach((c, i) => {
        if (c.money) row.getCell(i + 1).numFmt = MONEY;
        if (c.date) row.getCell(i + 1).numFmt = 'dd/mm/yyyy';
      });
    }
    if (rows.length) sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + rows.length, column: columns.length } };
    sheet.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }

  const summaryCells = (name: string, s: StaffSalesReport['totals']): Cell[] => [
    name, s.revenue, s.completed_revenue, s.in_progress_revenue, s.order_count, s.customer_count,
    s.old_customers, s.old_revenue, s.new_customers, s.new_revenue, s.shared_customers, s.shared_revenue,
    s.paid, s.debt, s.overdue, s.needs_check,
  ];
  addSheet(
    'Tổng hợp', 'DOANH SỐ NHÂN SỰ',
    'Tính theo sale đứng tên đơn, số có VAT. Dòng tổng đếm mỗi khách 1 lần. Đã thu / còn nợ là tại lúc xuất file.',
    [
      { header: 'Nhân viên', width: 26 },
      { header: 'Doanh số', width: 17, money: true },
      { header: 'Đã hoàn tất', width: 17, money: true },
      { header: 'Đang xử lý', width: 17, money: true },
      { header: 'Số đơn', width: 9 }, { header: 'Số khách', width: 9 },
      { header: 'Khách cũ', width: 9 }, { header: 'DS khách cũ', width: 17, money: true },
      { header: 'Khách mới', width: 9 }, { header: 'DS khách mới', width: 17, money: true },
      { header: 'Khách chung', width: 9 }, { header: 'DS khách chung', width: 17, money: true },
      { header: 'Đã thu', width: 17, money: true }, { header: 'Còn nợ', width: 17, money: true },
      { header: 'Quá hạn', width: 17, money: true }, { header: 'Đơn cần đối soát', width: 11 },
    ],
    report.staff.map((s) => summaryCells(s.name, s.summary)),
    summaryCells('TỔNG CỘNG', report.totals),
  );
  addSheet(
    'Theo thương hiệu', 'DOANH SỐ THEO THƯƠNG HIỆU', 'Cộng các dòng của một nhân viên bằng đúng doanh số của người đó.',
    [{ header: 'Nhân viên', width: 26 }, { header: 'Thương hiệu', width: 36 }, { header: 'Doanh số', width: 18, money: true }, { header: 'Tỷ trọng (%)', width: 12 }],
    report.staff.flatMap((s) => s.brands.map((b) => [s.name, b.name, b.revenue, b.share_pct])),
    ['TỔNG CỘNG', null, report.totals.revenue, null],
  );
  addSheet(
    'Theo trạng thái', 'ĐƠN HÀNG THEO TRẠNG THÁI', 'Đơn nháp, huỷ, hoàn được liệt kê nhưng không tính vào doanh số.',
    [{ header: 'Nhân viên', width: 26 }, { header: 'Trạng thái', width: 26 }, { header: 'Tính doanh số', width: 14 }, { header: 'Số đơn', width: 10 }, { header: 'Giá trị', width: 18, money: true }],
    report.staff.flatMap((s) => s.statuses.map((x) => [s.name, STATUS[x.status] ?? x.status, x.counted ? 'Có' : 'Không', x.order_count, x.amount])),
  );
  addSheet(
    'Khách hàng', 'KHÁCH HÀNG THEO NHÂN VIÊN', 'Khách chung: từng mua qua từ 2 sale trở lên. Mỗi sale chỉ được tính phần đơn mình đứng tên.',
    [
      { header: 'Nhân viên', width: 26 }, { header: 'Khách hàng', width: 44 }, { header: 'Điện thoại', width: 14 },
      { header: 'Cũ / Mới', width: 10 }, { header: 'Khách chung với', width: 34 }, { header: 'Số đơn', width: 9 },
      { header: 'Doanh số', width: 17, money: true }, { header: 'Đã thu', width: 17, money: true },
      { header: 'Còn nợ', width: 17, money: true }, { header: 'Quá hạn', width: 17, money: true },
    ],
    report.staff.flatMap((s) => s.customers.map((c) => [
      s.name, c.name, c.phone, c.is_new ? 'Mới' : 'Cũ', c.other_sales.map((o) => o.name).join(', '),
      c.order_count, c.revenue, c.paid, c.debt, c.overdue,
    ])),
  );
  addSheet(
    'Chi tiết đơn', 'CHI TIẾT ĐƠN HÀNG', 'Cần đối soát: đã thu + còn nợ không khớp tổng đơn.',
    [
      { header: 'Nhân viên', width: 26 }, { header: 'Ngày đặt', width: 12, date: true }, { header: 'Mã đơn', width: 18 },
      { header: 'Khách hàng', width: 44 }, { header: 'Cũ / Mới', width: 10 }, { header: 'Trạng thái', width: 22 },
      { header: 'Tính doanh số', width: 12 }, { header: 'Tổng đơn', width: 17, money: true },
      { header: 'Đã thu', width: 17, money: true }, { header: 'Còn nợ', width: 17, money: true },
      { header: 'Số ngày quá hạn', width: 11 }, { header: 'Ghi chú', width: 16 },
    ],
    report.staff.flatMap((s) => s.orders.map((o) => [
      s.name, new Date(`${o.date}T00:00:00Z`), o.code, o.customer, o.is_new ? 'Mới' : 'Cũ', STATUS[o.status] ?? o.status,
      o.counted ? 'Có' : 'Không', o.total, o.paid, o.debt, o.overdue_days || null, o.needs_check ? 'Cần đối soát' : null,
    ])),
  );
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
