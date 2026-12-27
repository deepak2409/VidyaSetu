import { escapeHtml, renderHtmlToPdfBuffer } from './pdfBrowser.service';

export interface ReportCardSubjectMark {
  subjectName: string;
  subjectCode: string | null;
  maxMarks: number;
  marksObtained: number;
  grade: string | null;
  remarks: string | null;
}

export interface ReportCardHolisticEntry {
  domain: string;
  competencyCode: string;
  proficiencyLevel: string;
  teacherObservation: string | null;
  peerFeedback: string | null;
  selfReflection: string | null;
}

export interface ReportCardPdfData {
  schoolName: string;
  schoolAddress: string | null;
  board: string;
  affiliationNo: string | null;
  primaryColor: string;
  academicYear: string;
  termName: string;
  studentName: string;
  admissionNo: string;
  rollNo: string | null;
  className: string;
  dob: string | null;
  parentName: string | null;
  marks: ReportCardSubjectMark[];
  holisticAssessments: ReportCardHolisticEntry[];
}

export async function generateNepReportCardPdf(
  data: ReportCardPdfData
): Promise<Buffer> {
  const totalMax = data.marks.reduce((acc, m) => acc + Number(m.maxMarks), 0);
  const totalObtained = data.marks.reduce((acc, m) => acc + Number(m.marksObtained), 0);
  const overallPct = totalMax > 0 ? ((totalObtained / totalMax) * 100).toFixed(2) : '0.00';

  const marksRows = data.marks
    .map((m) => {
      const pct = m.maxMarks > 0 ? ((m.marksObtained / m.maxMarks) * 100).toFixed(1) : '0.0';
      return `
        <tr>
          <td>${escapeHtml(m.subjectName)}${m.subjectCode ? ` <span class="muted">(${escapeHtml(m.subjectCode)})</span>` : ''}</td>
          <td class="num">${escapeHtml(m.maxMarks)}</td>
          <td class="num"><strong>${escapeHtml(m.marksObtained)}</strong></td>
          <td class="num">${pct}%</td>
          <td class="center"><span class="badge">${escapeHtml(m.grade || '-')}</span></td>
          <td>${escapeHtml(m.remarks || '-')}</td>
        </tr>`;
    })
    .join('');

  const holisticRows =
    data.holisticAssessments.length > 0
      ? data.holisticAssessments
          .map(
            (h) => `
          <tr>
            <td><strong>${escapeHtml(h.domain)}</strong><div class="muted">${escapeHtml(h.competencyCode)}</div></td>
            <td class="center"><span class="proficiency">${escapeHtml(h.proficiencyLevel)}</span></td>
            <td>${escapeHtml(h.teacherObservation || '-')}</td>
            <td>${escapeHtml(h.peerFeedback || '-')}</td>
            <td>${escapeHtml(h.selfReflection || '-')}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="5" class="center muted">NEP 2020 360-degree holistic indicators pending teacher entry for this term.</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .sheet {
      border: 2px solid ${escapeHtml(data.primaryColor)};
      border-radius: 6px;
      padding: 18px;
    }
    .header {
      border-bottom: 2px solid ${escapeHtml(data.primaryColor)};
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .school-title {
      font-size: 18px;
      font-weight: 700;
      color: ${escapeHtml(data.primaryColor)};
      margin: 0 0 2px 0;
    }
    .subtitle { font-size: 10px; color: #475569; margin: 0; }
    .pill {
      background: ${escapeHtml(data.primaryColor)};
      color: #ffffff;
      padding: 4px 10px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 10px;
      text-transform: uppercase;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 10px 12px;
      margin-bottom: 14px;
    }
    .meta-label { font-size: 9px; text-transform: uppercase; color: #64748b; }
    .meta-val { font-weight: 600; font-size: 11px; }
    h3 {
      font-size: 12px;
      margin: 12px 0 6px 0;
      color: ${escapeHtml(data.primaryColor)};
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      font-size: 10px;
      text-transform: uppercase;
      color: #334155;
    }
    .num { text-align: right; }
    .center { text-align: center; }
    .muted { color: #64748b; font-size: 9.5px; }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 3px;
      background: #e0e7ff;
      color: #1e3a8a;
      font-weight: 600;
      font-size: 10px;
    }
    .proficiency {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 3px;
      background: #ecfdf5;
      color: #065f46;
      font-weight: 600;
      font-size: 9.5px;
    }
    .summary-row td {
      background: #f8fafc;
      font-weight: 700;
    }
    .signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      margin-top: 28px;
      text-align: center;
    }
    .sig-line {
      border-top: 1px solid #475569;
      padding-top: 4px;
      font-size: 10px;
      color: #334155;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="school-title">${escapeHtml(data.schoolName)}</div>
        <p class="subtitle">
          ${escapeHtml(data.schoolAddress || '')} &bull; Board: ${escapeHtml(data.board)}${data.affiliationNo ? ` &bull; Affiliation No: ${escapeHtml(data.affiliationNo)}` : ''}
        </p>
      </div>
      <div class="pill">NEP 2020 Holistic Progress Card</div>
    </div>

    <div class="meta-grid">
      <div><div class="meta-label">Student Name</div><div class="meta-val">${escapeHtml(data.studentName)}</div></div>
      <div><div class="meta-label">Admission No</div><div class="meta-val">${escapeHtml(data.admissionNo)}</div></div>
      <div><div class="meta-label">Class / Roll No</div><div class="meta-val">${escapeHtml(data.className)}${data.rollNo ? ` (Roll ${escapeHtml(data.rollNo)})` : ''}</div></div>
      <div><div class="meta-label">Academic Year</div><div class="meta-val">${escapeHtml(data.academicYear)}</div></div>
      <div><div class="meta-label">Assessment Term</div><div class="meta-val">${escapeHtml(data.termName)}</div></div>
      <div><div class="meta-label">Parent / Guardian</div><div class="meta-val">${escapeHtml(data.parentName || '-')}</div></div>
    </div>

    <h3>Part A: Scholastic Performance</h3>
    <table>
      <thead>
        <tr>
          <th>Subject</th>
          <th class="num">Max Marks</th>
          <th class="num">Obtained</th>
          <th class="num">Percentage</th>
          <th class="center">Grade</th>
          <th>Teacher Remarks</th>
        </tr>
      </thead>
      <tbody>
        ${marksRows || '<tr><td colspan="6" class="center muted">No subject marks recorded.</td></tr>'}
        <tr class="summary-row">
          <td>Grand Total</td>
          <td class="num">${totalMax}</td>
          <td class="num">${totalObtained}</td>
          <td class="num">${overallPct}%</td>
          <td class="center">-</td>
          <td>Overall Term Aggregate</td>
        </tr>
      </tbody>
    </table>

    <h3>Part B: NEP 2020 360-Degree Holistic Assessment</h3>
    <table>
      <thead>
        <tr>
          <th>Domain &amp; Competency</th>
          <th class="center">Proficiency</th>
          <th>Teacher Observation</th>
          <th>Peer Feedback</th>
          <th>Self Reflection</th>
        </tr>
      </thead>
      <tbody>
        ${holisticRows}
      </tbody>
    </table>

    <div class="signatures">
      <div class="sig-line">Class Teacher</div>
      <div class="sig-line">Parent / Guardian</div>
      <div class="sig-line">Principal (${escapeHtml(data.schoolName)})</div>
    </div>
  </div>
</body>
</html>`;

  return renderHtmlToPdfBuffer(html);
}
