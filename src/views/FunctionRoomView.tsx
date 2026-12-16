import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { UilBuilding, UilCheckCircle, UilUsersAlt, UilClock, UilSun, UilMoon, UilMusic, UilTennisBall, UilArrowLeft, UilCalendar } from '@/icons';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, Timestamp } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, getDoc, query, where, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import { getPilotConfig, type PilotConfig } from '../lib/pilotService';
import { DININGGASAN_BUSINESS_ID, DININGGASAN_IMAGES } from '../data/dininggasanData';
import { dayKey } from '../lib/roomAssignment';
import {
  LANDBANK_DETAILS,
  copyToClipboard,
  DEFAULT_DOWNPAYMENT_POLICY,
  resolveDownpaymentPolicy,
  calculateRequiredDownpayment,
} from '../lib/paymentUtils';
import ReceiptUploadPanel from '../components/shared/ReceiptUploadPanel';
import type { Business } from '../types';

const DEFAULT_FUNCTION_ROOM: NonNullable<Business['functionRoom']> = {
  name: 'Dininggasan Function Room',
  capacity: 80,
  description: 'An air-conditioned, versatile riverside venue for seminars, workshops, weddings, reunions, and celebrations for up to 80 guests. Tables and chairs are included.',
  images: [DININGGASAN_IMAGES.roomInterior],
  amenities: ['Air Conditioning', 'Tables & Chairs Included', 'Catering Ready', 'Free Wi-Fi', 'Parking'],
  timeSlots: [
    { id: 'morning', label: 'Morning Session', baseHours: 3, basePrice: 2000, succeedingRate: 200, endTime: '17:00', endTimeLabel: '5:00 PM' },
    { id: 'night', label: 'Night Session', baseHours: 3, basePrice: 3000, succeedingRate: 300, endTime: '00:00', endTimeLabel: '12:00 AM' },
  ],
  addons: [
    { id: 'addon-sound', name: 'Sound System', price: 1800, priceType: 'flat' },
    { id: 'addon-pickleball', name: 'Pickleball Court Access', price: 150, priceType: 'per_hour' },
  ],
};

