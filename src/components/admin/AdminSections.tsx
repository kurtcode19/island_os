import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { SPRING_TAB, SPRING_SNAPPY, TAP_SCALE } from '../../lib/motion';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, getDoc, updateDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { toast } from 'sonner';
import { DININGGASAN_BUSINESS_ID, DININGGASAN_ROOM_COUNT, DININGGASAN_IMAGES } from '../../data/dininggasanData';
import { dayKey, backfillRoomAssignments } from '../../lib/roomAssignment';
import {
  UilTrashAlt, UilPlus, UilDollarSign, UilBedDouble, UilChartPie, UilSave, UilBell, UilUsersAlt, UilShield, UilCalendar, UilFileAlt,
  UilBuilding, UilAngleLeftB, UilAngleRightB, UilClock
} from '@/icons';
import { downloadCsv } from '../../lib/csv';
import {
  getBookingAmountPaid,
  getBookingBalance,
  DEFAULT_DOWNPAYMENT_POLICY,
  resolveDownpaymentPolicy,
  DOWNPAYMENT_PERCENT_PRESETS,
  type DownpaymentPolicy,
} from '../../lib/paymentUtils';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid
} from 'recharts';

export function AnalyticsSection({ bookings }: { bookings: any[] }) {
  const paid = bookings.filter(b => b.paymentStatus === 'PAID' || b.paymentStatus === 'VERIFIED' || b.paymentStatus === 'PARTIAL');
  const totalRevenue = paid.reduce((s, b) => s + getBookingAmountPaid(b), 0);
  const confirmed = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
  const pending = bookings.filter(b => b.status === 'pending').length;
  const cancelled = bookings.filter(b => b.status === 'cancelled').length;
  const eventCount = bookings.filter(b => b.bookingCategory === 'event').length;
  const roomCount = bookings.length - eventCount;
  const total = bookings.length || 1;
  const adr = paid.length ? Math.round(totalRevenue / paid.length) : 0;
  const cancelRate = Math.round((cancelled / total) * 100);
  const partialBookings = bookings.filter(b => b.status !== 'cancelled' && b.paymentStatus === 'PARTIAL' && getBookingBalance(b) > 0);
  const outstandingBalance = partialBookings.reduce((s, b) => s + getBookingBalance(b), 0);

  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString('default', { month: 'short' });
    const revenue = paid.filter(b => {
      const t = b.createdAt?.toDate?.() || new Date(b.date || 0);
      return t.toISOString().slice(0, 7) === key;
    }).reduce((s, b) => s + getBookingAmountPaid(b), 0);
    const count = bookings.filter(b => {
      const t = b.createdAt?.toDate?.() || new Date(b.date || 0);
      return t.toISOString().slice(0, 7) === key;
    }).length;
    return { label, revenue, count };
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Analytics & Performance</h2>
        <p className="text-gray-600">Live revenue, booking volume, and operational trends</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Collected Revenue', value: `₱${totalRevenue.toLocaleString()}`, sub: `${paid.length} paid/downpayment`, color: 'text-emerald-700' },
          { label: 'Outstanding Balances', value: `₱${outstandingBalance.toLocaleString()}`, sub: `${partialBookings.length} booking${partialBookings.length === 1 ? '' : 's'} with balance`, color: outstandingBalance > 0 ? 'text-amber-700' : 'text-gray-900' },
          { label: 'Active & Confirmed', value: confirmed, sub: `${roomCount} rooms · ${eventCount} events`, color: 'text-slate-900' },
          { label: 'Avg Booking Value', value: `₱${adr.toLocaleString()}`, sub: `${pending} pending review`, color: 'text-[#8b7355]' },
          { label: 'Cancellation Rate', value: `${cancelRate}%`, sub: `${cancelled} of ${bookings.length} total`, color: cancelRate > 20 ? 'text-red-600' : 'text-gray-900' },
        ].map(s => (
          <div key={s.label} className="apple-card bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-xs text-gray-500 font-semibold mb-1.5">{s.label}</p>
            <p className={`text-2xl font-bold tabular-price ${s.color}`}>{s.value}</p>
            <p className="text-[11px] text-gray-400 mt-1">{s.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-base font-semibold text-gray-900 mb-4">Revenue Trend (Last 6 Months)</h3>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={monthly}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="label" fontSize={12} stroke="#94a3b8" />
              <YAxis fontSize={12} stroke="#94a3b8" />
              <Tooltip />
              <Line type="monotone" dataKey="revenue" stroke="#8b7355" strokeWidth={2.5} dot={{ r: 4, fill: '#8b7355' }} name="Revenue (₱)" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-base font-semibold text-gray-900 mb-4">Monthly Booking Volume</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthly}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="label" fontSize={12} stroke="#94a3b8" />
              <YAxis fontSize={12} stroke="#94a3b8" allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#334155" radius={[6, 6, 0, 0]} name="Bookings" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export function DashboardSection({ bookings }: { bookings: any[] }) {
  const paid = bookings.filter(b => b.paymentStatus === 'PAID' || b.paymentStatus === 'VERIFIED' || b.paymentStatus === 'PARTIAL');
  const totalRevenue = paid.reduce((s, b) => s + getBookingAmountPaid(b), 0);
  const confirmed = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
  const pending = bookings.filter(b => b.status === 'pending').length;
  const cancelled = bookings.filter(b => b.status === 'cancelled').length;

  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString('default', { month: 'short' });
    const revenue = paid.filter(b => {
      const t = b.createdAt?.toDate?.() || new Date(b.date || 0);
      return t.toISOString().slice(0, 7) === key;
    }).reduce((s, b) => s + (b.amount || 0), 0);
    const count = bookings.filter(b => {
      const t = b.createdAt?.toDate?.() || new Date(b.date || 0);
      return t.toISOString().slice(0, 7) === key;
    }).length;
    return { label, revenue, count };
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Dashboard</h2>
        <p className="text-gray-600">Overview of Dininggasan operations</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Bookings', value: bookings.length, color: 'text-gray-900' },
          { label: 'Confirmed', value: confirmed, color: 'text-green-600' },
          { label: 'Pending', value: pending, color: 'text-yellow-600' },
          { label: 'Revenue (Paid)', value: `₱${totalRevenue.toLocaleString()}`, color: 'text-blue-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-xs text-gray-500 font-semibold mb-2">{s.label}</p>
            <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Last 6 Months</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={monthly}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="label" fontSize={12} stroke="#94a3b8" />
            <YAxis fontSize={12} stroke="#94a3b8" />
            <Tooltip />
            <Bar dataKey="revenue" fill="#0f172a" radius={[6, 6, 0, 0]} name="Revenue (₱)" />
            <Bar dataKey="count" fill="#22c55e" radius={[6, 6, 0, 0]} name="Bookings" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <p className="text-sm text-gray-500">Cancelled bookings: <span className="font-bold text-red-600">{cancelled}</span></p>
      </div>
    </div>
  );
}

export function RoomsSection({
  bookings,
  getRoomStatus,
  selectedDate,
  setSelectedDate,
  onSelectBooking,
  onQuickBookRoom,
  onQuickBookEvent,
}: {
  bookings: any[];
  getRoomStatus: (roomId: number, checkDate?: string) => { status: string; color: string; booking?: any };
  selectedDate: string;
  setSelectedDate: (d: string) => void;
  onSelectBooking?: (booking: any) => void;
  onQuickBookRoom?: (roomNumber: string, date: string) => void;
  onQuickBookEvent?: (date: string) => void;
}) {
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [price, setPrice] = useState('');
  const [backfilling, setBackfilling] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState<'all' | 'rooms' | 'events'>('all');
  const [month, setMonth] = useState(() => {
    const base = selectedDate ? new Date(`${selectedDate}T12:00:00`) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  useEffect(() => {
    getDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID)).then(snap => {
      if (snap.exists()) setRoomTypes(snap.data().roomTypes || []);
    });
  }, []);

  const savePrice = async (idx: number) => {
    const p = parseFloat(price);
    if (isNaN(p) || p <= 0) { toast.error('Enter a valid price'); return; }
    const next = roomTypes.map((rt, i) => i === idx ? { ...rt, basePrice: p } : rt);
    try {
      await updateDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), { roomTypes: next });
      setRoomTypes(next);
      setEditIdx(null);
      toast.success('Room rate updated');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'businesses');
    }
  };

  const roomCount = roomTypes.find(rt => rt.unitCount)?.unitCount
    || roomTypes[0]?.unitCount
    || DININGGASAN_ROOM_COUNT;
  const rooms = Array.from({ length: roomCount }, (_, i) => ({ id: i + 1, number: String(i + 1).padStart(2, '0') }));
  const todayStr = dayKey(new Date());

  const getEventsForDate = (key: string) =>
    bookings.filter(b => {
      if (b.bookingCategory !== 'event' || b.status === 'cancelled') return false;
      if (b.eventStartTimestamp?.toDate) {
        return dayKey(b.eventStartTimestamp.toDate()) === key;
      }
      return typeof b.date === 'string' && b.date.startsWith(key);
    });

  const dayStatus = (key: string) => {
    let booked = 0, pending = 0;
    for (const r of rooms) {
      const s = getRoomStatus(r.id, key);
      if (s.status === 'booked') booked++;
      else if (s.status === 'pending') pending++;
    }
    const events = getEventsForDate(key);
    return { booked, pending, total: rooms.length, events };
  };

  const shiftSelectedDate = (delta: number) => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() + delta);
    const next = dayKey(d);
    setSelectedDate(next);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };

  const selectedDayInfo = dayStatus(selectedDate);
  const selectedOccupiedCount = selectedDayInfo.booked + selectedDayInfo.pending;
  const selectedOccupancyPct = Math.round((selectedOccupiedCount / selectedDayInfo.total) * 100);
  const formattedSelectedDate = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Room & Venue Calendar</h2>
          <p className="text-xs sm:text-sm text-gray-500">
            Click any date to inspect occupancy, manage bookings, or log a walk-in for rooms & Function Room
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              setBackfilling(true);
              try {
                const n = await backfillRoomAssignments(bookings);
                toast.success(n ? `Assigned rooms to ${n} booking(s)` : 'All stays already have rooms');
              } catch { toast.error('Backfill failed'); }
              finally { setBackfilling(false); }
            }}
            disabled={backfilling}
            className="px-3.5 py-2 text-xs font-semibold bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg disabled:opacity-50 transition-colors"
          >
            {backfilling ? 'Assigning...' : 'Assign Missing Rooms'}
          </button>
          {onQuickBookEvent && (
            <button
              onClick={() => onQuickBookEvent(selectedDate)}
              className="px-3.5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <UilPlus size="14" /> Book Function Room
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Interactive Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-5 items-start">
        {/* Left: Monthly Availability Calendar */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition-colors"
                aria-label="Previous month"
              >
                <UilAngleLeftB size="16" />
              </button>
              <h3 className="text-sm sm:text-base font-bold text-gray-900 min-w-[140px] text-center">
                {month.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
              </h3>
              <button
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition-colors"
                aria-label="Next month"
              >
                <UilAngleRightB size="16" />
              </button>
              <button
                onClick={() => {
                  const t = new Date();
                  setMonth(new Date(t.getFullYear(), t.getMonth(), 1));
                  setSelectedDate(dayKey(t));
                }}
                className="ml-1 px-3 py-1.5 text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors"
              >
                Today
              </button>
            </div>

            {/* Calendar Layer Filter */}
            <div className="inline-flex bg-gray-100 p-0.5 rounded-lg border border-gray-200 text-[11px]">
              {([
                { id: 'all', label: 'All' },
                { id: 'rooms', label: 'Rooms' },
                { id: 'events', label: 'Venue' },
              ] as const).map(tab => {
                const isTabActive = calendarFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setCalendarFilter(tab.id)}
                    className={`relative px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                      isTabActive ? 'text-gray-900' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {isTabActive && (
                      <motion.span
                        layoutId="rooms-calendar-filter"
                        transition={SPRING_TAB}
                        className="absolute inset-0 rounded-md bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center mb-1.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
              <div key={d} className="text-[11px] font-bold uppercase tracking-wider text-gray-400 py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`lead-${i}`} className="min-h-[68px] sm:min-h-[76px]" />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const key = dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1));
              const st = dayStatus(key);
              const occupied = st.booked + st.pending;
              const isSel = key === selectedDate;
              const isToday = key === todayStr;
              const showRooms = calendarFilter !== 'events';
              const showEvents = calendarFilter !== 'rooms';

              const roomBadgeClass =
                st.booked >= st.total
                  ? 'bg-emerald-600 text-white'
                  : st.booked > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : st.pending > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'text-gray-400';

              return (
                <motion.button
                  key={key}
                  whileHover={{ y: -1.5 }}
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={() => setSelectedDate(key)}
                  title={`${key}: ${occupied}/${st.total} rooms taken${st.events.length ? `, ${st.events.length} venue event(s)` : ''}`}
                  className={`min-h-[68px] sm:min-h-[76px] p-1.5 sm:p-2 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                    isSel
                      ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-900/15 shadow-xs'
                      : 'border-gray-100 bg-white hover:border-gray-300 hover:bg-gray-50/70 hover:shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className={`text-xs font-bold leading-none ${
                      isToday
                        ? 'px-1.5 py-0.5 rounded-md bg-slate-900 text-white'
                        : isSel
                        ? 'text-slate-900'
                        : 'text-gray-700'
                    }`}>
                      {i + 1}
                    </span>
                    {st.pending > 0 && showRooms && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title={`${st.pending} pending room hold(s)`} />
                    )}
                  </div>

                  <div className="space-y-1 w-full">
                    {showRooms && occupied > 0 && (
                      <div className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold text-center truncate ${roomBadgeClass}`}>
                        {occupied}/{st.total}
                      </div>
                    )}
                    {showEvents && st.events.length > 0 && (
                      <div className="px-1.5 py-0.5 rounded-md text-[9px] font-bold text-center truncate bg-amber-500/15 text-amber-900 border border-amber-300/60">
                        {st.events.length > 1 ? `${st.events.length} Events` : 'Venue'}
                      </div>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 pt-3.5 border-t border-gray-100 text-[11px] text-gray-500">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-200 inline-block" /> Partial Rooms</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-emerald-600 inline-block" /> Fully Booked</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300 inline-block" /> Pending Hold</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-amber-500/25 border border-amber-400 inline-block" /> Function Room Event</span>
          </div>
        </div>

        {/* Right: Selected Date Inspector */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-5">
          {/* Date Header & Steppers */}
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-gray-100">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Selected Date</p>
              <h3 className="text-base font-bold text-gray-900 mt-0.5">{formattedSelectedDate}</h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => shiftSelectedDate(-1)}
                className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600"
                title="Previous day"
              >
                <UilAngleLeftB size="15" />
              </button>
              <button
                onClick={() => shiftSelectedDate(1)}
                className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600"
                title="Next day"
              >
                <UilAngleRightB size="15" />
              </button>
            </div>
          </div>

          {/* Function Room Schedule for Selected Date */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <UilBuilding size="14" className="text-amber-600" />
                Function Room ({selectedDayInfo.events.length})
              </span>
              {onQuickBookEvent && (
                <button
                  onClick={() => onQuickBookEvent(selectedDate)}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-900 flex items-center gap-1"
                >
                  <UilPlus size="13" /> Add Event
                </button>
              )}
            </div>

            {selectedDayInfo.events.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500">Function Room is open on this date</span>
                {onQuickBookEvent && (
                  <button
                    onClick={() => onQuickBookEvent(selectedDate)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 hover:border-amber-400 text-[11px] font-semibold text-gray-700 transition-colors shrink-0"
                  >
                    Book Venue
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {selectedDayInfo.events.map((ev: any) => (
                  <button
                    key={ev.id}
                    onClick={() => onSelectBooking?.(ev)}
                    className="w-full text-left p-3 rounded-xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200 transition-all flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 truncate">{ev.touristName || 'Event Host'}</p>
                      <p className="text-[11px] text-amber-900/80 flex items-center gap-1 mt-0.5 capitalize">
                        <UilClock size="12" />
                        {ev.timeSlot ? `${ev.timeSlot} (${ev.durationHours || 0}h)` : ev.date} · {ev.expectedPax || ev.adults || '—'} pax
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize shrink-0 ${
                      ev.status === 'confirmed' || ev.status === 'checked_in'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-200/80 text-amber-900'
                    }`}>
                      {(ev.status || 'pending').replace('_', ' ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 12-Room Interactive Board for Selected Date */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <UilBedDouble size="14" className="text-slate-700" />
                Rooms ({selectedOccupiedCount}/{selectedDayInfo.total} taken · {selectedOccupancyPct}%)
              </span>
              <span className="text-[11px] text-gray-400">Click to manage or book</span>
            </div>

            <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${selectedOccupancyPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
              {rooms.map(room => {
                const s = getRoomStatus(room.id, selectedDate);
                const guestFirst = s.booking?.touristName?.split(' ')[0];
                const tileClass =
                  s.status === 'booked'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                    : s.status === 'pending'
                    ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
                    : 'bg-gray-50 hover:bg-white hover:border-slate-700 text-gray-800 border-gray-200';
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      if (s.booking && onSelectBooking) {
                        onSelectBooking(s.booking);
                      } else if (!s.booking && onQuickBookRoom) {
                        onQuickBookRoom(room.number, selectedDate);
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-center transition-all active:scale-95 ${tileClass}`}
                    title={
                      s.booking
                        ? `Room ${room.number} · ${s.booking.touristName} (${s.status}) — Click to manage`
                        : `Room ${room.number} · Free on ${selectedDate} — Click to book walk-in`
                    }
                  >
                    <div className="text-sm font-extrabold leading-tight">{room.number}</div>
                    <div className="text-[10px] font-semibold opacity-90 truncate mt-0.5">
                      {guestFirst || 'Free'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Room Types & Base Rates */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5">
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Room Types & Base Rates</h3>
            <p className="text-xs text-gray-500">Quickly adjust nightly room pricing</p>
          </div>
        </div>
        <div className="space-y-2.5">
          {roomTypes.map((rt, idx) => (
            <div key={rt.id || idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 bg-gray-50 rounded-xl border border-gray-100 gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={rt.image || DININGGASAN_IMAGES.roomInterior}
                  alt={rt.name}
                  className="w-14 h-14 rounded-xl object-cover border border-gray-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-gray-900">{rt.name}</p>
                  <p className="text-xs text-gray-500">
                    Up to {rt.capacity} pax · {rt.unitCount || DININGGASAN_ROOM_COUNT} units
                  </p>
                </div>
              </div>
              {editIdx === idx ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={price}
                    onChange={e => setPrice(e.target.value)}
                    className="w-28 px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm font-semibold"
                    placeholder="₱ base"
                  />
                  <button onClick={() => savePrice(idx)} className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold">
                    Save
                  </button>
                  <button onClick={() => setEditIdx(null)} className="px-3 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg text-xs font-bold">
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3 self-end sm:self-center">
                  <span className="font-extrabold text-base text-gray-900">
                    ₱{(rt.basePrice || 0).toLocaleString()}
                    <span className="text-xs font-normal text-gray-500"> / night</span>
                  </span>
                  <button
                    onClick={() => { setEditIdx(idx); setPrice(String(rt.basePrice || '')); }}
                    className="px-3 py-1.5 bg-white border border-gray-200 hover:bg-gray-100 rounded-lg text-xs font-bold text-gray-700 transition-colors"
                  >
                    Edit Rate
                  </button>
                </div>
              )}
            </div>
          ))}
          {roomTypes.length === 0 && <p className="text-sm text-gray-500">No room types found. Seed the business doc first.</p>}
        </div>
      </div>
    </div>
  );
}

const EXPENSE_CATEGORIES = [
  'Utilities (Power & Water)',
  'Supplies & Housekeeping',
  'Maintenance & Repairs',
  'Food & Refreshments',
  'Staff & Operations',
  'Permits & Taxes',
  'Other',
];

export function ExpensesSection() {
  const [expenses, setExpenses] = useState<any[]>([]);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'expenses'), where('businessId', '==', DININGGASAN_BUSINESS_ID));
    const unsub = onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as object) } as any));
      data.sort((a, b) => {
        const timeA = a.expenseDate ? new Date(a.expenseDate).getTime() : (a.createdAt?.toMillis?.() || 0);
        const timeB = b.expenseDate ? new Date(b.expenseDate).getTime() : (b.createdAt?.toMillis?.() || 0);
        return timeB - timeA;
      });
      setExpenses(data);
    }, err => console.error('expenses load error:', err));
    return () => unsub();
  }, []);

  const addExpense = async () => {
    const a = parseFloat(amount);
    if (!label.trim() || isNaN(a) || a <= 0) { toast.error('Enter label and a valid amount'); return; }
    setSaving(true);
    try {
      await addDoc(collection(db, 'expenses'), {
        businessId: DININGGASAN_BUSINESS_ID,
        label: label.trim(),
        amount: a,
        category,
        expenseDate,
        createdAt: serverTimestamp(),
      });
      setLabel(''); setAmount('');
      toast.success('Expense added');
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, 'expenses');
    } finally { setSaving(false); }
  };

  const removeExpense = async (id: string) => {
    if (!window.confirm('Delete this expense?')) return;
    try { await deleteDoc(doc(db, 'expenses', id)); toast.success('Expense deleted'); }
    catch { toast.error('Failed to delete'); }
  };

  const exportExpenses = () => {
    const headers = ['ID', 'Description', 'Category', 'Amount (PHP)', 'Expense Date', 'Recorded At'];
    const rows = expenses.map(e => [
      e.id,
      e.label || '',
      e.category || 'General',
      e.amount || 0,
      e.expenseDate || (e.createdAt?.toDate ? e.createdAt.toDate().toLocaleDateString() : ''),
      e.createdAt?.toDate ? e.createdAt.toDate().toLocaleString() : '',
    ]);
    downloadCsv(`dininggasan_expenses_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    toast.success('Expenses exported to CSV');
  };

  const total = expenses.reduce((s, e) => s + (e.amount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Expenses</h2>
          <p className="text-gray-600">Track and categorize property operational costs</p>
        </div>
        {expenses.length > 0 && (
          <button 
            onClick={exportExpenses}
            className="px-4 py-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold rounded-lg flex items-center gap-2 shadow-sm transition-colors"
          >
            <UilFileAlt size="14" />
            Export Expenses CSV
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-6">
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Electric bill, Toiletries"
            className="px-4 py-2.5 border border-gray-200 rounded-lg text-sm md:col-span-1" />
          <select value={category} onChange={e => setCategory(e.target.value)}
            className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white font-medium text-gray-700">
            {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <input value={amount} onChange={e => setAmount(e.target.value)} type="number" min="0" placeholder="Amount (₱)"
            className="px-4 py-2.5 border border-gray-200 rounded-lg text-sm" />
          <div className="flex gap-2">
            <input type="date" value={expenseDate} onChange={e => setExpenseDate(e.target.value)}
              className="px-3 py-2 border border-gray-200 rounded-lg text-xs flex-1 bg-white" />
            <button onClick={addExpense} disabled={saving}
              className="px-5 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-medium flex items-center gap-1.5 disabled:opacity-50 transition-colors shrink-0">
              <UilPlus size="16" /> Add
            </button>
          </div>
        </div>

        <div className="flex justify-between p-4 bg-gray-50 rounded-lg mb-4 border border-gray-100">
          <span className="text-sm font-semibold text-gray-600">Total recorded expenses</span>
          <span className="font-bold text-gray-900 text-base">₱{total.toLocaleString()}</span>
        </div>

        {expenses.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-8">No expenses recorded yet.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {expenses.map(e => (
              <div key={e.id} className="flex items-center justify-between py-3.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-gray-900">{e.label}</p>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-700 border border-gray-200">
                      {e.category || 'General'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400">
                    {e.expenseDate ? new Date(e.expenseDate).toLocaleDateString() : (e.createdAt?.toDate?.().toLocaleDateString() || '')}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-bold text-gray-900 text-sm">₱{(e.amount || 0).toLocaleString()}</span>
                  <button onClick={() => removeExpense(e.id)} className="text-red-400 hover:text-red-600 transition-colors p-1" title="Delete expense">
                    <UilTrashAlt size="16" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function RatesSection() {
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [timeSlots, setTimeSlots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [calendarView, setCalendarView] = useState<'month' | 'week'>('month');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [eventBookings, setEventBookings] = useState<any[]>([]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const snap = await getDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID));
        if (snap.exists()) {
          const d = snap.data();
          setRoomTypes(d.roomTypes || []);
          setTimeSlots(d.functionRoom?.timeSlots || []);
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.READ, 'businesses');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'bookings'),
      where('businessId', '==', DININGGASAN_BUSINESS_ID),
      where('bookingCategory', '==', 'event')
    );
    const unsubscribe = onSnapshot(q, snap => {
      setEventBookings(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
    return () => unsubscribe();
  }, []);

  const initializeDefaultRates = async () => {
    setInitializing(true);
    try {
      await setDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), {
        roomTypes: [
          { id: 'room-main', name: 'Dininggasan Room', basePrice: 3800, capacity: 8, unitCount: 12 },
        ],
        functionRoom: {
          name: 'Dininggasan Function Room',
          capacity: 80,
          description: 'A versatile function room perfect for meetings, celebrations, and gatherings.',
          timeSlots: [
            { id: 'morning', label: 'Morning Session', baseHours: 3, basePrice: 2000, succeedingRate: 200, endTime: '17:00', endTimeLabel: '5:00 PM' },
            { id: 'night', label: 'Night Session', baseHours: 3, basePrice: 3000, succeedingRate: 300, endTime: '00:00', endTimeLabel: '12:00 AM' },
          ],
          addons: [
            { id: 'addon-sound', name: 'Sound System', price: 1800, priceType: 'flat' },
            { id: 'addon-pickleball', name: 'Pickleball Court Access', price: 150, priceType: 'per_hour' },
          ],
        },
        updatedAt: serverTimestamp(),
      }, { merge: true });
      toast.success('Default rates initialized');
      setRoomTypes([{ id: 'room-main', name: 'Dininggasan Room', basePrice: 3800, capacity: 8, unitCount: 12 }]);
      setTimeSlots([
        { id: 'morning', label: 'Morning Session', baseHours: 3, basePrice: 2000, succeedingRate: 200, endTime: '17:00', endTimeLabel: '5:00 PM' },
        { id: 'night', label: 'Night Session', baseHours: 3, basePrice: 3000, succeedingRate: 300, endTime: '00:00', endTimeLabel: '12:00 AM' },
      ]);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'businesses');
    } finally {
      setInitializing(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await setDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), {
        roomTypes,
        functionRoom: { timeSlots },
        updatedAt: serverTimestamp(),
      }, { merge: true });
      toast.success('Rates saved');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'businesses');
    } finally { setSaving(false); }
  };

  const updateField = (arr: any[], setArr: (v: any[]) => void, idx: number, field: string, value: number) => {
    setArr(arr.map((item, i) => i === idx ? { ...item, [field]: value } : item));
  };

  const getEventsByDateRange = (startDate: string, endDate: string) => {
    return eventBookings.filter(e => {
      if (!e.eventStartTimestamp?.toDate || !e.eventEndTimestamp?.toDate) return false;
      const eStart = e.eventStartTimestamp.toDate().toISOString().split('T')[0];
      const eEnd = e.eventEndTimestamp.toDate().toISOString().split('T')[0];
      return eStart <= endDate && eEnd >= startDate;
    });
  };

  const generateWeekDates = (centerDate: string) => {
    const d = new Date(centerDate);
    const start = new Date(d);
    start.setDate(d.getDate() - 3);
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      return date.toISOString().split('T')[0];
    });
  };

  const generateMonthDates = (yearMonth: string) => {
    const [year, month] = yearMonth.split('-').map(Number);
    const d = new Date(year, month - 1, 1);
    const dates: string[] = [];
    while (d.getMonth() === month - 1) {
      dates.push(d.toISOString().split('T')[0]);
      d.setDate(d.getDate() + 1);
    }
    return dates;
  };

  const weekDates = generateWeekDates(selectedDate);
  const monthDates = generateMonthDates(selectedDate.slice(0, 7));
  const calendarDates = calendarView === 'week' ? weekDates : monthDates;

  if (loading) return <div className="p-12 text-center text-gray-500">Loading rates...</div>;

  const hasData = roomTypes.length > 0 && timeSlots.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Rates & Availability</h2>
          <p className="text-gray-600">Edit room and function room rates, view availability</p>
        </div>
        <div className="flex gap-2">
          {!hasData && (
            <button onClick={initializeDefaultRates} disabled={initializing}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50">
              <UilPlus size="16" /> {initializing ? 'Initializing...' : 'Initialize Default Rates'}
            </button>
          )}
          <button onClick={save} disabled={saving || !hasData}
            className="px-5 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50">
            <UilSave size="16" /> {saving ? 'Saving...' : 'Save Rates'}
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-6 text-center">
          <p className="text-yellow-800 font-medium">No rates found. Click "Initialize Default Rates" to set up pricing.</p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2"><UilBedDouble size="18" /> Rooms</h3>
            <div className="space-y-3">
              {roomTypes.map((rt, i) => (
                <div key={rt.id || i} className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg">
                  <span className="flex-1 font-medium text-gray-900">{rt.name}</span>
                  <label className="text-xs text-gray-500">Base ₱</label>
                  <input type="number" value={rt.basePrice || 0} onChange={e => updateField(roomTypes, setRoomTypes, i, 'basePrice', Number(e.target.value))}
                    className="w-32 px-3 py-2 border border-gray-200 rounded-lg text-sm" />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2"><UilDollarSign size="18" /> Function Room Slots</h3>
            <div className="space-y-3">
              {timeSlots.map((ts, i) => (
                <div key={ts.id || i} className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg">
                  <span className="flex-1 font-medium text-gray-900">{ts.label}</span>
                  <label className="text-xs text-gray-500">Base ₱</label>
                  <input type="number" value={ts.basePrice || 0} onChange={e => updateField(timeSlots, setTimeSlots, i, 'basePrice', Number(e.target.value))}
                    className="w-28 px-3 py-2 border border-gray-200 rounded-lg text-sm" />
                  <label className="text-xs text-gray-500">Succeeding ₱/hr</label>
                  <input type="number" value={ts.succeedingRate || 0} onChange={e => updateField(timeSlots, setTimeSlots, i, 'succeedingRate', Number(e.target.value))}
                    className="w-28 px-3 py-2 border border-gray-200 rounded-lg text-sm" />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2"><UilCalendar size="18" /> Function Room Availability</h3>
              <div className="flex gap-2">
                <button onClick={() => setCalendarView('week')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium ${calendarView === 'week' ? 'bg-slate-700 text-white' : 'bg-gray-100 text-gray-700'}`}>
                  Week
                </button>
                <button onClick={() => setCalendarView('month')}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium ${calendarView === 'month' ? 'bg-slate-700 text-white' : 'bg-gray-100 text-gray-700'}`}>
                  Month
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => {
                const d = new Date(selectedDate);
                d.setDate(d.getDate() - (calendarView === 'week' ? 7 : 1));
                setSelectedDate(d.toISOString().split('T')[0]);
              }} className="px-3 py-1 text-sm text-slate-600 hover:text-slate-900">← Prev</button>
              <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm" />
              <button onClick={() => {
                const d = new Date(selectedDate);
                d.setDate(d.getDate() + (calendarView === 'week' ? 7 : 1));
                setSelectedDate(d.toISOString().split('T')[0]);
              }} className="px-3 py-1 text-sm text-slate-600 hover:text-slate-900">Next →</button>
            </div>
            <div className={`grid gap-2 ${calendarView === 'week' ? 'grid-cols-7' : 'grid-cols-7'}`}>
              {calendarDates.map(date => {
                const events = eventBookings.filter(e => {
                  if (!e.eventStartTimestamp?.toDate || !e.eventEndTimestamp?.toDate) return false;
                  const eStart = e.eventStartTimestamp.toDate().toISOString().split('T')[0];
                  const eEnd = e.eventEndTimestamp.toDate().toISOString().split('T')[0];
                  return date >= eStart && date < eEnd;
                });
                const isSelected = date === selectedDate;
                const d = new Date(date);
                const dayName = d.toLocaleString('default', { weekday: 'short' });
                const dayNum = d.getDate();
                return (
                  <div key={date} onClick={() => setSelectedDate(date)}
                    className={`p-3 rounded-lg border text-center cursor-pointer transition-all ${
                      isSelected ? 'border-slate-700 bg-slate-50' : 'border-gray-200 bg-white hover:border-gray-300'
                    }`}>
                    <div className="text-xs font-semibold text-gray-600">{dayName}</div>
                    <div className="text-sm font-bold text-gray-900">{dayNum}</div>
                    {events.length > 0 && <div className="text-xs text-blue-600 mt-1 font-semibold">{events.length} booked</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function PerformanceSection({ bookings }: { bookings: any[] }) {
  const confirmed = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
  const cancelled = bookings.filter(b => b.status === 'cancelled').length;
  const total = bookings.length || 1;
  const occupancy = Math.round((confirmed / Math.max(total, DININGGASAN_ROOM_COUNT)) * 100);
  const paid = bookings.filter(b => b.paymentStatus === 'PAID' || b.paymentStatus === 'VERIFIED' || b.paymentStatus === 'PARTIAL');
  const revenue = paid.reduce((s, b) => s + getBookingAmountPaid(b), 0);
  const adr = paid.length ? Math.round(revenue / paid.length) : 0;

  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString('default', { month: 'short' });
    const rev = paid.filter(b => (b.createdAt?.toDate?.() || new Date(b.date || 0)).toISOString().slice(0, 7) === key)
      .reduce((s, b) => s + (b.amount || 0), 0);
    const occ = bookings.filter(b => (b.createdAt?.toDate?.() || new Date(b.date || 0)).toISOString().slice(0, 7) === key).length;
    return { label, revenue: rev, bookings: occ };
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Performance</h2>
        <p className="text-gray-600">Derived from live bookings data</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Occupancy (all-time)', value: `${occupancy}%` },
          { label: 'Avg Daily Rate', value: `₱${adr.toLocaleString()}` },
          { label: 'Cancellation Rate', value: `${Math.round((cancelled / total) * 100)}%` },
          { label: 'Paid Revenue', value: `₱${revenue.toLocaleString()}` },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-xs text-gray-500 font-semibold mb-2">{s.label}</p>
            <p className="text-2xl font-bold text-gray-900">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Revenue Trend</h3>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={monthly}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="label" fontSize={12} stroke="#94a3b8" />
            <YAxis fontSize={12} stroke="#94a3b8" />
            <Tooltip />
            <Line type="monotone" dataKey="revenue" stroke="#0f172a" strokeWidth={2} dot={{ r: 4 }} name="Revenue (₱)" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function SettingsSection() {
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [notifications, setNotifications] = useState({ bookingAlerts: true, newReviews: true, checkInAlerts: true, weeklyDigest: false });
  const [downpaymentPolicy, setDownpaymentPolicy] = useState<DownpaymentPolicy>(DEFAULT_DOWNPAYMENT_POLICY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID)).then(snap => {
      if (snap.exists()) {
        const d = snap.data();
        setContact(d.contact || '');
        setEmail(d.email || '');
        setName(d.name || '');
        if (d.notifications) setNotifications(d.notifications);
        if (d.downpaymentPolicy) setDownpaymentPolicy(resolveDownpaymentPolicy(d.downpaymentPolicy));
      }
    });
  }, []);

  const updateRule = (category: 'room' | 'event', patch: Partial<DownpaymentPolicy['room']>) => {
    setDownpaymentPolicy(prev => ({
      ...prev,
      [category]: { ...prev[category], ...patch },
    }));
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), {
        name,
        contact,
        email,
        notifications,
        downpaymentPolicy,
        updatedAt: serverTimestamp(),
      });
      toast.success('Settings & downpayment policy saved');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'businesses');
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Settings</h2>
        <p className="text-gray-600">Business profile and notification preferences</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <div>
          <label className="text-xs font-semibold text-gray-500 block mb-1">Business Name</label>
          <input value={name} onChange={e => setName(e.target.value)}
            className="w-full px-4 py-2.5 border border-gray-200 rounded-lg text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 block mb-1">Contact Number</label>
          <input value={contact} onChange={e => setContact(e.target.value)}
            className="w-full px-4 py-2.5 border border-gray-200 rounded-lg text-sm" />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 block mb-1">Email</label>
          <input value={email} onChange={e => setEmail(e.target.value)} type="email"
            className="w-full px-4 py-2.5 border border-gray-200 rounded-lg text-sm" />
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <UilDollarSign size="18" /> Online Downpayment Policy
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Let guests reserve online by paying a downpayment now and settling the balance at check-in.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDownpaymentPolicy(prev => ({ ...prev, enabled: !prev.enabled }))}
            className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${downpaymentPolicy.enabled ? 'bg-emerald-600' : 'bg-gray-200'}`}
          >
            <span className={`w-4 h-4 bg-white rounded-full absolute top-1 shadow transition-all ${downpaymentPolicy.enabled ? 'right-1' : 'left-1'}`} />
          </button>
        </div>

        {downpaymentPolicy.enabled && (
          <div className="space-y-4 pt-2 border-t border-gray-100">
            {([
              { key: 'room' as const, title: 'Room Stays', exampleTotal: 3800 },
              { key: 'event' as const, title: 'Function Room Events', exampleTotal: 3000 },
            ]).map(cat => {
              const rule = downpaymentPolicy[cat.key];
              const previewAmt = rule.mode === 'percentage'
                ? Math.round((cat.exampleTotal * rule.percentage) / 100)
                : Math.min(cat.exampleTotal, rule.fixedAmount);
              return (
                <div key={cat.key} className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-gray-900">{cat.title}</p>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={e => updateRule(cat.key, { enabled: e.target.checked })}
                        className="accent-slate-800 w-4 h-4"
                      />
                      Allow downpayment
                    </label>
                  </div>

                  {rule.enabled && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        {([
                          { id: 'percentage' as const, label: 'Percentage (%)' },
                          { id: 'fixed' as const, label: 'Fixed Amount (₱)' },
                        ]).map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => updateRule(cat.key, { mode: m.id })}
                            className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all ${
                              rule.mode === m.id
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {rule.mode === 'percentage' ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-200 rounded-lg p-3">
                          <div className="flex items-center gap-1.5">
                            {DOWNPAYMENT_PERCENT_PRESETS.map(pct => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => updateRule(cat.key, { percentage: pct })}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                                  rule.percentage === pct
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                                }`}
                              >
                                {pct}%
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={99}
                              value={rule.percentage}
                              onChange={e => updateRule(cat.key, { percentage: Math.min(99, Math.max(1, Number(e.target.value) || 1)) })}
                              className="w-20 px-2.5 py-1 border border-gray-200 rounded-lg text-xs font-bold text-right"
                            />
                            <span className="text-xs font-bold text-gray-500">%</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2">
                          <span className="text-sm font-bold text-gray-500">₱</span>
                          <input
                            type="number"
                            min={100}
                            value={rule.fixedAmount}
                            onChange={e => updateRule(cat.key, { fixedAmount: Math.max(1, Number(e.target.value) || 1) })}
                            className="flex-1 text-sm font-bold text-gray-900 focus:outline-none"
                          />
                        </div>
                      )}

                      <p className="text-[11px] text-gray-500">
                        Example on a ₱{cat.exampleTotal.toLocaleString()} booking: guest transfers <strong className="text-emerald-700">₱{previewAmt.toLocaleString()}</strong> now, pays <strong className="text-amber-700">₱{(cat.exampleTotal - previewAmt).toLocaleString()}</strong> at check-in.
                      </p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2"><UilBell size="18" /> Notifications</h3>
        {[
          { key: 'bookingAlerts', label: 'Booking Alerts', desc: 'When a new booking is received' },
          { key: 'newReviews', label: 'New Reviews', desc: 'When a guest submits a review' },
          { key: 'checkInAlerts', label: 'Check-In Alerts', desc: 'When a guest checks in via QR' },
          { key: 'weeklyDigest', label: 'Weekly Digest', desc: 'Weekly performance summary' },
        ].map(item => (
          <div key={item.key} className="flex items-center justify-between py-2">
            <div>
              <p className="text-sm font-medium text-gray-900">{item.label}</p>
              <p className="text-xs text-gray-400">{item.desc}</p>
            </div>
            <button
              onClick={() => setNotifications(prev => ({ ...prev, [item.key]: !(prev as any)[item.key] }))}
              className={`w-11 h-6 rounded-full relative transition-colors ${(notifications as any)[item.key] ? 'bg-slate-700' : 'bg-gray-200'}`}
            >
              <span className={`w-4 h-4 bg-white rounded-full absolute top-1 shadow transition-all ${(notifications as any)[item.key] ? 'right-1' : 'left-1'}`} />
            </button>
          </div>
        ))}
      </div>
      <button onClick={save} disabled={saving}
        className="px-6 py-3 bg-slate-700 hover:bg-slate-800 text-white rounded-lg font-medium text-sm disabled:opacity-50">
        {saving ? 'Saving...' : 'Save Settings'}
      </button>
    </div>
  );
}

export function GuideSection() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">User Guide</h2>
        <p className="text-gray-600">How to get the most out of the Dininggasan dashboard</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
        {[
          { title: 'Bookings', body: 'View, confirm, extend, and cancel reservations. Use the room status grid to check availability for any date. The search bar filters by guest name, room number, or contact.' },
          { title: 'Room Management', body: 'Monitor room occupancy per day and edit base rates for each room type. Changes apply to new bookings immediately.' },
          { title: 'Expenses', body: 'Log operational costs (utilities, supplies, repairs). Totals update instantly and are scoped to this property only.' },
          { title: 'Rates', body: 'Edit room nightly rates and function-room session pricing (base hours + succeeding hourly rate). Saved rates apply to new bookings immediately.' },
          { title: 'Reviews', body: 'Moderate guest reviews: approve or reject pending entries and reply directly. Approved reviews can appear publicly.' },
          { title: 'Performance', body: 'Occupancy, average daily rate, cancellation rate, and revenue trends — all computed from your live bookings.' },
          { title: 'Settings', body: 'Update contact details and toggle which in-app notifications you receive.' },
        ].map(g => (
          <div key={g.title} className="border-b border-gray-100 last:border-0 pb-4 last:pb-0">
            <h3 className="font-semibold text-gray-900 mb-1">{g.title}</h3>
            <p className="text-sm text-gray-600 leading-relaxed">{g.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FaqSection() {
  const faqs = [
    { q: 'How do I confirm a booking?', a: 'Open the booking from the Bookings tab and click "Confirm & Proceed" on a pending reservation.' },
    { q: 'How do I extend a stay?', a: 'Open a stay booking and use the Extend Stay panel. The charge is calculated from the current room base rate × extension days.' },
    { q: 'Can I change room rates?', a: 'Yes — Room Management and Rates both edit base rates saved to the business document.' },
    { q: 'Where do expenses appear?', a: 'The Expenses tab shows a running list and monthly total for Dininggasan only.' },
    { q: 'Why is a review pending?', a: 'Reviews submitted by guests start unmoderated. Approve or reject them in the Reviews section.' },
    { q: 'How is occupancy calculated?', a: `Confirmed + checked-in bookings over the total booking count (min ${DININGGASAN_ROOM_COUNT} rooms), updated in real time.` },
  ];
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">FAQ</h2>
        <p className="text-gray-600">Frequently asked questions</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
        {faqs.map(f => (
          <details key={f.q} className="group p-5">
            <summary className="font-semibold text-gray-900 cursor-pointer list-none flex justify-between items-center">
              {f.q}
              <span className="text-gray-400 group-open:rotate-45 transition-transform">+</span>
            </summary>
            <p className="text-sm text-gray-600 mt-3 leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

export function HelpSection() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Help Center</h2>
        <p className="text-gray-600">Get support for the Dininggasan dashboard</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <div className="p-4 bg-gray-50 rounded-lg">
          <p className="font-semibold text-gray-900 text-sm mb-1">Phone</p>
          <p className="text-sm text-gray-600">0917-000-0000 (Dininggasan front desk)</p>
        </div>
        <div className="p-4 bg-gray-50 rounded-lg">
          <p className="font-semibold text-gray-900 text-sm mb-1">Location</p>
          <p className="text-sm text-gray-600">Catarman, Camiguin, Philippines</p>
        </div>
        <div className="p-4 bg-gray-50 rounded-lg">
          <p className="font-semibold text-gray-900 text-sm mb-1">Data issues</p>
          <p className="text-sm text-gray-600">If bookings or expenses fail to load, check your connection — the dashboard subscribes to Firestore in real time and will recover automatically.</p>
        </div>
        <div className="p-4 bg-amber-50 border border-amber-100 rounded-lg">
          <p className="font-semibold text-amber-800 text-sm mb-1">Payments</p>
          <p className="text-sm text-amber-700">Online payments are not yet integrated. Payment status is managed manually from each booking.</p>
        </div>
      </div>
    </div>
  );
}

export function HelpDocsSection() {
  const [tab, setTab] = useState<'guide' | 'faq' | 'support'>('guide');

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Help & Documentation</h2>
        <p className="text-gray-600">Operator guide, frequently asked questions, and support</p>
      </div>

      <div className="inline-flex bg-gray-100 p-1 rounded-xl border border-gray-200">
        {[
          { id: 'guide', label: 'User Guide' },
          { id: 'faq', label: 'FAQ' },
          { id: 'support', label: 'Support' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              tab === t.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'guide' && <GuideSection />}
      {tab === 'faq' && <FaqSection />}
      {tab === 'support' && <HelpSection />}
    </div>
  );
}

export function AdminsSection() {
  const [users, setUsers] = useState<any[]>([]);
  const [email, setEmail] = useState('');
  const [granteeRole, setGranteeRole] = useState<'LGU' | 'BUSINESS'>('LGU');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), snap => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() } as any)));
      setLoading(false);
    }, () => setLoading(false));
    return () => unsub();
  }, []);

  const grant = async () => {
    const target = users.find(u => (u.email || '').toLowerCase() === email.trim().toLowerCase());
    if (!target) {
      toast.error('No account with that email. They must sign in with Google once first, then retry.');
      return;
    }
    if (target.role === granteeRole && (granteeRole !== 'BUSINESS' || target.businessId === DININGGASAN_BUSINESS_ID)) {
      toast.info('Already has that role');
      return;
    }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', target.id), granteeRole === 'LGU'
        ? { role: 'LGU' }
        : { role: 'BUSINESS', businessId: DININGGASAN_BUSINESS_ID });
      toast.success(`Granted ${granteeRole} to ${target.email}`);
      setEmail('');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'users');
    } finally { setSaving(false); }
  };

  const roleBadge = (u: any) => {
    if (u.role === 'LGU') return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">LGU</span>;
    return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-700">Dininggasan Admin</span>;
  };

  const revoke = async (targetUser: any) => {
    if (!window.confirm(`Revoke admin access for ${targetUser.email || targetUser.displayName}?`)) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        role: 'TOURIST',
        businessId: null,
      });
      toast.success(`Revoked admin access for ${targetUser.email}`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, 'users');
    } finally {
      setSaving(false);
    }
  };

  const admins = users.filter(u =>
    u.role === 'LGU' || (u.role === 'BUSINESS' && u.businessId === DININGGASAN_BUSINESS_ID));

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Admins</h2>
        <p className="text-gray-600">Grant dashboard access by email — user must have signed in at least once</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2"><UilShield size="18" /> Grant Admin Access</h3>
        <div className="flex flex-wrap gap-3">
          <input value={email} onChange={e => setEmail(e.target.value)} type="email" placeholder="user@example.com"
            className="flex-1 min-w-64 px-4 py-2.5 border border-gray-200 rounded-lg text-sm" />
          <select value={granteeRole} onChange={e => setGranteeRole(e.target.value as 'LGU' | 'BUSINESS')}
            className="px-4 py-2.5 border border-gray-200 rounded-lg text-sm">
            <option value="LGU">LGU (full admin)</option>
            <option value="BUSINESS">Dininggasan admin</option>
          </select>
          <button onClick={grant} disabled={saving || !email.trim()}
            className="px-5 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-medium disabled:opacity-50">
            {saving ? 'Granting...' : 'Grant'}
          </button>
        </div>
        <p className="text-xs text-gray-500">Paste the email of an existing signed-in user. No invite emails are sent — they sign in with Google, then you grant here.</p>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center gap-2">
          <UilUsersAlt size="18" className="text-gray-500" />
          <h3 className="font-semibold text-gray-900">Admins ({admins.length})</h3>
        </div>
        {loading ? (
          <div className="p-8 text-center text-gray-500">Loading admins...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600">Name</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600">Email</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600">Role</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {admins.map(u => (
                  <tr key={u.id} className="hover:bg-gray-50">
                    <td className="px-6 py-3 text-sm font-medium text-gray-900">{u.displayName || u.name || '—'}</td>
                    <td className="px-6 py-3 text-sm text-gray-600">{u.email || '—'}</td>
                    <td className="px-6 py-3">{roleBadge(u)}</td>
                    <td className="px-6 py-3">
                      <button
                        onClick={() => revoke(u)}
                        disabled={saving}
                        className="text-xs font-semibold text-red-600 hover:text-red-800 hover:underline disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
                {admins.length === 0 && (
                  <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-500">No admins yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
