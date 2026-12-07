export type RoomType = 'Standard' | 'Deluxe' | 'Suite';

export type Room = {
  id: number;
  number: string;
  room_type: RoomType;
  nightly_rate: number;
  needs_cleaning: number;
};

export type BookingStatus = 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';

export const CHANNELS = ['Walk-in', 'Direct', 'Agoda', 'Booking.com', 'Trip.com', 'Line OA', 'Corporate'] as const;
export type BookingChannel = typeof CHANNELS[number];

export type Booking = {
  channel: BookingChannel;
  guest_id: number | null;
  id: number;
  guest_name: string;
  contact: string | null;
  notes: string | null;
  guest_count: number;
  room_id: number;
  room_number: string;
  reserved_from: string;
  reserved_until: string;
  created_at?: string | null;
  actual_check_in?: string | null;
  actual_check_out?: string | null;
  nightly_rate?: number;
  status: BookingStatus;
  total: number;
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'ยืนยันแล้ว',
  checked_in: 'เช็คอินแล้ว',
  checked_out: 'เช็คเอาท์แล้ว',
  cancelled: 'ยกเลิกแล้ว',
};

export const ROOM_TYPES: RoomType[] = ['Standard', 'Deluxe', 'Suite'];

export type PageId = 'dashboard' | 'timeline' | 'search' | 'rooms' | 'housekeeping' | 'report';

export type FinancialReport = {
  revenue:number; roomNights:number; adr:number; revpar:number;
  channels:{channel:string; revenue:number; roomNights:number; revenueShare:number; roomNightsShare:number}[];
};
export type Pickup = {newBookings:number; cancelled:number; net:number; avgLos:number; avgLeadTime:number};
export type AnalyticsReport = FinancialReport & {
  from:string; until:string; previousFrom:string; pickup:Pickup; previous:Pickup; unknownCreatedAt:number;
};
export type DashboardReport = {
  today:string; occupied:number; occupancy:number; inHouse:number; arrivals:number; arrived:number;
  departures:number; departed:number; walkIn:number; ready:number;
  financial:FinancialReport;
  summary:{status:string;vacant:number;occupied:number}[];
  forecast:{day:string;arrival:number;departure:number;inHouse:number;occupancy:number}[];
};
