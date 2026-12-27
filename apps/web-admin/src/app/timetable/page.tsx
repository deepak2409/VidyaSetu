'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, UserPlus } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest } from '@/lib/api';
import { SchoolRoom, SubstitutionCandidate, TimetableSlot } from '@/types';

const DAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

export default function TimetablePage() {
  const { user } = useTenant();
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [rooms, setRooms] = useState<SchoolRoom[]>([]);
  const [subDate, setSubDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [candidates, setCandidates] = useState<SubstitutionCandidate[]>([]);
  const [selectedSlotInfo, setSelectedSlotInfo] = useState<{
    teacher_id: string | null;
    subject_name: string;
    class_name: string;
  } | null>(null);

  // Slot builder form
  const [classId, setClassId] = useState('33333333-3333-4333-8333-333333330051');
  const [roomId, setRoomId] = useState('');
  const [teacherId, setTeacherId] = useState('22222222-2222-4222-8222-222222221103');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [periodNo, setPeriodNo] = useState(1);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('08:45');
  const [subjectName, setSubjectName] = useState('Mathematics');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [slotsRes, roomsRes] = await Promise.all([
        apiRequest<{ slots: TimetableSlot[] }>('/timetable/slots'),
        apiRequest<{ rooms: SchoolRoom[] }>('/timetable/rooms'),
      ]);
      setSlots(slotsRes.slots);
      setRooms(roomsRes.rooms);
      if (roomsRes.rooms.length > 0 && !roomId) {
        setRoomId(roomsRes.rooms[0].id);
      }
      if (slotsRes.slots.length > 0 && !selectedSlotId) {
        setSelectedSlotId(slotsRes.slots[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load timetable');
    }
  }, [user, roomId, selectedSlotId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Client-side pre-flight conflict check
  const localConflict = slots.find(
    (s) =>
      s.day_of_week === dayOfWeek &&
      s.period_no === periodNo &&
      s.class_id !== classId &&
      ((teacherId && s.teacher_id === teacherId) || (roomId && s.room_id === roomId))
  );

  async function handleUpsertSlot(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest('/timetable/slots', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          roomId: roomId || null,
          teacherId: teacherId || null,
          dayOfWeek,
          periodNo,
          startTime,
          endTime,
          subjectName,
        }),
      });
      setStatusMsg(`Saved ${subjectName} for Day ${dayOfWeek}, Period ${periodNo}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save slot');
    }
  }

  async function handleSolveSubstitution() {
    if (!selectedSlotId) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        slot: { teacher_id: string | null; subject_name: string; class_name: string };
        candidates: SubstitutionCandidate[];
      }>(
        `/timetable/substitutions/candidates?date=${encodeURIComponent(
          subDate
        )}&timetableSlotId=${encodeURIComponent(selectedSlotId)}`
      );
      setCandidates(res.candidates);
      setSelectedSlotInfo(res.slot);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Substitution solver failed');
    }
  }

  async function handleAssignSubstitute(substituteTeacherId: string, name: string) {
    if (!selectedSlotId || !selectedSlotInfo?.teacher_id) {
      setErrorMsg('Selected slot has no assigned regular teacher to substitute.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest('/timetable/substitutions/assign', {
        method: 'POST',
        body: JSON.stringify({
          substitutionDate: subDate,
          timetableSlotId: selectedSlotId,
          absentTeacherId: selectedSlotInfo.teacher_id,
          substituteTeacherId,
        }),
      });
      setStatusMsg(`Assigned ${name} as substitute for ${selectedSlotInfo.class_name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to assign substitute');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Conflict-Free Timetable &amp; Morning Substitution Solver
        </h1>
        <p className="text-xs text-slate-500">
          Prevents double-booked teachers/rooms and ranks free teachers by subject affinity &amp; workload.
        </p>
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Conflict-Free Timetable Builder */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Conflict-Checked Slot Builder
          </h2>
          <form onSubmit={handleUpsertSlot} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Class ID</label>
                <input
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Teacher ID</label>
                <input
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Day</label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                >
                  {DAYS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Period</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={periodNo}
                  onChange={(e) => setPeriodNo(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Room</label>
                <select
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                >
                  <option value="">Unassigned</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.room_code} - {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <input
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>

            {localConflict && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Potential conflict detected with {localConflict.class_name} (
                {localConflict.subject_name}).
              </div>
            )}

            <button
              type="submit"
              disabled={!user}
              className="w-full rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              Upsert Timetable Slot
            </button>
          </form>
        </section>

        {/* Morning Smart Substitution Solver */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
            <h2 className="text-sm font-bold text-slate-900">
              Morning Smart Substitution Solver
            </h2>
          </div>

          <div className="flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-slate-600">Date</label>
              <input
                type="date"
                value={subDate}
                onChange={(e) => setSubDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block font-medium text-slate-600">
                Timetable Slot Needing Cover
              </label>
              <select
                value={selectedSlotId}
                onChange={(e) => setSelectedSlotId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
              >
                {slots.length === 0 && <option value="">No slots created yet</option>}
                {slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Day {s.day_of_week} P{s.period_no} &bull; {s.class_name} ({s.subject_name}) -{' '}
                    {s.teacher_name || 'No teacher'}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedSlotId || !user}
              onClick={() => void handleSolveSubstitution()}
              className="rounded-lg px-4 py-2 font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              Score Free Teachers
            </button>
          </div>

          <div className="mt-4 space-y-2">
            {candidates.map((c) => (
              <div
                key={c.teacherId}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {c.fullName}{' '}
                    <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      Score: {c.score}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">{c.reasons.join(' • ')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAssignSubstitute(c.teacherId, c.fullName)}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Assign
                </button>
              </div>
            ))}
            {candidates.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">
                Select a slot and click &ldquo;Score Free Teachers&rdquo; to rank available substitutes.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Timetable Grid */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Active Timetable Slots ({slots.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Day / Period</th>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Subject</th>
                <th className="px-3 py-2">Teacher</th>
                <th className="px-3 py-2">Room</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slots.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono">
                    Day {s.day_of_week} &bull; P{s.period_no}
                  </td>
                  <td className="px-3 py-2 font-mono">
                    {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
                  </td>
                  <td className="px-3 py-2 font-semibold">{s.class_name}</td>
                  <td className="px-3 py-2">{s.subject_name}</td>
                  <td className="px-3 py-2">{s.teacher_name || '-'}</td>
                  <td className="px-3 py-2 font-mono">{s.room_code || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
