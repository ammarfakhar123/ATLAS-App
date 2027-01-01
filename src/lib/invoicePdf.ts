import type { Invoice } from '@/types/database';
import { formatCurrency } from './utils';

export const PAYMENT_ACCOUNT = {
  accountTitle: 'Muhammad Ammar Fakhar',
  bankName: 'NayaPay (Business Account)',
  accountNumber: '03302079066',
};

export function formatInvoiceMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function downloadInvoicePDF(invoice: Invoice, currency = 'PKR') {
  const monthLabel = formatInvoiceMonthLabel(invoice.invoice_month);
  const recipientTitle = invoice.client_business || invoice.client_name;
  const isPaid = invoice.status === 'paid';
  const issuedDate = new Date(invoice.created_at).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const paidDate = invoice.paid_at
    ? new Date(invoice.paid_at).toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : null;

  const rowsHtml = invoice.items
    .map(
      (item, idx) => `
      <tr>
        <td class="col-num">${String(idx + 1).padStart(2, '0')}</td>
        <td class="col-desc">${item.description}</td>
        <td class="col-amt">${formatCurrency(Number(item.amount), currency)}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${invoice.invoice_number} — ${recipientTitle}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
      color: #0F172A;
      margin: 0;
      padding: 40px 24px;
      background: #F8FAFC;
      -webkit-font-smoothing: antialiased;
    }
    .sheet {
      max-width: 740px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      padding: 48px 52px;
      position: relative;
      overflow: hidden;
    }
    .top-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      padding-bottom: 28px;
      border-bottom: 1px solid #E2E8F0;
    }
    .eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      color: #64748B;
      margin: 0 0 8px 0;
    }
    .client-heading {
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.5px;
      color: #0F172A;
      margin: 0;
      line-height: 1.2;
    }
    .client-sub {
      font-size: 13px;
      color: #475569;
      margin: 6px 0 0 0;
    }
    .status-col {
      text-align: right;
      flex-shrink: 0;
    }
    .status-pill {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
    }
    .status-paid {
      background: #0F172A;
      color: #FFFFFF;
    }
    .status-unpaid {
      background: #F1F5F9;
      color: #0F172A;
      border: 1px solid #CBD5E1;
    }
    .inv-num {
      margin: 10px 0 0 0;
      font-size: 13px;
      font-weight: 600;
      color: #0F172A;
      font-variant-numeric: tabular-nums;
    }
    .meta-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      padding: 22px 0;
      border-bottom: 1px solid #E2E8F0;
    }
    .meta-label {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: #64748B;
      margin-bottom: 5px;
    }
    .meta-value {
      font-size: 13px;
      font-weight: 600;
      color: #0F172A;
      font-variant-numeric: tabular-nums;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 28px;
    }
    thead th {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: #64748B;
      text-align: left;
      padding: 0 0 12px 0;
      border-bottom: 1.5px solid #0F172A;
    }
    thead th:last-child {
      text-align: right;
    }
    tbody td {
      padding: 16px 0;
      border-bottom: 1px solid #F1F5F9;
      font-size: 14px;
      color: #0F172A;
    }
    .col-num {
      width: 44px;
      color: #94A3B8;
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .col-desc {
      font-weight: 500;
    }
    .col-amt {
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .totals-wrap {
      display: flex;
      justify-content: flex-end;
      margin-top: 24px;
    }
    .totals-box {
      width: 260px;
    }
    .totals-line {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      color: #475569;
      padding: 6px 0;
    }
    .totals-final {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-top: 1.5px solid #0F172A;
      margin-top: 8px;
      padding-top: 12px;
    }
    .totals-final-label {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: #0F172A;
    }
    .totals-final-val {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.4px;
      color: #0F172A;
      font-variant-numeric: tabular-nums;
    }
    .payment-card {
      margin-top: 36px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      padding: 20px 24px;
    }
    .payment-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.4px;
      text-transform: uppercase;
      color: #475569;
      margin: 0 0 14px 0;
    }
    .payment-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 14px 24px;
    }
    .pay-label {
      font-size: 11px;
      color: #64748B;
      margin-bottom: 2px;
    }
    .pay-val {
      font-size: 13px;
      font-weight: 600;
      color: #0F172A;
    }
    .pay-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.4px;
      color: #0F172A;
    }
    .notes-box {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid #F1F5F9;
      font-size: 12px;
      color: #64748B;
      line-height: 1.6;
    }
    .paid-watermark {
      position: absolute;
      top: 150px;
      right: 48px;
      border: 3px solid #0F172A;
      color: #0F172A;
      font-size: 28px;
      font-weight: 800;
      padding: 4px 18px;
      border-radius: 8px;
      transform: rotate(-10deg);
      opacity: 0.08;
      letter-spacing: 5px;
      pointer-events: none;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${isPaid ? '<div class="paid-watermark">PAID</div>' : ''}

    <div class="top-bar">
      <div>
        <p class="eyebrow">Invoice</p>
        <h1 class="client-heading">${recipientTitle}</h1>
        ${
          invoice.client_business && invoice.client_name !== invoice.client_business
            ? `<p class="client-sub">Attn: ${invoice.client_name}${invoice.client_email ? ` &middot; ${invoice.client_email}` : ''}</p>`
            : invoice.client_email
              ? `<p class="client-sub">${invoice.client_email}</p>`
              : ''
        }
      </div>
      <div class="status-col">
        <span class="status-pill ${isPaid ? 'status-paid' : 'status-unpaid'}">${isPaid ? 'Paid' : 'Unpaid'}</span>
        <p class="inv-num">${invoice.invoice_number}</p>
      </div>
    </div>

    <div class="meta-strip">
      <div>
        <div class="meta-label">Invoice Month</div>
        <div class="meta-value">${monthLabel}</div>
      </div>
      <div>
        <div class="meta-label">Issue Date</div>
        <div class="meta-value">${issuedDate}</div>
      </div>
      <div>
        <div class="meta-label">${isPaid && paidDate ? 'Paid On' : 'Due Date'}</div>
        <div class="meta-value">${isPaid && paidDate ? paidDate : invoice.due_date || 'On Receipt'}</div>
      </div>
      <div>
        <div class="meta-label">Status</div>
        <div class="meta-value">${isPaid ? 'Completed' : 'Pending'}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:44px;">#</th>
          <th>Description</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="totals-wrap">
      <div class="totals-box">
        <div class="totals-line">
          <span>Subtotal</span>
          <span>${formatCurrency(Number(invoice.total_amount), currency)}</span>
        </div>
        <div class="totals-final">
          <span class="totals-final-label">${isPaid ? 'Total Paid' : 'Total Due'}</span>
          <span class="totals-final-val">${formatCurrency(Number(invoice.total_amount), currency)}</span>
        </div>
      </div>
    </div>

    <div class="payment-card">
      <p class="payment-title">Payment Details</p>
      <div class="payment-grid">
        <div>
          <div class="pay-label">Account Holder</div>
          <div class="pay-val">${PAYMENT_ACCOUNT.accountTitle}</div>
        </div>
        <div>
          <div class="pay-label">Account</div>
          <div class="pay-val">${PAYMENT_ACCOUNT.bankName}</div>
        </div>
        <div>
          <div class="pay-label">Account Number</div>
          <div class="pay-mono">${PAYMENT_ACCOUNT.accountNumber}</div>
        </div>
        <div>
          <div class="pay-label">Payment Month</div>
          <div class="pay-val">${monthLabel}</div>
        </div>
      </div>
    </div>

    ${invoice.notes ? `<div class="notes-box"><strong style="color:#0F172A;">Note:</strong> ${invoice.notes}</div>` : ''}
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=780');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

export function openInvoiceEmail(invoice: Invoice, isPaidReceipt: boolean, currency = 'PKR') {
  const monthLabel = formatInvoiceMonthLabel(invoice.invoice_month);
  const recipient = invoice.client_business || invoice.client_name;
  const itemsText = invoice.items
    .map((it, i) => `${i + 1}. ${it.description}: ${formatCurrency(Number(it.amount), currency)}`)
    .join('\n');

  const subject = isPaidReceipt
    ? `PAID Invoice ${invoice.invoice_number} — ${monthLabel} (${recipient})`
    : `Invoice ${invoice.invoice_number} — ${monthLabel} (${recipient})`;

  const body = isPaidReceipt
    ? `Assalam-o-Alaikum ${invoice.client_name},\n\nThank you! Your payment for ${monthLabel} has been received and marked as PAID.\n\n--- PAID INVOICE RECEIPT ---\nInvoice #: ${invoice.invoice_number}\nClient / Business: ${recipient}\nInvoice Month: ${monthLabel}\nStatus: PAID\n\nServices:\n${itemsText}\n\nTotal Paid: ${formatCurrency(Number(invoice.total_amount), currency)}\n\nPayment Received Into:\nAccount Holder: ${PAYMENT_ACCOUNT.accountTitle}\nAccount: ${PAYMENT_ACCOUNT.bankName}\nAccount Number: ${PAYMENT_ACCOUNT.accountNumber}\n\nBest regards,\n${PAYMENT_ACCOUNT.accountTitle}`
    : `Assalam-o-Alaikum ${invoice.client_name},\n\nPlease find your invoice details for ${monthLabel} below:\n\n--- INVOICE ---\nInvoice #: ${invoice.invoice_number}\nClient / Business: ${recipient}\nInvoice Month: ${monthLabel}\nPayment Month: ${monthLabel}${invoice.due_date ? `\nDue Date: ${invoice.due_date}` : ''}\n\nServices:\n${itemsText}\n\nTotal Amount Due: ${formatCurrency(Number(invoice.total_amount), currency)}\n\n--- PAYMENT DETAILS ---\nAccount Holder: ${PAYMENT_ACCOUNT.accountTitle}\nAccount: ${PAYMENT_ACCOUNT.bankName}\nAccount Number: ${PAYMENT_ACCOUNT.accountNumber}\n\nPlease share the screenshot once transferred. Thank you!\n\nBest regards,\n${PAYMENT_ACCOUNT.accountTitle}`;

  const mailtoUrl = `mailto:${encodeURIComponent(invoice.client_email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = mailtoUrl;
}
