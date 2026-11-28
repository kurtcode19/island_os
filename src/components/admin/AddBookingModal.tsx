import { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  UilTimes, UilPlus, UilMinus, UilBedDouble, UilBuilding, UilCalendar, UilUsersAlt, UilCheckCircle, UilClock
} from '@/icons';
import { toast } from 'sonner';
import { db, handleFirestoreError, OperationType, Timestamp } from '../../firebase';
import { collection, addDoc, serverTimestamp, doc, onSnapshot } from 'firebase/firestore';
import { DININGGASAN_BUSINESS_ID, DININGGASAN_ROOM_COUNT } from '../../data/dininggasanData';
import { stayRange, overlaps, pickFreeRoomNumbers, writeOccupancies, dayKey } from '../../lib/roomAssignment';
import { useAuth } from '../../context/AuthContext';

interface AddBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookings: any[];
  occupancy: any[];
  preselectedRoom?: string | null;
  preselectedDate?: string | null;
  preselectedCategory?: 'room' | 'event' | null;
}

const FR_MORNING_BASE = 2000;
const FR_MORNING_EXTRA = 200;
const FR_NIGHT_BASE = 3000;
const FR_NIGHT_EXTRA = 300;
const FR_SOUND_PRICE = 1800;
const FR_PICKLEBALL_HOURLY = 150;

const EVENT_PRESETS = [
  { label: 'Morning', sub: '9:00 AM – 12:00 PM', start: '09:00', end: '12:00' },
  { label: 'Afternoon', sub: '1:00 PM – 4:00 PM', start: '13:00', end: '16:00' },
  { label: 'Night', sub: '6:00 PM – 9:00 PM', start: '18:00', end: '21:00' },
];

