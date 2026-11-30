export const SERVICE_STATUSES = [
  'Vehicle Received',
  'Waiting for Inspection',
  'In Progress',
  'Waiting for Spare Parts',
  'Ready for Delivery',
  'Delivered',
] as const;

export type ServiceStatus = (typeof SERVICE_STATUSES)[number];
export type VehicleType = 'Bike' | 'Scooty';
export type PaymentMethod = 'Cash' | 'UPI' | 'Other';
export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';

export interface StaffPermissions {
  viewDashboard: boolean;
  viewFinancialMetrics: boolean;
  manageCustomers: boolean;
  deleteCustomers: boolean;
  manageVehicles: boolean;
  createServices: boolean;
  updateServiceStatus: boolean;
  manageBilling: boolean;
  editInvoices: boolean;
  managePayments: boolean;
  sendWhatsapp: boolean;
  viewReports: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  mobile: string;
  role: 'ADMIN' | 'STAFF';
  permissions: StaffPermissions;
  mustChangePassword: boolean;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
  activeSessions?: number;
}

export interface ShopSettings {
  shopName: string;
  tagline: string;
  phone: string;
  whatsappNumber: string;
  address: string;
  gstNumber: string;
  upiId: string;
  upiPayeeName: string;
  logoUrl: string | null;
  qrUrl: string | null;
  invoicePrefix: string;
  defaultTheme: 'light' | 'dark';
  invoiceDesign: {
    layoutStyle: 'classic' | 'compact' | 'detailed';
    accentColor: string;
    showLogo: boolean;
    showQrOnInvoice: boolean;
    footerNote: string;
    termsText: string;
  };
  preferences: {
    defaultEstimatedHours: number;
    defaultLabourNote: string;
    enableGstField: boolean;
  };
  updatedAt?: string;
  dbDialect?: string;
}

export interface Vehicle {
  id: string;
  customer_id: string;
  registration_number: string;
  registration_normalized: string;
  brand: string;
  model: string;
  vehicle_type: VehicleType;
  color: string;
  year: string;
  registered_at: string;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_mobile?: string;
  customer_address?: string;
  service_count?: number;
  last_service_at?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  mobile_normalized: string;
  alt_mobile: string;
  address: string;
  notes: string;
  registered_at: string;
  created_at: string;
  updated_at: string;
  vehicle_count?: number;
  service_count?: number;
  pending_balance?: number;
  vehicles?: Vehicle[];
}

export interface SparePartItem {
  name: string;
  qty: number;
  unitPrice: number;
  total?: number;
}

export interface ServiceJob {
  id: string;
  service_code: string;
  customer_id: string;
  vehicle_id: string;
  complaint: string;
  status: ServiceStatus;
  received_at: string;
  assigned_mechanic_id: string | null;
  assigned_mechanic_name: string;
  estimated_delivery_at: string | null;
  delivered_at: string | null;
  odometer_km: string;
  fuel_level: string;
  service_notes: string;
  spare_parts: SparePartItem[];
  estimated_cost: number;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_mobile?: string;
  customer_alt_mobile?: string;
  customer_address?: string;
  registration_number?: string;
  brand?: string;
  model?: string;
  vehicle_type?: VehicleType;
  invoice_id?: string | null;
  invoice_number?: string | null;
  invoice_total?: number | null;
  invoice_paid?: number | null;
  invoice_balance?: number | null;
  invoice_payment_status?: PaymentStatus | null;
}

export interface ServiceStatusHistoryItem {
  id: string;
  service_id: string;
  from_status: string | null;
  to_status: ServiceStatus;
  note: string;
  changed_by_name: string;
  changed_at: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  service_id: string | null;
  customer_id: string;
  vehicle_id: string;
  service_description: string;
  spare_parts: SparePartItem[];
  parts_subtotal: number;
  labour_charges: number;
  additional_charges: number;
  additional_charges_note: string;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: PaymentStatus;
  invoice_date: string;
  notes: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_mobile?: string;
  customer_address?: string;
  registration_number?: string;
  brand?: string;
  model?: string;
  vehicle_type?: VehicleType;
  service_code?: string | null;
  service_status?: ServiceStatus | null;
}

export interface InvoiceAuditEntry {
  id: string;
  invoice_id: string;
  action: string;
  reason: string;
  before_json: string | null;
  after_json: string;
  edited_by_name: string;
  edited_at: string;
}

export interface PaymentRecord {
  id: string;
  payment_code: string;
  invoice_id: string;
  customer_id: string;
  amount: number;
  payment_type: 'Advance' | 'Final' | 'Partial' | 'Settlement';
  payment_method: PaymentMethod;
  reference_number: string;
  notes: string;
  received_at: string;
  confirmed_by_name: string;
  created_at: string;
  invoice_number?: string;
  invoice_total?: number;
  invoice_paid?: number;
  invoice_balance?: number;
  invoice_status?: PaymentStatus;
  customer_name?: string;
  customer_mobile?: string;
  registration_number?: string;
  brand?: string;
  model?: string;
}

export interface DashboardData {
  canViewFinancials: boolean;
  metrics: {
    totalCustomers: number;
    totalVehiclesReceived: number;
    currentlyInService: number;
    readyForDelivery: number;
    vehiclesDelivered: number;
    todaysCollections: number | null;
    pendingPayments: number | null;
    monthlyRevenue: number | null;
  };
  statusBreakdown: { status: ServiceStatus; count: number }[];
  revenueSeries: { date: string; label: string; amount: number }[];
  activeJobs: ServiceJob[];
  recentActivity: {
    id: string;
    entity_type: string;
    entity_id: string;
    action: string;
    summary: string;
    actor_name: string;
    created_at: string;
  }[];
}
