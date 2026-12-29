import type * as costs from '../../../backend/src/services/costs-core';
import type * as core from '../../../backend/src/services/customers-core';

export interface User { id: number; email: string; name: string; role: 'admin' | 'brand'; brandId: number | null; mustChangePassword: boolean }
export interface Me { user: User; brand: { id: number; name: string; slug: string; logoUrl: string | null; customersPanel: boolean; customersContact: boolean; showCosts: boolean } | null }

export interface Totals { revenue: number; gross: number; discount: number; units: number; orders: number; productsSold: number; avgTicket: number; unitsPerOrder: number }
export interface Summary {
  period: { from: string; to: string; days: number };
  previousPeriod: { from: string; to: string };
  current: Totals;
  previous: Totals;
  byStatus: Record<'confirmed' | 'pending' | 'cancelled', { orders: number; revenue: number; units: number }>;
  payout: { commissionRate: number; commission: number; payout: number } | null;
  goal: { goal: number; monthToDate: number; progress: number; projected: number; daysLeft: number } | null;
  lastSync: string | null;
}
export interface Point { period: string; revenue: number; units: number; orders: number }
export interface Series { granularity: 'day' | 'week' | 'month'; current: Point[]; previous: Point[] }
export interface ProductRow {
  id: number; name: string; imageUrl: string | null; published: boolean; variants: number; minPrice: number; maxPrice: number;
  stock: number | null; revenue: number; units: number; orders: number; avgPrice: number; share: number; previousRevenue: number; previousUnits: number;
}
export interface ProductDetail {
  product: { id: number; name: string; imageUrl: string | null; published: boolean; createdAt: string | null };
  current: Totals; previous: Totals; series: Series;
  variants: { id: number; label: string | null; sku: string | null; price: number; promotional_price: number | null; stock: number | null; units: number; revenue: number }[];
  provinces: { province: string; units: number; revenue: number }[];
  coPurchase: { id: number; name: string; orders: number }[];
  stock: { total: number | null; unitsLast30: number; velocityPerDay: number; daysOfStock: number | null };
}
export interface GeoRow { province: string; revenue: number; units: number; orders: number }
export interface HeatCell { dow: number; hour: number; orders: number; revenue: number }
export interface SaleItem { productId: number; name: string; variant: string | null; sku: string | null; quantity: number; unitPrice: number; discount: number; net: number }
export interface SaleRow {
  orderNumber: number; date: string; status: string; paymentStatus: string; province: string | null; city: string | null;
  /** Solo llega si la marca tiene permiso para ver los datos de sus clientes. */
  customer: { name: string | null; email: string | null; phone: string | null } | null;
  coupons: string[]; items: SaleItem[]; units: number; gross: number; discount: number; net: number;
}
export interface SalesPage { page: number; pageSize: number; total: number; rows: SaleRow[] }
export interface StockRow {
  productId: number; productName: string; imageUrl: string | null; variantId: number; variant: string | null; sku: string | null;
  price: number; stock: number | null; unitsLast30: number; velocityPerDay: number; daysOfStock: number | null; level: 'unlimited' | 'out' | 'low' | 'ok';
}
export interface Insight { tone: 'positive' | 'negative' | 'neutral' | 'warning'; title: string; detail: string }
export interface BrandProfile {
  id: number; name: string; slug: string; logoUrl: string | null; description: string | null; contactName: string | null; contactEmail: string | null;
  monthlyGoal: number | null; lowStockThreshold: number; commissionRate: number | null; showPayout: boolean; products: number; publishedProducts: number;
  customersPanel: boolean; customersContact: boolean; showCosts: boolean;
  partnerSince: string | null; firstSale: string | null; today: string;
}
export interface AdminBrand {
  id: number; name: string; slug: string; tnBrandName: string; logoUrl: string | null; description: string | null; contactName: string | null;
  contactEmail: string | null; commissionRate: number | null; showPayout: boolean; monthlyGoal: number | null; lowStockThreshold: number;
  active: boolean; products?: number; users?: number;
  reportEmails: string[]; reportToUsers: boolean; reportRecipients?: number;
  customersPanel: boolean; customersContact: boolean; showCosts: boolean;
}
export interface AdminUser {
  id: number; email: string; name: string; role: 'admin' | 'brand'; brandId: number | null; brandName: string | null; active: boolean;
  mustChangePassword: boolean; lastLoginAt: string | null; createdAt: string;
}
export interface SyncStatus {
  connected: boolean;
  lastRun: { at: string; mode: string; products?: number; orders?: number; error: string | null } | null;
  counts: { orders: number; products: number; last_order: string | null };
  webhooks: { pending: number; last24h: number; last_received: string | null };
  /** Pedidos pagados, cuántos identifican al comprador, clientes distintos y contactos guardados. */
  customers?: { paid: number; identified: number; customers: number; contacts: number; loading: boolean };
  webhooksEnabled?: boolean;
  syncIntervalMinutes?: number;
}

// ---------- Gastos ----------
export type CostType = costs.CostType;
export type CostTotals = costs.CostTotals;
export type CostsOverview = costs.CostsOverview;
export interface Fees {
  vatRate: number; shippingFallback: number | null;
  rates: (costs.FeeRate & { orders: number; lastOrder: string | null })[];
  /** Pedidos pagados con envío a domicilio y en cuántos Tienda Nube informó lo que costó. */
  shipping: { orders: number; reported: number };
}

// ---------- Clientes (los cálculos y sus tipos viven en el backend) ----------
export type SegmentId = core.SegmentId;
export type CustomerRow = core.CustomerRow;
export type ContactInfo = core.ContactInfo;
export type CustomersOverview = core.CustomersOverview & { coverage: { orders: number; identified: number } };
export type CustomerDetail = core.CustomerDetail & { contactAllowed: boolean };
export interface CustomersPage { page: number; pageSize: number; total: number; contact: boolean; rows: CustomerRow[] }
