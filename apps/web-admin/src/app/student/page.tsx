'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Bus,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  Lock,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest } from '@/lib/api';
import { StudentPortalResponse } from '@/types';

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export default function StudentPortalPage() {
  const { user, authLoading } = useTenant();
  const [data, setData] = useState<StudentPortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiRequest<StudentPortalResponse>('/student-portal/me')
      .then((res) => setData(res))
      .catch((err) =>
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load student portal')
      )
      .finally(() => setLoading(false));
  }, [user, authLoading]);

  if (!authLoading && !user) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm shadow-sm">
        <p className="text-slate-600">
          Please sign in with a Student account (e.g. Admission No{' '}
          <code className="font-mono font-bold">VS2026-209</code> /{' '}
          <code className="font-mono">Password@123</code>).
        </p>
        <Link
          href="/login"
          className="mt-4 inline-flex rounded-lg px-4 py-2 text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        >
          Go to Unified Login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
          Loading student workspace...
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {data && (
        <>
          {/* Student Profile Header Card */}
          <section
            className="rounded-2xl border bg-white p-5 shadow-sm"
            style={{ borderLeftWidth: '6px', borderLeftColor: 'var(--brand-primary)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    {data.student.fullName}
                  </h1>
                  <p className="text-xs text-slate-600">
                    {data.student.className || 'Class'} &bull; Admission No:{' '}
                    <span className="font-mono font-semibold">
                      {data.student.admissionNo}
                    </span>
                    {data.student.rollNo ? ` • Roll #${data.student.rollNo}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2">
                  <div className="text-[10px] font-semibold uppercase text-emerald-700">
                    Attendance
                  </div>
                  <div className="text-lg font-bold text-emerald-900">
                    {data.attendance.percentage}%
                  </div>
                  <div className="text-[10px] text-emerald-700">
                    {data.attendance.presentDays}/{data.attendance.totalMarked} days
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
                    <Bus className="h-3 w-3" /> Transport
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {data.student.routeCode || 'Self / Walk'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {data.student.stopName || 'Campus'}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Weekly Class Timetable */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <CalendarClock
                  className="h-4 w-4"
                  style={{ color: 'var(--brand-primary)' }}
                />
                <h2 className="text-sm font-bold text-slate-900">
                  Class Timetable ({data.student.className})
                </h2>
              </div>

              {data.timetable.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">
                  No timetable slots published for your class yet.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.timetable.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {slot.subject_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {DAY_NAMES[slot.day_of_week] || `Day ${slot.day_of_week}`} &bull; Period{' '}
                          {slot.period_no} ({slot.start_time.slice(0, 5)}–
                          {slot.end_time.slice(0, 5)})
                        </div>
                      </div>
                      <div className="text-right text-[11px] text-slate-600">
                        <div className="font-medium">{slot.teacher_name || '-'}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {slot.room_code || '-'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Homework Assignments */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <BookOpen
                  className="h-4 w-4"
                  style={{ color: 'var(--brand-primary)' }}
                />
                <h2 className="text-sm font-bold text-slate-900">
                  Homework Assignments ({data.homework.length})
                </h2>
              </div>

              {data.homework.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">
                  No homework assignments posted for your class.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {data.homework.map((hw) => (
                    <div
                      key={hw.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="font-bold uppercase"
                          style={{ color: 'var(--brand-primary)' }}
                        >
                          {hw.subject}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {hw.due_date ? `Due ${hw.due_date.slice(0, 10)}` : 'Daily'}
                        </span>
                      </div>
                      <div className="mt-1 font-bold text-slate-900">{hw.title}</div>
                      <p className="mt-0.5 text-slate-600">{hw.description}</p>
                      <div className="mt-1.5 text-[11px] text-slate-400">
                        Assigned by {hw.teacher_name || 'Class Teacher'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Term-1 Academic Results (Read-Only Fee Lock Notice without Parent Payment Controls) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Award
                className="h-4 w-4"
                style={{ color: 'var(--brand-primary)' }}
              />
              <h2 className="text-sm font-bold text-slate-900">
                Term-1 Academic Results
              </h2>
            </div>

            {data.results.marksLocked ? (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <div className="font-bold">Results View Temporarily Locked</div>
                  <p className="mt-1 leading-relaxed">{data.results.lockNotice}</p>
                </div>
              </div>
            ) : data.results.marks.length === 0 ? (
              <p className="text-xs text-slate-500">No published term marks yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Term</th>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2 text-right">Max</th>
                      <th className="px-3 py-2 text-right">Obtained</th>
                      <th className="px-3 py-2">Grade</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.results.marks.map((m, idx) => (
                      <tr key={`${m.subject_name}-${idx}`}>
                        <td className="px-3 py-2">{m.term_name}</td>
                        <td className="px-3 py-2 font-semibold">{m.subject_name}</td>
                        <td className="px-3 py-2 text-right font-mono">{m.max_marks}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {m.marks_obtained}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            {m.grade || '-'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{m.remarks || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Recent Attendance Log */}
            {data.attendance.recent.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Recent Attendance Log
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.attendance.recent.map((r) => (
                    <span
                      key={r.attendance_date}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                        r.status === 'ABSENT'
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {r.attendance_date.slice(0, 10)}: {r.status}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
