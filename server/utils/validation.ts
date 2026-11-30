import { z } from 'zod';

export const SERVICE_STATUSES = [
  'Vehicle Received',
  'Waiting for Inspection',
  'In Progress',
  'Waiting for Spare Parts',
  'Ready for Delivery',
  'Delivered',
] as const;

export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const VEHICLE_TYPES = ['Bike', 'Scooty'] as const;
export const PAYMENT_METHODS = ['Cash', 'UPI', 'Other'] as const;
export const PAYMENT_TYPES = ['Advance', 'Final', 'Partial', 'Settlement'] as const;

export const StaffPermissionsSchema = z.object({
  viewDashboard: z.boolean().default(true),
  viewFinancialMetrics: z.boolean().default(false),
  manageCustomers: z.boolean().default(true),
  deleteCustomers: z.boolean().default(false),
  manageVehicles: z.boolean().default(true),
  createServices: z.boolean().default(true),
  updateServiceStatus: z.boolean().default(true),
  manageBilling: z.boolean().default(true),
  editInvoices: z.boolean().default(false),
  managePayments: z.boolean().default(true),
  sendWhatsapp: z.boolean().default(true),
  viewReports: z.boolean().default(false),
});

export type StaffPermissions = z.infer<typeof StaffPermissionsSchema>;

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  viewDashboard: true,
  viewFinancialMetrics: false,
  manageCustomers: true,
  deleteCustomers: false,
  manageVehicles: true,
  createServices: true,
  updateServiceStatus: true,
  manageBilling: true,
  editInvoices: false,
  managePayments: true,
  sendWhatsapp: true,
  viewReports: false,
};

export const ADMIN_PERMISSIONS: StaffPermissions = {
  viewDashboard: true,
  viewFinancialMetrics: true,
  manageCustomers: true,
  deleteCustomers: true,
  manageVehicles: true,
  createServices: true,
  updateServiceStatus: true,
  manageBilling: true,
  editInvoices: true,
  managePayments: true,
  sendWhatsapp: true,
  viewReports: true,
};

export const SetupAdminSchema = z.object({
  shopName: z.string().trim().min(2).max(100).default('LOKESH MOTORS'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(60)
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Username may contain letters, numbers, ., _, @, or -'),
  mobile: z.string().trim().max(20).optional().default(''),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional().default(''),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  setupKey: z.string().optional().default(''),
});

export const LoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(80),
  password: z.string().min(1, 'Password is required').max(128),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const ResetPasswordWithTokenSchema = z.object({
  username: z.string().trim().min(1),
  tokenOrRecoveryKey: z.string().trim().min(4),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const CustomerCreateSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(100),
  mobile: z
    .string()
    .trim()
    .min(10, 'Valid mobile number is required')
    .max(20),
  altMobile: z.string().trim().max(20).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  registeredAt: z.string().trim().optional(),
  vehicle: z
    .object({
      registrationNumber: z.string().trim().min(4).max(20),
      brand: z.string().trim().min(1).max(60),
      model: z.string().trim().min(1).max(80),
      vehicleType: z.enum(VEHICLE_TYPES),
      color: z.string().trim().max(40).optional().default(''),
      year: z.string().trim().max(10).optional().default(''),
    })
    .optional(),
});

export const CustomerUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  mobile: z.string().trim().min(10).max(20),
  altMobile: z.string().trim().max(20).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  registeredAt: z.string().trim().optional(),
});

export const VehicleCreateSchema = z.object({
  customerId: z.string().trim().min(1, 'Customer is required'),
  registrationNumber: z.string().trim().min(4, 'Valid vehicle registration number is required').max(20),
  brand: z.string().trim().min(1, 'Vehicle brand is required').max(60),
  model: z.string().trim().min(1, 'Vehicle model is required').max(80),
  vehicleType: z.enum(VEHICLE_TYPES),
  color: z.string().trim().max(40).optional().default(''),
  year: z.string().trim().max(10).optional().default(''),
  registeredAt: z.string().trim().optional(),
});

export const VehicleUpdateSchema = VehicleCreateSchema;

export const SparePartItemSchema = z.object({
  name: z.string().trim().min(1, 'Part name is required').max(120),
  qty: z.coerce.number().min(0.1).max(1000).default(1),
  unitPrice: z.coerce.number().min(0).max(1000000).default(0),
});

export const ServiceCreateSchema = z.object({
  customerId: z.string().trim().min(1, 'Customer is required'),
  vehicleId: z.string().trim().min(1, 'Vehicle is required'),
  complaint: z.string().trim().min(2, 'Problem or complaint is required').max(1000),
  status: z.enum(SERVICE_STATUSES).optional().default('Vehicle Received'),
  receivedAt: z.string().trim().optional(),
  assignedMechanicId: z.string().trim().nullable().optional(),
  assignedMechanicName: z.string().trim().max(80).optional().default(''),
  estimatedDeliveryAt: z.string().trim().nullable().optional(),
  odometerKm: z.string().trim().max(20).optional().default(''),
  fuelLevel: z.string().trim().max(20).optional().default(''),
  serviceNotes: z.string().trim().max(2000).optional().default(''),
  spareParts: z.array(SparePartItemSchema).optional().default([]),
  estimatedCost: z.coerce.number().min(0).max(10000000).optional().default(0),
});

