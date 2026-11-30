import React, { useEffect, useRef, useState } from 'react';
import { Bike, FileText, Search, User, Wrench, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRupees } from '../lib/format';
import { RegPlate } from './RegPlate';

export type AppSection =
  | 'dashboard'
  | 'customers'
  | 'vehicles'
  | 'services'
  | 'billing'
  | 'payments'
  | 'staff'
  | 'reports'
  | 'settings';

interface SearchResults {
  customers: { id: string; name: string; mobile: string; address: string }[];
  vehicles: {
    id: string;
    customer_id: string;
    registration_number: string;
    brand: string;
    model: string;
    vehicle_type: string;
    customer_name: string;
  }[];
  services: {
    id: string;
    service_code: string;
    status: string;
    complaint: string;
    customer_name: string;
    registration_number: string;
  }[];
  invoices: {
    id: string;
    invoice_number: string;
    total_amount: number;
    balance_amount: number;
    payment_status: string;
    customer_name: string;
    registration_number: string;
  }[];
}

export function GlobalSearch({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults>({
    customers: [],
    vehicles: [],
    services: [],
    invoices: [],
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ customers: [], vehicles: [], services: [], invoices: [] });
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest<SearchResults>(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
        );
        setResults(res);
      } catch {
        // ignore search errors while typing
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const totalCount =
    results.customers.length +
    results.vehicles.length +
    results.services.length +
    results.invoices.length;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center p-4 sm:pt-16 bg-black/55"
      onClick={onClose}
    >
      <div
        className="surface-card w-full max-w-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customer, mobile, vehicle number, invoice no, or service ID"
            className="flex-1 bg-transparent border-0 outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-2 py-1 rounded border border-[var(--border-strong)] text-[var(--text-secondary)] bg-transparent cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
          {!query.trim() ? (
            <p className="text-xs text-[var(--text-muted)] text-center py-6 m-0">
              Type a customer name, 10-digit mobile, vehicle number, SRV ID, or invoice number.
            </p>
          ) : loading ? (
            <p className="text-xs text-[var(--text-muted)] text-center py-6 m-0">Searching...</p>
          ) : totalCount === 0 ? (
            <p className="text-sm text-[var(--text-secondary)] text-center py-6 m-0">
              No matching records found for "{query}".
            </p>
          ) : (
            <>
              {results.customers.length > 0 ? (
                <div>
                  <div className="text-xs font-medium text-[var(--text-muted)] px-2 mb-1.5 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" strokeWidth={1.5} /> Customers
                  </div>
                  <div className="space-y-1">
                    {results.customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onNavigate('customers', c.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer"
                      >
                        <span className="text-sm font-medium text-[var(--text-primary)]">{c.name}</span>
                        <span className="text-xs font-mono-num text-[var(--text-secondary)]">{c.mobile}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {results.vehicles.length > 0 ? (
                <div>
                  <div className="text-xs font-medium text-[var(--text-muted)] px-2 mb-1.5 flex items-center gap-1.5">
                    <Bike className="w-3.5 h-3.5" strokeWidth={1.5} /> Vehicles
                  </div>
                  <div className="space-y-1">
                    {results.vehicles.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onNavigate('vehicles', v.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <RegPlate number={v.registration_number} size="xs" />
                          <span className="text-sm text-[var(--text-primary)] truncate">
                            {v.brand} {v.model}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--text-secondary)] shrink-0">{v.customer_name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {results.services.length > 0 ? (
                <div>
                  <div className="text-xs font-medium text-[var(--text-muted)] px-2 mb-1.5 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} /> Service Jobs
                  </div>
                  <div className="space-y-1">
                    {results.services.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onNavigate('services', s.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                              {s.service_code}
                            </span>
                            <RegPlate number={s.registration_number} size="xs" />
                            <span className="text-xs text-[var(--text-secondary)] truncate">{s.customer_name}</span>
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">{s.complaint}</div>
                        </div>
                        <span className="text-xs text-[var(--text-secondary)] shrink-0">{s.status}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {results.invoices.length > 0 ? (
                <div>
                  <div className="text-xs font-medium text-[var(--text-muted)] px-2 mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.5} /> Invoices
                  </div>
                  <div className="space-y-1">
                    {results.invoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          onNavigate('billing', inv.id);
                          onClose();
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 bg-transparent border-0 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-num font-semibold text-[var(--text-primary)]">
                            {inv.invoice_number}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">{inv.customer_name}</span>
                        </div>
                        <span className="text-xs font-mono-num font-medium text-[var(--text-primary)]">
                          {formatRupees(inv.total_amount)} ({inv.payment_status})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
