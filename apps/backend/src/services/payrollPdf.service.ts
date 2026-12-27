import {
  escapeHtml,
  formatInrFromPaise,
  renderHtmlToPdfBuffer,
} from './pdfBrowser.service';

export interface PayslipPdfData {
  schoolName: string;
  schoolAddress: string | null;
  primaryColor: string;
  employeeCode: string;
  staffName: string;
  designation: string | null;
  panNumber: string | null;
  uanNumber: string | null;
  bankAccountLast4: string | null;
  payMonth: number;
  payYear: number;
  workingDays: number;
  payableDays: number;
  lopDays: number;
  basicPaise: number;
  hraPaise: number;
  allowancesPaise: number;
  grossPaise: number;
  epfPaise: number;
  esiPaise: number;
  tdsPaise: number;
  lopDeductionPaise: number;
  deductionsPaise: number;
  netPaise: number;
  status: string;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export async function generatePayslipPdf(data: PayslipPdfData): Promise<Buffer> {
  const monthLabel = MONTH_NAMES[data.payMonth - 1] || `Month ${data.payMonth}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.5;
    }
    .card {
      border: 1.5px solid ${escapeHtml(data.primaryColor)};
      border-radius: 6px;
      padding: 20px;
    }
    .header {
      border-bottom: 2px solid ${escapeHtml(data.primaryColor)};
      padding-bottom: 10px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .title {
      font-size: 17px;
      font-weight: 700;
      color: ${escapeHtml(data.primaryColor)};
    }
    .sub { font-size: 10px; color: #475569; }
    .period {
      background: ${escapeHtml(data.primaryColor)};
      color: #fff;
      padding: 5px 12px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 11px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 10px 12px;
      margin-bottom: 16px;
    }
    .lbl { font-size: 9px; color: #64748b; text-transform: uppercase; }
    .val { font-weight: 600; font-size: 11px; }
    .cols {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-bottom: 16px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: left;
    }
    th {
      background: #f1f5f9;
      font-size: 10px;
      text-transform: uppercase;
    }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total-row td {
      background: #f8fafc;
      font-weight: 700;
    }
    .net-box {
      background: #ecfdf5;
      border: 1px solid #6ee7b7;
      border-radius: 4px;
      padding: 12px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      font-weight: 700;
      color: #065f46;
    }
    .footnote {
      margin-top: 18px;
      font-size: 9.5px;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <div class="title">${escapeHtml(data.schoolName)}</div>
        <div class="sub">${escapeHtml(data.schoolAddress || '')}</div>
      </div>
      <div class="period">Payslip &bull; ${escapeHtml(monthLabel)} ${escapeHtml(data.payYear)}</div>
    </div>

    <div class="grid">
      <div><div class="lbl">Employee Name</div><div class="val">${escapeHtml(data.staffName)}</div></div>
      <div><div class="lbl">Employee Code</div><div class="val">${escapeHtml(data.employeeCode)}</div></div>
      <div><div class="lbl">Designation</div><div class="val">${escapeHtml(data.designation || 'Staff')}</div></div>
      <div><div class="lbl">PAN / UAN</div><div class="val">${escapeHtml(data.panNumber || '-')} / ${escapeHtml(data.uanNumber || '-')}</div></div>
      <div><div class="lbl">Bank A/C (Last 4)</div><div class="val">${data.bankAccountLast4 ? `XXXX${escapeHtml(data.bankAccountLast4)}` : '-'}</div></div>
      <div><div class="lbl">Days (Payable / Working / LOP)</div><div class="val">${escapeHtml(data.payableDays)} / ${escapeHtml(data.workingDays)} (LOP: ${escapeHtml(data.lopDays)})</div></div>
    </div>

    <div class="cols">
      <table>
        <thead>
          <tr><th>Earnings</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          <tr><td>Basic Pay</td><td class="num">${escapeHtml(formatInrFromPaise(data.basicPaise))}</td></tr>
          <tr><td>House Rent Allowance (HRA)</td><td class="num">${escapeHtml(formatInrFromPaise(data.hraPaise))}</td></tr>
          <tr><td>Other Allowances</td><td class="num">${escapeHtml(formatInrFromPaise(data.allowancesPaise))}</td></tr>
          <tr class="total-row"><td>Gross Earnings</td><td class="num">${escapeHtml(formatInrFromPaise(data.grossPaise))}</td></tr>
        </tbody>
      </table>

      <table>
        <thead>
          <tr><th>Deductions</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          <tr><td>EPF (12% capped at &#8377;15,000 basic)</td><td class="num">${escapeHtml(formatInrFromPaise(data.epfPaise))}</td></tr>
          <tr><td>ESI (0.75% if gross &le; &#8377;21,000)</td><td class="num">${escapeHtml(formatInrFromPaise(data.esiPaise))}</td></tr>
          <tr><td>TDS (Income Tax)</td><td class="num">${escapeHtml(formatInrFromPaise(data.tdsPaise))}</td></tr>
          <tr><td>Loss of Pay (LOP)</td><td class="num">${escapeHtml(formatInrFromPaise(data.lopDeductionPaise))}</td></tr>
          <tr class="total-row"><td>Total Deductions</td><td class="num">${escapeHtml(formatInrFromPaise(data.deductionsPaise))}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="net-box">
      <span>Net Salary Payable (${escapeHtml(data.status)})</span>
      <span>${escapeHtml(formatInrFromPaise(data.netPaise))}</span>
    </div>

    <div class="footnote">
      This is a computer-generated salary slip from VidyaSetu Payroll Engine and does not require a physical signature.
    </div>
  </div>
</body>
</html>`;

  return renderHtmlToPdfBuffer(html);
}
