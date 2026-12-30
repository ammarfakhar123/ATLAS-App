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

  const rowsHtml = invoice.items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-weight:500;">${item.description}</td>
        <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${formatCurrency(Number(item.amount), currency)}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${invoice.invoice_number} - ${recipientTitle}</title>
  <style>
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; color: #0B192C; margin: 0; padding: 36px; background: #fff; }
    .container { max-width: 760px; margin: 0 auto; border: 1px solid #E0F2FE; border-radius: 16px; padding: 36px; position: relative; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2596FF; padding-bottom: 20px; }
    .inv-title { font-size: 28px; font-weight: 800; letter-spacing: 2px; color: #0284C7; margin: 0; }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; }
    .badge-paid { background: #dcfce7; color: #0284C7; border: 1.5px solid #2596FF; }
    .badge-unpaid { background: #fef3c7; color: #92400e; border: 1.5px solid #f59e0b; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 24px 0; }
    .box { background: #F4F9FF; border: 1px solid #E0F2FE; border-radius: 12px; padding: 16px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #475569; font-weight: 700; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 14px; }
    th { text-align: left; padding: 10px; background: #0284C7; color: #fff; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
    th:last-child { text-align: right; }
    .total-row { display: flex; justify-content: flex-end; margin-top: 20px; }
    .total-box { background: #0284C7; color: #fff; padding: 14px 24px; border-radius: 12px; text-align: right; min-width: 220px; }
    .payment-box { margin-top: 28px; background: #f0fdf4; border: 1.5px solid #2596FF; border-radius: 12px; padding: 18px; }
    .paid-stamp { position: absolute; top: 120px; right: 48px; border: 4px solid #2596FF; color: #2596FF; font-size: 32px; font-weight: 900; padding: 6px 20px; border-radius: 12px; transform: rotate(-12deg); opacity: 0.28; letter-spacing: 4px; pointer-events: none; }
    @media print { body { padding: 0; } .container { border: none; } }
  </style>
</head>
<body>
  <div class="container">
    ${isPaid ? '<div class="paid-stamp">PAID</div>' : ''}
    <div class="header">
      <div>
        <h1 class="inv-title">${recipientTitle}</h1>
        <p style="margin:6px 0 0;font-size:13px;color:#475569;">Invoice #<strong>${invoice.invoice_number}</strong> • Month: <strong>${monthLabel}</strong></p>
      </div>
      <div style="text-align:right;">
        <span class="badge ${isPaid ? 'badge-paid' : 'badge-unpaid'}">${isPaid ? 'PAID INVOICE' : 'PAYMENT PENDING'}</span>
        <p style="margin:8px 0 0;font-size:12px;color:#64748b;">Date: ${new Date(invoice.created_at).toLocaleDateString()}</p>
        ${invoice.due_date ? `<p style="margin:2px 0 0;font-size:12px;color:#b45309;font-weight:600;">Due Date: ${invoice.due_date}</p>` : ''}
        ${invoice.paid_at ? `<p style="margin:2px 0 0;font-size:12px;color:#0284C7;font-weight:600;">Paid On: ${new Date(invoice.paid_at).toLocaleDateString()}</p>` : ''}
      </div>
    </div>

    <div class="meta-grid">
      <div class="box">
        <div class="label">Billed To</div>
        <div style="font-size:16px;font-weight:700;">${recipientTitle}</div>
        ${invoice.client_business && invoice.client_name !== invoice.client_business ? `<div style="font-size:13px;color:#334155;margin-top:2px;">Attn: ${invoice.client_name}</div>` : ''}
        ${invoice.client_email ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${invoice.client_email}</div>` : ''}
      </div>
      <div class="box">
        <div class="label">Invoice Summary</div>
        <div style="font-size:13px;margin-top:4px;"><strong>Invoice Month:</strong> ${monthLabel}</div>
        <div style="font-size:13px;margin-top:4px;"><strong>Payment Month:</strong> ${monthLabel}</div>
        ${invoice.due_date ? `<div style="font-size:13px;margin-top:4px;"><strong>Due Date:</strong> ${invoice.due_date}</div>` : ''}
        <div style="font-size:13px;margin-top:4px;"><strong>Status:</strong> ${isPaid ? 'Completed (Paid)' : 'Pending'}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:48px;">#</th>
          <th>Service / Description</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="total-row">
      <div class="total-box">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;opacity:0.85;">Total Amount</div>
        <div style="font-size:24px;font-weight:800;margin-top:4px;">${formatCurrency(Number(invoice.total_amount), currency)}</div>
      </div>
    </div>

    <div class="payment-box">
      <div class="label" style="color:#0284C7;">Payment Details</div>
      <div style="font-size:14px;line-height:1.8;">
        <div><strong>Account Holder:</strong> ${PAYMENT_ACCOUNT.accountTitle}</div>
        <div><strong>Account Type:</strong> ${PAYMENT_ACCOUNT.bankName}</div>
        <div><strong>Account Number:</strong> ${PAYMENT_ACCOUNT.accountNumber}</div>
        <div><strong>Payment Month:</strong> ${monthLabel}</div>
      </div>
    </div>

    ${invoice.notes ? `<p style="margin-top:20px;font-size:12px;color:#475569;"><strong>Notes:</strong> ${invoice.notes}</p>` : ''}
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
