import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { badRequest } from '../common/errors';
import { DbService } from '../db/db.service';

/** Thông tin xuất hóa đơn của shop (S84). */
export interface BillingProfile {
  buyerType: 'company' | 'personal';
  taxCode: string | null;
  legalName: string;
  address: string;
  email: string;
}

export interface ShopInvoice {
  id: string;
  credits: number;
  totalVnd: number;
  /** null = không chịu thuế. */
  vatRate: number | null;
  pretaxVnd: number;
  vatVnd: number;
  paidAt: string;
  status: 'PENDING' | 'ISSUED';
  invoiceSeries: string | null;
  invoiceNo: string | null;
  issuedOn: string | null;
  /** Các hóa đơn đã bị thay thế bằng hóa đơn hiện tại, cũ nhất trước. */
  replaces: { series: string; no: string; issuedOn: string }[];
}

const TAX_CODE = /^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$/;

export const BillingInput = z
  .object({
    buyerType: z.enum(['company', 'personal']),
    taxCode: z
      .string()
      .trim()
      .transform((s) => s.replace(/\s/g, ''))
      .refine((s) => s === '' || TAX_CODE.test(s), 'Mã số thuế gồm 10 số, 10 số kèm "-" và 3 số, hoặc 12 số')
      .optional(),
    legalName: z.string().trim().min(1, 'Nhập tên trên hóa đơn').max(200),
    address: z.string().trim().min(1, 'Nhập địa chỉ').max(300),
    email: z.string().trim().email('Email nhận hóa đơn chưa đúng').max(254),
  })
  .refine((d) => d.buyerType === 'personal' || !!d.taxCode, { path: ['taxCode'], message: 'Doanh nghiệp cần mã số thuế' });

export function toInvoice(r: any): ShopInvoice {
  return {
    id: r.id,
    credits: Number(r.credits),
    totalVnd: Number(r.total_vnd),
    vatRate: r.vat_rate === null ? null : Number(r.vat_rate),
    pretaxVnd: Number(r.pretax_vnd),
    vatVnd: Number(r.vat_vnd),
    paidAt: new Date(r.paid_at).toISOString(),
    status: r.status,
    invoiceSeries: r.invoice_series,
    invoiceNo: r.invoice_no,
    issuedOn: r.issued_on ? String(r.issued_on) : null,
    replaces: [],
  };
}

export const toProfile = (r: any): BillingProfile | null =>
  r ? { buyerType: r.buyer_type, taxCode: r.tax_code, legalName: r.legal_name, address: r.address, email: r.email } : null;

@Injectable()
export class BillingService {
  constructor(private readonly db: DbService) {}

  get(merchantId: string): Promise<{ profile: BillingProfile | null; invoices: ShopInvoice[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const p = (await c.query('SELECT * FROM billing_profiles')).rows[0];
      const inv = (await c.query("SELECT *, issued_on::text AS issued_on FROM invoices ORDER BY created_at DESC LIMIT 100")).rows.map(toInvoice);
      const rev = await c.query(
        "SELECT invoice_id, old_series, old_no, old_issued_on::text AS old_on FROM invoice_revisions WHERE action = 'REPLACED' AND invoice_id = ANY ($1) ORDER BY created_at",
        [inv.map((i) => i.id)],
      );
      const byId = new Map(inv.map((i) => [i.id, i]));
      for (const r of rev.rows) byId.get(r.invoice_id)?.replaces.push({ series: r.old_series, no: r.old_no, issuedOn: r.old_on });
      return { profile: toProfile(p), invoices: inv };
    });
  }

  save(merchantId: string, body: unknown): Promise<BillingProfile> {
    const r = BillingInput.safeParse(body);
    if (!r.success) throw badRequest('Thông tin hóa đơn chưa đúng', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    const d = r.data;
    const taxCode = d.taxCode ? d.taxCode : null;
    return this.db.withMerchant(merchantId, async (c) => {
      const row = (
        await c.query(
          `INSERT INTO billing_profiles (merchant_id, buyer_type, tax_code, legal_name, address, email)
           VALUES (current_merchant_id(), $1, $2, $3, $4, $5)
           ON CONFLICT (merchant_id) DO UPDATE SET buyer_type = $1, tax_code = $2, legal_name = $3, address = $4, email = $5, updated_at = now()
           RETURNING *`,
          [d.buyerType, taxCode, d.legalName, d.address, d.email.toLowerCase()],
        )
      ).rows[0];
      return toProfile(row)!;
    });
  }
}
