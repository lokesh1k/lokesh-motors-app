import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocket } from 'ws';
import { createDb, setDbForTesting, type DbClient } from '../server/db/adapter.js';
import { initializeSchema } from '../server/db/schema.js';
import { startServer } from '../server/index.js';
import { realtimeHub } from '../server/realtime/ws.js';
import type { Server as HttpServer } from 'node:http';

class CookieClient {
  private cookies = new Map<string, string>();
  constructor(private baseUrl: string) {}

  getCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request<T = Record<string, unknown>>(
    pathname: string,
    options: RequestInit = {},
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers = new Headers(options.headers || {});
    if (this.cookies.size > 0) {
      headers.set('cookie', this.getCookieHeader());
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }

    const res = await fetch(`${this.baseUrl}${pathname}`, {
      ...options,
      headers,
    });

    const setCookies = res.headers.getSetCookie?.() || [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (!v) {
          this.cookies.delete(k);
        } else {
          this.cookies.set(k, v);
        }
      }
    }

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json')
      ? ((await res.json()) as T)
      : ((await res.text()) as unknown as T);

    return { status: res.status, data, headers: res.headers };
  }
}

describe('Lokesh Motors Production Integration Suite', () => {
  let db: DbClient;
  let server: HttpServer;
  let baseUrl: string;
  let wsBaseUrl: string;
  let tmpDbPath: string;

  let adminClient: CookieClient;
  let staffClient: CookieClient;
  let anonClient: CookieClient;

  let recoveryKey = '';
  let staffId = '';
  let customerId = '';
  let vehicleId = '';
  let serviceId = '';
  let invoiceId = '';

  before(async () => {
    tmpDbPath = path.join(os.tmpdir(), `lokesh-motors-test-${Date.now()}.db`);
    db = createDb(tmpDbPath);
    setDbForTesting(db);
    await initializeSchema(db);

    const started = await startServer(0);
    server = started.server;
    baseUrl = `http://127.0.0.1:${started.port}`;
    wsBaseUrl = `ws://127.0.0.1:${started.port}`;

    adminClient = new CookieClient(baseUrl);
    staffClient = new CookieClient(baseUrl);
    anonClient = new CookieClient(baseUrl);
  });

  after(async () => {
    realtimeHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      const p = `${tmpDbPath}${suffix}`;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it('starts completely clean with zero demo records and requires initial setup', async () => {
    const statusRes = await anonClient.request<{ needsSetup: boolean }>('/api/auth/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.needsSetup, true);

    // Protected routes must reject unauthenticated requests
    const custRes = await anonClient.request('/api/customers');
    assert.equal(custRes.status, 401);

    const dashRes = await anonClient.request('/api/dashboard');
    assert.equal(dashRes.status, 401);
  });

  it('completes private initial admin setup once and permanently locks /setup', async () => {
    const setupRes = await adminClient.request<{
      user: { id: string; role: string; username: string };
      recoveryKey: string;
    }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'LOKESH MOTORS',
        name: 'Lokesh Owner',
        username: 'lokesh_owner',
        mobile: '9876543210',
        password: 'StrongShopPassword!2026',
      }),
    });

    assert.equal(setupRes.status, 201);
    assert.equal(setupRes.data.user.role, 'ADMIN');
    assert.ok(setupRes.data.recoveryKey.length >= 16);
    recoveryKey = setupRes.data.recoveryKey;

    // Second setup attempt must be forbidden
    const secondSetup = await anonClient.request('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({
        shopName: 'Hijack',
        name: 'Attacker',
        username: 'attacker',
        password: 'Password1234',
      }),
    });
    assert.equal(secondSetup.status, 403);

    // Self-registration does not exist
    const regAttempt = await anonClient.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'x', password: 'Password1234', role: 'ADMIN' }),
    });
    assert.equal(regAttempt.status, 404);
  });

  it('verifies empty clean dashboard metrics with zero fake statistics', async () => {
    const dash = await adminClient.request<{
      canViewFinancials: boolean;
      metrics: Record<string, number>;
      activeJobs: unknown[];
      recentActivity: unknown[];
    }>('/api/dashboard');

    assert.equal(dash.status, 200);
    assert.equal(dash.data.canViewFinancials, true);
    assert.equal(dash.data.metrics.totalCustomers, 0);
    assert.equal(dash.data.metrics.totalVehiclesReceived, 0);
    assert.equal(dash.data.metrics.currentlyInService, 0);
    assert.equal(dash.data.metrics.readyForDelivery, 0);
    assert.equal(dash.data.metrics.vehiclesDelivered, 0);
    assert.equal(dash.data.metrics.todaysCollections, 0);
    assert.equal(dash.data.metrics.pendingPayments, 0);
    assert.equal(dash.data.metrics.monthlyRevenue, 0);
    assert.equal(dash.data.activeJobs.length, 0);
  });

  it('enforces staff creation, login validation, and strict server-side RBAC', async () => {
    const createStaff = await adminClient.request<{ staff: { id: string; role: string } }>(
      '/api/staff',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Ramesh Mechanic',
          username: 'ramesh_mech',
          mobile: '9123456789',
          password: 'StaffPassword!2026',
          mustChangePassword: false,
          permissions: {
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
          },
        }),
      },
    );
    assert.equal(createStaff.status, 201);
    assert.equal(createStaff.data.staff.role, 'STAFF');
    staffId = createStaff.data.staff.id;

    // Bad login rejected
    const badLogin = await staffClient.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'ramesh_mech', password: 'WrongPassword!' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid staff login
    const goodLogin = await staffClient.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'ramesh_mech', password: 'StaffPassword!2026' }),
    });
    assert.equal(goodLogin.status, 200);

    // Staff blocked from admin-only & unpermitted routes
    assert.equal((await staffClient.request('/api/staff')).status, 403);
    assert.equal((await staffClient.request('/api/reports')).status, 403);
    assert.equal(
      (
        await staffClient.request('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({ shopName: 'X' }),
        })
      ).status,
      403,
    );

    // Staff dashboard omits financial stats
    const staffDash = await staffClient.request<{
      canViewFinancials: boolean;
      metrics: Record<string, number | null>;
    }>('/api/dashboard');
    assert.equal(staffDash.status, 200);
    assert.equal(staffDash.data.canViewFinancials, false);
    assert.equal(staffDash.data.metrics.todaysCollections, null);
    assert.equal(staffDash.data.metrics.monthlyRevenue, null);
  });

  it('creates customers/vehicles, prevents duplicates, and syncs in real time via WebSocket', async () => {
    const staffWs = new WebSocket(`${wsBaseUrl}/ws`, {
      headers: { Cookie: staffClient.getCookieHeader() },
    });

    const receivedEvents: string[] = [];
    await new Promise<void>((resolve, reject) => {
      staffWs.on('open', () => resolve());
      staffWs.on('error', reject);
    });
    staffWs.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string };
      receivedEvents.push(msg.type);
    });

    const createCust = await adminClient.request<{
      customer: { id: string; name: string };
      vehicleId: string;
    }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Suresh Kumar',
        mobile: '9988776655',
        address: 'MG Road, Bengaluru',
        vehicle: {
          registrationNumber: 'KA01AB1234',
          brand: 'Honda',
          model: 'Activa 6G',
          vehicleType: 'Scooty',
        },
      }),
    });

    assert.equal(createCust.status, 201);
    customerId = createCust.data.customer.id;
    vehicleId = createCust.data.vehicleId;

    // Duplicate mobile rejected
    const dupMob = await adminClient.request('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Other', mobile: '+91 99887 76655' }),
    });
    assert.equal(dupMob.status, 409);

    // Duplicate vehicle plate rejected
    const dupVeh = await adminClient.request('/api/vehicles', {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        registrationNumber: 'ka-01-ab-1234',
        brand: 'Honda',
        model: 'Activa',
        vehicleType: 'Scooty',
      }),
    });
    assert.equal(dupVeh.status, 409);

    // Wait briefly for WebSocket delivery
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(receivedEvents.includes('customer:changed'));
    assert.ok(receivedEvents.includes('vehicle:changed'));

    // Staff immediately sees the new customer from centralized DB
    const staffList = await staffClient.request<{ customers: { id: string }[] }>(
      '/api/customers?q=KA01AB1234',
    );
    assert.equal(staffList.status, 200);
    assert.equal(staffList.data.customers.length, 1);
    assert.equal(staffList.data.customers[0].id, customerId);

    staffWs.close();
  });

  it('tracks all 6 service statuses, generates invoice with ₹ math, audits edits, and records payments', async () => {
    const createSvc = await staffClient.request<{ service: { id: string; service_code: string; status: string } }>(
      '/api/services',
      {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          vehicleId,
          complaint: 'Engine oil leak and rear brake squeak',
          assignedMechanicId: staffId,
          assignedMechanicName: 'Ramesh Mechanic',
          spareParts: [
            { name: 'Engine Oil 10W30', qty: 1, unitPrice: 420 },
            { name: 'Rear Brake Shoe', qty: 1, unitPrice: 280 },
          ],
          estimatedCost: 1050,
        }),
      },
    );
    assert.equal(createSvc.status, 201);
    serviceId = createSvc.data.service.id;
    assert.equal(createSvc.data.service.status, 'Vehicle Received');

    for (const nextStatus of [
      'Waiting for Inspection',
      'In Progress',
      'Waiting for Spare Parts',
      'Ready for Delivery',
      'Delivered',
    ]) {
      const stRes = await staffClient.request(`/api/services/${serviceId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note: `Moved to ${nextStatus}` }),
      });
      assert.equal(stRes.status, 200);
    }

    const svcDetail = await staffClient.request<{ history: unknown[] }>(`/api/services/${serviceId}`);
    assert.equal(svcDetail.data.history.length, 6);

    // Create invoice with advance payment
    const invRes = await staffClient.request<{
      invoice: {
        id: string;
        total_amount: number;
        paid_amount: number;
        balance_amount: number;
        payment_status: string;
      };
    }>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        serviceId,
        customerId,
        vehicleId,
        serviceDescription: 'Periodic oil service and rear brake replacement',
        spareParts: [
          { name: 'Engine Oil 10W30', qty: 1, unitPrice: 420 },
          { name: 'Rear Brake Shoe', qty: 1, unitPrice: 280 },
        ],
        labourCharges: 350,
        additionalCharges: 50,
        additionalChargesNote: 'Wash',
        discount: 100,
        advancePayment: 400,
        advanceMethod: 'UPI',
        advanceReference: 'UTR123456',
      }),
    });

    assert.equal(invRes.status, 201);
    invoiceId = invRes.data.invoice.id;
    // (420 + 280) + 350 + 50 - 100 = 1000
    assert.equal(invRes.data.invoice.total_amount, 1000);
    assert.equal(invRes.data.invoice.paid_amount, 400);
    assert.equal(invRes.data.invoice.balance_amount, 600);
    assert.equal(invRes.data.invoice.payment_status, 'Partial');

    // Staff without editInvoices permission cannot edit invoice
    const staffEditAttempt = await staffClient.request(`/api/invoices/${invoiceId}`, {
      method: 'PUT',
      body: JSON.stringify({
        serviceDescription: 'Tampered',
        spareParts: [],
        labourCharges: 100,
        additionalCharges: 0,
        discount: 0,
        editReason: 'Unauthorized',
      }),
    });
    assert.equal(staffEditAttempt.status, 403);

    // Admin edits invoice and audit trail records it
    const adminEdit = await adminClient.request<{
      invoice: { total_amount: number; balance_amount: number };
    }>(`/api/invoices/${invoiceId}`, {
      method: 'PUT',
      body: JSON.stringify({
        serviceDescription: 'Periodic oil service, rear brake & spark plug',
        spareParts: [
          { name: 'Engine Oil 10W30', qty: 1, unitPrice: 420 },
          { name: 'Rear Brake Shoe', qty: 1, unitPrice: 280 },
          { name: 'Spark Plug', qty: 1, unitPrice: 150 },
        ],
        labourCharges: 350,
        additionalCharges: 50,
        additionalChargesNote: 'Wash',
        discount: 50,
        editReason: 'Added spark plug and adjusted discount',
      }),
    });
    assert.equal(adminEdit.status, 200);
    // 850 + 350 + 50 - 50 = 1200; paid 400; balance 800
    assert.equal(adminEdit.data.invoice.total_amount, 1200);
    assert.equal(adminEdit.data.invoice.balance_amount, 800);

    // Overpayment rejected
    const overPay = await staffClient.request('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        invoiceId,
        amount: 900,
        paymentType: 'Final',
        paymentMethod: 'Cash',
      }),
    });
    assert.equal(overPay.status, 400);

    // Confirm final balance payment
    const finalPay = await staffClient.request('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        invoiceId,
        amount: 800,
        paymentType: 'Settlement',
        paymentMethod: 'Cash',
      }),
    });
    assert.equal(finalPay.status, 201);

    const invDetail = await adminClient.request<{
      invoice: { payment_status: string; balance_amount: number };
      auditHistory: unknown[];
    }>(`/api/invoices/${invoiceId}`);
    assert.equal(invDetail.data.invoice.payment_status, 'Paid');
    assert.equal(invDetail.data.invoice.balance_amount, 0);
    assert.equal(invDetail.data.auditHistory.length, 3); // CREATED, UPDATED, PAYMENT_APPLIED

    // Global search finds invoice, service, vehicle, and customer
    const searchRes = await adminClient.request<{
      customers: unknown[];
      vehicles: unknown[];
      services: unknown[];
      invoices: unknown[];
    }>('/api/search?q=KA01AB1234');
    assert.equal(searchRes.data.vehicles.length, 1);
    assert.equal(searchRes.data.services.length, 1);
    assert.equal(searchRes.data.invoices.length, 1);

    // Dashboard & reports reflect exact DB figures
    const dashAfter = await adminClient.request<{
      metrics: {
        totalCustomers: number;
        vehiclesDelivered: number;
        todaysCollections: number;
        pendingPayments: number;
      };
    }>('/api/dashboard');
    assert.equal(dashAfter.data.metrics.totalCustomers, 1);
    assert.equal(dashAfter.data.metrics.vehiclesDelivered, 1);
    assert.equal(dashAfter.data.metrics.todaysCollections, 1200);
    assert.equal(dashAfter.data.metrics.pendingPayments, 0);
  });

  it('supports settings updates, logo/QR uploads, and verified database backup/restore', async () => {
    const updateSettings = await adminClient.request<{
      settings: { shopName: string; upiId: string };
    }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        shopName: 'LOKESH MOTORS PRO',
        tagline: 'Authorized Two-Wheeler Care',
        phone: '9876543210',
        whatsappNumber: '9876543210',
        address: 'Main Workshop Road',
        gstNumber: '',
        upiId: 'lokeshmotors@upi',
        upiPayeeName: 'LOKESH MOTORS',
        invoicePrefix: 'LM-INV',
        defaultTheme: 'dark',
        invoiceDesign: {
          layoutStyle: 'classic',
          accentColor: '#D97706',
          showLogo: true,
          showQrOnInvoice: true,
          footerNote: 'Thank you.',
          termsText: 'Standard terms.',
        },
        preferences: {
          defaultEstimatedHours: 6,
          defaultLabourNote: 'Standard service',
          enableGstField: false,
        },
      }),
    });
    assert.equal(updateSettings.status, 200);
    assert.equal(updateSettings.data.settings.upiId, 'lokeshmotors@upi');

    // Upload a valid 1x1 PNG as UPI QR
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const formData = new FormData();
    formData.append('file', new Blob([pngBytes], { type: 'image/png' }), 'qr.png');
    const uploadRes = await adminClient.request<{ settings: { qrUrl: string } }>(
      '/api/settings/media/upi_qr',
      { method: 'POST', body: formData },
    );
    assert.equal(uploadRes.status, 200);
    assert.ok(uploadRes.data.settings.qrUrl.startsWith('/api/media/'));

    // Verify uploaded QR media asset is served cleanly
    const mediaFetch = await fetch(`${baseUrl}${uploadRes.data.settings.qrUrl}`);
    assert.equal(mediaFetch.status, 200);
    assert.equal(mediaFetch.headers.get('content-type'), 'image/png');

    // Verify SQLite binary snapshot download works
    const sqliteSnap = await adminClient.request<string>('/api/settings/backup/sqlite');
    assert.equal(sqliteSnap.status, 200);

    // Export backup
    const backupRes = await adminClient.request<{
      format: string;
      checksum: string;
      tables: Record<string, unknown[]>;
    }>('/api/settings/backup/export');
    assert.equal(backupRes.status, 200);
    assert.equal(backupRes.data.format, 'lokesh-motors-backup-v1');

    // Tampered backup rejected
    const tampered = structuredClone(backupRes.data);
    tampered.tables.customers = [];
    const tamperedRes = await adminClient.request('/api/settings/backup/restore', {
      method: 'POST',
      body: JSON.stringify(tampered),
    });
    assert.equal(tamperedRes.status, 400);

    // Valid restore succeeds and preserves records
    const addExtra = await adminClient.request('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Temp Customer', mobile: '9000011111' }),
    });
    assert.equal(addExtra.status, 201);

    const restoreRes = await adminClient.request('/api/settings/backup/restore', {
      method: 'POST',
      body: JSON.stringify(backupRes.data),
    });
    assert.equal(restoreRes.status, 200);

    // After restore, Temp Customer should be gone
    const listAfterRestore = await adminClient.request<{ customers: unknown[] }>('/api/customers');
    assert.equal(listAfterRestore.data.customers.length, 1);
  });

  it('handles staff password reset code, admin recovery key, and immediate revocation', async () => {
    // Re-login admin after backup restore cleared sessions
    const relogin = await adminClient.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'lokesh_owner', password: 'StrongShopPassword!2026' }),
    });
    assert.equal(relogin.status, 200);

    // Issue reset code for staff
    const codeRes = await adminClient.request<{ resetCode: string }>(
      `/api/staff/${staffId}/reset-code`,
      { method: 'POST' },
    );
    assert.equal(codeRes.status, 200);

    const resetRes = await anonClient.request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        username: 'ramesh_mech',
        tokenOrRecoveryKey: codeRes.data.resetCode,
        newPassword: 'UpdatedStaffPassword!99',
      }),
    });
    assert.equal(resetRes.status, 200);

    // Staff logs in with new password
    const staffRelogin = await staffClient.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'ramesh_mech', password: 'UpdatedStaffPassword!99' }),
    });
    assert.equal(staffRelogin.status, 200);

    // Deactivate staff -> immediate session revocation
    const deactivate = await adminClient.request(`/api/staff/${staffId}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: 'Ramesh Mechanic',
        mobile: '9123456789',
        email: '',
        isActive: false,
        permissions: { viewDashboard: true },
      }),
    });
    assert.equal(deactivate.status, 200);

    const revokedCheck = await staffClient.request('/api/auth/me');
    assert.equal(revokedCheck.status, 401);

    // Admin resets password using Recovery Key
    const adminReset = await anonClient.request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        username: 'lokesh_owner',
        tokenOrRecoveryKey: recoveryKey,
        newPassword: 'BrandNewAdminPassword!2026',
      }),
    });
    assert.equal(adminReset.status, 200);
  });
});
