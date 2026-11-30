import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, Timestamp } from '../firebase';
import { collection, addDoc, serverTimestamp, onSnapshot, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { toast } from 'sonner';
import { UilArrowRight, UilCompass, UilBuilding, UilTennisBall, UilMapMarker, UilPhone, UilEnvelopeAlt, UilFacebook, UilCheckCircle, UilArrowLeft, UilCalendarAlt, UilPlus, UilMinus, UilUsersAlt, UilSync, UilBedDouble, UilExclamationCircle, UilTimes, UilSun, UilMoon, UilClock, UilMusic } from '@/icons';
import { DININGGASAN_IMAGES, DININGGASAN_ROOM_COUNT, DININGGASAN_BUSINESS_ID } from '../data/dininggasanData';
import {
  LANDBANK_DETAILS,
  copyToClipboard,
  DEFAULT_DOWNPAYMENT_POLICY,
  resolveDownpaymentPolicy,
  calculateRequiredDownpayment,
  type DownpaymentPolicy,
} from '../lib/paymentUtils';
import ReceiptUploadPanel from '../components/shared/ReceiptUploadPanel';
import {
  dayKey, overlaps, pickFreeRoomNumber, pickFreeRoomNumbers, getAvailableRoomNumbers, subscribeOccupancy, writeOccupancy, writeOccupancies,
} from '../lib/roomAssignment';

const amenities = [
  'Free Wi-Fi', 'Air Conditioning', 'Hot & Cold Shower', 'Parking', 'CCTV', 'Event-ready Space',
];

const ROOM_PRICE = 3800;
const MAX_ADULTS = 8;

const FR_MORNING_BASE_PRICE = 2000;
const FR_MORNING_SUCCEEDING = 200;
const FR_NIGHT_BASE_PRICE = 3000;
const FR_NIGHT_SUCCEEDING = 300;
const FR_SOUND_PRICE = 1800;
const FR_PICKLEBALL_HOURLY = 150;
const FR_MAX_CAPACITY = 80;

export default function DininggasanHome() {
  const navigate = useNavigate();
  const { user, login } = useAuth();

  const bgImages = [
    '/images/dininggasan/736019840_879569734737182_4910857333828317433_n.jpg',
    '/images/dininggasan/736931370_2792978721062810_1238064698030272327_n.jpg',
    '/images/dininggasan/737383602_26625630437112405_7161482258112319983_n.jpg',
    '/images/dininggasan/737827220_1339672174254548_923328153894047872_n.jpg',
  ];
  const [index, setIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.currentTime = 0;
    v.play().catch(() => {});
  }, [index === 0]);
  useEffect(() => {
    if (index === 0) return;
    const t = setInterval(() => setIndex(i => (i + 1) % (bgImages.length + 1)), 5000);
    return () => clearInterval(t);
  }, [index === 0]);

  const [showRoomBooking, setShowRoomBooking] = useState(false);
  const [showFunctionRoomBooking, setShowFunctionRoomBooking] = useState(false);
  const [showPickleballModal, setShowPickleballModal] = useState(false);
  const [activeLightboxImage, setActiveLightboxImage] = useState<string | null>(null);
  const [latestBroadcast, setLatestBroadcast] = useState<any>(null);
  const [occupancy, setOccupancy] = useState<any[]>([]);

  // Function room reservation states
  const [frDate, setFrDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().split('T')[0];
  });
  const [frStartTime, setFrStartTime] = useState('09:00');
  const [frEndTime, setFrEndTime] = useState('12:00');
  const [frEventType, setFrEventType] = useState('celebration');
  const [frExpectedPax, setFrExpectedPax] = useState(30);
  const [frContactNumber, setFrContactNumber] = useState('');
  const [frSpecialRequests, setFrSpecialRequests] = useState('');
  const [frSelectedAddons, setFrSelectedAddons] = useState<string[]>([]);
  const [frStatus, setFrStatus] = useState<'idle' | 'loading' | 'success'>('idle');

  useEffect(() => {
    return subscribeOccupancy(setOccupancy);
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'), limit(1));
    const unsub = onSnapshot(q, snap => {
      if (!snap.empty) {
        const d = snap.docs[0];
        const data = { id: d.id, ...d.data() } as any;
        const ageMs = Date.now() - (data.createdAt?.toMillis?.() || 0);
        // ponytail: only show alerts from the last 48h
        if (ageMs < 48 * 60 * 60 * 1000) setLatestBroadcast(data);
        else setLatestBroadcast(null);
      } else {
        setLatestBroadcast(null);
      }
    }, () => {});
    return () => unsub();
  }, []);
  
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  // ponytail: 1-night default, tourist picks duration via the date inputs
  const [checkIn, setCheckIn] = useState(tomorrow);
  const [checkOut, setCheckOut] = useState(new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + 1, 12));
  const [roomCount, setRoomCount] = useState(1);
  const [adults, setAdults] = useState(2);
  const [roomContactNumber, setRoomContactNumber] = useState('');
  const [purposeOfVisit, setPurposeOfVisit] = useState<'leisure' | 'business' | 'family' | 'transit' | 'other'>('leisure');
  const [roomStatus, setRoomStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [roomPaymentOption, setRoomPaymentOption] = useState<'downpayment' | 'full'>('downpayment');
  const [frPaymentOption, setFrPaymentOption] = useState<'downpayment' | 'full'>('downpayment');
  const [createdRoomBooking, setCreatedRoomBooking] = useState<{ id: string; amount: number; amountDueNow: number; paymentOption: 'downpayment' | 'full'; paymentLabel: string; roomNumber: string } | null>(null);
  const [createdFrBooking, setCreatedFrBooking] = useState<{ id: string; amount: number; amountDueNow: number; paymentOption: 'downpayment' | 'full'; paymentLabel: string } | null>(null);
  const roomSubmitting = useRef(false);
  const [roomPrice, setRoomPrice] = useState(ROOM_PRICE);
  const [downpaymentPolicy, setDownpaymentPolicy] = useState<DownpaymentPolicy>(DEFAULT_DOWNPAYMENT_POLICY);
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'businesses', DININGGASAN_BUSINESS_ID), snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      const bp = d.roomTypes?.[0]?.basePrice;
      if (bp) setRoomPrice(bp);
      setDownpaymentPolicy(resolveDownpaymentPolicy(d.downpaymentPolicy));
    }, () => {});
    return () => unsub();
  }, []);

  const availableRoomNumbers = useMemo(() => {
    return getAvailableRoomNumbers(occupancy, dayKey(checkIn), dayKey(checkOut));
  }, [occupancy, checkIn, checkOut]);

  // Ensure selected roomCount does not exceed newly computed availability
  useEffect(() => {
    if (availableRoomNumbers.length > 0 && roomCount > availableRoomNumbers.length) {
      setRoomCount(availableRoomNumbers.length);
    }
  }, [availableRoomNumbers.length, roomCount]);

  const maxAdultsForRooms = Math.max(MAX_ADULTS, roomCount * MAX_ADULTS);

  const nights = Math.max(1, Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)));
  const roomTotal = roomPrice * nights * roomCount;
  const roomDpInfo = useMemo(
    () => calculateRequiredDownpayment(roomTotal, 'room', downpaymentPolicy),
    [roomTotal, downpaymentPolicy],
  );
  const effectiveRoomPayOption: 'downpayment' | 'full' = roomDpInfo.allowed ? roomPaymentOption : 'full';
  const roomDueNow = effectiveRoomPayOption === 'downpayment' ? roomDpInfo.amount : roomTotal;
  const roomBalanceOnArrival = Math.max(0, roomTotal - roomDueNow);

  const getRoomTile = (roomNum: string, rangeStart: Date, rangeEnd: Date) => {
    const start = dayKey(rangeStart);
    const end = dayKey(rangeEnd);
    const hit = occupancy.find(o =>
      o.roomNumber === roomNum &&
      o.status !== 'cancelled' &&
      overlaps(start, end, o.start, o.end)
    );
    if (!hit) return { status: 'available', color: 'bg-gray-100 text-gray-600 border-gray-200', label: 'Free' };
    if (hit.status === 'confirmed' || hit.status === 'checked_in') return { status: 'booked', color: 'bg-red-100 text-red-700 border-red-200', label: 'Booked' };
    return { status: 'pending', color: 'bg-yellow-100 text-yellow-700 border-yellow-200', label: 'Pending' };
  };

  const handleRoomBook = async () => {
    if (!user) { login(); return; }
    if (roomSubmitting.current) return;
    roomSubmitting.current = true;
    setRoomStatus('loading');
    try {
      const start = dayKey(checkIn);
      const end = dayKey(checkOut);
      const assignedRooms = pickFreeRoomNumbers(occupancy, start, end, roomCount);
      if (!assignedRooms || assignedRooms.length < roomCount) {
        setRoomStatus('idle'); roomSubmitting.current = false;
        toast.error(`Only ${availableRoomNumbers.length} room(s) available for those dates`);
        return;
      }
      const roomNumber = assignedRooms.join(', ');
      const serviceName = roomCount > 1 ? `Dininggasan Room (${roomCount} rooms)` : 'Dininggasan Room';
      const ref = await addDoc(collection(db, 'bookings'), {
        touristUid: user.uid, touristName: user.displayName || 'Anonymous',
        touristEmail: user.email || '',
        contactNumber: roomContactNumber.trim(),
        serviceId: 'stay-dininggasan', serviceName,
        serviceType: 'stay', businessId: 'dininggasan-catarman',
        roomNumber,
        roomNumbers: assignedRooms,
        roomCount,
        date: `${checkIn.toLocaleDateString()} - ${checkOut.toLocaleDateString()}`,
        checkInTimestamp: Timestamp.fromDate(checkIn), checkOutTimestamp: Timestamp.fromDate(checkOut),
        adults, purposeOfVisit, amount: roomTotal, totalPrice: roomTotal,
        amountPaid: 0,
        remainingBalance: roomTotal,
        paymentOption: effectiveRoomPayOption,
        expectedDownpayment: effectiveRoomPayOption === 'downpayment' ? roomDpInfo.amount : roomTotal,
        status: 'pending', paymentStatus: 'UNPAID', createdAt: serverTimestamp()
      });
      await writeOccupancies(ref.id, assignedRooms, {
        businessId: 'dininggasan-catarman',
        start, end, status: 'pending', touristUid: user.uid,
      });
      setCreatedRoomBooking({
        id: ref.id,
        amount: roomTotal,
        amountDueNow: roomDueNow,
        paymentOption: effectiveRoomPayOption,
        paymentLabel: effectiveRoomPayOption === 'downpayment' ? roomDpInfo.label : 'Full Payment',
        roomNumber,
      });
      setRoomStatus('success');
      roomSubmitting.current = false;
      toast.success(roomCount > 1 ? `Booked ${roomCount} rooms (${roomNumber})!` : `Room ${roomNumber} booked!`);
    } catch (error) {
      setRoomStatus('idle'); roomSubmitting.current = false;
      handleFirestoreError(error, OperationType.CREATE, 'bookings');
    }
  };

  const frInferredSlot = useMemo(() => {
    if (!frStartTime) return 'morning';
    const hour = parseInt(frStartTime.split(':')[0]);
    return hour < 12 ? 'morning' : 'night';
  }, [frStartTime]);

  const frDurationHours = useMemo(() => {
    if (!frStartTime || !frEndTime) return 0;
    const [sh, sm] = frStartTime.split(':').map(Number);
    const [eh, em] = frEndTime.split(':').map(Number);
    let startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) {
      if (frInferredSlot === 'night') endMins += 24 * 60;
      else return 0;
    }
    if (endMins - startMins > 24 * 60) return 0;
    return (endMins - startMins) / 60;
  }, [frStartTime, frEndTime, frInferredSlot]);

  const frSlotWindowError = useMemo(() => {
    if (!frStartTime || !frEndTime) return null;
    if (frInferredSlot === 'morning') {
      if (frEndTime > '17:00') return 'Morning session must conclude by 5:00 PM';
      if (frEndTime <= frStartTime) return 'End time must be after start time';
      return null;
    }
    if (frEndTime === '00:00') return null;
    if (frEndTime < frStartTime) return 'End time must be after start time (or 12:00 AM for midnight)';
    return null;
  }, [frStartTime, frEndTime, frInferredSlot]);

  const frPriceBreakdown = useMemo(() => {
    if (frDurationHours <= 0) return null;
    const isMorning = frInferredSlot === 'morning';
    const baseHours = 3;
    const baseCost = isMorning ? FR_MORNING_BASE_PRICE : FR_NIGHT_BASE_PRICE;
    const succeedingRate = isMorning ? FR_MORNING_SUCCEEDING : FR_NIGHT_SUCCEEDING;
    const extraHours = Math.max(0, frDurationHours - baseHours);
    const extraCost = extraHours * succeedingRate;
    const venueTotal = baseCost + extraCost;

    let soundCost = frSelectedAddons.includes('addon-sound') ? FR_SOUND_PRICE : 0;
    let pickleballCost = frSelectedAddons.includes('addon-pickleball') ? FR_PICKLEBALL_HOURLY * frDurationHours : 0;
    let addonTotal = soundCost + pickleballCost;

    return {
      baseHours,
      baseCost,
      extraHours,
      extraCost,
      venueTotal,
      addonTotal,
      grandTotal: venueTotal + addonTotal,
    };
  }, [frInferredSlot, frDurationHours, frSelectedAddons]);

  const frDpInfo = useMemo(
    () => calculateRequiredDownpayment(frPriceBreakdown?.grandTotal || 0, 'event', downpaymentPolicy),
    [frPriceBreakdown?.grandTotal, downpaymentPolicy],
  );
  const effectiveFrPayOption: 'downpayment' | 'full' = frDpInfo.allowed ? frPaymentOption : 'full';
  const frDueNow = frPriceBreakdown
    ? (effectiveFrPayOption === 'downpayment' ? frDpInfo.amount : frPriceBreakdown.grandTotal)
    : 0;
  const frBalanceOnArrival = frPriceBreakdown ? Math.max(0, frPriceBreakdown.grandTotal - frDueNow) : 0;

  const openFunctionRoomModal = (start?: string, end?: string) => {
    if (start) setFrStartTime(start);
    if (end) setFrEndTime(end);
    setFrStatus('idle');
    setCreatedFrBooking(null);
    setShowFunctionRoomBooking(true);
  };

  const openRoomModal = () => {
    setRoomStatus('idle');
    setCreatedRoomBooking(null);
    setShowRoomBooking(true);
  };

  const handleFunctionRoomBook = async () => {
    if (!user) { login(); return; }
    if (!frPriceBreakdown || frDurationHours <= 0) return;
    if (frSlotWindowError) { toast.error(frSlotWindowError); return; }
    setFrStatus('loading');

    const startDateTime = new Date(`${frDate}T${frStartTime}:00`);
    const endDateTime = new Date(`${frDate}T${frEndTime}:00`);
    if (endDateTime <= startDateTime) endDateTime.setDate(endDateTime.getDate() + 1);

    try {
      const addons: any[] = [];
      if (frSelectedAddons.includes('addon-sound')) {
        addons.push({ id: 'addon-sound', name: 'Sound System', price: FR_SOUND_PRICE });
      }
      if (frSelectedAddons.includes('addon-pickleball')) {
        addons.push({ id: 'addon-pickleball', name: 'Pickleball Court Access', price: FR_PICKLEBALL_HOURLY * frDurationHours });
      }

      const ref = await addDoc(collection(db, 'bookings'), {
        touristUid: user.uid,
        touristName: user.displayName || 'Anonymous',
        touristEmail: user.email || '',
        contactNumber: frContactNumber || '',
        serviceName: 'Dininggasan Function Room',
        serviceType: 'stay',
        businessId: DININGGASAN_BUSINESS_ID,
        bookingCategory: 'event',
        eventVenueId: 'function-room',
        roomNumber: 'Function Room',
        date: `${frDate} (${frStartTime} - ${frEndTime})`,
        adults: frExpectedPax,
        eventType: frEventType,
        expectedPax: frExpectedPax,
        eventStartTimestamp: Timestamp.fromDate(startDateTime),
        eventEndTimestamp: Timestamp.fromDate(endDateTime),
        timeSlot: frInferredSlot,
        durationHours: frDurationHours,
        baseAmount: frPriceBreakdown.venueTotal,
        addons,
        amount: frPriceBreakdown.grandTotal,
        totalPrice: frPriceBreakdown.grandTotal,
        amountPaid: 0,
        remainingBalance: frPriceBreakdown.grandTotal,
        paymentOption: effectiveFrPayOption,
        expectedDownpayment: effectiveFrPayOption === 'downpayment' ? frDpInfo.amount : frPriceBreakdown.grandTotal,
        specialRequests: frSpecialRequests,
        status: 'pending',
        paymentStatus: 'UNPAID',
        createdAt: serverTimestamp(),
      });

      setCreatedFrBooking({
        id: ref.id,
        amount: frPriceBreakdown.grandTotal,
        amountDueNow: frDueNow,
        paymentOption: effectiveFrPayOption,
        paymentLabel: effectiveFrPayOption === 'downpayment' ? frDpInfo.label : 'Full Payment',
      });
      setFrStatus('success');
      toast.success('Function room reservation created! Upload your receipt to confirm.');
    } catch (error) {
      setFrStatus('idle');
      handleFirestoreError(error, OperationType.CREATE, 'bookings');
    }
  };

  return (
    <div>
      <section id="home" className="relative min-h-screen flex items-center justify-center overflow-hidden">
        <AnimatePresence initial={false}>
          {index > 0 && (
          <motion.div
            key={index}
            initial={{ clipPath: 'inset(0 100% 0 0)' }}
            animate={{ clipPath: 'inset(0 0 0 0)' }}
            exit={{ clipPath: 'inset(0 0 0 100%)' }}
            transition={{ duration: 1.2, ease: [0.76, 0, 0.24, 1] }}
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${bgImages[index - 1]})` }}
          />
          )}
        </AnimatePresence>
        <video
          ref={videoRef}
          src="/dininggasanlogo.mp4"
          autoPlay
          muted
          playsInline
          preload="metadata"
          onEnded={() => setIndex(1)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${index > 0 ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        />
        <div className="absolute inset-0 bg-black/60" />
        <div className="relative z-10 text-center px-6">
          <motion.span initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
            className="inline-block text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em] mb-8">
            Catarman, Camiguin
          </motion.span>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="text-center font-delmon text-5xl sm:text-7xl md:text-8xl lg:text-9xl font-light text-white tracking-[-0.03em] mb-4 sm:mb-6 leading-[0.9] uppercase">
            Dininggasan
            <span className="block font-sans text-lg sm:text-xl md:text-2xl lg:text-3xl font-light tracking-[0.05em] mt-2">Riverside Inn</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
            className="text-base sm:text-lg md:text-xl text-white/70 font-normal leading-relaxed mb-8 sm:mb-12 max-w-xl mx-auto">
            Comfortable rooms, scenic riverside function room, and pickleball — your Camiguin experience starts here.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-[540px] mx-auto w-full px-2">
            <button
              onClick={openRoomModal}
              className="group w-full px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#8b7355] to-[#a58b66] hover:from-[#7d664a] hover:to-[#967d59] border border-[#b89f7a]/40 text-white shadow-xl shadow-black/30 hover:shadow-[#8b7355]/40 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <UilBedDouble size="19" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">Book a Room</span>
                  <span className="block text-[11px] text-white/80 font-medium mt-0.5 truncate">
                    From ₱{roomPrice.toLocaleString()} / night
                  </span>
                </span>
              </span>
              <UilArrowRight size="16" className="shrink-0 text-white/80 group-hover:translate-x-1 transition-transform" />
            </button>

            <button
              onClick={() => openFunctionRoomModal()}
              className="group w-full px-5 py-3.5 rounded-2xl bg-white/12 hover:bg-white backdrop-blur-md border border-white/35 hover:border-white text-white hover:text-[#1d1d1f] shadow-xl shadow-black/30 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-white/15 group-hover:bg-[#8b7355]/15 group-hover:text-[#8b7355] flex items-center justify-center shrink-0 transition-colors">
                  <UilBuilding size="19" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">Reserve Venue</span>
                  <span className="block text-[11px] text-white/75 group-hover:text-[#6e6e73] font-medium mt-0.5 truncate transition-colors">
                    Function Room · From ₱2,000
                  </span>
                </span>
              </span>
              <UilArrowRight size="16" className="shrink-0 opacity-80 group-hover:translate-x-1 transition-transform" />
            </button>
          </motion.div>
        </div>
      </section>

      {latestBroadcast && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex items-start gap-3">
          <UilExclamationCircle size="18" className="text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="text-[10px] font-bold text-amber-700 uppercase tracking-widest">Island Alert</span>
            <p className="text-sm text-amber-900 font-medium">{latestBroadcast.message}</p>
          </div>
          <button onClick={() => setLatestBroadcast(null)} className="text-amber-500 hover:text-amber-700 text-xs font-bold">Dismiss</button>
        </div>
      )}

      <section id="about" className="max-w-5xl mx-auto px-6 py-32">
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="text-center mb-24">
          <span className="text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em]">About</span>
          <h2 className="text-4xl md:text-5xl font-light text-[#1d1d1f] tracking-[-0.02em] mt-3 mb-5">
            Welcome to Dininggasan
          </h2>
          <p className="text-[#6e6e73] text-lg leading-relaxed max-w-2xl mx-auto">
            Situated in the heart of Catarman, Camiguin, Dininggasan offers comfortable accommodations,
            a versatile function room for events, and a pickleball court for some friendly fun.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { title: 'Rooms', badge: `₱${roomPrice.toLocaleString()}/night`, description: `${DININGGASAN_ROOM_COUNT} rooms · up to ${MAX_ADULTS} guests. Perfect for families, groups, and travelers.`, action: 'Book a Room', onClick: openRoomModal, primary: false },
            { title: 'Function Room', badge: 'From ₱2,000 / 3 hrs', description: 'Morning session until 5:00 PM (+₱200/hr) or night until 12:00 AM (₱3,000, +₱300/hr). Tables & chairs included.', action: 'Reserve Function Room', onClick: () => openFunctionRoomModal(), primary: true },
            { title: 'Pickleball Court', badge: 'Free for guests', description: 'Enjoy a game on our pickleball court. ₱150/hr for non-guests, free for registered in-house guests.', action: 'View Rates & Hours', onClick: () => setShowPickleballModal(true), primary: false },
          ].map((item, i) => (
            <motion.div key={item.title} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }} transition={{ delay: i * 0.08 }}
              className="relative bg-white rounded-2xl border border-[#e8e8ed] p-8 hover:shadow-lg hover:shadow-black/[0.04] hover:border-[#8b7355]/40 transition-all group flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-xl font-semibold text-[#1d1d1f] tracking-[-0.01em]">{item.title}</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#f5f5f7] text-[#8b7355] shrink-0">
                    {item.badge}
                  </span>
                </div>
                <p className="text-[#6e6e73] text-sm leading-relaxed mb-8">{item.description}</p>
              </div>
              <button onClick={item.onClick}
                className={`w-full py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                  item.primary
                    ? 'bg-[#8b7355] hover:bg-[#725e45] text-white shadow-sm'
                    : 'bg-[#f5f5f7] hover:bg-[#1d1d1f] text-[#1d1d1f] hover:text-white'
                }`}>
                <span>{item.action}</span>
                <UilArrowRight size="14" />
              </button>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Function Room Feature Section */}
      <section id="function-room" className="bg-[#fafafa] py-32">
        <div className="max-w-5xl mx-auto px-6">
          <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="text-center mb-16">
            <span className="text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em]">Events & Meetings</span>
            <h2 className="text-4xl md:text-5xl font-light text-[#1d1d1f] tracking-[-0.02em] mt-3">
              Dininggasan Function Room
            </h2>
            <p className="text-[#6e6e73] text-base max-w-xl mx-auto mt-3">
              An air-conditioned, versatile venue for seminars, workshops, reunions, and celebrations for up to 80 guests. Tables and chairs are included.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            {/* Morning Session Card */}
            <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
              className="bg-white rounded-2xl border border-[#e8e8ed] p-8 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700 mb-5">
                  <UilSun size="24" />
                </div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xl font-bold text-[#1d1d1f]">Morning Session</h3>
                  <span className="text-xl font-bold text-[#8b7355]">₱2,000</span>
                </div>
                <p className="text-xs text-[#8b7355] font-semibold mb-4">First 3 hours · Concludes by 5:00 PM</p>
                <p className="text-sm text-[#6e6e73] leading-relaxed mb-6">
                  Ideal for morning seminars, workshops, business meetings, or family daytime gatherings.
                </p>
                <div className="space-y-2 text-xs text-[#6e6e73] border-t border-[#e8e8ed] pt-4 mb-6">
                  <p>• Extra hours: <span className="font-bold text-[#1d1d1f]">₱200 / hour</span></p>
                  <p>• Tables and chairs included</p>
                  <p>• Air-conditioned & catering ready</p>
                </div>
              </div>
              <button
                onClick={() => openFunctionRoomModal('09:00', '12:00')}
                className="w-full py-3.5 bg-[#1d1d1f] hover:bg-[#2d2d2f] text-white rounded-xl text-xs font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <span>Reserve Morning Session</span>
                <UilArrowRight size="14" />
              </button>
            </motion.div>

            {/* Night Session Card */}
            <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}
              className="bg-white rounded-2xl border border-[#e8e8ed] p-8 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-700 mb-5">
                  <UilMoon size="24" />
                </div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xl font-bold text-[#1d1d1f]">Night Session</h3>
                  <span className="text-xl font-bold text-[#8b7355]">₱3,000</span>
                </div>
                <p className="text-xs text-[#8b7355] font-semibold mb-4">First 3 hours · Concludes by 12:00 AM</p>
                <p className="text-sm text-[#6e6e73] leading-relaxed mb-6">
                  Great for birthday parties, dinner celebrations, reunions, and festive evening events.
                </p>
                <div className="space-y-2 text-xs text-[#6e6e73] border-t border-[#e8e8ed] pt-4 mb-6">
                  <p>• Extra hours: <span className="font-bold text-[#1d1d1f]">₱300 / hour</span></p>
                  <p>• Tables and chairs included</p>
                  <p>• Sound system & court add-ons available</p>
                </div>
              </div>
              <button
                onClick={() => openFunctionRoomModal('18:00', '21:00')}
                className="w-full py-3.5 bg-[#8b7355] hover:bg-[#725e45] text-white rounded-xl text-xs font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <span>Reserve Night Session</span>
                <UilArrowRight size="14" />
              </button>
            </motion.div>
          </div>

          {/* Add-ons & Inclusions Banner */}
          <div className="bg-white rounded-2xl border border-[#e8e8ed] p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-1.5 text-center md:text-left">
              <span className="text-[10px] font-bold text-[#8b7355] uppercase tracking-widest">Available Add-ons</span>
              <h4 className="text-lg font-bold text-[#1d1d1f]">Sound System & Pickleball Court Access</h4>
              <p className="text-xs text-[#6e6e73] max-w-xl">
                Add a full sound system (₱1,800 flat for entire duration) or pickleball court access (₱150/hr) right inside your reservation.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
              <button
                onClick={() => openFunctionRoomModal()}
                className="px-6 py-3.5 bg-[#8b7355] hover:bg-[#725e45] text-white text-xs font-bold rounded-xl shadow-md shadow-[#8b7355]/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2 shrink-0"
              >
                <span>Reserve Function Room</span>
                <UilArrowRight size="14" />
              </button>
              <button
                onClick={() => navigate('/function-room')}
                className="px-5 py-3.5 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-1.5 shrink-0"
              >
                <UilCalendarAlt size="14" className="text-[#8b7355]" />
                <span>Check Calendar</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section id="rooms" className="max-w-5xl mx-auto px-6 py-32">
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="text-center mb-16">
          <span className="text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em]">Rooms</span>
          <h2 className="text-4xl md:text-5xl font-light text-[#1d1d1f] tracking-[-0.02em] mt-3">
            Comfortable Stay in Catarman
          </h2>
          <p className="text-[#6e6e73] text-lg max-w-xl mx-auto mt-4">
            {DININGGASAN_ROOM_COUNT} rooms, each good for up to {MAX_ADULTS} guests at ₱{roomPrice.toLocaleString()}/night. Ideal for families, groups, and travelers.
          </p>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="max-w-md mx-auto">
          <div className="bg-white rounded-2xl border border-[#e8e8ed] overflow-hidden text-center">
            <img src={DININGGASAN_IMAGES.roomInterior} alt="Dininggasan Room"
              onClick={() => setActiveLightboxImage(DININGGASAN_IMAGES.roomInterior)}
              className="w-full h-48 object-cover cursor-pointer hover:opacity-95 transition-opacity" 
              title="Click to view full photo"
            />
            <div className="p-8">
              <h3 className="text-2xl font-semibold text-[#1d1d1f] mb-2">Dininggasan Room</h3>
              <p className="text-[#6e6e73] text-sm mb-1">Up to {MAX_ADULTS} guests · Free Wi-Fi · Air Conditioning</p>
              <p className="text-3xl font-semibold text-[#1d1d1f] mb-6">₱{roomPrice.toLocaleString()}<span className="text-base font-normal text-[#6e6e73]">/night</span></p>
              <button onClick={() => setShowRoomBooking(true)}
                className="w-full px-7 py-3.5 rounded-xl bg-[#1d1d1f] text-white text-sm font-semibold hover:bg-[#2d2d2f] transition-all active:scale-[0.98]">
                Book This Room
              </button>
            </div>
          </div>
        </motion.div>

        {/* Tourist room availability strip */}
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="mt-10 max-w-lg mx-auto bg-white border border-[#e8e8ed] rounded-2xl p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#e8e8ed]">
            <div>
              <p className="text-xs font-bold text-[#1d1d1f] uppercase tracking-wider flex items-center gap-1.5">
                <UilCalendarAlt size="14" className="text-[#8b7355]" />
                Check Room Availability
              </p>
              <p className="text-[11px] text-[#6e6e73]">
                {checkIn.toLocaleDateString()} – {checkOut.toLocaleDateString()} ({nights} night{nights > 1 ? 's' : ''})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input 
                type="date" 
                value={checkIn.toISOString().split('T')[0]}
                onChange={e => {
                  const d = new Date(e.target.value + 'T14:00:00');
                  setCheckIn(d);
                  if (checkOut.getTime() <= d.getTime()) {
                    setCheckOut(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12));
                  }
                }}
                className="px-2.5 py-1.5 bg-[#f5f5f7] border border-[#e8e8ed] rounded-lg text-xs font-semibold text-[#1d1d1f] focus:border-[#8b7355] outline-none"
              />
              <span className="text-xs text-[#86868b] font-medium">to</span>
              <input 
                type="date" 
                value={checkOut.toISOString().split('T')[0]}
                onChange={e => {
                  const d = new Date(e.target.value + 'T12:00:00');
                  setCheckOut(d.getTime() > checkIn.getTime() ? d : new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate() + 1, 12));
                }}
                className="px-2.5 py-1.5 bg-[#f5f5f7] border border-[#e8e8ed] rounded-lg text-xs font-semibold text-[#1d1d1f] focus:border-[#8b7355] outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {Array.from({ length: DININGGASAN_ROOM_COUNT }, (_, i) => {
              const num = String(i + 1).padStart(2, '0');
              const s = getRoomTile(num, checkIn, checkOut);
              return (
                <div key={num} className={`border rounded-lg py-2 text-center text-xs font-bold transition-all ${s.color}`}>
                  <div>{num}</div>
                  <div className="text-[9px] font-semibold">{s.label}</div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#e8e8ed] text-[10px] text-[#6e6e73] font-medium">
            <div className="flex gap-3">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-gray-100 border border-gray-200 inline-block" /> Free</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-yellow-100 border border-yellow-200 inline-block" /> Pending</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-red-100 border border-red-200 inline-block" /> Booked</span>
            </div>
            <button
              onClick={() => setShowRoomBooking(true)}
              className="text-xs font-bold text-[#8b7355] hover:underline"
            >
              Book Selected Dates →
            </button>
          </div>
        </motion.div>
      </section>

      <section id="facilities" className="bg-[#fafafa] py-32">
        <div className="max-w-5xl mx-auto px-6">
          <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="text-center mb-16">
            <span className="text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em]">Amenities</span>
            <h2 className="text-4xl md:text-5xl font-light text-[#1d1d1f] tracking-[-0.02em] mt-3">
              Everything You Need
            </h2>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-2xl mx-auto">
            {amenities.map((amenity, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3.5 rounded-xl bg-white border border-[#e8e8ed]">
                <UilCheckCircle size="16" className="text-emerald-500 shrink-0" />
                <span className="text-sm font-medium text-[#1d1d1f]">{amenity}</span>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      <section id="gallery" className="max-w-5xl mx-auto px-6 py-32">
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="text-center mb-16">
          <span className="text-[11px] font-semibold text-[#8b7355] uppercase tracking-[0.15em]">Gallery</span>
          <h2 className="text-4xl md:text-5xl font-light text-[#1d1d1f] tracking-[-0.02em] mt-3">Our Place</h2>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="overflow-hidden">
          <div className="flex gap-3 gallery-marquee">
            {[...bgImages, ...bgImages].map((img, i) => (
              <div key={i} 
                onClick={() => setActiveLightboxImage(img)}
                className="w-72 aspect-[4/3] shrink-0 rounded-2xl bg-cover bg-center overflow-hidden cursor-pointer hover:scale-[1.02] transition-transform"
                title="Click to view full photo"
                style={{ backgroundImage: `url(${img})` }} />
            ))}
          </div>
        </motion.div>
      </section>

      <section id="contact" className="max-w-5xl mx-auto px-6 py-32">
        <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          className="max-w-xl mx-auto text-center">
          <div className="w-12 h-12 rounded-xl bg-[#f5f5f7] flex items-center justify-center mx-auto mb-5">
            <UilMapMarker className="text-[#8b7355]" size="22" />
          </div>
          <h2 className="text-3xl font-semibold text-[#1d1d1f] tracking-[-0.01em] mb-2">Visit Us & Payment Details</h2>
          <p className="text-[#6e6e73] mb-1">Dininggasan Tourism Complex, Catarman, Philippines, 9104</p>
          <div className="flex flex-col items-center gap-2 mb-8">
            <div className="flex items-center gap-1.5 text-sm font-medium text-[#8b7355]">
              <UilPhone size="14" />
              <span>{LANDBANK_DETAILS.phone}</span>
            </div>
            <div className="flex items-center gap-1.5 text-sm font-medium text-[#8b7355]">
              <UilEnvelopeAlt size="14" />
              <a href={`mailto:${LANDBANK_DETAILS.email}`} className="hover:underline">{LANDBANK_DETAILS.email}</a>
            </div>
            <a href="https://www.facebook.com/profile.php?id=61591491051099" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm font-medium text-[#8b7355] hover:underline">
              <UilFacebook size="14" />
              <span>LGU Catarman on Facebook</span>
            </a>
          </div>

          {/* Bank Transfer Details */}
          <div className="bg-[#fafafa] rounded-2xl p-6 border-2 border-[#8b7355]/20 mb-8">
            <h3 className="text-sm font-semibold text-[#1d1d1f] mb-4">Bank Transfer Payment Details</h3>
            <div className="space-y-3 text-left">
              <div>
                <p className="text-[10px] font-semibold text-[#6e6e73] uppercase tracking-wider mb-1">Account Name</p>
                <p className="text-sm font-bold text-[#1d1d1f]">{LANDBANK_DETAILS.accountName}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-[#6e6e73] uppercase tracking-wider mb-1">Account Number</p>
                <p className="text-sm font-bold text-[#1d1d1f] font-mono">{LANDBANK_DETAILS.accountNumber}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-[#6e6e73] uppercase tracking-wider mb-1">Bank</p>
                <p className="text-sm font-bold text-[#1d1d1f]">{LANDBANK_DETAILS.bankName}</p>
              </div>
            </div>
          </div>

          <div className="w-full h-64 rounded-2xl bg-[#f5f5f7] overflow-hidden border border-[#e8e8ed]">
            <iframe
              src="https://www.openstreetmap.org/export/embed.html?bbox=124.7,9.12,124.73,9.15&layer=mapnik&marker=9.1333,124.7167"
              width="100%" height="100%" style={{ border: 0 }}
              title="Dininggasan Location"
            />
          </div>
        </motion.div>
      </section>

      <section className="relative bg-[#1d1d1f] py-28">
        <div className="absolute inset-x-0 -top-16 md:-top-24 h-16 md:h-24 overflow-hidden" aria-hidden>
          <svg className="wave-slide block w-[200%] h-full fill-[#1d1d1f]" preserveAspectRatio="none" viewBox="0 0 1200 120">
            <path d="M0 60 C100 0 200 0 300 60 C400 120 500 120 600 60 C700 0 800 0 900 60 C1000 120 1100 120 1200 60 L1200 120 L0 120 Z" />
          </svg>
        </div>
        <div className="max-w-5xl mx-auto px-6 text-center">
          <motion.h2 initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
            className="text-4xl md:text-5xl font-light text-white tracking-[-0.02em] mb-4">
            Ready to Explore?
          </motion.h2>
          <motion.p initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.05 }}
            className="text-[#86868b] mb-10 max-w-md mx-auto">
            Reserve a room, host your event, or just drop by.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-[540px] mx-auto w-full px-2">
            <button
              onClick={openRoomModal}
              className="group w-full px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#8b7355] to-[#a58b66] hover:from-[#7d664a] hover:to-[#967d59] border border-[#b89f7a]/40 text-white shadow-xl shadow-black/30 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <UilBedDouble size="19" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">Book a Room</span>
                  <span className="block text-[11px] text-white/80 font-medium mt-0.5 truncate">
                    From ₱{roomPrice.toLocaleString()} / night
                  </span>
                </span>
              </span>
              <UilArrowRight size="16" className="shrink-0 text-white/80 group-hover:translate-x-1 transition-transform" />
            </button>

            <button
              onClick={() => openFunctionRoomModal()}
              className="group w-full px-5 py-3.5 rounded-2xl bg-white hover:bg-[#f5f5f7] border border-white text-[#1d1d1f] shadow-xl shadow-black/30 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#8b7355]/12 text-[#8b7355] flex items-center justify-center shrink-0">
                  <UilBuilding size="19" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">Reserve Venue</span>
                  <span className="block text-[11px] text-[#6e6e73] font-medium mt-0.5 truncate">
                    Function Room · From ₱2,000
                  </span>
                </span>
              </span>
              <UilArrowRight size="16" className="shrink-0 text-[#8b7355] group-hover:translate-x-1 transition-transform" />
            </button>
          </motion.div>
        </div>
        <div className="max-w-5xl mx-auto px-6 mt-24 pt-8 border-t border-white/10 flex flex-col md:flex-row justify-between items-center gap-3">
          <p className="text-[#a1a1a6] text-sm font-medium">Dininggasan · Catarman, Camiguin</p>
          <p className="text-[#86868b] text-xs">Powered by Dininggasan</p>
        </div>
      </section>

      {/* Room Booking Modal */}
      <AnimatePresence>
        {showRoomBooking && (
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed inset-0 bg-white z-[60] flex flex-col overflow-y-auto no-scrollbar">
            <div className="sticky top-0 bg-white/95 backdrop-blur-3xl z-10 px-5 md:px-6 pt-5 md:pt-6 pb-4 border-b border-[#e8e8ed]">
              <div className="flex items-center gap-4">
                <motion.button whileTap={{ scale: 0.9 }} onClick={() => { setShowRoomBooking(false); setRoomStatus('idle'); }}
                  className="w-10 h-10 md:w-11 md:h-11 bg-[#f5f5f7] rounded-full flex items-center justify-center text-[#6e6e73] hover:bg-[#e8e8ed] transition-colors shrink-0">
                  <UilArrowLeft size="20" />
                </motion.button>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-[#1d1d1f] tracking-tight">Book a Room</h3>
                  <p className="text-[11px] text-[#6e6e73]">Dininggasan · Catarman, Camiguin</p>
                </div>
              </div>
            </div>
            <div className="px-5 md:px-6 pt-5 md:pt-6 space-y-5 md:space-y-6 pb-8 max-w-lg mx-auto w-full">
              <div className="bg-[#fafafa] rounded-2xl p-5 border border-[#e8e8ed]">
                <div className="flex items-center gap-4">
                  <img src={DININGGASAN_IMAGES.roomInterior} alt="Dininggasan Room"
                    className="w-16 h-16 rounded-xl object-cover shrink-0" />
                  <div>
                    <p className="text-base font-semibold text-[#1d1d1f]">Dininggasan Room</p>
                    <p className="text-sm text-[#6e6e73]">₱{roomPrice.toLocaleString()}/night · Up to {MAX_ADULTS} guests</p>
                  </div>
                </div>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-[#1d1d1f] mb-3 flex items-center gap-2"><UilCalendarAlt size="16" className="text-[#8b7355]" /> Check-in / Check-out</h4>
                <div className="flex gap-3">
                  <div className="flex-1">
                    <label className="text-[9px] font-semibold text-[#6e6e73] mb-1 block uppercase tracking-wider">Check-in</label>
                    <input type="date" value={checkIn.toISOString().split('T')[0]}
                      onChange={e => { const d = new Date(e.target.value + 'T14:00:00'); setCheckIn(d); if (checkOut.getTime() <= d.getTime()) setCheckOut(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12)); }}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors" />
                  </div>
                  <div className="flex-1">
                    <label className="text-[9px] font-semibold text-[#6e6e73] mb-1 block uppercase tracking-wider">Check-out</label>
                    <input type="date" value={checkOut.toISOString().split('T')[0]}
                      onChange={e => { const d = new Date(e.target.value + 'T12:00:00'); setCheckOut(d.getTime() > checkIn.getTime() ? d : new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate() + 1, 12)); }}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors" />
                  </div>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-2">
                    <UilBedDouble size="16" className="text-[#8b7355]" /> Number of Rooms
                  </h4>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    availableRoomNumbers.length > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                  }`}>
                    {availableRoomNumbers.length > 0 ? `${availableRoomNumbers.length} available` : 'Sold out'}
                  </span>
                </div>
                <div className="bg-[#fafafa] rounded-2xl p-4 border border-[#e8e8ed]">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-medium text-[#1d1d1f]">Rooms</span>
                      <span className="text-[9px] text-[#6e6e73] block font-medium">Bulk booking in 1 transaction</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <button
                        onClick={() => setRoomCount(Math.max(1, roomCount - 1))}
                        disabled={roomCount <= 1}
                        className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#6e6e73] border border-[#d2d2d7] hover:bg-[#1d1d1f] hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed">
                        <UilMinus size="12" />
                      </button>
                      <span className="w-6 text-center text-base font-semibold text-[#1d1d1f]">{roomCount}</span>
                      <button
                        onClick={() => setRoomCount(Math.min(Math.max(1, availableRoomNumbers.length), roomCount + 1))}
                        disabled={roomCount >= availableRoomNumbers.length}
                        className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#6e6e73] border border-[#d2d2d7] hover:bg-[#1d1d1f] hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed">
                        <UilPlus size="12" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-[#1d1d1f] mb-3 flex items-center gap-2"><UilUsersAlt size="16" className="text-[#8b7355]" /> Guests</h4>
                <div className="bg-[#fafafa] rounded-2xl p-4 border border-[#e8e8ed]">
                  <div className="flex items-center justify-between">
                    <div><span className="text-sm font-medium text-[#1d1d1f]">Adults</span><span className="text-[9px] text-[#6e6e73] block font-medium">Max {maxAdultsForRooms} ({roomCount} room{roomCount > 1 ? 's' : ''})</span></div>
                    <div className="flex items-center gap-4">
                      <button onClick={() => setAdults(Math.max(1, adults - 1))} className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#6e6e73] border border-[#d2d2d7] hover:bg-[#1d1d1f] hover:text-white transition-all"><UilMinus size="12" /></button>
                      <span className="w-6 text-center text-base font-semibold text-[#1d1d1f]">{adults}</span>
                      <button onClick={() => setAdults(Math.min(maxAdultsForRooms, adults + 1))} className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[#6e6e73] border border-[#d2d2d7] hover:bg-[#1d1d1f] hover:text-white transition-all"><UilPlus size="12" /></button>
                    </div>
                  </div>
                </div>
              </div>
               <div>
                 <h4 className="text-sm font-semibold text-[#1d1d1f] mb-2 flex items-center gap-2">
                   <UilPhone size="15" className="text-[#8b7355]" /> Contact Number <span className="text-xs font-normal text-[#86868b]">(for confirmation)</span>
                 </h4>
                 <input
                   type="tel"
                   value={roomContactNumber}
                   onChange={e => setRoomContactNumber(e.target.value)}
                   placeholder="e.g. 0917 123 4567"
                   className="w-full px-4 py-3 bg-[#f5f5f7] border border-[#e8e8ed] rounded-xl text-sm font-medium text-[#1d1d1f] outline-none focus:border-[#8b7355] transition-colors"
                 />
               </div>

               <div className="bg-[#fafafa] rounded-2xl p-4 border border-[#e8e8ed] space-y-3">
                 <div className="flex justify-between text-sm text-[#6e6e73]">
                   <span>₱{roomPrice.toLocaleString()} × {nights} night{nights > 1 ? 's' : ''} × {roomCount} room{roomCount > 1 ? 's' : ''}</span>
                   <span className="font-semibold">₱{roomTotal.toLocaleString()}</span>
                 </div>
                 <div className="border-t border-[#e8e8ed] pt-3 flex justify-between items-center">
                   <span className="text-base font-semibold text-[#1d1d1f]">Total</span>
                   <span className="text-xl font-semibold text-[#1d1d1f]">₱{roomTotal.toLocaleString()}</span>
                 </div>

                 {roomDpInfo.allowed && roomStatus !== 'success' && (
                   <div className="pt-3 border-t border-[#e8e8ed] space-y-2.5">
                     <p className="text-xs font-semibold text-[#1d1d1f]">Choose Payment Option</p>
                     <div className="grid grid-cols-2 gap-2">
                       <button
                         type="button"
                         onClick={() => setRoomPaymentOption('downpayment')}
                         className={`p-3 rounded-xl border text-left transition-all ${
                           effectiveRoomPayOption === 'downpayment'
                             ? 'border-[#8b7355] bg-[#8b7355]/10 ring-1 ring-[#8b7355]'
                             : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                         }`}
                       >
                         <p className="text-xs font-bold text-[#1d1d1f]">{roomDpInfo.label}</p>
                         <p className="text-sm font-extrabold text-[#8b7355] mt-0.5">₱{roomDpInfo.amount.toLocaleString()} now</p>
                         <p className="text-[10px] text-[#6e6e73] mt-0.5">₱{Math.max(0, roomTotal - roomDpInfo.amount).toLocaleString()} on arrival</p>
                       </button>
                       <button
                         type="button"
                         onClick={() => setRoomPaymentOption('full')}
                         className={`p-3 rounded-xl border text-left transition-all ${
                           effectiveRoomPayOption === 'full'
                             ? 'border-[#1d1d1f] bg-[#1d1d1f]/5 ring-1 ring-[#1d1d1f]'
                             : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                         }`}
                       >
                         <p className="text-xs font-bold text-[#1d1d1f]">Pay in Full</p>
                         <p className="text-sm font-extrabold text-[#1d1d1f] mt-0.5">₱{roomTotal.toLocaleString()} now</p>
                         <p className="text-[10px] text-[#6e6e73] mt-0.5">₱0 balance on arrival</p>
                       </button>
                     </div>
                   </div>
                 )}
               </div>

              {roomStatus === 'success' && createdRoomBooking ? (
                <div className="space-y-4 pt-2">
                  <div className="text-center">
                    <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-2.5">
                      <UilCheckCircle size="26" className="text-emerald-600" />
                    </div>
                    <p className="text-lg font-bold text-[#1d1d1f] tracking-tight">
                      Room {createdRoomBooking.roomNumber} Reserved!
                    </p>
                    <p className="text-xs text-[#6e6e73] mt-1">
                      {createdRoomBooking.paymentOption === 'downpayment'
                        ? `Transfer ₱${createdRoomBooking.amountDueNow.toLocaleString()} (${createdRoomBooking.paymentLabel}) via Landbank and upload your receipt below. Remaining ₱${Math.max(0, createdRoomBooking.amount - createdRoomBooking.amountDueNow).toLocaleString()} is due on arrival.`
                        : 'Transfer via Landbank and upload your receipt below for faster confirmation.'}
                    </p>
                  </div>

                  <ReceiptUploadPanel
                    bookingId={createdRoomBooking.id}
                    amount={createdRoomBooking.amountDueNow}
                    paymentLabel={createdRoomBooking.paymentLabel}
                    receiptType={createdRoomBooking.paymentOption}
                    serviceName={`Room ${createdRoomBooking.roomNumber}`}
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      onClick={() => { setShowRoomBooking(false); setRoomCount(1); navigate('/my-bookings'); }}
                      className="flex-1 py-2.5 px-4 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] rounded-xl text-xs font-bold transition-colors"
                    >
                      View in My Bookings
                    </button>
                    <button
                      onClick={() => { setShowRoomBooking(false); setRoomCount(1); }}
                      className="py-2.5 px-4 text-xs text-[#6e6e73] hover:text-[#1d1d1f] font-semibold"
                    >
                      Pay Later
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-bold text-slate-800">{LANDBANK_DETAILS.bankName} · {LANDBANK_DETAILS.accountName}</p>
                      <p className="font-mono text-slate-600 mt-0.5">{LANDBANK_DETAILS.accountNumber}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 shrink-0"
                    >
                      Copy #
                    </button>
                  </div>
                  <motion.button whileTap={{ scale: 0.97 }} onClick={handleRoomBook}
                    disabled={roomStatus === 'loading' || availableRoomNumbers.length === 0}
                    className="w-full bg-[#1d1d1f] text-white py-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#2d2d2f]">
                    {roomStatus === 'loading' ? <UilSync size="22" className="animate-spin" /> : (
                      <>
                        <UilBedDouble size="18" />{' '}
                        {user
                          ? (effectiveRoomPayOption === 'downpayment'
                              ? `Reserve with ₱${roomDueNow.toLocaleString()} Downpayment`
                              : (roomCount > 1 ? `Book ${roomCount} Rooms — ₱${roomTotal.toLocaleString()}` : `Reserve Room — ₱${roomTotal.toLocaleString()}`))
                          : `Sign in to Book — ₱${roomDueNow.toLocaleString()}`}
                      </>
                    )}
                  </motion.button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Function Room Reservation Modal */}
      <AnimatePresence>
        {showFunctionRoomBooking && (
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed inset-0 bg-white z-[60] flex flex-col overflow-y-auto no-scrollbar">
            <div className="sticky top-0 bg-white/95 backdrop-blur-3xl z-10 px-5 md:px-6 pt-5 md:pt-6 pb-4 border-b border-[#e8e8ed]">
              <div className="flex items-center gap-4">
                <motion.button whileTap={{ scale: 0.9 }} onClick={() => { setShowFunctionRoomBooking(false); setFrStatus('idle'); }}
                  className="w-10 h-10 md:w-11 md:h-11 bg-[#f5f5f7] rounded-full flex items-center justify-center text-[#6e6e73] hover:bg-[#e8e8ed] transition-colors shrink-0">
                  <UilArrowLeft size="20" />
                </motion.button>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-[#1d1d1f] tracking-tight">Reserve Function Room</h3>
                  <p className="text-[11px] text-[#6e6e73]">Dininggasan Tourism Complex · Catarman, Camiguin</p>
                </div>
              </div>
            </div>

            <div className="px-5 md:px-6 pt-5 md:pt-6 space-y-5 md:space-y-6 pb-8 max-w-lg mx-auto w-full">
              {/* Session Overview Banner */}
              <div className="bg-[#fafafa] rounded-2xl p-5 border border-[#e8e8ed]">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-[#8b7355]/10 flex items-center justify-center text-[#8b7355] shrink-0">
                    <UilBuilding size="24" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-base font-semibold text-[#1d1d1f]">Dininggasan Function Room</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        {frInferredSlot === 'morning' ? 'Morning Session' : 'Night Session'}
                      </span>
                    </div>
                    <p className="text-xs text-[#6e6e73]">
                      {frInferredSlot === 'morning'
                        ? 'Base 3h ₱2,000 (+₱200/extra hr) · Concludes by 5:00 PM'
                        : 'Base 3h ₱3,000 (+₱300/extra hr) · Concludes by 12:00 AM'}
                    </p>
                    <p className="text-[11px] text-[#8b7355] font-semibold mt-1">✓ Tables and chairs included (up to 80 guests)</p>
                  </div>
                </div>
              </div>

              {/* Event Schedule */}
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-2">
                  <UilCalendarAlt size="16" className="text-[#8b7355]" /> Event Date & Time
                </h4>

                {/* Quick Session Presets */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Morning', sub: '9AM – 12PM', start: '09:00', end: '12:00' },
                    { label: 'Afternoon', sub: '1PM – 4PM', start: '13:00', end: '16:00' },
                    { label: 'Night', sub: '6PM – 9PM', start: '18:00', end: '21:00' },
                  ].map(preset => {
                    const active = frStartTime === preset.start && frEndTime === preset.end;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => { setFrStartTime(preset.start); setFrEndTime(preset.end); }}
                        className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-[#8b7355] border-[#8b7355] text-white shadow-xs'
                            : 'bg-[#fafafa] border-[#e8e8ed] text-[#1d1d1f] hover:border-[#8b7355]/50'
                        }`}
                      >
                        <p className="text-xs font-bold leading-tight">{preset.label}</p>
                        <p className={`text-[10px] mt-0.5 ${active ? 'text-white/80' : 'text-[#6e6e73]'}`}>{preset.sub}</p>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Date</label>
                  <input
                    type="date"
                    value={frDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={e => setFrDate(e.target.value)}
                    className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Start Time</label>
                    <input
                      type="time"
                      value={frStartTime}
                      onChange={e => setFrStartTime(e.target.value)}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">End Time</label>
                    <input
                      type="time"
                      value={frEndTime}
                      onChange={e => setFrEndTime(e.target.value)}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-[#6e6e73] bg-[#fafafa] p-3 rounded-xl border border-[#e8e8ed]">
                  <span className="flex items-center gap-1.5">
                    <UilClock size="14" className="text-[#8b7355]" />
                    Session Duration:
                  </span>
                  <span className="font-semibold text-[#1d1d1f]">
                    {frDurationHours > 0 ? `${frDurationHours} hour${frDurationHours !== 1 ? 's' : ''}` : 'Invalid times'}
                  </span>
                </div>

                {frSlotWindowError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium flex items-center gap-2">
                    <UilExclamationCircle size="16" className="shrink-0" />
                    <span>{frSlotWindowError}</span>
                  </div>
                )}
              </div>

              {/* Event Details */}
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-2">
                  <UilUsersAlt size="16" className="text-[#8b7355]" /> Event Details
                </h4>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Event Type</label>
                    <select
                      value={frEventType}
                      onChange={e => setFrEventType(e.target.value)}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                    >
                      <option value="celebration">Celebration / Birthday</option>
                      <option value="wedding">Wedding / Reception</option>
                      <option value="seminar">Seminar / Workshop</option>
                      <option value="meeting">Business Meeting</option>
                      <option value="reunion">Family Reunion</option>
                      <option value="other">Other Event</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Expected Guests (Max {FR_MAX_CAPACITY})</label>
                    <input
                      type="number"
                      min="1"
                      max={FR_MAX_CAPACITY}
                      value={frExpectedPax}
                      onChange={e => setFrExpectedPax(Math.min(FR_MAX_CAPACITY, Math.max(1, parseInt(e.target.value) || 1)))}
                      className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Contact Number</label>
                  <input
                    type="tel"
                    value={frContactNumber}
                    onChange={e => setFrContactNumber(e.target.value)}
                    placeholder="e.g. 0917 123 4567"
                    className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#6e6e73] mb-1.5">Special Setup Requests (Optional)</label>
                  <textarea
                    rows={2}
                    value={frSpecialRequests}
                    onChange={e => setFrSpecialRequests(e.target.value)}
                    placeholder="Seating arrangement, projector request, or catering requirements..."
                    className="w-full px-4 py-3 bg-[#f5f5f7] border-2 border-[#e8e8ed] rounded-xl outline-none text-sm font-medium text-[#1d1d1f] focus:border-[#8b7355] transition-colors resize-none"
                  />
                </div>
              </div>

              {/* Optional Add-ons */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-2">
                  <UilPlus size="16" className="text-[#8b7355]" /> Optional Add-ons
                </h4>
                
                <label className={`flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  frSelectedAddons.includes('addon-sound') ? 'border-[#8b7355] bg-[#8b7355]/5' : 'border-[#e8e8ed] bg-[#fafafa]'
                }`}>
                  <input
                    type="checkbox"
                    checked={frSelectedAddons.includes('addon-sound')}
                    onChange={e => {
                      if (e.target.checked) setFrSelectedAddons([...frSelectedAddons, 'addon-sound']);
                      else setFrSelectedAddons(frSelectedAddons.filter(id => id !== 'addon-sound'));
                    }}
                    className="mt-0.5 accent-[#8b7355] w-4 h-4 rounded"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5">
                        <UilMusic size="15" className="text-[#8b7355]" /> Sound System
                      </span>
                      <span className="text-xs font-bold text-[#8b7355]">+₱1,800</span>
                    </div>
                    <p className="text-[11px] text-[#6e6e73] mt-0.5">Complete audio package for the whole duration</p>
                  </div>
                </label>

                <label className={`flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition-all ${
                  frSelectedAddons.includes('addon-pickleball') ? 'border-[#8b7355] bg-[#8b7355]/5' : 'border-[#e8e8ed] bg-[#fafafa]'
                }`}>
                  <input
                    type="checkbox"
                    checked={frSelectedAddons.includes('addon-pickleball')}
                    onChange={e => {
                      if (e.target.checked) setFrSelectedAddons([...frSelectedAddons, 'addon-pickleball']);
                      else setFrSelectedAddons(frSelectedAddons.filter(id => id !== 'addon-pickleball'));
                    }}
                    className="mt-0.5 accent-[#8b7355] w-4 h-4 rounded"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5">
                        <UilTennisBall size="15" className="text-[#8b7355]" /> Pickleball Court Access
                      </span>
                      <span className="text-xs font-bold text-[#8b7355]">+₱150 / hr</span>
                    </div>
                    <p className="text-[11px] text-[#6e6e73] mt-0.5">
                      Court access for your event guests {frDurationHours > 0 ? `(₱150 × ${frDurationHours}h = ₱${(150 * frDurationHours).toLocaleString()})` : ''}
                    </p>
                  </div>
                </label>
              </div>

              {/* Pricing Breakdown */}
              {frPriceBreakdown && (
                <div className="bg-[#fafafa] rounded-2xl p-4 border border-[#e8e8ed] space-y-2">
                  <div className="flex justify-between text-xs text-[#6e6e73]">
                    <span>Base Venue Rental ({frPriceBreakdown.baseHours} hrs)</span>
                    <span className="font-semibold text-[#1d1d1f]">₱{frPriceBreakdown.baseCost.toLocaleString()}</span>
                  </div>
                  {frPriceBreakdown.extraHours > 0 && (
                    <div className="flex justify-between text-xs text-[#6e6e73]">
                      <span>Extra Hours ({frPriceBreakdown.extraHours} hrs)</span>
                      <span className="font-semibold text-[#1d1d1f]">₱{frPriceBreakdown.extraCost.toLocaleString()}</span>
                    </div>
                  )}
                  {frPriceBreakdown.addonTotal > 0 && (
                    <div className="flex justify-between text-xs text-[#8b7355]">
                      <span>Selected Add-ons</span>
                      <span className="font-semibold">+₱{frPriceBreakdown.addonTotal.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="border-t border-[#e8e8ed] pt-2 flex justify-between items-center">
                    <span className="text-sm font-semibold text-[#1d1d1f]">Total Venue Fee</span>
                    <span className="text-xl font-bold text-[#1d1d1f]">₱{frPriceBreakdown.grandTotal.toLocaleString()}</span>
                  </div>

                  {frDpInfo.allowed && frStatus !== 'success' && (
                    <div className="pt-3 border-t border-[#e8e8ed] space-y-2">
                      <p className="text-xs font-semibold text-[#1d1d1f]">Choose Payment Option</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setFrPaymentOption('downpayment')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            effectiveFrPayOption === 'downpayment'
                              ? 'border-[#8b7355] bg-[#8b7355]/10 ring-1 ring-[#8b7355]'
                              : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[#1d1d1f]">{frDpInfo.label}</p>
                          <p className="text-sm font-extrabold text-[#8b7355] mt-0.5">₱{frDpInfo.amount.toLocaleString()} now</p>
                          <p className="text-[10px] text-[#6e6e73] mt-0.5">₱{Math.max(0, frPriceBreakdown.grandTotal - frDpInfo.amount).toLocaleString()} on event day</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFrPaymentOption('full')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            effectiveFrPayOption === 'full'
                              ? 'border-[#1d1d1f] bg-[#1d1d1f]/5 ring-1 ring-[#1d1d1f]'
                              : 'border-[#e8e8ed] bg-white hover:border-[#d2d2d7]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[#1d1d1f]">Pay in Full</p>
                          <p className="text-sm font-extrabold text-[#1d1d1f] mt-0.5">₱{frPriceBreakdown.grandTotal.toLocaleString()} now</p>
                          <p className="text-[10px] text-[#6e6e73] mt-0.5">₱0 balance on event day</p>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {frStatus === 'success' && createdFrBooking ? (
                <div className="space-y-4 pt-2">
                  <div className="text-center">
                    <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-2.5">
                      <UilCheckCircle size="26" className="text-emerald-600" />
                    </div>
                    <p className="text-lg font-bold text-[#1d1d1f] tracking-tight">Function Room Reserved!</p>
                    <p className="text-xs text-[#6e6e73] mt-1">
                      {createdFrBooking.paymentOption === 'downpayment'
                        ? `Transfer ₱${createdFrBooking.amountDueNow.toLocaleString()} (${createdFrBooking.paymentLabel}) via Landbank and upload your receipt below. Remaining ₱${Math.max(0, createdFrBooking.amount - createdFrBooking.amountDueNow).toLocaleString()} is due on event day.`
                        : 'Transfer via Landbank and upload your receipt below to lock in your event schedule.'}
                    </p>
                  </div>

                  <ReceiptUploadPanel
                    bookingId={createdFrBooking.id}
                    amount={createdFrBooking.amountDueNow}
                    paymentLabel={createdFrBooking.paymentLabel}
                    receiptType={createdFrBooking.paymentOption}
                    serviceName="Dininggasan Function Room"
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      onClick={() => { setShowFunctionRoomBooking(false); navigate('/my-bookings'); }}
                      className="flex-1 py-2.5 px-4 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] rounded-xl text-xs font-bold transition-colors"
                    >
                      View in My Bookings
                    </button>
                    <button
                      onClick={() => { setShowFunctionRoomBooking(false); setFrStatus('idle'); }}
                      className="py-2.5 px-4 text-xs text-[#6e6e73] hover:text-[#1d1d1f] font-semibold"
                    >
                      Pay Later
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-bold text-slate-800">{LANDBANK_DETAILS.bankName} · {LANDBANK_DETAILS.accountName}</p>
                      <p className="font-mono text-slate-600 mt-0.5">{LANDBANK_DETAILS.accountNumber}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 shrink-0"
                    >
                      Copy #
                    </button>
                  </div>
                  <motion.button whileTap={{ scale: 0.97 }} onClick={handleFunctionRoomBook}
                    disabled={frStatus === 'loading' || !!frSlotWindowError || !frPriceBreakdown || frDurationHours <= 0}
                    className="w-full bg-[#1d1d1f] text-white py-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#2d2d2f]">
                    {frStatus === 'loading' ? (
                      <UilSync size="22" className="animate-spin" />
                    ) : (
                      <>
                        <UilBuilding size="18" />
                        {user
                          ? (effectiveFrPayOption === 'downpayment' && frPriceBreakdown
                              ? `Reserve with ₱${frDueNow.toLocaleString()} Downpayment`
                              : `Reserve Function Room ${frPriceBreakdown ? `— ₱${frPriceBreakdown.grandTotal.toLocaleString()}` : ''}`)
                          : 'Sign in to Reserve'}
                      </>
                    )}
                  </motion.button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pickleball Court Modal */}
      <AnimatePresence>
        {showPickleballModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative border border-[#e8e8ed]">
              <button onClick={() => setShowPickleballModal(false)}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-100 transition-colors">
                <UilTimes size="20" />
              </button>
              <div className="w-12 h-12 rounded-xl bg-[#8b7355]/10 flex items-center justify-center text-[#8b7355] mb-4">
                <UilTennisBall size="24" />
              </div>
              <h3 className="text-xl font-bold text-[#1d1d1f] mb-1">Pickleball Court</h3>
              <p className="text-xs text-[#8b7355] font-semibold uppercase tracking-wider mb-4">Dininggasan Tourism Complex</p>

              <div className="space-y-3 mb-6 text-sm text-[#6e6e73]">
                <div className="flex justify-between items-center p-3 bg-[#fafafa] rounded-xl border border-[#e8e8ed]">
                  <span className="font-medium text-[#1d1d1f]">Registered Room Guests</span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">FREE / Included</span>
                </div>
                <div className="flex justify-between items-center p-3 bg-[#fafafa] rounded-xl border border-[#e8e8ed]">
                  <span className="font-medium text-[#1d1d1f]">Non-Guests / Day Visitors</span>
                  <span className="font-bold text-[#1d1d1f]">₱150 / hour</span>
                </div>
                <div className="p-3 bg-[#fafafa] rounded-xl border border-[#e8e8ed] text-xs space-y-1.5">
                  <p><span className="font-semibold text-[#1d1d1f]">Court Hours:</span> 6:00 AM – 9:00 PM daily</p>
                  <p><span className="font-semibold text-[#1d1d1f]">Equipment:</span> Paddles & balls available at the front desk</p>
                  <p><span className="font-semibold text-[#1d1d1f]">Lighting:</span> Evening court lighting available upon request</p>
                </div>
              </div>

              <div className="space-y-2">
                <a href={`tel:${LANDBANK_DETAILS.phone}`}
                  className="w-full py-3 bg-[#8b7355] hover:bg-[#725e45] text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors">
                  <UilPhone size="16" />
                  Call Front Desk ({LANDBANK_DETAILS.phone})
                </a>
                <button onClick={() => setShowPickleballModal(false)}
                  className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold transition-colors">
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>


      {/* Lightbox Modal */}
      <AnimatePresence>
        {activeLightboxImage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
            onClick={() => setActiveLightboxImage(null)}>
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
              className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl bg-black"
              onClick={e => e.stopPropagation()}>
              <button onClick={() => setActiveLightboxImage(null)}
                className="absolute top-4 right-4 z-10 p-2 bg-black/60 hover:bg-black/90 text-white rounded-full transition-colors">
                <UilTimes size="22" />
              </button>
              <img src={activeLightboxImage} alt="Preview" className="w-full h-auto max-h-[85vh] object-contain rounded-2xl" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
