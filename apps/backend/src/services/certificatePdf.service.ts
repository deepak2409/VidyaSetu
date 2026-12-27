import QRCode from 'qrcode';
import { escapeHtml, renderHtmlToPdfBuffer } from './pdfBrowser.service';

export interface CertificatePdfData {
  schoolName: string;
  schoolAddress: string | null;
  board: string;
  affiliationNo: string | null;
  primaryColor: string;
  principalName: string | null;
  certificateType: 'BONAFIDE' | 'TRANSFER' | 'CHARACTER' | 'FEE_CLEARANCE' | 'STUDY';
  certificateNo: string;
  verificationCode: string;
  verificationUrl: string;
  issuedAtIso: string;
  studentName: string;
  admissionNo: string;
  className: string;
  parentName: string | null;
  dob: string | null;
  academicYear: string;
  reason: string | null;
}

const TITLE_MAP: Record<CertificatePdfData['certificateType'], string> = {
  BONAFIDE: 'BONAFIDE STUDENT CERTIFICATE',
  TRANSFER: 'TRANSFER CERTIFICATE (TC)',
  CHARACTER: 'CHARACTER CERTIFICATE',
  FEE_CLEARANCE: 'FEE CLEARANCE CERTIFICATE',
  STUDY: 'STUDY CERTIFICATE',
};

export async function generateCertificatePdf(
  data: CertificatePdfData
): Promise<Buffer> {
  const qrDataUrl = await QRCode.toDataURL(data.verificationUrl, {
    width: 150,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  const issuedDate = data.issuedAtIso.slice(0, 10);
  const title = TITLE_MAP[data.certificateType];

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body {
      font-family: 'Georgia', 'Times New Roman', serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 13px;
      line-height: 1.7;
    }
    .outer {
      border: 4px double ${escapeHtml(data.primaryColor)};
      padding: 28px 32px;
      min-height: 760px;
      position: relative;
    }
    .school-header {
      text-align: center;
      border-bottom: 2px solid ${escapeHtml(data.primaryColor)};
      padding-bottom: 12px;
      margin-bottom: 20px;
    }
    .school-name {
      font-size: 22px;
      font-weight: 700;
      color: ${escapeHtml(data.primaryColor)};
      margin: 0;
    }
    .school-sub {
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 11px;
      color: #475569;
      margin-top: 4px;
    }
    .meta-bar {
      display: flex;
      justify-content: space-between;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 11px;
      margin-bottom: 24px;
      color: #334155;
    }
    .cert-title {
      text-align: center;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 1px;
      text-decoration: underline;
      color: #0f172a;
      margin-bottom: 26px;
    }
    .body-text {
      font-size: 14px;
      text-align: justify;
      margin-bottom: 24px;
    }
    .details-table {
      width: 100%;
      border-collapse: collapse;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 12px;
      margin-bottom: 30px;
    }
    .details-table td {
      border: 1px solid #cbd5e1;
      padding: 8px 12px;
    }
    .details-table td.label {
      width: 38%;
      background: #f8fafc;
      font-weight: 600;
      color: #334155;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 44px;
    }
    .qr-box {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 10px;
      color: #475569;
    }
    .qr-box img {
      width: 96px;
      height: 96px;
      border: 1px solid #cbd5e1;
      padding: 3px;
    }
    .sig-box {
      text-align: center;
      min-width: 190px;
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 11px;
    }
    .sig-line {
      border-top: 1px solid #0f172a;
      padding-top: 6px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="outer">
    <div class="school-header">
      <div class="school-name">${escapeHtml(data.schoolName)}</div>
      <div class="school-sub">
        ${escapeHtml(data.schoolAddress || '')} &bull; Affiliated to ${escapeHtml(data.board)}${data.affiliationNo ? ` (Affiliation No: ${escapeHtml(data.affiliationNo)})` : ''}
      </div>
    </div>

    <div class="meta-bar">
      <div><strong>Certificate No:</strong> ${escapeHtml(data.certificateNo)}</div>
      <div><strong>Date of Issue:</strong> ${escapeHtml(issuedDate)}</div>
    </div>

    <div class="cert-title">${escapeHtml(title)}</div>

    <p class="body-text">
      This is to certify that <strong>${escapeHtml(data.studentName)}</strong>,
      son/daughter of <strong>${escapeHtml(data.parentName || 'Parent / Guardian')}</strong>,
      bearing Admission No. <strong>${escapeHtml(data.admissionNo)}</strong>,
      is/was a bonafide student of this institution enrolled in
      <strong>${escapeHtml(data.className)}</strong> during the Academic Year
      <strong>${escapeHtml(data.academicYear)}</strong>.
    </p>

    <table class="details-table">
      <tr><td class="label">Student Full Name</td><td>${escapeHtml(data.studentName)}</td></tr>
      <tr><td class="label">Admission Number</td><td>${escapeHtml(data.admissionNo)}</td></tr>
      <tr><td class="label">Class / Grade</td><td>${escapeHtml(data.className)}</td></tr>
      <tr><td class="label">Date of Birth</td><td>${escapeHtml(data.dob || 'As per school record')}</td></tr>
      <tr><td class="label">Parent / Guardian Name</td><td>${escapeHtml(data.parentName || '-')}</td></tr>
      <tr><td class="label">Purpose / Remarks</td><td>${escapeHtml(data.reason || 'Official academic & administrative purpose')}</td></tr>
    </table>

    <div class="footer">
      <div class="qr-box">
        <img src="${qrDataUrl}" alt="Certificate Verification QR" />
        <div>
          <div><strong>Digitally Verifiable Document</strong></div>
          <div>Verify Code: <strong>${escapeHtml(data.verificationCode)}</strong></div>
          <div>Scan QR to verify authenticity online.</div>
        </div>
      </div>

      <div class="sig-box">
        <div class="sig-line">
          ${escapeHtml(data.principalName || 'Principal')}<br/>
          Principal / Authorized Signatory
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

  return renderHtmlToPdfBuffer(html);
}