export const ServiceUpdateSchema = z.object({
  complaint: z.string().trim().min(2).max(1000).optional(),
  assignedMechanicId: z.string().trim().nullable().optional(),
  assignedMechanicName: z.string().trim().max(80).optional(),
  estimatedDeliveryAt: z.string().trim().nullable().optional(),
  odometerKm: z.string().trim().max(20).optional(),
  fuelLevel: z.string().trim().max(20).optional(),
  serviceNotes: z.string().trim().max(2000).optional(),
  spareParts: z.array(SparePartItemSchema).optional(),
  estimatedCost: z.coerce.number().min(0).max(10000000).optional(),
});

export const ServiceStatusUpdateSchema = z.object({
  status: z.enum(SERVICE_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

export const InvoicePartSchema = z.object({
  name: z.string().trim().min(1).max(120),
  qty: z.coerce.number().min(0.1).max(1000),
  unitPrice: z.coerce.number().min(0).max(1000000),
});

export const InvoiceCreateSchema = z.object({
  serviceId: z.string().trim().nullable().optional(),
  customerId: z.string().trim().min(1, 'Customer is required'),
  vehicleId: z.string().trim().min(1, 'Vehicle is required'),
  serviceDescription: z.string().trim().min(2, 'Service description is required').max(1500),
  spareParts: z.array(InvoicePartSchema).default([]),
  labourCharges: z.coerce.number().min(0).max(10000000).default(0),
  additionalCharges: z.coerce.number().min(0).max(10000000).default(0),
  additionalChargesNote: z.string().trim().max(200).optional().default(''),
  discount: z.coerce.number().min(0).max(10000000).default(0),
  advancePayment: z.coerce.number().min(0).max(10000000).optional().default(0),
  advanceMethod: z.enum(PAYMENT_METHODS).optional().default('Cash'),
  advanceReference: z.string().trim().max(100).optional().default(''),
  invoiceDate: z.string().trim().optional(),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const InvoiceUpdateSchema = z.object({
  serviceDescription: z.string().trim().min(2).max(1500),
  spareParts: z.array(InvoicePartSchema),
  labourCharges: z.coerce.number().min(0).max(10000000),
  additionalCharges: z.coerce.number().min(0).max(10000000).default(0),
  additionalChargesNote: z.string().trim().max(200).optional().default(''),
  discount: z.coerce.number().min(0).max(10000000).default(0),
  invoiceDate: z.string().trim().optional(),
  notes: z.string().trim().max(1000).optional().default(''),
  editReason: z.string().trim().min(2, 'Please provide a reason for editing this invoice').max(300),
});

export const PaymentCreateSchema = z.object({
  invoiceId: z.string().trim().min(1, 'Invoice is required'),
  amount: z.coerce.number().positive('Payment amount must be greater than zero').max(10000000),
  paymentType: z.enum(PAYMENT_TYPES).default('Final'),
  paymentMethod: z.enum(PAYMENT_METHODS).default('Cash'),
  referenceNumber: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
  receivedAt: z.string().trim().optional(),
});

export const StaffCreateSchema = z.object({
  name: z.string().trim().min(2, 'Staff name is required').max(80),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(60)
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Invalid username characters'),
  mobile: z.string().trim().max(20).optional().default(''),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  mustChangePassword: z.boolean().optional().default(true),
  permissions: StaffPermissionsSchema.default(DEFAULT_STAFF_PERMISSIONS),
});

export const StaffUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  mobile: z.string().trim().max(20).optional().default(''),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional().default(''),
  isActive: z.boolean(),
  permissions: StaffPermissionsSchema,
});

export const SettingsUpdateSchema = z.object({
  shopName: z.string().trim().min(2).max(100),
  tagline: z.string().trim().max(140).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  whatsappNumber: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  gstNumber: z.string().trim().max(30).optional().default(''),
  upiId: z.string().trim().max(100).optional().default(''),
  upiPayeeName: z.string().trim().max(100).optional().default('LOKESH MOTORS'),
  invoicePrefix: z.string().trim().min(2).max(16).default('LM-INV'),
  defaultTheme: z.enum(['light', 'dark']).default('light'),
  invoiceDesign: z.object({
    layoutStyle: z.enum(['classic', 'compact', 'detailed']).default('classic'),
    accentColor: z.string().trim().max(20).default('#D97706'),
    showLogo: z.boolean().default(true),
    showQrOnInvoice: z.boolean().default(true),
    footerNote: z.string().trim().max(300).default('Thank you for choosing Lokesh Motors.'),
    termsText: z.string().trim().max(500).default('All repaired parts carry workshop warranty as discussed at delivery.'),
  }),
  preferences: z.object({
    defaultEstimatedHours: z.coerce.number().min(1).max(720).default(4),
    defaultLabourNote: z.string().trim().max(200).default('General two-wheeler service & labour'),
    enableGstField: z.boolean().default(false),
  }),
});