export default function FunctionRoomView() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [pilotConfig, setPilotConfig] = useState<PilotConfig | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);
  const [eventBookings, setEventBookings] = useState<any[]>([]);

  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [eventType, setEventType] = useState('celebration');
  const [expectedPax, setExpectedPax] = useState(30);
  const [contactNumber, setContactNumber] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [bookingStatus, setBookingStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [paymentOption, setPaymentOption] = useState<'downpayment' | 'full'>('downpayment');
  const [createdBooking, setCreatedBooking] = useState<{ id: string; amount: number; amountDueNow: number; paymentOption: 'downpayment' | 'full'; paymentLabel: string } | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());

  useEffect(() => {
    const loadBusiness = async () => {
      try {
        const config = await getPilotConfig().catch(() => ({ enabled: true, businessId: DININGGASAN_BUSINESS_ID }));
        const targetId = config?.businessId || DININGGASAN_BUSINESS_ID;
        setPilotConfig({ enabled: true, businessId: targetId });
        const bizDoc = await getDoc(doc(db, 'businesses', targetId));
        if (bizDoc.exists()) {
          const data = bizDoc.data() as any;
          setBusiness({
            id: bizDoc.id,
            ...data,
            functionRoom: data.functionRoom?.timeSlots?.length ? data.functionRoom : DEFAULT_FUNCTION_ROOM,
          } as Business);
        } else {
          setBusiness({
            id: targetId,
            name: 'Dininggasan',
            functionRoom: DEFAULT_FUNCTION_ROOM,
          } as Business);
        }
      } catch {
        setPilotConfig({ enabled: true, businessId: DININGGASAN_BUSINESS_ID });
        setBusiness({
          id: DININGGASAN_BUSINESS_ID,
          name: 'Dininggasan',
          functionRoom: DEFAULT_FUNCTION_ROOM,
        } as Business);
      } finally {
        setLoading(false);
      }
    };
    loadBusiness();
  }, []);

  useEffect(() => {
    const targetId = pilotConfig?.businessId || DININGGASAN_BUSINESS_ID;
    const q = query(
      collection(db, 'bookings'),
      where('businessId', '==', targetId),
      where('bookingCategory', '==', 'event')
    );
    const unsubscribe = onSnapshot(q, snap => {
      setEventBookings(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
    return () => unsubscribe();
  }, [pilotConfig?.businessId]);

  const fRoom = business?.functionRoom || DEFAULT_FUNCTION_ROOM;

  const inferredSlot = useMemo(() => {
    if (!startTime) return null;
    const hour = parseInt(startTime.split(':')[0]);
    return hour < 12 ? 'morning' : 'night';
  }, [startTime]);

  const slotConfig = useMemo(() => {
    if (!fRoom || !inferredSlot) return null;
    return fRoom.timeSlots.find(s => s.id === inferredSlot) || null;
  }, [fRoom, inferredSlot]);

  const isMorning = inferredSlot === 'morning';

  const slotWindowError = useMemo(() => {
    if (!slotConfig || !startTime || !endTime) return null;
    if (slotConfig.id === 'morning') {
      const limit = slotConfig.endTime || '17:00';
      const label = slotConfig.endTimeLabel || '5:00 PM';
      if (endTime > limit) return `Morning session must end by ${label}`;
      if (endTime <= startTime) return 'End time must be after start time';
      return null;
    }
    if (endTime === '00:00') return null;
    if (endTime < startTime) return 'End time must be after start time (or 12:00 AM for midnight)';
    return null;
  }, [slotConfig, startTime, endTime]);

  const computeDurationHours = () => {
    if (!startTime || !endTime) return 0;
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    let startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) {
      if (inferredSlot === 'night') endMins += 24 * 60;
      else return 0;
    }
    if (endMins - startMins > 24 * 60) return 0;
    return (endMins - startMins) / 60;
  };

  const durationHours = computeDurationHours();

  const priceBreakdown = useMemo(() => {
    if (!slotConfig || durationHours <= 0) return null;
    const baseHrs = slotConfig.baseHours;
    const baseCost = slotConfig.basePrice;
    const extraHrs = Math.max(0, durationHours - baseHrs);
    const extraCost = extraHrs * slotConfig.succeedingRate;
    const totalBase = baseCost + extraCost;

    let addonTotal = 0;
    if (fRoom?.addons) {
      for (const addon of fRoom.addons) {
        if (selectedAddons.includes(addon.id)) {
          if (addon.priceType === 'flat') {
            addonTotal += addon.price;
          } else {
            addonTotal += addon.price * durationHours;
          }
        }
      }
    }

    return {
      baseHours: baseHrs,
      baseCost,
      extraHrs,
      extraCost,
      totalBase,
      addonTotal,
      grandTotal: totalBase + addonTotal,
    };
  }, [slotConfig, durationHours, selectedAddons, fRoom?.addons]);

  const getDateAvailability = (date: string) => {
    const events = eventBookings.filter(e => {
      if (e.status === 'cancelled') return false;
      if (e.eventStartTimestamp?.toDate) {
        return dayKey(e.eventStartTimestamp.toDate()) === date;
      }
      return typeof e.date === 'string' && e.date.startsWith(date);
    });
    return { booked: events.length > 0, count: events.length };
  };

  const generateCalendarDays = () => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = firstDay.getDay();
    
    const days: (number | null)[] = [];
    for (let i = 0; i < startingDayOfWeek; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);
    return days;
  };

  const handleBook = async () => {
    if (!user) { login(); return; }
    if (!business || !priceBreakdown || durationHours <= 0) return;
    if (slotWindowError) { toast.error(slotWindowError); return; }
    setBookingStatus('loading');

    const startDateTime = new Date(`${selectedDate}T${startTime}:00`);
    const endDateTime = new Date(`${selectedDate}T${endTime}:00`);
    if (endDateTime <= startDateTime) endDateTime.setDate(endDateTime.getDate() + 1);

    if (endDateTime <= startDateTime) {
      toast.error('End time must be after start time');
      setBookingStatus('idle');
      return;
    }

    try {
      const addonDetails = fRoom?.addons?.filter(a => selectedAddons.includes(a.id)) || [];
      const ref = await addDoc(collection(db, 'bookings'), {
        touristUid: user.uid,
        touristName: user.displayName || 'Anonymous',
        touristEmail: user.email || '',
        contactNumber: contactNumber || '',
        serviceName: fRoom?.name || 'Function Room',
        serviceType: 'stay',
        businessId: business.id,
        bookingCategory: 'event',
        eventVenueId: 'function-room',
        roomNumber: 'Function Room',
        date: `${selectedDate} (${startTime} - ${endTime})`,
        adults: expectedPax,
        eventType,
        expectedPax,
        eventStartTimestamp: Timestamp.fromDate(startDateTime),
        eventEndTimestamp: Timestamp.fromDate(endDateTime),
        timeSlot: inferredSlot,
        durationHours,
        baseAmount: priceBreakdown.totalBase,
        addons: addonDetails.map(a => ({ id: a.id, name: a.name, price: a.priceType === 'flat' ? a.price : a.price * durationHours })),
        amount: priceBreakdown.grandTotal,
        totalPrice: priceBreakdown.grandTotal,
        amountPaid: 0,
        remainingBalance: priceBreakdown.grandTotal,
        paymentOption: effectivePayOption,
        expectedDownpayment: effectivePayOption === 'downpayment' ? dpInfo.amount : priceBreakdown.grandTotal,
        specialRequests,
        status: 'pending',
        paymentStatus: 'UNPAID',
        createdAt: serverTimestamp(),
      });
      setCreatedBooking({
        id: ref.id,
        amount: priceBreakdown.grandTotal,
        amountDueNow: dueNow,
        paymentOption: effectivePayOption,
        paymentLabel: effectivePayOption === 'downpayment' ? dpInfo.label : 'Full Payment',
      });
      setBookingStatus('success');
      toast.success('Function room reserved! Upload your receipt below to confirm.');
    } catch (error) {
      setBookingStatus('idle');
      handleFirestoreError(error, OperationType.CREATE, 'bookings');
    }
  };

  const inputClass = "w-full px-4 py-3.5 bg-[#FAF8F4] border border-[#E6DFD3] rounded-xl outline-none text-sm text-[#1C1B19] placeholder:text-[#8A8378] focus:border-[#8B7355] focus:bg-white focus:ring-1 focus:ring-[#8B7355]/20 transition-all";
  const labelClass = "block font-montserrat text-[10px] font-semibold uppercase tracking-[0.18em] text-[#8A8378] mb-2";

  const dpPolicy = useMemo(() => resolveDownpaymentPolicy((business as any)?.downpaymentPolicy), [business]);
  const dpInfo = useMemo(
    () => calculateRequiredDownpayment(priceBreakdown?.grandTotal || 0, 'event', dpPolicy),
    [priceBreakdown?.grandTotal, dpPolicy],
  );
  const effectivePayOption: 'downpayment' | 'full' = dpInfo.allowed ? paymentOption : 'full';
  const dueNow = priceBreakdown
    ? (effectivePayOption === 'downpayment' ? dpInfo.amount : priceBreakdown.grandTotal)
    : 0;

  const calendarDays = generateCalendarDays();
  const today = new Date().toISOString().slice(0, 10);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#d2d2d7] border-t-[#8b7355]" />
      </div>
    );
  }

  if (!fRoom) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <UilBuilding className="mx-auto text-[#d2d2d7] mb-4" size="48" />
          <h2 className="text-xl font-semibold text-[#6e6e73]">Function room information not available</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1C1B19]">
      <div className="max-w-6xl mx-auto px-6 py-12 md:py-16">
        {bookingStatus === 'success' && createdBooking ? (
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
            className="max-w-lg mx-auto py-8 space-y-6">
            <div className="text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
                <UilCheckCircle className="text-emerald-600" size="30" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1d1d1f] tracking-[-0.02em] mb-1.5">
                Function Room Reserved!
              </h2>
              <p className="text-sm text-[#6e6e73]">
                {createdBooking.paymentOption === 'downpayment'
                  ? `Transfer ₱${createdBooking.amountDueNow.toLocaleString()} (${createdBooking.paymentLabel}) via Landbank and upload your receipt below. Remaining ₱${Math.max(0, createdBooking.amount - createdBooking.amountDueNow).toLocaleString()} is due on event day.`
                  : 'Transfer via Landbank and upload your payment screenshot below to confirm your slot.'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#e8e8ed] p-6 shadow-sm">
              <ReceiptUploadPanel
                bookingId={createdBooking.id}
                amount={createdBooking.amountDueNow}
                paymentLabel={createdBooking.paymentLabel}
                receiptType={createdBooking.paymentOption}
                serviceName={fRoom?.name || 'Function Room'}
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={() => navigate('/my-bookings')}
                className="flex-1 px-6 py-3 rounded-xl bg-[#1d1d1f] hover:bg-[#2d2d2f] text-white text-xs font-bold transition-all"
              >
                Go to My Bookings
              </button>
              <button
                onClick={() => navigate('/')}
                className="flex-1 px-6 py-3 rounded-xl bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] text-xs font-semibold transition-all"
              >
                Back to Dininggasan
              </button>
            </div>
          </motion.div>
        ) : (
          <>
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-12">
              <div className="flex items-center gap-3 mb-6">
                <button onClick={() => navigate('/')}
                  className="w-9 h-9 rounded-full bg-[#F3EFE8] border border-[#E6DFD3] flex items-center justify-center text-[#5C574F] hover:text-[#1C1B19] hover:border-[#8B7355] transition-all cursor-pointer">
                  <UilArrowLeft size="18" />
                </button>
                <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.24em]">
                  Dininggasan · Events &amp; Gatherings
                </span>
              </div>
              {fRoom.images?.[0] && (
                <div className="relative rounded-3xl overflow-hidden border border-[#E6DFD3] mb-8 shadow-sm">
                  <img src={fRoom.images[0]} alt={fRoom.name} className="w-full h-60 md:h-80 object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#141311]/75 via-[#141311]/20 to-transparent" />
                  <div className="absolute bottom-6 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-[#FAF8F4]">
                    <div>
                      <p className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.24em] text-[#E4D5BE]">
                        Up to {fRoom.capacity} Guests · Air-Conditioned
                      </p>
                      <h1 className="font-editorial text-4xl md:text-5xl font-normal text-white mt-1">
                        {fRoom.name}
                      </h1>
                    </div>
                    <span className="inline-flex self-start sm:self-auto px-4 py-1.5 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-xs font-medium text-white">
                      Tables &amp; Chairs Included
                    </span>
                  </div>
                </div>
              )}
              <p className="text-[#5C574F] text-base max-w-2xl leading-relaxed">{fRoom.description}</p>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
              <div className="lg:col-span-3 space-y-6">
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
                  className="bg-white rounded-3xl border border-[#E6DFD3] p-6 sm:p-8 shadow-[0_12px_40px_-20px_rgba(28,27,25,0.08)]">
                  <h2 className="font-editorial text-2xl font-medium text-[#1C1B19] mb-6">Availability &amp; Reservation</h2>

                  <div className="mb-8">
                    <label className={labelClass}>Select Date</label>
                    <div className="bg-[#F3EFE8] rounded-2xl p-4 border border-[#E6DFD3] mb-4">
                      <div className="flex items-center justify-between mb-4">
                        <button onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1))}
                          className="px-3 py-1.5 text-sm text-[#6e6e73] hover:text-[#1d1d1f] font-medium">← Prev</button>
                        <h3 className="font-semibold text-[#1d1d1f]">
                          {calendarMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                        </h3>
                        <button onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))}
                          className="px-3 py-1.5 text-sm text-[#6e6e73] hover:text-[#1d1d1f] font-medium">Next →</button>
                      </div>
                      <div className="grid grid-cols-7 gap-1 mb-2">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                          <div key={day} className="text-center text-xs font-semibold text-[#86868b] py-2">
                            {day}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {calendarDays.map((day, idx) => {
                          if (day === null) return <div key={`empty-${idx}`} />;
                          const dateStr = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                          const isPast = dateStr < today;
                          const isSelected = dateStr === selectedDate;
                          const availability = getDateAvailability(dateStr);
                          return (
                            <button key={day} disabled={isPast}
                              onClick={() => setSelectedDate(dateStr)}
                              className={`py-2 rounded-lg text-sm font-semibold transition-all ${
                                isSelected ? 'bg-[#8b7355] text-white border-[#8b7355]' :
                                availability.booked ? 'bg-red-100 text-red-700 border border-red-200' :
                                isPast ? 'bg-gray-100 text-gray-400 cursor-not-allowed' :
                                'bg-white text-[#1d1d1f] border border-[#e8e8ed] hover:border-[#8b7355]'
                              }`}>
                              {day}
                              {availability.booked && !isSelected && <div className="text-[9px]">booked</div>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Start Time</label>
                        <input type="time" value={startTime}
                          onChange={e => setStartTime(e.target.value)}
                          className={inputClass} />
                      </div>
                      <div>
                        <label className={labelClass}>End Time</label>
                        <input type="time" value={endTime}
                          onChange={e => setEndTime(e.target.value)}
                          className={inputClass} />
                      </div>
                    </div>

                    {inferredSlot && (
                      <div className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                        isMorning ? 'bg-[#f5f5f7] text-[#8b7355]' : 'bg-[#f5f5f7] text-[#6e6e73]'
                      }`}>
                        {isMorning ? <UilSun size="13" /> : <UilMoon size="13" />}
                        {isMorning ? 'Morning session · until 5:00 PM' : 'Night session · until 12:00 AM'}
                      </div>
                    )}
                    {slotWindowError && (
                      <p className="text-xs font-semibold text-red-500">{slotWindowError}</p>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Event Type</label>
                        <select value={eventType} onChange={e => setEventType(e.target.value)}
                          className={inputClass}>
                          <option value="celebration">Celebration</option>
                          <option value="meeting">Meeting</option>
                          <option value="seminar">Seminar</option>
                          <option value="party">Party</option>
                          <option value="reunion">Reunion</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Expected Pax</label>
                        <input type="number" value={expectedPax} min={1} max={fRoom.capacity}
                          onChange={e => setExpectedPax(Math.min(fRoom.capacity, Math.max(1, Number(e.target.value))))}
                          className={inputClass} />
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>Contact Number</label>
                      <input
                        type="tel"
                        value={contactNumber}
                        onChange={e => setContactNumber(e.target.value)}
                        placeholder="e.g. 0917 123 4567"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={labelClass}>Duration</label>
                      <div className="flex items-center gap-2 text-sm text-[#1d1d1f] font-medium bg-[#f5f5f7] rounded-xl px-4 py-3.5">
                        <UilClock size="16" className="text-[#8b7355] shrink-0" />
                        {durationHours > 0 ? `${durationHours.toFixed(1)} hours` : 'Select start & end time'}
                        {slotConfig && durationHours > 0 && (
                          <span className="text-[#86868b] font-normal ml-1">
                            ({slotConfig.baseHours}h base + {Math.max(0, durationHours - slotConfig.baseHours).toFixed(1)}h extra)
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>Special Requests</label>
                      <textarea value={specialRequests}
                        onChange={e => setSpecialRequests(e.target.value)}
                        rows={2} placeholder="Any special requests or setup requirements..."
                        className={`${inputClass} resize-none`} />
                    </div>
                  </div>
                </motion.div>

                {fRoom.addons && fRoom.addons.length > 0 && (
                  <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
                    className="bg-white rounded-2xl border border-[#e8e8ed] p-8">
                    <h2 className="text-lg font-semibold text-[#1d1d1f] tracking-[-0.01em] mb-6">Add-ons</h2>
                    <div className="space-y-2">
                      {fRoom.addons.map(addon => (
                        <label key={addon.id}
                          className={`flex items-center gap-4 px-5 py-4 rounded-xl border cursor-pointer transition-all ${
                            selectedAddons.includes(addon.id) ? 'border-[#8b7355] bg-[#fafafa]' : 'border-[#e8e8ed] bg-white hover:bg-[#fafafa]'
                          }`}>
                          <input
                            type="checkbox"
                            checked={selectedAddons.includes(addon.id)}
                            onChange={(e) => {
                              setSelectedAddons(prev =>
                                e.target.checked ? [...prev, addon.id] : prev.filter(id => id !== addon.id)
                              );
                            }}
                            className="hidden"
                          />
                          <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all ${
                            selectedAddons.includes(addon.id) ? 'bg-[#8b7355] border-[#8b7355]' : 'border-[#d2d2d7]'
                          }`}>
                            {selectedAddons.includes(addon.id) && <UilCheckCircle size="12" className="text-white" />}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              {addon.id === 'addon-sound' && <UilMusic className="text-[#8b7355]" size="15" />}
                              {addon.id === 'addon-pickleball' && <UilTennisBall className="text-[#8b7355]" size="15" />}
                              <span className="text-sm font-semibold text-[#1d1d1f]">{addon.name}</span>
                            </div>
                            {addon.description && (
                              <p className="text-xs text-[#86868b] mt-0.5">{addon.description}</p>
                            )}
                          </div>
                          <span className="text-sm font-semibold text-[#1d1d1f]">
                            ₱{addon.price.toLocaleString()}{addon.priceType === 'per_hour' ? '/hr' : ''}
                          </span>
                        </label>
                      ))}
                    </div>
                  </motion.div>
                )}
              </div>

              <div className="lg:col-span-2 space-y-6">
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}
                  className="bg-white rounded-2xl border border-[#e8e8ed] p-8">
                  <h2 className="text-lg font-semibold text-[#1d1d1f] tracking-[-0.01em] mb-6">Pricing</h2>
                  <p className="text-xs text-[#8b7355] font-semibold mb-4">Rental fee includes tables & chairs.</p>
                  <div className="space-y-3">
                    {fRoom.timeSlots.map(slot => (
                      <div key={slot.id} className={`px-5 py-4 rounded-xl border transition-all ${
                        inferredSlot === slot.id ? 'border-[#8b7355] bg-[#fafafa]' : 'border-[#e8e8ed] bg-white'
                      }`}>
                        <div className="flex items-center gap-2 mb-2">
                          {slot.id === 'morning' ? <UilSun className="text-[#8b7355]" size="14" /> : <UilMoon className="text-[#6e6e73]" size="14" />}
                          <span className="font-semibold text-sm text-[#1d1d1f]">{slot.label}</span>
                        </div>
                        <p className="text-xs text-[#6e6e73]">₱{slot.basePrice.toLocaleString()} for first {slot.baseHours}h{slot.endTimeLabel ? ` · until ${slot.endTimeLabel}` : slot.id === 'morning' ? ' · until 5:00 PM' : ' · until 12:00 AM'}</p>
                        <p className="text-xs text-[#6e6e73]">₱{slot.succeedingRate.toLocaleString()}/hr succeeding</p>
                      </div>
                    ))}
                  </div>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}
                  className="bg-white rounded-2xl border border-[#e8e8ed] p-8">
                  <h2 className="text-lg font-semibold text-[#1d1d1f] tracking-[-0.01em] mb-6">Total Estimate</h2>

                  {priceBreakdown && durationHours > 0 ? (
                    <div className="space-y-2.5 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#6e6e73]">Base ({priceBreakdown.baseHours}h)</span>
                        <span className="font-medium text-[#1d1d1f]">₱{priceBreakdown.baseCost.toLocaleString()}</span>
                      </div>
                      {priceBreakdown.extraHrs > 0 && (
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73]">Extra ({priceBreakdown.extraHrs.toFixed(1)}h)</span>
                          <span className="font-medium text-[#1d1d1f]">₱{priceBreakdown.extraCost.toLocaleString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2.5 border-t border-[#e8e8ed]">
                        <span className="font-semibold text-[#1d1d1f]">Venue Total</span>
                        <span className="font-semibold text-[#1d1d1f]">₱{priceBreakdown.totalBase.toLocaleString()}</span>
                      </div>
                      {priceBreakdown.addonTotal > 0 && (
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73]">Add-ons</span>
                          <span className="font-medium text-[#8b7355]">+ ₱{priceBreakdown.addonTotal.toLocaleString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2.5 border-t-2 border-[#1d1d1f]">
                        <span className="font-semibold text-[#1d1d1f]">Estimated Total</span>
                        <span className="font-bold text-lg text-[#1d1d1f]">₱{priceBreakdown.grandTotal.toLocaleString()}</span>
                      </div>

                      {dpInfo.allowed && (
                        <div className="pt-3 border-t border-[#e8e8ed] space-y-2">
                          <p className="text-xs font-semibold text-[#1d1d1f]">Payment Option</p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setPaymentOption('downpayment')}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                effectivePayOption === 'downpayment'
                                  ? 'border-[#8b7355] bg-[#8b7355]/10 ring-1 ring-[#8b7355]'
                                  : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                              }`}
                            >
                              <p className="text-[11px] font-bold text-[#1d1d1f]">{dpInfo.label}</p>
                              <p className="text-xs font-extrabold text-[#8b7355] mt-0.5">₱{dpInfo.amount.toLocaleString()} now</p>
                              <p className="text-[10px] text-[#6e6e73]">₱{Math.max(0, priceBreakdown.grandTotal - dpInfo.amount).toLocaleString()} later</p>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPaymentOption('full')}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                effectivePayOption === 'full'
                                  ? 'border-[#1d1d1f] bg-[#1d1d1f]/5 ring-1 ring-[#1d1d1f]'
                                  : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                              }`}
                            >
                              <p className="text-[11px] font-bold text-[#1d1d1f]">Pay in Full</p>
                              <p className="text-xs font-extrabold text-[#1d1d1f] mt-0.5">₱{priceBreakdown.grandTotal.toLocaleString()} now</p>
                              <p className="text-[10px] text-[#6e6e73]">₱0 balance</p>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-[#86868b]">Select date, start and end time to see pricing</p>
                  )}

                  <motion.button whileTap={{ scale: 0.98 }}
                    onClick={handleBook}
                    disabled={(user && (durationHours <= 0 || !!slotWindowError)) || bookingStatus === 'loading'}
                    className="w-full mt-8 bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] py-4 rounded-full font-montserrat text-[11px] font-semibold uppercase tracking-[0.2em] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
                    {user
                      ? (bookingStatus === 'loading'
                          ? 'Submitting...'
                          : effectivePayOption === 'downpayment' && priceBreakdown
                          ? `Reserve · ₱${dueNow.toLocaleString()} Downpayment`
                          : 'Reserve Function Room')
                      : 'Sign in to Reserve'}
                  </motion.button>
                </motion.div>

                {/* Landbank Payment Instructions */}
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}
                  className="bg-slate-50 rounded-2xl border border-slate-200 p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">{LANDBANK_DETAILS.bankName} Transfer Details</h3>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors"
                    >
                      Copy Account #
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">Account Name</p>
                      <p className="text-slate-900 font-bold">{LANDBANK_DETAILS.accountName}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">Account Number</p>
                      <p className="text-slate-900 font-bold font-mono">{LANDBANK_DETAILS.accountNumber}</p>
                    </div>
                    <div className="pt-2 border-t border-slate-200">
                      <p className="font-semibold text-slate-500 uppercase tracking-wider text-[10px]">Contact for Confirmation</p>
                      <p className="text-slate-800 font-medium">{LANDBANK_DETAILS.phone} · {LANDBANK_DETAILS.email}</p>
                    </div>
                  </div>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
                  className="bg-white rounded-2xl border border-[#e8e8ed] p-8">
                  <h2 className="text-lg font-semibold text-[#1d1d1f] tracking-[-0.01em] mb-4">Amenities</h2>
                  <div className="flex flex-wrap gap-2">
                    {fRoom.amenities.map((amenity, i) => (
                      <span key={i} className="px-3 py-1.5 bg-[#f5f5f7] rounded-lg text-xs font-medium text-[#6e6e73]">
                        {amenity}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-[#8b7355] font-semibold mt-4">Tables & chairs are included in the rental fee.</p>
                </motion.div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
