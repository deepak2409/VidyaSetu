'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lock,
  Save,
  Unlock,
  X,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import {
  API_BASE_URL,
  ApiError,
  apiRequest,
  formatInr,
  getStoredToken,
} from '@/lib/api';
import { ExamTerm, StudentRecord } from '@/types';

interface MarkDraft {
  marksObtained: string;
  remarks: string;
}

function calcGrade(marks: number, maxMarks: number): string {
  const pct = maxMarks > 0 ? (marks / maxMarks) * 100 : 0;
  if (pct >= 91) return 'A1';
  if (pct >= 81) return 'A2';
  if (pct >= 71) return 'B1';
  if (pct >= 61) return 'B2';
  if (pct >= 51) return 'C1';
  if (pct >= 41) return 'C2';
  if (pct >= 33) return 'D';
  return 'E';
}

export default function ExamsPage() {
  const { user } = useTenant();
  const [terms, setTerms] = useState<ExamTerm[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [subjectName, setSubjectName] = useState('Mathematics');
  const [maxMarks, setMaxMarks] = useState(100);
  const [drafts, setDrafts] = useState<Record<string, MarkDraft>>({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [lockedInfo, setLockedInfo] = useState<{
    studentId: string;
    studentName: string;
    overdueAmountPaise: number;
  } | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const loadExamsData = useCallback(async () => {
    if (!user) return;
    try {
      const [termsRes, stRes] = await Promise.all([
        apiRequest<{ terms: ExamTerm[] }>('/exams/terms'),
        apiRequest<{ students: StudentRecord[] }>('/students?limit=200'),
      ]);
      setTerms(termsRes.terms);
      setStudents(stRes.students);
      if (termsRes.terms.length > 0 && !selectedTermId) {
        setSelectedTermId(termsRes.terms[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load exams data');
    }
  }, [user, selectedTermId]);

  useEffect(() => {
    void loadExamsData();
  }, [loadExamsData]);

  function handleMarkKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number
  ) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = inputRefs.current[rowIndex + 1];
      if (next) {
        next.focus();
        next.select();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = inputRefs.current[rowIndex - 1];
      if (prev) {
        prev.focus();
        prev.select();
      }
    }
  }

  async function handleSaveMarks() {
    if (!selectedTermId || students.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const entriesByClass = new Map<
        string,
        Array<{
          studentId: string;
          subjectName: string;
          maxMarks: number;
          marksObtained: number;
          remarks?: string;
        }>
      >();

      for (const st of students) {
        const draft = drafts[st.id];
        if (!draft || draft.marksObtained.trim() === '' || !st.class_id) continue;
        const val = Number(draft.marksObtained);
        if (Number.isNaN(val) || val < 0 || val > maxMarks) {
          throw new Error(`Invalid marks for ${st.full_name} (0 - ${maxMarks})`);
        }
        const list = entriesByClass.get(st.class_id) || [];
        list.push({
          studentId: st.id,
          subjectName,
          maxMarks,
          marksObtained: val,
          remarks: draft.remarks || undefined,
        });
        entriesByClass.set(st.class_id, list);
      }

      if (entriesByClass.size === 0) {
        throw new Error('Enter marks for at least one student first.');
      }

      let totalSaved = 0;
      for (const [classId, entries] of entriesByClass.entries()) {
        const res = await apiRequest<{ upsertedCount: number }>(
          '/exams/marks/bulk-upsert',
          {
            method: 'POST',
            body: JSON.stringify({ examTermId: selectedTermId, classId, entries }),
          }
        );
        totalSaved += res.upsertedCount;
      }

      setStatusMsg(`Saved ${totalSaved} subject mark records for ${subjectName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save marks');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleFeeLockOverride(student: StudentRecord) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const nextVal = !Boolean(student.fee_lock_override);
      await apiRequest(`/exams/students/${student.id}/fee-lock-override`, {
        method: 'PATCH',
        body: JSON.stringify({ feeLockOverride: nextVal }),
      });
      setStudents((prev) =>
        prev.map((s) =>
          s.id === student.id ? { ...s, fee_lock_override: nextVal } : s
        )
      );
      setStatusMsg(
        `Updated fee_lock_override=${nextVal} for ${student.full_name}.`
      );
      setLockedInfo(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle override');
    }
  }

  async function handlePreviewHpc(student: StudentRecord) {
    if (!selectedTermId) return;
    setErrorMsg(null);
    setLockedInfo(null);

    try {
      const token = getStoredToken();
      const response = await fetch(
        `${API_BASE_URL}/exams/report-card/${student.id}/${selectedTermId}/pdf`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      if (response.status === 402) {
        const body = (await response.json()) as {
          overdueAmountPaise?: number;
        };
        setLockedInfo({
          studentId: student.id,
          studentName: student.full_name,
          overdueAmountPaise: body.overdueAmountPaise || 0,
        });
        return;
      }

      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new ApiError(body.error || 'Failed to render HPC PDF', response.status);
      }

      const blob = await response.blob();
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to preview HPC');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Exams Marks Grid &amp; NEP 2020 Holistic Progress Card
          </h1>
          <p className="text-xs text-slate-500">
            Press <kbd className="rounded border px-1">Enter</kbd> or{' '}
            <kbd className="rounded border px-1">&darr;</kbd> to advance rows, manage overdue-fee
            lock overrides, and preview A4 HPC PDFs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSaveMarks()}
          disabled={saving || !user}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Marks Grid'}
        </button>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {lockedInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
          <div>
            <strong>402 Payment Required:</strong> {lockedInfo.studentName} has{' '}
            <strong>{formatInr(lockedInfo.overdueAmountPaise)}</strong> in overdue fees.
            Report card PDF is locked until paid or overridden.
          </div>
          <button
            type="button"
            onClick={() => {
              const target = students.find((s) => s.id === lockedInfo.studentId);
              if (target) void handleToggleFeeLockOverride(target);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800"
          >
            <Unlock className="h-3.5 w-3.5" />
            Grant Fee Lock Override
          </button>
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm sm:grid-cols-3">
        <div>
          <label className="mb-1 block font-medium text-slate-600">Exam Term</label>
          <select
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.academic_year})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block font-medium text-slate-600">Subject</label>
          <input
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block font-medium text-slate-600">Max Marks</label>
          <input
            type="number"
            min={1}
            value={maxMarks}
            onChange={(e) => setMaxMarks(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2.5">Roll / Adm No</th>
              <th className="px-3 py-2.5">Student</th>
              <th className="px-3 py-2.5">Class</th>
              <th className="px-3 py-2.5">Marks (/ {maxMarks})</th>
              <th className="px-3 py-2.5">Grade</th>
              <th className="px-3 py-2.5">Teacher Remark</th>
              <th className="px-3 py-2.5">Fee Lock</th>
              <th className="px-3 py-2.5 text-right">HPC PDF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((st, idx) => {
              const draft = drafts[st.id] || { marksObtained: '', remarks: '' };
              const numVal = Number(draft.marksObtained);
              const grade =
                draft.marksObtained.trim() !== '' && !Number.isNaN(numVal)
                  ? calcGrade(numVal, maxMarks)
                  : '-';

              return (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono">
                    {st.roll_no || '-'} &bull; {st.admission_no}
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900">
                    {st.full_name}
                  </td>
                  <td className="px-3 py-2">{st.class_name || '-'}</td>
                  <td className="px-3 py-2">
                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="number"
                      min={0}
                      max={maxMarks}
                      value={draft.marksObtained}
                      onKeyDown={(e) => handleMarkKeyDown(e, idx)}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [st.id]: { ...draft, marksObtained: e.target.value },
                        }))
                      }
                      placeholder="0-100"
                      className="w-24 rounded border border-slate-300 px-2 py-1 font-mono focus:border-slate-900 focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 font-bold">{grade}</td>
                  <td className="px-3 py-2">
                    <input
                      value={draft.remarks}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [st.id]: { ...draft, remarks: e.target.value },
                        }))
                      }
                      placeholder="Observation..."
                      className="w-40 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleFeeLockOverride(st)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        st.fee_lock_override
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {st.fee_lock_override ? (
                        <>
                          <Unlock className="h-3 w-3" /> Override On
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" /> Enforced
                        </>
                      )}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => void handlePreviewHpc(st)}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: 'var(--brand-primary)' }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      HPC Preview
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="flex h-[88vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="text-sm font-bold text-slate-900">
                NEP 2020 Holistic Progress Card (A4 PDF Preview)
              </h2>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(pdfPreviewUrl);
                  setPdfPreviewUrl(null);
                }}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <iframe
              title="HPC PDF Preview"
              src={pdfPreviewUrl}
              className="h-full w-full flex-1 rounded-b-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