export default function AddBookingModal({
  isOpen,
  onClose,
  bookings,
  occupancy,
  preselectedRoom,
  preselectedDate,
  preselectedCategory,
}: AddBookingModalProps) {
  const { user } = useAuth();
  const [bookingCategory, setBookingCategory] = useState<'room' | 'event'>('room');
  const [assignMode, setAssignMode] = useState<'autoAssign' | 'manual'>('autoAssign');

  // Shared guest fields
  const [guestName, setGuestName] = useState('');
  const [email, setEmail] = useState('');
  const [contactNumber, setContactNumber] = useState('');

  // Room fields
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [autoRoomCount, setAutoRoomCount] = useState<number>(1);

  // Function Room fields
  const [eventDate, setEventDate] = useState(() => dayKey(new Date()));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [eventType, setEventType] = useState('celebration');
  const [expectedPax, setExpectedPax] = useState(30);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [specialRequests, setSpecialRequests] = useState('');

  const [loading, setLoading] = useState(false);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = onSnapshot(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), snap => {
      if (snap.exists()) setRoomTypes(snap.data().roomTypes || []);
    }, () => {});
    return () => unsub();
  }, [isOpen]);

  // Pre-fill when opened from dashboard or calendar
  useEffect(() => {
    if (!isOpen) return;
    const baseDate = preselectedDate || dayKey(new Date());
    const nextDay = new Date(`${baseDate}T12:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const nextDayStr = dayKey(nextDay);

    setCheckIn(baseDate);
    setCheckOut(nextDayStr);
    setEventDate(baseDate);

    if (preselectedRoom) {
      setBookingCategory('room');
      setAssignMode('manual');
      setSelectedRooms([preselectedRoom]);
    } else if (preselectedCategory) {
      setBookingCategory(preselectedCategory);
      setAssignMode('autoAssign');
      setSelectedRooms([]);
    } else {
      setBookingCategory('room');
      setAssignMode('autoAssign');
      setSelectedRooms([]);
    }
  }, [isOpen, preselectedRoom, preselectedDate, preselectedCategory]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loading]);

  const handleCheckInChange = (val: string) => {
    setCheckIn(val);
    if (val && (!checkOut || val >= checkOut)) {
      const next = new Date(`${val}T12:00:00`);
      next.setDate(next.getDate() + 1);
      setCheckOut(dayKey(next));
    }
  };

  const applyQuickNights = (n: number) => {
    const base = checkIn || dayKey(new Date());
    if (!checkIn) setCheckIn(base);
    const out = new Date(`${base}T12:00:00`);
    out.setDate(out.getDate() + n);
    setCheckOut(dayKey(out));
  };

  const getAvailableRooms = () => {
    if (!checkIn || !checkOut) return [];
    const rooms: { number: string; available: boolean }[] = [];
    for (let i = 1; i <= DININGGASAN_ROOM_COUNT; i++) {
      const roomNum = String(i).padStart(2, '0');
      const conflict = bookings.find(b => {
        const matchesRoom = b.roomNumbers?.includes(roomNum)
          || b.roomNumber === roomNum
          || (b.roomNumber && b.roomNumber.split(',').map((s: string) => s.trim()).includes(roomNum));
        if (!matchesRoom) return false;
        if (b.status === 'cancelled' || b.status === 'checked_out') return false;
        const range = stayRange(b);
        if (!range) return false;
        return overlaps(checkIn, checkOut, range.start, range.end);
      });
      rooms.push({ number: roomNum, available: !conflict });
    }
    return rooms;
  };

  const suggestedRooms = useMemo(() => {
    if (!checkIn || !checkOut) return [];
    return pickFreeRoomNumbers(occupancy, checkIn, checkOut, autoRoomCount, DININGGASAN_ROOM_COUNT) || [];
  }, [checkIn, checkOut, occupancy, autoRoomCount]);

  const availableRooms = getAvailableRooms();
  const freeRoomCount = availableRooms.filter(r => r.available).length;
  const roomPrice = roomTypes.length > 0 ? roomTypes[0].basePrice : 3800;
  const nights = checkIn && checkOut
    ? Math.max(0, Math.ceil((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;
  const numRoomsForPrice = assignMode === 'autoAssign' ? autoRoomCount : Math.max(1, selectedRooms.length);
  const totalRoomAmount = nights * roomPrice * numRoomsForPrice;

  // Function Room calculations
  const inferredSlot = useMemo(() => {
    const hour = parseInt((startTime || '09:00').split(':')[0]);
    return hour < 12 ? 'morning' : 'night';
  }, [startTime]);

  const eventDurationHours = useMemo(() => {
    if (!startTime || !endTime) return 0;
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) {
      if (inferredSlot === 'night') endMins += 24 * 60;
      else return 0;
    }
    return (endMins - startMins) / 60;
  }, [startTime, endTime, inferredSlot]);

  const eventSlotError = useMemo(() => {
    if (!startTime || !endTime) return null;
    if (inferredSlot === 'morning') {
      if (endTime > '17:00') return 'Morning session must end by 5:00 PM';
      if (endTime <= startTime) return 'End time must be after start time';
      return null;
    }
    if (endTime === '00:00') return null;
    if (endTime < startTime) return 'End time must be after start time (or 12:00 AM)';
    return null;
  }, [startTime, endTime, inferredSlot]);

  const eventTotal = useMemo(() => {
    if (eventDurationHours <= 0) return 0;
    const isMorning = inferredSlot === 'morning';
    const base = isMorning ? FR_MORNING_BASE : FR_NIGHT_BASE;
    const extraRate = isMorning ? FR_MORNING_EXTRA : FR_NIGHT_EXTRA;
    const extraHours = Math.max(0, eventDurationHours - 3);
    const sound = selectedAddons.includes('addon-sound') ? FR_SOUND_PRICE : 0;
    const pickle = selectedAddons.includes('addon-pickleball') ? FR_PICKLEBALL_HOURLY * eventDurationHours : 0;
    return base + extraHours * extraRate + sound + pickle;
  }, [inferredSlot, eventDurationHours, selectedAddons]);

  const handleCreateRoomBooking = async () => {
    const roomsToAssign = assignMode === 'autoAssign' ? suggestedRooms : selectedRooms;
    if (!guestName.trim() || !checkIn || !checkOut || !roomsToAssign || roomsToAssign.length === 0) {
      toast.error('Please enter guest name, dates, and select room(s)');
      return;
    }
    if (new Date(checkIn) >= new Date(checkOut)) {
      toast.error('Check-out must be after check-in');
      return;
    }
    if (!user) {
      toast.error('Sign in required to create a booking');
      return;
    }
    setLoading(true);
    try {
      const roomNumber = roomsToAssign.join(', ');
      const total = nights * roomPrice * roomsToAssign.length;
      const bookingData = {
        touristUid: user.uid,
        touristName: guestName.trim(),
        touristEmail: email.trim(),
        contactNumber: contactNumber.trim(),
        roomNumber,
        roomNumbers: roomsToAssign,
        roomCount: roomsToAssign.length,
        adults,
        children,
        nights,
        date: `${checkIn} - ${checkOut}`,
        checkInTimestamp: Timestamp.fromDate(new Date(checkIn)),
        checkOutTimestamp: Timestamp.fromDate(new Date(checkOut)),
        amount: total,
        totalPrice: total,
        status: 'pending',
        paymentStatus: 'UNPAID',
        bookingSource: 'walk-in',
        businessId: DININGGASAN_BUSINESS_ID,
        serviceType: 'stay',
        serviceName: roomsToAssign.length > 1 ? `Dininggasan Room (${roomsToAssign.length} rooms)` : 'Dininggasan Room',
        createdAt: serverTimestamp(),
      };
      const bookingRef = await addDoc(collection(db, 'bookings'), bookingData);
      await writeOccupancies(bookingRef.id, roomsToAssign, {
        businessId: DININGGASAN_BUSINESS_ID,
        start: checkIn,
        end: checkOut,
        status: 'pending',
        touristUid: user.uid,
      });
      toast.success(`Walk-in created · Room(s) ${roomNumber} assigned to ${guestName.trim()}`);
      handleClose();
    } catch (e) {
      toast.error('Could not create booking');
      handleFirestoreError(e, OperationType.CREATE, 'bookings');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateEventBooking = async () => {
    if (!guestName.trim() || !eventDate || eventDurationHours <= 0) {
      toast.error('Please enter host name, event date, and valid times');
      return;
    }
    if (eventSlotError) {
      toast.error(eventSlotError);
      return;
    }
    if (!user) {
      toast.error('Sign in required to create a booking');
      return;
    }
    setLoading(true);
    try {
      const startDateTime = new Date(`${eventDate}T${startTime}:00`);
      const endDateTime = new Date(`${eventDate}T${endTime}:00`);
      if (endDateTime <= startDateTime) endDateTime.setDate(endDateTime.getDate() + 1);

      const addons: any[] = [];
      if (selectedAddons.includes('addon-sound')) {
        addons.push({ id: 'addon-sound', name: 'Sound System', price: FR_SOUND_PRICE });
      }
      if (selectedAddons.includes('addon-pickleball')) {
        addons.push({ id: 'addon-pickleball', name: 'Pickleball Court Access', price: FR_PICKLEBALL_HOURLY * eventDurationHours });
      }

      await addDoc(collection(db, 'bookings'), {
        touristUid: user.uid,
        touristName: guestName.trim(),
        touristEmail: email.trim(),
        contactNumber: contactNumber.trim(),
        serviceName: 'Dininggasan Function Room',
        serviceType: 'stay',
        businessId: DININGGASAN_BUSINESS_ID,
        bookingCategory: 'event',
        eventVenueId: 'function-room',
        roomNumber: 'Function Room',
        date: `${eventDate} (${startTime} - ${endTime})`,
        adults: expectedPax,
        eventType,
        expectedPax,
        eventStartTimestamp: Timestamp.fromDate(startDateTime),
        eventEndTimestamp: Timestamp.fromDate(endDateTime),
        timeSlot: inferredSlot,
        durationHours: eventDurationHours,
        addons,
        amount: eventTotal,
        totalPrice: eventTotal,
        specialRequests: specialRequests.trim(),
        status: 'pending',
        paymentStatus: 'UNPAID',
        bookingSource: 'walk-in',
        createdAt: serverTimestamp(),
      });
      toast.success(`Function Room walk-in created for ${guestName.trim()}`);
      handleClose();
    } catch (e) {
      toast.error('Could not create function room booking');
      handleFirestoreError(e, OperationType.CREATE, 'bookings');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setGuestName('');
    setEmail('');
    setContactNumber('');
    setAdults(2);
    setChildren(0);
    setSelectedRooms([]);
    setAutoRoomCount(1);
    setSelectedAddons([]);
    setSpecialRequests('');
    onClose();
  };

  if (!isOpen) return null;

  const canSubmitRoom =
    !loading &&
    guestName.trim().length > 0 &&
    nights > 0 &&
    ((assignMode === 'autoAssign' && suggestedRooms.length >= autoRoomCount) ||
      (assignMode === 'manual' && selectedRooms.length > 0));

  const canSubmitEvent =
    !loading &&
    guestName.trim().length > 0 &&
    eventDurationHours > 0 &&
    !eventSlotError;

  const activeTotal = bookingCategory === 'room' ? totalRoomAmount : eventTotal;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-[2px]"
      onClick={() => { if (!loading) handleClose(); }}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.16 }}
        onClick={e => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Sticky Header */}
        <div className="bg-white border-b border-gray-100 px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              {bookingCategory === 'room' ? <UilBedDouble size="18" /> : <UilBuilding size="18" />}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-gray-900 text-base leading-tight">New Walk-In Booking</h3>
              <p className="text-xs text-gray-500 mt-0.5 truncate">
                Front-desk entry · collects payment on arrival
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
            aria-label="Close modal"
          >
            <UilTimes size="18" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Category Visual Selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setBookingCategory('room')}
              className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                bookingCategory === 'room'
                  ? 'border-slate-900 bg-slate-50/80 shadow-xs'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                bookingCategory === 'room' ? 'bg-slate-900 text-white' : 'bg-gray-100 text-gray-500'
              }`}>
                <UilBedDouble size="18" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 leading-tight">Room Stay</p>
                <p className="text-[11px] text-gray-500 mt-0.5">₱{roomPrice.toLocaleString()} / night</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setBookingCategory('event')}
              className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${
                bookingCategory === 'event'
                  ? 'border-amber-600 bg-amber-50/60 shadow-xs'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                bookingCategory === 'event' ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-500'
              }`}>
                <UilBuilding size="18" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 leading-tight">Function Room</p>
                <p className="text-[11px] text-gray-500 mt-0.5">From ₱2,000 / 3 hrs</p>
              </div>
            </button>
          </div>

          {/* Section 1: Guest / Host Information */}
          <div className="bg-gray-50/70 border border-gray-200/80 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500">
              <UilUsersAlt size="14" />
              <span>{bookingCategory === 'event' ? 'Host / Organizer Details' : 'Guest Details'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {bookingCategory === 'event' ? 'Host Name' : 'Full Name'} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={e => setGuestName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                  placeholder="Juan Dela Cruz"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Contact Number</label>
                <input
                  type="tel"
                  value={contactNumber}
                  onChange={e => setContactNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                  placeholder="0917 123 4567"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Email <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3.5 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                placeholder="guest@example.com"
              />
            </div>
          </div>

          {bookingCategory === 'room' ? (
            <>
              {/* Section 2: Stay Dates & Party Size */}
              <div className="bg-gray-50/70 border border-gray-200/80 rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500">
                    <UilCalendar size="14" />
                    <span>Stay Schedule</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 5].map(n => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => applyQuickNights(n)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                          nights === n
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-300'
                        }`}
                      >
                        {n}N
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Check-in <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={checkIn}
                      onChange={e => handleCheckInChange(e.target.value)}
                      className="w-full px-3.5 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Check-out <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={checkOut}
                      min={checkIn || undefined}
                      onChange={e => setCheckOut(e.target.value)}
                      className="w-full px-3.5 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                    />
                  </div>
                </div>

                {/* Friendly Guest Steppers */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-800">Adults</p>
                      <p className="text-[10px] text-gray-400">Age 13+</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAdults(a => Math.max(1, a - 1))}
                        className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition-colors"
                        aria-label="Decrease adults"
                      >
                        <UilMinus size="13" />
                      </button>
                      <span className="w-5 text-center text-sm font-bold text-gray-900">{adults}</span>
                      <button
                        type="button"
                        onClick={() => setAdults(a => a + 1)}
                        className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition-colors"
                        aria-label="Increase adults"
                      >
                        <UilPlus size="13" />
                      </button>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-800">Children</p>
                      <p className="text-[10px] text-gray-400">Under 13</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setChildren(c => Math.max(0, c - 1))}
                        className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition-colors"
                        aria-label="Decrease children"
                      >
                        <UilMinus size="13" />
                      </button>
                      <span className="w-5 text-center text-sm font-bold text-gray-900">{children}</span>
                      <button
                        type="button"
                        onClick={() => setChildren(c => c + 1)}
                        className="w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center transition-colors"
                        aria-label="Increase children"
                      >
                        <UilPlus size="13" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Room Assignment */}
              <div className="border border-gray-200 rounded-xl p-4 space-y-3.5 bg-white">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-600">Room Assignment</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {freeRoomCount} of {DININGGASAN_ROOM_COUNT} rooms available for these dates
                    </p>
                  </div>
                  <div className="inline-flex bg-gray-100 p-0.5 rounded-lg border border-gray-200 text-xs">
                    <button
                      type="button"
                      onClick={() => setAssignMode('autoAssign')}
                      className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                        assignMode === 'autoAssign' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      Auto-Assign
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignMode('manual')}
                      className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                        assignMode === 'manual' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      Pick Rooms
                    </button>
                  </div>
                </div>

                {assignMode === 'autoAssign' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-lg px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-gray-700">Number of rooms needed</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAutoRoomCount(c => Math.max(1, c - 1))}
                          className="w-7 h-7 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 flex items-center justify-center"
                        >
                          <UilMinus size="13" />
                        </button>
                        <span className="w-7 text-center text-sm font-bold text-gray-900">{autoRoomCount}</span>
                        <button
                          type="button"
                          onClick={() => setAutoRoomCount(c => Math.min(DININGGASAN_ROOM_COUNT, c + 1))}
                          className="w-7 h-7 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 flex items-center justify-center"
                        >
                          <UilPlus size="13" />
                        </button>
                      </div>
                    </div>

                    {suggestedRooms.length >= autoRoomCount ? (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-900">
                        <UilCheckCircle size="15" className="text-emerald-600 shrink-0" />
                        <span>
                          Will assign <span className="font-bold">Room {suggestedRooms.join(', ')}</span>
                        </span>
                      </div>
                    ) : (
                      <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-700 font-semibold">
                        Only {suggestedRooms.length} room(s) free for these dates. Reduce room count or adjust dates.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                      {availableRooms.map(room => {
                        const isSelected = selectedRooms.includes(room.number);
                        return (
                          <button
                            key={room.number}
                            type="button"
                            onClick={() => {
                              setSelectedRooms(prev =>
                                isSelected ? prev.filter(r => r !== room.number) : [...prev, room.number]
                              );
                            }}
                            disabled={!room.available}
                            className={`py-2.5 rounded-lg font-bold text-xs transition-all flex flex-col items-center justify-center ${
                              isSelected
                                ? 'bg-slate-900 text-white ring-2 ring-slate-900 ring-offset-1'
                                : room.available
                                ? 'bg-gray-50 border border-gray-200 hover:border-slate-700 hover:bg-white text-gray-900'
                                : 'bg-red-50/70 text-red-400 border border-red-100 cursor-not-allowed'
                            }`}
                          >
                            <span className={!room.available ? 'line-through' : ''}>{room.number}</span>
                            <span className="text-[9px] font-medium opacity-75 mt-0.5">
                              {isSelected ? 'Picked' : room.available ? 'Free' : 'Taken'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1">
                      <span>
                        Selected:{' '}
                        <span className="font-bold text-gray-900">
                          {selectedRooms.length > 0 ? `Room ${selectedRooms.join(', ')}` : 'None yet'}
                        </span>
                      </span>
                      {selectedRooms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedRooms([])}
                          className="text-xs font-semibold text-gray-500 hover:text-gray-900 underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Function Room Schedule */}
              <div className="bg-amber-50/40 border border-amber-200/80 rounded-xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
                    <UilClock size="14" />
                    <span>Event Schedule</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 capitalize">
                    {inferredSlot} Session · {eventDurationHours > 0 ? `${eventDurationHours} hr(s)` : 'Invalid'}
                  </span>
                </div>

                {/* Quick Session Presets */}
                <div className="grid grid-cols-3 gap-2">
                  {EVENT_PRESETS.map(p => {
                    const active = startTime === p.start && endTime === p.end;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => { setStartTime(p.start); setEndTime(p.end); }}
                        className={`px-2.5 py-2 rounded-lg border text-left transition-all ${
                          active
                            ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                            : 'bg-white border-amber-200/80 text-gray-800 hover:border-amber-400'
                        }`}
                      >
                        <p className="text-xs font-bold leading-tight">{p.label}</p>
                        <p className={`text-[10px] mt-0.5 ${active ? 'text-amber-100' : 'text-gray-500'}`}>{p.sub}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Event Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={eventDate}
                      onChange={e => setEventDate(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Start Time <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={e => setStartTime(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      End Time <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {eventSlotError && (
                  <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {eventSlotError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Event Type</label>
                    <select
                      value={eventType}
                      onChange={e => setEventType(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="celebration">Celebration / Birthday</option>
                      <option value="wedding">Wedding / Reception</option>
                      <option value="seminar">Seminar / Workshop</option>
                      <option value="meeting">Meeting</option>
                      <option value="reunion">Family Reunion</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Expected Pax (Max 80)</label>
                    <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setExpectedPax(p => Math.max(1, p - 5))}
                        className="w-7 h-7 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center shrink-0"
                      >
                        <UilMinus size="13" />
                      </button>
                      <input
                        type="number"
                        min="1"
                        max="80"
                        value={expectedPax}
                        onChange={e => setExpectedPax(Math.min(80, Math.max(1, Number(e.target.value) || 1)))}
                        className="w-full text-center text-sm font-bold text-gray-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setExpectedPax(p => Math.min(80, p + 5))}
                        className="w-7 h-7 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center shrink-0"
                      >
                        <UilPlus size="13" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Add-ons & Notes */}
              <div className="border border-gray-200 rounded-xl p-4 space-y-3 bg-white">
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Optional Add-Ons & Notes</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition-all ${
                    selectedAddons.includes('addon-sound')
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedAddons.includes('addon-sound')}
                        onChange={e => setSelectedAddons(prev => e.target.checked ? [...prev, 'addon-sound'] : prev.filter(id => id !== 'addon-sound'))}
                        className="accent-slate-900 w-4 h-4"
                      />
                      <span className="text-xs font-semibold text-gray-800">Sound System</span>
                    </span>
                    <span className="text-xs font-bold text-gray-900">+₱1,800</span>
                  </label>

                  <label className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition-all ${
                    selectedAddons.includes('addon-pickleball')
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedAddons.includes('addon-pickleball')}
                        onChange={e => setSelectedAddons(prev => e.target.checked ? [...prev, 'addon-pickleball'] : prev.filter(id => id !== 'addon-pickleball'))}
                        className="accent-slate-900 w-4 h-4"
                      />
                      <span className="text-xs font-semibold text-gray-800">Pickleball Court</span>
                    </span>
                    <span className="text-xs font-bold text-gray-900">+₱150/hr</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Setup Notes <span className="text-gray-400 font-normal">(optional)</span></label>
                  <input
                    type="text"
                    value={specialRequests}
                    onChange={e => setSpecialRequests(e.target.value)}
                    placeholder="Tables arrangement, sound check time, catering setup..."
                    className="w-full px-3.5 py-2 bg-gray-50 focus:bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer with Live Total & Action */}
        <div className="bg-gray-50 border-t border-gray-200 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-medium text-gray-500">
              {bookingCategory === 'room'
                ? nights > 0
                  ? `${nights} night${nights > 1 ? 's' : ''} × ₱${roomPrice.toLocaleString()} × ${numRoomsForPrice} room${numRoomsForPrice > 1 ? 's' : ''}`
                  : 'Select valid check-in & check-out'
                : `${inferredSlot === 'morning' ? 'Morning' : 'Night'} Session · ${eventDurationHours > 0 ? `${eventDurationHours} hr(s)` : 'Invalid time'} · Tables & chairs incl.`}
            </p>
            <p className="text-xl font-extrabold text-gray-900 leading-tight mt-0.5">
              ₱{activeTotal.toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-gray-700 font-semibold text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={bookingCategory === 'room' ? handleCreateRoomBooking : handleCreateEventBooking}
              disabled={bookingCategory === 'room' ? !canSubmitRoom : !canSubmitEvent}
              className="flex-1 sm:flex-none px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
            >
              <UilPlus size="16" />
              {loading
                ? 'Creating...'
                : bookingCategory === 'room'
                ? 'Create Room Walk-In'
                : 'Create Event Walk-In'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
