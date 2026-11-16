import {
  collection, doc, onSnapshot, query, setDoc, where, deleteDoc, getDocs, updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DININGGASAN_BUSINESS_ID, DININGGASAN_ROOM_COUNT } from '../data/dininggasanData';

export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function stayRange(b: any): { start: string; end: string } | null {
  if (b?.checkInTimestamp?.toDate && b?.checkOutTimestamp?.toDate) {
    return { start: dayKey(b.checkInTimestamp.toDate()), end: dayKey(b.checkOutTimestamp.toDate()) };
  }
  const r = b?.date?.split(' - ');
  if (!r || r.length !== 2) return null;
  const ci = new Date(r[0]);
  const co = new Date(r[1]);
  if (isNaN(ci.getTime()) || isNaN(co.getTime())) return null;
  return { start: dayKey(ci), end: dayKey(co) };
}

export function overlaps(start: string, end: string, oStart: string, oEnd: string) {
  return start < oEnd && end > oStart;
}

export function getAvailableRoomNumbers(
  occupancy: { roomNumber?: string; start?: string; end?: string; status?: string }[],
  start: string,
  end: string,
  roomCount = DININGGASAN_ROOM_COUNT,
): string[] {
  const taken = new Set(
    occupancy
      .filter(o => o.status !== 'cancelled' && o.roomNumber && o.start && o.end && overlaps(start, end, o.start, o.end))
      .map(o => o.roomNumber!),
  );
  const available: string[] = [];
  for (let i = 1; i <= roomCount; i++) {
    const num = String(i).padStart(2, '0');
    if (!taken.has(num)) available.push(num);
  }
  return available;
}

export function pickFreeRoomNumbers(
  occupancy: { roomNumber?: string; start?: string; end?: string; status?: string }[],
  start: string,
  end: string,
  count = 1,
  roomCount = DININGGASAN_ROOM_COUNT,
): string[] | null {
  const available = getAvailableRoomNumbers(occupancy, start, end, roomCount);
  if (available.length < count) return null;
  return available.slice(0, count);
}

export function pickFreeRoomNumber(
  occupancy: { roomNumber?: string; start?: string; end?: string; status?: string }[],
  start: string,
  end: string,
  roomCount = DININGGASAN_ROOM_COUNT,
): string | null {
  const picked = pickFreeRoomNumbers(occupancy, start, end, 1, roomCount);
  return picked && picked.length > 0 ? picked[0] : null;
}

export function subscribeOccupancy(cb: (rows: any[]) => void, onError?: () => void) {
  const q = query(collection(db, 'room_occupancy'), where('businessId', '==', DININGGASAN_BUSINESS_ID));
  return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() } as any))), onError || (() => {}));
}

export async function writeOccupancies(bookingId: string, roomNumbers: string[], data: {
  businessId: string;
  start: string;
  end: string;
  status: string;
  touristUid: string;
}) {
  const writes = roomNumbers.map(roomNumber => {
    const docId = roomNumbers.length === 1 ? bookingId : `${bookingId}_${roomNumber}`;
    return setDoc(doc(db, 'room_occupancy', docId), {
      ...data,
      roomNumber,
      bookingId,
    }, { merge: true });
  });
  await Promise.all(writes);
}

export async function writeOccupancy(bookingId: string, data: {
  businessId: string;
  roomNumber: string;
  start: string;
  end: string;
  status: string;
  touristUid: string;
}) {
  await writeOccupancies(bookingId, [data.roomNumber], data);
}

export async function setOccupancyStatus(bookingId: string, status: string) {
  try {
    await setDoc(doc(db, 'room_occupancy', bookingId), { status }, { merge: true });
  } catch { /* already gone or not single doc */ }
  try {
    const q = query(collection(db, 'room_occupancy'), where('bookingId', '==', bookingId));
    const snap = await getDocs(q);
    const updates = snap.docs.map(d => updateDoc(doc(db, 'room_occupancy', d.id), { status }));
    await Promise.all(updates);
  } catch { /* ignore */ }
}

export async function removeOccupancy(bookingId: string) {
  try { await deleteDoc(doc(db, 'room_occupancy', bookingId)); } catch { /* already gone */ }
  try {
    const q = query(collection(db, 'room_occupancy'), where('bookingId', '==', bookingId));
    const snap = await getDocs(q);
    const deletes = snap.docs.map(d => deleteDoc(doc(db, 'room_occupancy', d.id)));
    await Promise.all(deletes);
  } catch { /* ignore */ }
}

export async function loadOccupancy(): Promise<any[]> {
  const q = query(collection(db, 'room_occupancy'), where('businessId', '==', DININGGASAN_BUSINESS_ID));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as any));
}

/** Assign roomNumber + occupancy to dininggasan stay bookings that are missing them. */
export async function backfillRoomAssignments(bookings: any[]): Promise<number> {
  const occupancy = await loadOccupancy();
  let fixed = 0;
  for (const b of bookings) {
    if (b.businessId !== DININGGASAN_BUSINESS_ID) continue;
    if (b.serviceType !== 'stay' || b.bookingCategory === 'event') continue;
    // closed stays must not be re-occupied by the backfill
    if (b.status === 'cancelled' || b.status === 'checked_out' || b.status === 'departed') continue;
    const range = stayRange(b);
    if (!range) continue;
    const hasOcc = occupancy.some(o => o.id === b.id || o.bookingId === b.id);
    if (b.roomNumber && hasOcc) continue;

    const count = b.roomCount || (b.roomNumbers ? b.roomNumbers.length : 1);
    const existingRooms = b.roomNumbers || (b.roomNumber ? b.roomNumber.split(',').map((s: string) => s.trim()) : null);
    const roomNumbers = (existingRooms && existingRooms.length === count)
      ? existingRooms
      : pickFreeRoomNumbers(occupancy, range.start, range.end, count);
    if (!roomNumbers || roomNumbers.length === 0) continue;

    await writeOccupancies(b.id, roomNumbers, {
      businessId: b.businessId,
      start: range.start,
      end: range.end,
      status: b.status || 'pending',
      touristUid: b.touristUid || '',
    });
    for (const rn of roomNumbers) {
      occupancy.push({ id: `${b.id}_${rn}`, bookingId: b.id, roomNumber: rn, start: range.start, end: range.end, status: b.status });
    }
    const joined = roomNumbers.join(', ');
    if (b.roomNumber !== joined || !b.roomNumbers) {
      await updateDoc(doc(db, 'bookings', b.id), {
        roomNumber: joined,
        roomNumbers,
        roomCount: roomNumbers.length,
      });
      fixed++;
    }
  }
  return fixed;
}
