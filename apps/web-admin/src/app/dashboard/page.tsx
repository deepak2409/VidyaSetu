'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, formatInr } from '@/lib/api';
import { FeeInvoiceRecord, StudentRecord } from '@/types';

interface CsvPreviewRow {
  line: number;
  admission_no: string;
  full_name: string;
  grade: string;
  section: string;
  roll_no: string;
  parent_name: string;
  parent_phone: string;
  gender: string;
  errors: string[];
}

interface FeeLineItem {
  id: string;
  label: string;
  amountRupees: number;
}

const SAMPLE_CSV = `admission_no,full_name,grade,section,roll_no,parent_name,parent_phone,gender
SXJ-2026-0510,Vivaan Malhotra,5,A,18,Rohan Malhotra,9829044110,M
SXJ-2026-0822,Diya Kulkarni,8,B,14,Meera Kulkarni,9829044111,F`;

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validateCsvText(raw: string): CsvPreviewRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  return lines.slice(1).map((line, i) => {
    const cols = line.split(',').map((c) => c.trim());
    const get = (name: string) => {
      const pos = idx(name);
      return pos >= 0 ? cols[pos] || '' : '';
    };

    const row: CsvPreviewRow = {
      line: i + 2,
      admission_no: get('admission_no'),
      full_name: get('full_name'),
      grade: get('grade'),
      section: get('section'),
      roll_no: get('roll_no'),
      parent_name: get('parent_name'),
      parent_phone: get('parent_phone'),
      gender: get('gender'),
      errors: [],
    };

    if (!row.admission_no) row.errors.push('Missing admission_no');
    if (!row.full_name) row.errors.push('Missing full_name');
    if (!/^\d{10,12}$/.test(row.parent_phone.replace(/\D/g, ''))) {
      row.errors.push('Invalid parent_phone (expect 10+ digits)');
    }
    if (row.gender && !['M', 'F', 'O'].includes(row.gender)) {
      row.errors.push('gender must be M, F, or O');
    }

    return row;
  });
}

