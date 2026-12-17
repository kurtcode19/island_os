import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useScroll, useTransform } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { APPLE_EASE, SPRING_SNAPPY, TAP_SCALE, TAP_TILE, MODAL_TRANSITION, SHEET_TRANSITION } from '../lib/motion';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, Timestamp } from '../firebase';
import { collection, addDoc, serverTimestamp, onSnapshot, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { toast } from 'sonner';
import { UilArrowRight, UilCompass, UilBuilding, UilTennisBall, UilMapMarker, UilPhone, UilEnvelopeAlt, UilFacebook, UilCheckCircle, UilArrowLeft, UilCalendarAlt, UilPlus, UilMinus, UilUsersAlt, UilSync, UilBedDouble, UilExclamationCircle, UilTimes, UilSun, UilMoon, UilClock, UilMusic } from '@/icons';
import { Wifi, Wind, Droplets, Car, ShieldCheck, Sparkles, Copy, Expand, CalendarDays } from 'lucide-react';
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
  { name: 'Free Wi-Fi', detail: 'Stay connected across rooms and common areas.', icon: Wifi },
  { name: 'Air Conditioning', detail: 'Cool comfort in every room.', icon: Wind },
  { name: 'Hot & Cold Shower', detail: 'Private bath with warm water anytime.', icon: Droplets },
  { name: 'On-Site Parking', detail: 'Free parking right inside the grounds.', icon: Car },
  { name: '24/7 CCTV', detail: 'Monitored grounds day and night.', icon: ShieldCheck },
  { name: 'Event Hall', detail: 'Spacious indoor venue ready for gatherings.', icon: Sparkles },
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
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroMediaY = useTransform(heroScroll, [0, 1], ['0%', '14%']);
  const heroContentY = useTransform(heroScroll, [0, 1], ['0%', '10%']);
  const heroContentOpacity = useTransform(heroScroll, [0, 0.78], [1, 0.25]);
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
    if (!hit) return { status: 'available', color: 'bg-[#FAF8F4] text-[#1C1B19] border-[#E6DFD3] hover:border-[#8B7355]', label: 'Free' };
    if (hit.status === 'confirmed' || hit.status === 'checked_in') return { status: 'booked', color: 'bg-rose-50/90 text-rose-800 border-rose-200/80', label: 'Booked' };
    return { status: 'pending', color: 'bg-amber-50/90 text-amber-800 border-amber-200/80', label: 'Pending' };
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

  useEffect(() => {
    const onOpenRoom = () => openRoomModal();
    window.addEventListener('dininggasan:open-room-booking', onOpenRoom);
    return () => window.removeEventListener('dininggasan:open-room-booking', onOpenRoom);
  }, []);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeLightboxImage) setActiveLightboxImage(null);
      else if (showPickleballModal) setShowPickleballModal(false);
      else if (showRoomBooking && roomStatus !== 'loading') { setShowRoomBooking(false); setRoomStatus('idle'); }
      else if (showFunctionRoomBooking && frStatus !== 'loading') { setShowFunctionRoomBooking(false); setFrStatus('idle'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeLightboxImage, showPickleballModal, showRoomBooking, showFunctionRoomBooking, roomStatus, frStatus]);

  return (
    <div className="bg-[#FAF8F4] text-[#1C1B19]">
      {/* ── HERO: CINEMATIC SANCTUARY + ANCHORED LIVE BOOKING BAR ── */}
      <section ref={heroRef} id="home" className="relative min-h-screen flex flex-col justify-between overflow-hidden bg-[#141311]">
        <motion.div style={{ y: heroMediaY }} className="absolute inset-0 will-change-transform">
          <AnimatePresence initial={false}>
            {index > 0 && (
              <motion.div
                key={index}
                initial={{ opacity: 0, scale: 1.06 }}
                animate={{ opacity: 1, scale: 1.02 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.2, ease: APPLE_EASE }}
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
        </motion.div>
        {/* Multi-layered atmospheric scrim for crisp white-text contrast over both bright video & daylight photos */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0E0D0B]/82 via-[#141311]/64 to-[#141311]/95" />
        <div
          className={`absolute inset-0 bg-[#0E0D0B]/28 transition-opacity duration-1000 pointer-events-none ${
            index === 0 ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 74% 58% at 50% 48%, rgba(14, 13, 11, 0.58) 0%, rgba(14, 13, 11, 0.22) 60%, transparent 100%)',
          }}
        />

        {/* Top spacer for fixed nav */}
        <div className="h-24 shrink-0" />

        {/* Center Editorial Title & Primary/Secondary CTA */}
        <motion.div
          style={{ y: heroContentY, opacity: heroContentOpacity }}
          className="relative z-10 max-w-5xl mx-auto px-6 text-center py-8 sm:py-12 will-change-transform"
        >
          <motion.button
            type="button"
            whileTap={TAP_SCALE}
            onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: APPLE_EASE }}
            className="inline-flex items-center gap-1.5 mb-5 font-sans text-xs font-semibold text-[#F5E6CC] hover:text-white uppercase tracking-[0.3em] hero-subtext-shadow transition-colors cursor-pointer"
          >
            <UilMapMarker size="14" className="text-[#E8D5B7] -mt-0.5 shrink-0" />
            <span>Catarman, Camiguin</span>
          </motion.button>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.06, ease: APPLE_EASE }}
            className="text-center font-hero text-4xl sm:text-6xl md:text-7xl lg:text-[5.5rem] font-semibold text-white tracking-[0.06em] sm:tracking-[0.08em] leading-[1.04] uppercase hero-text-shadow"
          >
            Dininggasan
            <span className="block font-editorial italic font-medium normal-case text-2xl sm:text-3xl md:text-[2.35rem] text-[#F5E6CC] tracking-[0.02em] mt-3.5 hero-subtext-shadow">
              Riverside Inn
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.72, delay: 0.14, ease: APPLE_EASE }}
            className="text-base sm:text-lg md:text-xl text-white/95 font-medium leading-relaxed mt-6 mb-9 max-w-lg mx-auto hero-subtext-shadow"
          >
            Stay, celebrate, and play in one place.
          </motion.p>

          {/* Clear Dual-Path Luxury CTA Hierarchy (Primary vs Secondary) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.72, delay: 0.2, ease: APPLE_EASE }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={TAP_SCALE}
              transition={SPRING_SNAPPY}
              onClick={openRoomModal}
              className="group w-full sm:w-auto px-8 py-4 rounded-full bg-[#FAF8F4] hover:bg-white text-[#1C1B19] font-sans text-xs font-bold uppercase tracking-[0.18em] shadow-2xl shadow-black/40 transition-colors flex items-center justify-center gap-3 cursor-pointer"
            >
              <span>Book a Room</span>
              <UilArrowRight size="15" className="group-hover:translate-x-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={TAP_SCALE}
              transition={SPRING_SNAPPY}
              onClick={() => openFunctionRoomModal()}
              className="group w-full sm:w-auto px-7 py-4 rounded-full bg-[#141311]/70 hover:bg-[#141311]/90 backdrop-blur-md border border-white/45 hover:border-white/80 text-white font-sans text-xs font-semibold uppercase tracking-[0.16em] shadow-xl shadow-black/30 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span>Book an Event</span>
              <UilArrowRight size="14" className="text-[#F5E6CC] group-hover:translate-x-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" />
            </motion.button>
          </motion.div>
        </motion.div>

        {/* Anchored Bottom Luxury Quick-Booking Bar (Live Availability + 1-Click Prefill) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.78, delay: 0.28, ease: APPLE_EASE }}
          className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 pb-8 sm:pb-10"
        >
          <div className="bg-[#FAF8F4] rounded-2xl sm:rounded-full border border-[#E6DFD3]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_24px_54px_-16px_rgba(14,13,11,0.48)] p-3 sm:pl-6 sm:pr-2.5 sm:py-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-12 gap-3 sm:gap-2 items-center">
              <div className="sm:col-span-3 px-2 sm:border-r border-[#E6DFD3]">
                <label className="block font-montserrat text-[9px] font-semibold uppercase tracking-[0.18em] text-[#8B7355] mb-0.5">
                  Check-in
                </label>
                <input
                  type="date"
                  value={checkIn.toISOString().split('T')[0]}
                  onChange={e => {
                    if (!e.target.value) return;
                    const d = new Date(e.target.value + 'T14:00:00');
                    setCheckIn(d);
                    if (checkOut.getTime() <= d.getTime()) {
                      setCheckOut(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12));
                    }
                  }}
                  className="w-full bg-transparent text-xs sm:text-[13px] font-semibold text-[#1C1B19] outline-none cursor-pointer tabular-price"
                />
              </div>

              <div className="sm:col-span-3 px-2 sm:border-r border-[#E6DFD3]">
                <label className="block font-montserrat text-[9px] font-semibold uppercase tracking-[0.18em] text-[#8B7355] mb-0.5">
                  Check-out
                </label>
                <input
                  type="date"
                  value={checkOut.toISOString().split('T')[0]}
                  onChange={e => {
                    if (!e.target.value) return;
                    const d = new Date(e.target.value + 'T12:00:00');
                    setCheckOut(
                      d.getTime() > checkIn.getTime()
                        ? d
                        : new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate() + 1, 12),
                    );
                  }}
                  className="w-full bg-transparent text-xs sm:text-[13px] font-semibold text-[#1C1B19] outline-none cursor-pointer tabular-price"
                />
              </div>

              <div className="col-span-2 sm:col-span-3 px-2 flex items-center justify-between sm:justify-start gap-3">
                <div>
                  <span className="block font-montserrat text-[9px] font-semibold uppercase tracking-[0.18em] text-[#8B7355]">
                    Live Availability
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        availableRoomNumbers.length > 0 ? 'bg-emerald-600' : 'bg-rose-500'
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#1C1B19] tabular-price">
                      {availableRoomNumbers.length > 0
                        ? `${availableRoomNumbers.length} of ${DININGGASAN_ROOM_COUNT} rooms free`
                        : 'Fully booked'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-2 sm:col-span-3">
                <motion.button
                  type="button"
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={openRoomModal}
                  className="w-full py-3.5 px-5 rounded-xl sm:rounded-full bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] font-montserrat text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="tabular-price">Book · ₱{roomTotal.toLocaleString()}</span>
                  <UilArrowRight size="13" />
                </motion.button>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {latestBroadcast && (
        <div className="bg-[#F3EFE8] border-b border-[#E6DFD3] px-6 py-3.5 flex items-start gap-3">
          <UilExclamationCircle size="18" className="text-[#8B7355] shrink-0 mt-0.5" />
          <div className="flex-1 max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.2em] mr-2">
                Island Notice
              </span>
              <span className="text-sm text-[#1C1B19] font-medium">{latestBroadcast.message}</span>
            </div>
            <button
              onClick={() => setLatestBroadcast(null)}
              className="text-[#8B7355] hover:text-[#1C1B19] text-xs font-semibold uppercase tracking-wider shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ── SECTION 2: A SENSE OF PLACE (EDITORIAL INTRO + EXPERIENCE PILLARS) ── */}
      <section id="about" className="max-w-6xl mx-auto px-6 py-24 sm:py-32">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-end mb-16 sm:mb-20">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="lg:col-span-6"
          >
            <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
              Welcome to Dininggasan
            </span>
            <h2 className="font-editorial text-4xl sm:text-5xl md:text-6xl font-normal text-[#1C1B19] tracking-[-0.01em] leading-[1.05] mt-3">
              Your home by the river in Catarman.
            </h2>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.08 }}
            className="lg:col-span-6 space-y-6"
          >
            <p className="text-[#5C574F] text-base sm:text-lg leading-relaxed">
              Whether you&apos;re here with family, celebrating a special day, or escaping for the weekend, everything you need is right here by the river.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-[#E6DFD3]">
              {[
                { value: `${DININGGASAN_ROOM_COUNT}`, label: 'Private Rooms' },
                { value: `Up to ${MAX_ADULTS}`, label: 'Guests / Room' },
                { value: `${FR_MAX_CAPACITY} Pax`, label: 'Event Capacity' },
                { value: 'Free', label: 'Guest Pickleball' },
              ].map((stat) => (
                <div key={stat.label}>
                  <p className="font-editorial text-2xl sm:text-3xl font-medium text-[#1C1B19] tabular-price">
                    {stat.value}
                  </p>
                  <p className="font-montserrat text-[10px] uppercase tracking-[0.16em] text-[#8A8378] mt-1">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Experience Index with Clear Tiered Hierarchy: Rooms (Primary) -> Events (Secondary) -> Pickleball (Tertiary) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Primary Pillar: Accommodations */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, ease: APPLE_EASE }}
            className="apple-card relative bg-white rounded-2xl border border-[#8B7355]/35 p-8 shadow-[0_16px_44px_-16px_rgba(28,27,25,0.08)] flex flex-col justify-between overflow-hidden"
          >
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#8B7355] via-[#B49A74] to-[#8B7355]" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8B7355]">
                  01 · Stay
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F3EFE8] text-[#1C1B19] tabular-price">
                  ₱{roomPrice.toLocaleString()} / night
                </span>
              </div>
              <h3 className="font-editorial text-3xl font-medium text-[#1C1B19] mb-3">
                Private Rooms
              </h3>
              <p className="text-[#5C574F] text-sm leading-relaxed mb-8">
                Plenty of space for families and barkadas to rest together, all under one simple nightly rate.
              </p>
            </div>
            <button
              type="button"
              onClick={openRoomModal}
              className="apple-press w-full py-3.5 px-5 rounded-full bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Book a Room</span>
              <UilArrowRight size="14" />
            </button>
          </motion.div>

          {/* Secondary Pillar: Function Room */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.08, ease: APPLE_EASE }}
            className="apple-card bg-white rounded-2xl border border-[#E6DFD3] hover:border-[#8B7355]/40 p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8A8378]">
                  02 · Gather
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F3EFE8] text-[#5C574F] tabular-price">
                  From ₱2,000 / 3 hrs
                </span>
              </div>
              <h3 className="font-editorial text-3xl font-medium text-[#1C1B19] mb-3">
                Function Hall
              </h3>
              <p className="text-[#5C574F] text-sm leading-relaxed mb-8">
                A cool, comfortable hall for weddings, reunions, and gatherings, with tables and chairs ready for you.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openFunctionRoomModal()}
              className="apple-press w-full py-3.5 px-5 rounded-full bg-[#F3EFE8] hover:bg-[#1C1B19] text-[#1C1B19] hover:text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Book the Hall</span>
              <UilArrowRight size="14" />
            </button>
          </motion.div>

          {/* Tertiary Pillar: Pickleball */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.16, ease: APPLE_EASE }}
            className="apple-card bg-white rounded-2xl border border-[#E6DFD3] hover:border-[#8B7355]/40 p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8A8378]">
                  03 · Play
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800">
                  Free for Guests
                </span>
              </div>
              <h3 className="font-editorial text-3xl font-medium text-[#1C1B19] mb-3">
                Pickleball Court
              </h3>
              <p className="text-[#5C574F] text-sm leading-relaxed mb-8">
                Play a morning match or an evening game by the river. Paddles and balls are waiting at the front desk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPickleballModal(true)}
              className="apple-press w-full py-3.5 px-5 rounded-full border border-[#E6DFD3] hover:border-[#8B7355] text-[#1C1B19] hover:text-[#8B7355] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Court Hours &amp; Rates</span>
              <UilArrowRight size="14" />
            </button>
          </motion.div>
        </div>
      </section>

      {/* ── SECTION 3: FLAGSHIP ACCOMMODATIONS + LIVE ROOM AVAILABILITY ── */}
      <section id="rooms" className="bg-[#F3EFE8] py-24 sm:py-32 border-y border-[#E6DFD3]">
        <div className="max-w-6xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14"
          >
            <div>
              <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
                Stay
              </span>
              <h2 className="font-editorial text-4xl sm:text-5xl md:text-6xl font-normal text-[#1C1B19] tracking-[-0.01em] mt-2">
                Room for Everyone
              </h2>
            </div>
            <p className="text-[#5C574F] text-sm sm:text-base max-w-md leading-relaxed">
              Made for families and friends traveling together. Pick your dates below and book straight with us, with no extra per-person fees.
            </p>
          </motion.div>

          {/* Editorial Asymmetric Room Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-0 rounded-3xl overflow-hidden bg-[#FAF8F4] border border-[#E6DFD3] shadow-[0_24px_60px_-24px_rgba(28,27,25,0.12)] mb-10"
          >
            {/* Left: Framed Editorial Photography */}
            <div
              onClick={() => setActiveLightboxImage(DININGGASAN_IMAGES.roomInterior)}
              className="lg:col-span-7 relative min-h-[300px] sm:min-h-[420px] group cursor-pointer overflow-hidden"
            >
              <img
                src={DININGGASAN_IMAGES.roomInterior}
                alt="Dininggasan Room Interior"
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
              <div className="absolute top-5 left-5 flex items-center gap-2">
                <span className="px-3.5 py-1.5 rounded-full bg-[#1C1B19]/85 backdrop-blur-md text-white font-sans text-[11px] font-semibold uppercase tracking-[0.16em]">
                  {DININGGASAN_ROOM_COUNT} Units Available
                </span>
              </div>
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between">
                <div className="flex flex-wrap gap-2">
                  {['Air Conditioned', 'Hot & Cold Shower', 'Free Wi-Fi', 'Free Pickleball'].map((tag) => (
                    <span
                      key={tag}
                      className="px-3 py-1 rounded-full bg-white/88 backdrop-blur-md text-[#1C1B19] text-[11px] font-medium"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[11px] font-medium">
                  <Expand className="w-3.5 h-3.5" />
                  View
                </span>
              </div>
            </div>

            {/* Right: Rate & Direct Booking Panel */}
            <div className="lg:col-span-5 p-8 sm:p-10 flex flex-col justify-between">
              <div>
                <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8B7355]">
                  Flat Room Rate · Up to {MAX_ADULTS} Guests
                </span>
                <div className="flex items-baseline gap-2 mt-3 pb-6 border-b border-[#E6DFD3]">
                  <span className="font-editorial text-5xl font-medium text-[#1C1B19] tabular-price">
                    ₱{roomPrice.toLocaleString()}
                  </span>
                  <span className="text-sm text-[#8A8378] font-medium">/ room · night</span>
                </div>

                <ul className="space-y-3.5 py-6 text-sm text-[#5C574F]">
                  <li className="flex items-center justify-between">
                    <span>Maximum Capacity</span>
                    <span className="font-semibold text-[#1C1B19]">Up to {MAX_ADULTS} Guests</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Check-in / Check-out</span>
                    <span className="font-semibold text-[#1C1B19]">2:00 PM / 12:00 PM</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Payment Option</span>
                    <span className="font-semibold text-[#8B7355]">
                      {roomDpInfo.allowed ? roomDpInfo.label : 'Full Payment'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Included Perk</span>
                    <span className="font-semibold text-emerald-800">Free Pickleball Court</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-3 pt-4 border-t border-[#E6DFD3]">
                <button
                  type="button"
                  onClick={openRoomModal}
                  className="w-full py-4 px-6 rounded-full bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.2em] transition-colors flex items-center justify-center gap-2.5 shadow-lg shadow-black/10 cursor-pointer"
                >
                  <span>Book This Room</span>
                  <UilArrowRight size="15" />
                </button>
                <p className="text-[11px] text-center text-[#8A8378]">
                  Instant room assignment · Direct Landbank transfer
                </p>
              </div>
            </div>
          </motion.div>

          {/* Interactive Live Room Availability Architectural Board */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="bg-[#FAF8F4] border border-[#E6DFD3] rounded-3xl p-6 sm:p-8"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-6 mb-6 border-b border-[#E6DFD3]">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8B7355]">
                    Live Room Availability
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-price ${
                      availableRoomNumbers.length > 0
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                        : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                    }`}
                  >
                    {availableRoomNumbers.length} of {DININGGASAN_ROOM_COUNT} Free
                  </span>
                </div>
                <p className="text-sm text-[#5C574F] mt-1 tabular-price">
                  {checkIn.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} –{' '}
                  {checkOut.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} ({nights} night{nights > 1 ? 's' : ''} · Estimated ₱{roomTotal.toLocaleString()})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2 bg-white border border-[#E6DFD3] rounded-full px-4 py-2">
                  <input
                    type="date"
                    value={checkIn.toISOString().split('T')[0]}
                    onChange={e => {
                      if (!e.target.value) return;
                      const d = new Date(e.target.value + 'T14:00:00');
                      setCheckIn(d);
                      if (checkOut.getTime() <= d.getTime()) {
                        setCheckOut(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12));
                      }
                    }}
                    className="bg-transparent text-xs font-semibold text-[#1C1B19] outline-none cursor-pointer tabular-price"
                  />
                  <span className="text-xs text-[#8A8378]">→</span>
                  <input
                    type="date"
                    value={checkOut.toISOString().split('T')[0]}
                    onChange={e => {
                      if (!e.target.value) return;
                      const d = new Date(e.target.value + 'T12:00:00');
                      setCheckOut(
                        d.getTime() > checkIn.getTime()
                          ? d
                          : new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate() + 1, 12),
                      );
                    }}
                    className="bg-transparent text-xs font-semibold text-[#1C1B19] outline-none cursor-pointer tabular-price"
                  />
                </div>
                <button
                  type="button"
                  onClick={openRoomModal}
                  className="px-5 py-2.5 rounded-full bg-[#8B7355] hover:bg-[#6E593F] text-white font-montserrat text-[10px] font-semibold uppercase tracking-[0.18em] transition-colors cursor-pointer"
                >
                  Book Selected Dates
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2.5">
              {Array.from({ length: DININGGASAN_ROOM_COUNT }, (_, i) => {
                const num = String(i + 1).padStart(2, '0');
                const s = getRoomTile(num, checkIn, checkOut);
                return (
                  <motion.button
                    key={num}
                    type="button"
                    whileHover={s.status === 'available' ? { y: -2, scale: 1.04 } : undefined}
                    whileTap={s.status === 'available' ? TAP_TILE : undefined}
                    transition={SPRING_SNAPPY}
                    onClick={() => {
                      if (s.status === 'available') openRoomModal();
                    }}
                    className={`border rounded-xl py-3 text-center transition-colors ${s.color} ${
                      s.status === 'available' ? 'cursor-pointer hover:shadow-md hover:shadow-[#8B7355]/10' : 'cursor-default opacity-85'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{num}</div>
                    <div className="text-[10px] font-medium mt-0.5">{s.label}</div>
                  </motion.button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-[#E6DFD3] text-[11px] text-[#5C574F]">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#FAF8F4] border border-[#E6DFD3] inline-block" /> Available
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300 inline-block" /> Pending
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-100 border border-rose-300 inline-block" /> Reserved
                </span>
              </div>
              <span className="text-[#8A8378]">Select any available room to book</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── SECTION 4: EVENTS & FUNCTION ROOM ── */}
      <section id="function-room" className="max-w-6xl mx-auto px-6 py-24 sm:py-32">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-14">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="lg:col-span-6"
          >
            <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
              Events
            </span>
            <h2 className="font-editorial text-4xl sm:text-5xl md:text-6xl font-normal text-[#1C1B19] tracking-[-0.01em] leading-[1.05] mt-2 mb-4">
              The Function Hall
            </h2>
            <p className="text-[#5C574F] text-base leading-relaxed mb-6">
              Bring everyone together in a cool, spacious hall right by the river. Bring your own caterer, and we&apos;ll have the tables and chairs ready.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openFunctionRoomModal()}
                className="px-6 py-3 rounded-full bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span>Book the Hall</span>
                <UilArrowRight size="14" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/function-room')}
                className="px-6 py-3 rounded-full border border-[#E6DFD3] hover:border-[#8B7355] bg-white text-[#1C1B19] font-montserrat text-[11px] font-semibold uppercase tracking-[0.16em] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5 text-[#8B7355]" />
                <span>Full Event Calendar</span>
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div
              onClick={() => setActiveLightboxImage(DININGGASAN_IMAGES.buildingExterior)}
              className="relative rounded-3xl overflow-hidden border border-[#E6DFD3] aspect-[16/10] group cursor-pointer shadow-sm"
            >
              <img
                src={DININGGASAN_IMAGES.buildingExterior}
                alt="Dininggasan Function Room Exterior"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                <span className="font-sans text-[11px] font-semibold uppercase tracking-[0.18em] hero-subtext-shadow">
                  Up to {FR_MAX_CAPACITY} Guests · Air-Conditioned
                </span>
                <span className="text-xs font-medium bg-black/65 backdrop-blur-md px-3 py-1 rounded-full">
                  Tables &amp; Chairs Included
                </span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Harmonized Session Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* Morning Session */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, ease: APPLE_EASE }}
            className="apple-card bg-white rounded-2xl border border-[#E6DFD3] hover:border-[#8B7355]/50 p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-4 pb-5 mb-5 border-b border-[#E6DFD3]">
                <div>
                  <span className="inline-flex items-center gap-1.5 font-montserrat text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8B7355] mb-2">
                    <UilSun size="13" /> Daytime · Until 5:00 PM
                  </span>
                  <h3 className="font-editorial text-3xl font-medium text-[#1C1B19]">Morning Session</h3>
                </div>
                <div className="text-right">
                  <p className="font-editorial text-3xl font-medium text-[#1C1B19] tabular-price">₱2,000</p>
                  <p className="text-[11px] text-[#8A8378]">First 3 hours</p>
                </div>
              </div>
              <p className="text-sm text-[#5C574F] leading-relaxed mb-5">
                Great for daytime reunions, meetings, and workshops.
              </p>
              <ul className="space-y-2 text-xs text-[#5C574F] mb-8">
                <li className="flex justify-between py-1 border-b border-[#F3EFE8]">
                  <span>Succeeding hours</span>
                  <span className="font-semibold text-[#1C1B19] tabular-price">+₱200 / hour</span>
                </li>
                <li className="flex justify-between py-1 border-b border-[#F3EFE8]">
                  <span>Inclusions</span>
                  <span className="font-semibold text-[#1C1B19]">Tables, chairs &amp; AC</span>
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => openFunctionRoomModal('09:00', '12:00')}
              className="w-full py-3.5 px-5 rounded-full bg-[#F3EFE8] hover:bg-[#1C1B19] text-[#1C1B19] hover:text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Book Morning Session</span>
              <UilArrowRight size="14" />
            </button>
          </motion.div>

          {/* Evening Session */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.08, ease: APPLE_EASE }}
            className="apple-card bg-[#1C1B19] text-[#FAF8F4] rounded-2xl border border-[#2F2D29] p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-4 pb-5 mb-5 border-b border-white/12">
                <div>
                  <span className="inline-flex items-center gap-1.5 font-montserrat text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D8C2A2] mb-2">
                    <UilMoon size="13" /> Evening · Until 12:00 AM
                  </span>
                  <h3 className="font-editorial text-3xl font-medium text-[#FAF8F4]">Night Session</h3>
                </div>
                <div className="text-right">
                  <p className="font-editorial text-3xl font-medium text-[#FAF8F4] tabular-price">₱3,000</p>
                  <p className="text-[11px] text-white/60">First 3 hours</p>
                </div>
              </div>
              <p className="text-sm text-white/70 leading-relaxed mb-5">
                Perfect for dinner receptions, birthdays, and evening parties.
              </p>
              <ul className="space-y-2 text-xs text-white/75 mb-8">
                <li className="flex justify-between py-1 border-b border-white/10">
                  <span>Succeeding hours</span>
                  <span className="font-semibold text-[#E4D5BE] tabular-price">+₱300 / hour</span>
                </li>
                <li className="flex justify-between py-1 border-b border-white/10">
                  <span>Inclusions</span>
                  <span className="font-semibold text-[#FAF8F4]">Tables, chairs &amp; AC</span>
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => openFunctionRoomModal('18:00', '21:00')}
              className="w-full py-3.5 px-5 rounded-full bg-[#8B7355] hover:bg-[#A18765] text-white font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Book Night Session</span>
              <UilArrowRight size="14" />
            </button>
          </motion.div>
        </div>

        {/* Optional Add-ons Strip */}
        <div className="bg-[#F3EFE8] rounded-2xl border border-[#E6DFD3] px-6 py-5 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6 text-center sm:text-left">
            <span className="font-montserrat text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8B7355]">
              Optional Add-ons
            </span>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-6 gap-y-1 text-xs text-[#1C1B19]">
              <span>
                <strong>Sound System</strong> · ₱1,800 flat (full duration)
              </span>
              <span className="text-[#C7B293] hidden sm:inline">|</span>
              <span>
                <strong>Pickleball Access</strong> · ₱150 / hour
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/function-room')}
            className="text-xs font-semibold text-[#8B7355] hover:text-[#1C1B19] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <span>Customize &amp; Check Dates</span>
            <UilArrowRight size="13" />
          </button>
        </div>
      </section>

      {/* ── SECTION 5: AMENITIES & RIVERSIDE PICKLEBALL ── */}
      <section id="facilities" className="bg-[#F3EFE8] py-24 sm:py-32 border-y border-[#E6DFD3]">
        <div className="max-w-6xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center max-w-2xl mx-auto mb-16"
          >
            <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
              Amenities
            </span>
            <h2 className="font-editorial text-4xl sm:text-5xl font-normal text-[#1C1B19] mt-2">
              Comforts Included
            </h2>
          </motion.div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            {amenities.map((amenity, i) => {
              const Icon = amenity.icon;
              return (
                <motion.div
                  key={amenity.name}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, delay: i * 0.04, ease: APPLE_EASE }}
                  className="apple-card bg-[#FAF8F4] rounded-2xl border border-[#E6DFD3] p-6 flex items-start gap-4"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#F3EFE8] border border-[#E6DFD3] flex items-center justify-center text-[#8B7355] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1B19]">{amenity.name}</h3>
                    <p className="text-xs text-[#5C574F] mt-1 leading-relaxed">{amenity.detail}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Dedicated Pickleball Feature Banner */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="bg-white rounded-3xl border border-[#E6DFD3] p-7 sm:p-9 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#1F3D36] text-[#FAF8F4] flex items-center justify-center shrink-0">
                <UilTennisBall size="22" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h3 className="font-editorial text-2xl sm:text-3xl font-medium text-[#1C1B19]">
                    Riverside Pickleball Court
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                    Free for Room Guests
                  </span>
                </div>
                <p className="text-sm text-[#5C574F] max-w-xl">
                  Open daily from 6 AM to 9 PM. Borrow paddles and balls at the front desk. Free for guests, ₱150/hr for walk-ins.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPickleballModal(true)}
              className="px-6 py-3 rounded-full border border-[#1C1B19] hover:bg-[#1C1B19] text-[#1C1B19] hover:text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors shrink-0 cursor-pointer"
            >
              Court Details
            </button>
          </motion.div>
        </div>
      </section>

      {/* ── SECTION 6: CURATED EDITORIAL GALLERY ── */}
      <section id="gallery" className="max-w-6xl mx-auto px-6 py-24 sm:py-32">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12"
        >
          <div>
            <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
              Gallery
            </span>
            <h2 className="font-editorial text-4xl sm:text-5xl font-normal text-[#1C1B19] mt-2">
              Around Dininggasan
            </h2>
          </div>
          <p className="text-xs text-[#8A8378] uppercase tracking-[0.16em] font-montserrat">
            Tap a photo to view full size
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Primary Anchor Photo */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            onClick={() => setActiveLightboxImage(bgImages[3])}
            className="md:col-span-7 relative rounded-3xl overflow-hidden aspect-[4/3] md:aspect-auto md:min-h-[440px] group cursor-pointer border border-[#E6DFD3]"
          >
            <img
              src={bgImages[3]}
              alt="Dininggasan Tourism Complex Aerial View"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent opacity-90 group-hover:opacity-100 transition-opacity" />
            <span className="absolute bottom-5 left-5 font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-white hero-subtext-shadow">
              The Riverside Complex
            </span>
          </motion.div>

          {/* Companion Stacked Editorial Frames */}
          <div className="md:col-span-5 grid grid-cols-2 gap-4">
            {[
              { src: bgImages[0], label: 'Guest Rooms', span: 'col-span-2 aspect-[16/10]' },
              { src: bgImages[2], label: 'Exterior & Grounds', span: 'col-span-1 aspect-square' },
              { src: bgImages[1], label: 'Catarman Views', span: 'col-span-1 aspect-square' },
            ].map((photo, idx) => (
              <motion.div
                key={photo.label}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.06 * (idx + 1) }}
                onClick={() => setActiveLightboxImage(photo.src)}
                className={`${photo.span} relative rounded-2xl overflow-hidden group cursor-pointer border border-[#E6DFD3]`}
              >
                <img
                  src={photo.src}
                  alt={photo.label}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <span className="absolute bottom-3.5 left-4 font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-white hero-subtext-shadow">
                  {photo.label}
                </span>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SECTION 7: LOCATION, CONTACT & DIRECT BANK TRANSFER ── */}
      <section id="contact" className="bg-[#F3EFE8] py-24 sm:py-32 border-t border-[#E6DFD3]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Column: Direct Details & Landbank */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="lg:col-span-5 flex flex-col justify-between space-y-6"
            >
              <div>
                <span className="font-montserrat text-[10px] font-semibold text-[#8B7355] uppercase tracking-[0.25em]">
                  Location &amp; Payment
                </span>
                <h2 className="font-editorial text-4xl sm:text-5xl font-normal text-[#1C1B19] mt-2 mb-3">
                  Find Us in Catarman
                </h2>
                <p className="text-sm text-[#5C574F] leading-relaxed mb-6">
                  Dininggasan Tourism Complex, Catarman, Camiguin, Philippines 9104
                </p>

                <div className="space-y-2.5 text-sm">
                  <a
                    href={`tel:${LANDBANK_DETAILS.phone}`}
                    className="flex items-center gap-3 text-[#1C1B19] hover:text-[#8B7355] transition-colors font-medium"
                  >
                    <UilPhone size="16" className="text-[#8B7355]" />
                    <span>{LANDBANK_DETAILS.phone}</span>
                  </a>
                  <a
                    href={`mailto:${LANDBANK_DETAILS.email}`}
                    className="flex items-center gap-3 text-[#1C1B19] hover:text-[#8B7355] transition-colors font-medium break-all"
                  >
                    <UilEnvelopeAlt size="16" className="text-[#8B7355] shrink-0" />
                    <span>{LANDBANK_DETAILS.email}</span>
                  </a>
                  <a
                    href="https://www.facebook.com/profile.php?id=61591491051099"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 text-[#1C1B19] hover:text-[#8B7355] transition-colors font-medium"
                  >
                    <UilFacebook size="16" className="text-[#8B7355]" />
                    <span>LGU Catarman on Facebook</span>
                  </a>
                </div>
              </div>

              {/* Direct Bank Transfer Card with One-Click Copy */}
              <div className="bg-[#FAF8F4] rounded-2xl p-6 border border-[#E6DFD3]">
                <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-[#E6DFD3]">
                  <div>
                    <span className="font-montserrat text-[9px] font-semibold uppercase tracking-[0.2em] text-[#8B7355] block">
                      Official Payment Account
                    </span>
                    <h3 className="text-sm font-bold text-[#1C1B19] mt-0.5">
                      {LANDBANK_DETAILS.bankName} Direct Transfer
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy #</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-montserrat text-[9px] font-semibold text-[#8A8378] uppercase tracking-[0.16em] mb-1">
                      Account Name
                    </p>
                    <p className="font-bold text-[#1C1B19]">{LANDBANK_DETAILS.accountName}</p>
                  </div>
                  <div>
                    <p className="font-montserrat text-[9px] font-semibold text-[#8A8378] uppercase tracking-[0.16em] mb-1">
                      Account Number
                    </p>
                    <p className="font-bold text-[#1C1B19] font-mono tabular-price">
                      {LANDBANK_DETAILS.accountNumber}
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Right Column: Framed Interactive Map */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.08 }}
              className="lg:col-span-7 min-h-[340px] lg:min-h-[440px] rounded-3xl overflow-hidden border border-[#E6DFD3] bg-[#FAF8F4] shadow-sm"
            >
              <iframe
                src="https://www.openstreetmap.org/export/embed.html?bbox=124.7,9.12,124.73,9.15&layer=mapnik&marker=9.1333,124.7167"
                width="100%"
                height="100%"
                style={{ border: 0 }}
                title="Dininggasan Location"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── SECTION 8: CLOSING SANCTUARY INVITATION & ARCHITECTURAL FOOTER ── */}
      <footer className="bg-[#141311] text-[#FAF8F4] pt-24 pb-12">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <span className="font-montserrat text-[10px] font-semibold text-[#C7B293] uppercase tracking-[0.28em]">
            Book Direct
          </span>
          <h2 className="font-editorial text-4xl sm:text-6xl font-normal text-[#FAF8F4] tracking-[-0.01em] mt-4 mb-5">
            See You in Camiguin
          </h2>
          <p className="text-white/80 text-sm sm:text-base max-w-md mx-auto mb-10 leading-relaxed">
            Book your room or event date directly with us for instant confirmation.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={openRoomModal}
              className="w-full sm:w-auto px-9 py-4 rounded-full bg-[#FAF8F4] hover:bg-white text-[#1C1B19] font-montserrat text-[11px] font-semibold uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span>Book a Room</span>
              <UilArrowRight size="15" />
            </button>
            <button
              type="button"
              onClick={() => openFunctionRoomModal()}
              className="w-full sm:w-auto px-8 py-4 rounded-full border border-white/25 hover:border-white/60 text-[#FAF8F4] font-montserrat text-[11px] font-medium uppercase tracking-[0.18em] transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Book Function Hall</span>
              <UilArrowRight size="14" className="text-[#C7B293]" />
            </button>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-6 mt-20 pt-8 border-t border-white/15 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-white/70">
          <div className="flex items-center gap-3">
            <span className="font-hero text-base font-semibold uppercase text-white tracking-[0.08em]">Dininggasan</span>
            <span className="text-white/35">·</span>
            <span>Catarman, Camiguin, Philippines</span>
          </div>
          <div className="flex items-center gap-6 font-montserrat text-[10px] uppercase tracking-[0.16em]">
            <button type="button" onClick={() => document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' })} className="hover:text-white transition-colors cursor-pointer">
              Rooms
            </button>
            <button type="button" onClick={() => navigate('/function-room')} className="hover:text-white transition-colors cursor-pointer">
              Events
            </button>
            <button type="button" onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })} className="hover:text-white transition-colors cursor-pointer">
              Contact
            </button>
          </div>
        </div>
      </footer>

      {/* Room Booking Modal */}
      <AnimatePresence>
        {showRoomBooking && (
          <motion.div initial={{ y: '100%', opacity: 0.85 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%', opacity: 0.9 }}
            transition={SHEET_TRANSITION}
            className="fixed inset-0 bg-[#FAF8F4] z-[60] flex flex-col overflow-y-auto no-scrollbar">
            <div className="sticky top-0 bg-[#FAF8F4]/95 backdrop-blur-2xl z-10 px-5 md:px-6 pt-5 md:pt-6 pb-4 border-b border-[#E6DFD3]">
              <div className="flex items-center gap-4 max-w-lg mx-auto w-full">
                <motion.button whileTap={{ scale: 0.9 }} onClick={() => { setShowRoomBooking(false); setRoomStatus('idle'); }}
                  className="w-10 h-10 md:w-11 md:h-11 bg-[#F3EFE8] border border-[#E6DFD3] rounded-full flex items-center justify-center text-[#5C574F] hover:text-[#1C1B19] hover:border-[#8B7355] transition-colors shrink-0 cursor-pointer">
                  <UilArrowLeft size="20" />
                </motion.button>
                <div className="min-w-0">
                  <h3 className="font-editorial text-2xl font-medium text-[#1C1B19] leading-tight">Reserve Your Room</h3>
                  <p className="font-montserrat text-[10px] uppercase tracking-[0.18em] text-[#8B7355]">Dininggasan · Catarman, Camiguin</p>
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
          <motion.div initial={{ y: '100%', opacity: 0.85 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%', opacity: 0.9 }}
            transition={SHEET_TRANSITION}
            className="fixed inset-0 bg-[#FAF8F4] z-[60] flex flex-col overflow-y-auto no-scrollbar">
            <div className="sticky top-0 bg-[#FAF8F4]/95 backdrop-blur-2xl z-10 px-5 md:px-6 pt-5 md:pt-6 pb-4 border-b border-[#E6DFD3]">
              <div className="flex items-center gap-4 max-w-lg mx-auto w-full">
                <motion.button whileTap={{ scale: 0.9 }} onClick={() => { setShowFunctionRoomBooking(false); setFrStatus('idle'); }}
                  className="w-10 h-10 md:w-11 md:h-11 bg-[#F3EFE8] border border-[#E6DFD3] rounded-full flex items-center justify-center text-[#5C574F] hover:text-[#1C1B19] hover:border-[#8B7355] transition-colors shrink-0 cursor-pointer">
                  <UilArrowLeft size="20" />
                </motion.button>
                <div className="min-w-0">
                  <h3 className="font-editorial text-2xl font-medium text-[#1C1B19] leading-tight">Reserve Function Room</h3>
                  <p className="font-montserrat text-[10px] uppercase tracking-[0.18em] text-[#8B7355]">Dininggasan Tourism Complex · Catarman</p>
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
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setShowPickleballModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={MODAL_TRANSITION}
              onClick={e => e.stopPropagation()}
              className="bg-[#FAF8F4] rounded-3xl max-w-md w-full p-7 shadow-2xl relative border border-[#E6DFD3]"
            >
              <button onClick={() => setShowPickleballModal(false)}
                className="absolute top-5 right-5 p-2 text-[#8A8378] hover:text-[#1C1B19] rounded-full hover:bg-[#F3EFE8] transition-colors cursor-pointer">
                <UilTimes size="20" />
              </button>
              <div className="w-12 h-12 rounded-2xl bg-[#1F3D36] flex items-center justify-center text-[#FAF8F4] mb-4">
                <UilTennisBall size="22" />
              </div>
              <h3 className="font-editorial text-3xl font-medium text-[#1C1B19] mb-1">Pickleball Court</h3>
              <p className="font-montserrat text-[10px] text-[#8B7355] font-semibold uppercase tracking-[0.2em] mb-5">Dininggasan Tourism Complex</p>

              <div className="space-y-3 mb-6 text-sm text-[#5C574F]">
                <div className="flex justify-between items-center p-3.5 bg-white rounded-2xl border border-[#E6DFD3]">
                  <span className="font-medium text-[#1C1B19]">Registered Room Guests</span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80">Complimentary</span>
                </div>
                <div className="flex justify-between items-center p-3.5 bg-white rounded-2xl border border-[#E6DFD3]">
                  <span className="font-medium text-[#1C1B19]">Day Visitors / Non-Guests</span>
                  <span className="font-bold text-[#1C1B19] tabular-price">₱150 / hour</span>
                </div>
                <div className="p-3.5 bg-[#F3EFE8] rounded-2xl border border-[#E6DFD3] text-xs space-y-1.5">
                  <p><span className="font-semibold text-[#1C1B19]">Court Hours:</span> 6:00 AM – 9:00 PM daily</p>
                  <p><span className="font-semibold text-[#1C1B19]">Equipment:</span> Paddles &amp; balls available at the front desk</p>
                  <p><span className="font-semibold text-[#1C1B19]">Lighting:</span> Evening court lighting available upon request</p>
                </div>
              </div>

              <div className="space-y-2.5">
                <a href={`tel:${LANDBANK_DETAILS.phone}`}
                  className="w-full py-3.5 bg-[#1C1B19] hover:bg-[#8B7355] text-[#FAF8F4] rounded-full font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 transition-colors">
                  <UilPhone size="15" />
                  Call Front Desk ({LANDBANK_DETAILS.phone})
                </a>
                <button onClick={() => setShowPickleballModal(false)}
                  className="w-full py-2.5 bg-transparent hover:bg-[#F3EFE8] text-[#5C574F] rounded-full text-xs font-semibold transition-colors cursor-pointer">
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Lightbox Modal */}
      <AnimatePresence>
        {activeLightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl"
            onClick={() => setActiveLightboxImage(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={MODAL_TRANSITION}
              className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl bg-black shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <motion.button
                whileTap={TAP_TILE}
                onClick={() => setActiveLightboxImage(null)}
                className="absolute top-4 right-4 z-10 p-2 bg-black/60 hover:bg-black/90 text-white rounded-full transition-colors cursor-pointer"
              >
                <UilTimes size="22" />
              </motion.button>
              <img src={activeLightboxImage} alt="Preview" className="w-full h-auto max-h-[85vh] object-contain rounded-2xl" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
