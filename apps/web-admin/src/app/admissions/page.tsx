'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Columns3,
  Plus,
  Table2,
  UserCheck,
  X,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, formatInr } from '@/lib/api';
import { AdmissionEnquiry, EnquiryStatus } from '@/types';

const STAGES: EnquiryStatus[] = [
  'NEW',
  'CONTACTED',
  'VISIT_SCHEDULED',
  'ASSESSMENT_DONE',
  'OFFERED',
  'ADMITTED',
];

export default function AdmissionsPage() {
  const { user } = useTenant();
  const [enquiries, setEnquiries] = useState<AdmissionEnquiry[]>([]);
  const [viewMode, setViewMode] = useState<'KANBAN' | 'TABLE'>('KANBAN');
  const [showNewModal, setShowNewModal] = useState(false);
  const [enrollTarget, setEnrollTarget] = useState<AdmissionEnquiry | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New enquiry form
  const [studentName, setStudentName] = useState('');
  const [applyingGrade, setApplyingGrade] = useState('5');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [notes, setNotes] = useState('');

  // 1-Click Enroll form
  const [section, setSection] = useState('A');
  const [q1Rupees, setQ1Rupees] = useState(6500);
  const [enrolling, setEnrolling] = useState(false);

  const loadEnquiries = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ enquiries: AdmissionEnquiry[] }>(
        '/admissions/enquiries'
      );
      setEnquiries(res.enquiries);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load enquiries');
    }
  }, [user]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  async function handleCreateEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/admissions/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          studentName,
          applyingGrade,
          parentName,
          parentPhone,
          previousSchool: previousSchool || undefined,
          notes: notes || undefined,
        }),
      });
      setShowNewModal(false);
      setStudentName('');
      setParentName('');
      setParentPhone('');
      setPreviousSchool('');
      setNotes('');
      setStatusMsg('Walk-in enquiry added to pipeline.');
      await loadEnquiries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create enquiry');
    }
  }

  async function handleStageChange(id: string, nextStatus: EnquiryStatus) {
    setErrorMsg(null);
    try {
      await apiRequest(`/admissions/enquiries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadEnquiries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update stage');
    }
  }

  async function handleOneClickEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollTarget) return;
    setEnrolling(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{
        student: { admission_no: string; full_name: string };
        q1Invoice: { invoice_no: string; amount_paise: number };
      }>(`/admissions/enquiries/${enrollTarget.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          section,
          q1AmountPaise: Math.round(q1Rupees * 100),
        }),
      });
      setStatusMsg(
        `Enrolled ${res.student.full_name} (${res.student.admission_no}) and generated Q1 invoice ${res.q1Invoice.invoice_no} (${formatInr(res.q1Invoice.amount_paise)}).`
      );
      setEnrollTarget(null);
      await loadEnquiries();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '1-Click Enroll failed');
    } finally {
      setEnrolling(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Admissions CRM &amp; 1-Click Enroll
          </h1>
          <p className="text-xs text-slate-500">
            Track walk-in enquiries and convert directly into enrolled student + Q1 fee invoice.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('KANBAN')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${
                viewMode === 'KANBAN' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium ${
                viewMode === 'TABLE' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            disabled={!user}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <Plus className="h-4 w-4" />
            New Walk-In Enquiry
          </button>
        </div>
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

      {viewMode === 'KANBAN' ? (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 lg:grid-cols-6">
          {STAGES.map((stage) => {
            const stageItems = enquiries.filter((e) => e.status === stage);
            return (
              <div
                key={stage}
                className="flex min-h-[340px] flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                    {stage.replace(/_/g, ' ')}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {stageItems.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {stageItems.map((enq) => (
                    <div
                      key={enq.id}
                      className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                        <span>{enq.enquiry_no}</span>
                        <span>Class {enq.applying_grade}</span>
                      </div>
                      <div className="mt-1 text-xs font-bold text-slate-900">
                        {enq.student_name}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {enq.parent_name} &bull; {enq.parent_phone}
                      </div>

                      {enq.status !== 'ADMITTED' && (
                        <div className="mt-2.5 flex flex-col gap-1.5">
                          <select
                            aria-label="Move stage"
                            value={enq.status}
                            onChange={(e) =>
                              void handleStageChange(enq.id, e.target.value as EnquiryStatus)
                            }
                            className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                          >
                            {STAGES.filter((s) => s !== 'ADMITTED').map((s) => (
                              <option key={s} value={s}>
                                {s.replace(/_/g, ' ')}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setEnrollTarget(enq)}
                            className="inline-flex w-full items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] font-semibold text-white"
                            style={{ backgroundColor: 'var(--brand-primary)' }}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            1-Click Enroll
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Enquiry No</th>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3 py-2.5">Grade</th>
                <th className="px-3 py-2.5">Parent &amp; Phone</th>
                <th className="px-3 py-2.5">Stage</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {enquiries.map((enq) => (
                <tr key={enq.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono">{enq.enquiry_no}</td>
                  <td className="px-3 py-2.5 font-semibold">{enq.student_name}</td>
                  <td className="px-3 py-2.5">Class {enq.applying_grade}</td>
                  <td className="px-3 py-2.5">
                    {enq.parent_name} ({enq.parent_phone})
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      {enq.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {enq.status !== 'ADMITTED' ? (
                      <button
                        type="button"
                        onClick={() => setEnrollTarget(enq)}
                        className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold text-white"
                        style={{ backgroundColor: 'var(--brand-primary)' }}
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        1-Click Enroll
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Enrolled
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {enquiries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    No admission enquiries yet. Click &ldquo;New Walk-In Enquiry&rdquo; to add one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">New Walk-In Enquiry</h2>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateEnquiry} className="space-y-3 text-xs">
              <input
                required
                placeholder="Student Full Name"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Applying Grade (e.g. 5)"
                  value={applyingGrade}
                  onChange={(e) => setApplyingGrade(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  placeholder="Parent Mobile"
                  value={parentPhone}
                  onChange={(e) => setParentPhone(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <input
                required
                placeholder="Parent / Guardian Name"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                placeholder="Previous School (optional)"
                value={previousSchool}
                onChange={(e) => setPreviousSchool(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <textarea
                placeholder="Notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <button
                type="submit"
                className="w-full rounded-lg px-4 py-2.5 font-semibold text-white"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                Save Enquiry
              </button>
            </form>
          </div>
        </div>
      )}

      {enrollTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                1-Click Enroll: {enrollTarget.student_name}
              </h2>
              <button type="button" onClick={() => setEnrollTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="mb-4 text-xs text-slate-600">
              Creates student record in Class {enrollTarget.applying_grade}, links/creates parent{' '}
              <strong>{enrollTarget.parent_phone}</strong>, and generates Q1 invoice atomically.
            </p>
            <form onSubmit={handleOneClickEnroll} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Section</label>
                  <input
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Q1 Fee Amount (INR)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={q1Rupees}
                    onChange={(e) => setQ1Rupees(Number(e.target.value))}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={enrolling}
                className="w-full rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {enrolling ? 'Enrolling...' : 'Confirm Enroll & Generate Q1 Invoice'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