export default function DashboardPage() {
  const { tenant, user } = useTenant();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [invoices, setInvoices] = useState<FeeInvoiceRecord[]>([]);
  const [summary, setSummary] = useState({
    totalBilledPaise: 0,
    totalCollectedPaise: 0,
    totalPendingPaise: 0,
    overdueCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // CSV Importer state
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [importingCsv, setImportingCsv] = useState(false);

  // Fee Structure Builder state
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [termLabel, setTermLabel] = useState('Q4');
  const [dueDate, setDueDate] = useState('2027-01-15');
  const [feeLines, setFeeLines] = useState<FeeLineItem[]>([
    { id: '1', label: 'Tuition Fee', amountRupees: 5500 },
    { id: '2', label: 'Smart Class & Lab Fee', amountRupees: 1200 },
  ]);
  const [creatingInvoice, setCreatingInvoice] = useState(false);

  // Tally XML preview state
  const [tallyXmlPreview, setTallyXmlPreview] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [stRes, invRes, sumRes] = await Promise.all([
        apiRequest<{ students: StudentRecord[] }>('/students?limit=200'),
        apiRequest<{ invoices: FeeInvoiceRecord[] }>('/fees/invoices'),
        apiRequest<{
          totalBilledPaise: number;
          totalCollectedPaise: number;
          totalPendingPaise: number;
          overdueCount: number;
        }>('/fees/summary'),
      ]);
      setStudents(stRes.students);
      setInvoices(invRes.invoices);
      setSummary(sumRes);
      if (stRes.students.length > 0 && !selectedStudentId) {
        setSelectedStudentId(stRes.students[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [user, selectedStudentId]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const csvPreview = useMemo(() => validateCsvText(csvText), [csvText]);
  const invalidCsvCount = csvPreview.filter((r) => r.errors.length > 0).length;

  async function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  }

  async function handleBulkCsvImport() {
    setErrorMsg(null);
    setStatusMsg(null);
    setImportingCsv(true);
    try {
      const res = await apiRequest<{
        processed: number;
        created: number;
        updated: number;
        failed: number;
      }>('/students/bulk-csv', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setStatusMsg(
        `CSV imported: ${res.created} created, ${res.updated} updated, ${res.failed} failed.`
      );
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setImportingCsv(false);
    }
  }

  const totalFeeRupees = feeLines.reduce(
    (sum, item) => sum + (Number(item.amountRupees) || 0),
    0
  );

  function addFeeLine() {
    setFeeLines((prev) => [
      ...prev,
      { id: String(Date.now()), label: 'Activity / Transport Fee', amountRupees: 800 },
    ]);
  }

  function removeFeeLine(id: string) {
    setFeeLines((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleCreateFeeInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudentId) {
      setErrorMsg('Select a student before issuing an invoice');
      return;
    }
    setCreatingInvoice(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const invoiceNo = `INV-${tenant.slug.slice(0, 4).toUpperCase()}-${termLabel}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;
      await apiRequest('/fees/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudentId,
          invoiceNo,
          academicYear: tenant.academicYear,
          termLabel,
          description: `${termLabel} Structured Fee (${feeLines.map((l) => l.label).join(', ')})`,
          lineItems: feeLines.map((l) => ({
            label: l.label,
            amountPaise: Math.round((Number(l.amountRupees) || 0) * 100),
          })),
          amountPaise: Math.round(totalFeeRupees * 100),
          dueDate,
        }),
      });
      setStatusMsg(`Issued invoice ${invoiceNo} (${formatInr(totalFeeRupees * 100)})`);
      await loadDashboardData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create fee invoice');
    } finally {
      setCreatingInvoice(false);
    }
  }

  function generateTallyPrimeXml(): string {
    const paidInvoices = invoices.filter((inv) => inv.status === 'PAID');
    const sourceRows =
      paidInvoices.length > 0
        ? paidInvoices
        : [
            {
              invoice_no: 'INV-SAMPLE-001',
              student_name: 'Aarav Sharma',
              admission_no: 'SXJ-2022-0501',
              term_label: 'Q3',
              paid_paise: 650000,
              payment_method: 'UPI',
              paid_at: new Date().toISOString(),
            } as Partial<FeeInvoiceRecord>,
          ];

    const vouchers = sourceRows
      .map((inv) => {
        const rupees = ((inv.paid_paise || 0) / 100).toFixed(2);
        const dateStr = (inv.paid_at || new Date().toISOString())
          .slice(0, 10)
          .replace(/-/g, '');
        const bankLedger =
          inv.payment_method === 'CASH' ? 'Cash-in-Hand' : 'HDFC School Fee Escrow A/c';
        const partyLedger = `${inv.student_name} (${inv.admission_no})`;

        return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="Receipt" ACTION="Create" OBJVIEW="Accounting Voucher View">
        <DATE>${dateStr}</DATE>
        <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${escapeXml(inv.invoice_no || '')}</VOUCHERNUMBER>
        <NARRATION>${escapeXml(
          `Fee Receipt ${inv.term_label || ''} - ${inv.student_name} (${inv.payment_method || 'ONLINE'})`
        )}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXml(partyLedger)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${rupees}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXml(bankLedger)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-${rupees}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(tenant.name)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
${vouchers}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
  }

  function handleDownloadTallyXml() {
    const xml = generateTallyPrimeXml();
    setTallyXmlPreview(xml);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TallyPrime-Receipts-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.xml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Admin Dashboard, CSV Importer &amp; Finance
          </h1>
          <p className="text-xs text-slate-500">
            Tenant-isolated student roster, fee structure builder, and TallyPrime XML receipts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTallyXmlPreview(generateTallyPrimeXml())}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileCode2 className="h-4 w-4" />
            Preview TallyPrime XML
          </button>
          <button
            type="button"
            onClick={handleDownloadTallyXml}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white shadow-sm"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <Download className="h-4 w-4" />
            Export TallyPrime Receipt XML
          </button>
          <button
            type="button"
            onClick={() => void loadDashboardData()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!user && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          Sign in from the top header (e.g. School Admin <strong>9829011101</strong> /{' '}
          <code>Password@123</code>) to load live tenant students and fee invoices.
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          <AlertCircle className="h-4 w-4" />
          {errorMsg}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Enrolled Students</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{students.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Total Billed</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {formatInr(summary.totalBilledPaise)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Collected</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {formatInr(summary.totalCollectedPaise)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Pending ({summary.overdueCount} Overdue)
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700">
            {formatInr(summary.totalPendingPaise)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Bulk CSV Student Importer */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet
                className="h-5 w-5"
                style={{ color: 'var(--brand-primary)' }}
              />
              <h2 className="text-sm font-bold text-slate-900">
                Bulk CSV Student Importer
              </h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              Upload .csv
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
          />

          <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-2.5 py-2">Line</th>
                  <th className="px-2.5 py-2">Adm No</th>
                  <th className="px-2.5 py-2">Student</th>
                  <th className="px-2.5 py-2">Class</th>
                  <th className="px-2.5 py-2">Phone</th>
                  <th className="px-2.5 py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {csvPreview.map((row) => (
                  <tr key={row.line}>
                    <td className="px-2.5 py-1.5 font-mono">{row.line}</td>
                    <td className="px-2.5 py-1.5 font-mono">{row.admission_no || '-'}</td>
                    <td className="px-2.5 py-1.5 font-medium">{row.full_name || '-'}</td>
                    <td className="px-2.5 py-1.5">
                      {row.grade}-{row.section}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono">{row.parent_phone}</td>
                    <td className="px-2.5 py-1.5">
                      {row.errors.length === 0 ? (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Valid
                        </span>
                      ) : (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                          {row.errors.join(', ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              {csvPreview.length} rows parsed &bull; {invalidCsvCount} validation errors
            </span>
            <button
              type="button"
              disabled={importingCsv || csvPreview.length === 0 || invalidCsvCount > 0 || !user}
              onClick={handleBulkCsvImport}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <Upload className="h-3.5 w-3.5" />
              {importingCsv ? 'Importing...' : 'Commit Bulk Upsert'}
            </button>
          </div>
        </section>

        {/* Dynamic Fee Structure Builder */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Dynamic Fee Structure &amp; Invoice Builder
            </h2>
            <button
              type="button"
              onClick={addFeeLine}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Head
            </button>
          </div>

          <form onSubmit={handleCreateFeeInvoice} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Student
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {students.length === 0 && <option value="">Load students first</option>}
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.class_name || st.admission_no})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Term
                </label>
                <select
                  value={termLabel}
                  onChange={(e) => setTermLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="Q1">Q1 (Apr-Jun)</option>
                  <option value="Q2">Q2 (Jul-Sep)</option>
                  <option value="Q3">Q3 (Oct-Dec)</option>
                  <option value="Q4">Q4 (Jan-Mar)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {feeLines.map((line) => (
                <div key={line.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={line.label}
                    onChange={(e) =>
                      setFeeLines((prev) =>
                        prev.map((item) =>
                          item.id === line.id ? { ...item, label: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Fee Head"
                    className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    value={line.amountRupees}
                    onChange={(e) =>
                      setFeeLines((prev) =>
                        prev.map((item) =>
                          item.id === line.id
                            ? { ...item, amountRupees: Number(e.target.value) }
                            : item
                        )
                      )
                    }
                    className="w-28 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => removeFeeLine(line.id)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-bold text-slate-900">
                <span>Total Invoice Amount</span>
                <span>{formatInr(totalFeeRupees * 100)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingInvoice || !user || !selectedStudentId || totalFeeRupees <= 0}
              className="w-full rounded-lg px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              {creatingInvoice ? 'Issuing Invoice...' : 'Generate Fee Invoice'}
            </button>
          </form>
        </section>
      </div>

      {/* TallyPrime XML Preview */}
      {tallyXmlPreview && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              TallyPrime Receipt Voucher XML Preview
            </h3>
            <button
              type="button"
              onClick={() => setTallyXmlPreview(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-4 text-[11px] text-emerald-300">
            {tallyXmlPreview}
          </pre>
        </section>
      )}

      {/* Recent Invoices Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Tenant Fee Ledger ({invoices.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Invoice No</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Term</th>
                <th className="px-3 py-2">Due Date</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Balance</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono font-medium">{inv.invoice_no}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{inv.student_name}</div>
                    <div className="text-[11px] text-slate-500">{inv.class_name}</div>
                  </td>
                  <td className="px-3 py-2">{inv.term_label}</td>
                  <td className="px-3 py-2 font-mono">{inv.due_date?.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-right font-mono">
                    {formatInr(inv.amount_paise + inv.late_fee_paise)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {formatInr(inv.balance_paise)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        inv.status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.status === 'OVERDUE'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    No invoices loaded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
