'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PackageCheck, Printer, ShoppingBag } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, formatInr } from '@/lib/api';
import { MarketplaceProduct, PackingSlip } from '@/types';

export default function VendorPage() {
  const { user } = useTenant();
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [packingSlips, setPackingSlips] = useState<PackingSlip[]>([]);
  const [classFilter, setClassFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadVendorData = useCallback(async () => {
    if (!user) return;
    setErrorMsg(null);
    try {
      const [prodRes, slipRes] = await Promise.all([
        apiRequest<{ products: MarketplaceProduct[] }>('/marketplace/products'),
        apiRequest<{ packingSlips: PackingSlip[] }>(
          '/marketplace/vendor-orders/packing-slips'
        ),
      ]);
      setProducts(prodRes.products);
      setPackingSlips(slipRes.packingSlips);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load vendor console');
    }
  }, [user]);

  useEffect(() => {
    void loadVendorData();
  }, [loadVendorData]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const cls = p.metadata?.classGrade || 'ALL';
      const gender = p.metadata?.gender || 'ALL';
      const classOk = classFilter === 'ALL' || cls === classFilter || cls === 'ALL';
      const genderOk = genderFilter === 'ALL' || gender === genderFilter || gender === 'ALL';
      return classOk && genderOk;
    });
  }, [products, classFilter, genderFilter]);

  async function handleUpdateFulfillment(orderId: string, fulfillmentStatus: string) {
    try {
      await apiRequest(`/marketplace/vendor-orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ fulfillmentStatus }),
      });
      await loadVendorData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Vendor Catalog &amp; Roll-Number Bag Packing Slips
          </h1>
          <p className="text-xs text-slate-500">
            Class/gender-mapped school uniform &amp; book SKUs plus classroom-sorted packing slips.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        >
          <Printer className="h-4 w-4" />
          Print Roll-Number Packing Slips
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* SKU Catalog */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
            <h2 className="text-sm font-bold text-slate-900">
              Class / Gender-Mapped SKU Catalog ({filteredProducts.length})
            </h2>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            >
              <option value="ALL">All Classes</option>
              <option value="5">Class 5</option>
              <option value="8">Class 8</option>
            </select>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            >
              <option value="ALL">All Genders</option>
              <option value="BOYS">Boys</option>
              <option value="GIRLS">Girls</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                <span>{p.sku}</span>
                <span className="rounded bg-white px-2 py-0.5 font-semibold text-slate-700">
                  {p.category}
                </span>
              </div>
              <div className="mt-1.5 text-sm font-bold text-slate-900">{p.title}</div>
              <p className="mt-1 text-xs text-slate-600">{p.description}</p>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">
                    {formatInr(p.price_paise)}
                  </span>
                  {p.mrp_paise && (
                    <span className="ml-1.5 text-[11px] text-slate-400 line-through">
                      {formatInr(p.mrp_paise)}
                    </span>
                  )}
                </div>
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Stock: {p.stock_qty}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Roll-Number Sorted Bag Packing Slips */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <PackageCheck className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
          <h2 className="text-sm font-bold text-slate-900">
            Roll-Number Sorted Bag Packing Slips ({packingSlips.length})
          </h2>
        </div>

        <div className="space-y-3">
          {packingSlips.map((slip) => (
            <div
              key={slip.vendor_order_id}
              className="rounded-xl border border-slate-200 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-3 text-xs">
                  <span
                    className="rounded-md px-2.5 py-1 font-mono font-bold text-white"
                    style={{ backgroundColor: 'var(--brand-primary)' }}
                  >
                    Roll #{slip.roll_no || 'N/A'}
                  </span>
                  <div>
                    <div className="font-bold text-slate-900">
                      {slip.student_name || slip.parent_name}{' '}
                      <span className="font-normal text-slate-500">
                        ({slip.class_name || 'Unassigned'})
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      Order: {slip.order_no} &bull; Parent: {slip.parent_phone}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-bold">
                    {formatInr(slip.subtotal_paise)}
                  </span>
                  <select
                    value={slip.fulfillment_status}
                    onChange={(e) =>
                      void handleUpdateFulfillment(slip.vendor_order_id, e.target.value)
                    }
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold"
                  >
                    {['PLACED', 'CONFIRMED', 'PACKED', 'DISPATCHED', 'DELIVERED'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
                {slip.items.map((item, idx) => (
                  <li key={`${item.sku}-${idx}`} className="flex justify-between">
                    <span>
                      {item.quantity}&times; {item.title}{' '}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({item.sku})
                      </span>
                    </span>
                    <span className="font-mono">{formatInr(item.lineTotalPaise)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {packingSlips.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">
              No marketplace vendor orders placed yet.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
