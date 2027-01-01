import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Plus,
  Trash2,
  Edit3,
  Mail,
  Phone,
  Building2,
  Calendar,
  FileText,
  Download,
  Send,
  CheckCircle2,
  Repeat,
  CheckSquare,
  XCircle,
  ArrowRightLeft,
  TrendingDown,
  BarChart3,
  Eye,
  EyeOff,
  Landmark,
  Copy,
  Undo2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useBalancePrivacy } from '@/hooks/useBalancePrivacy';
import { supabase } from '@/lib/supabase';
import { mutateWithOfflineSync, readCache, writeCache } from '@/lib/offlineSync';
import { downloadInvoicePDF, formatInvoiceMonthLabel, openInvoiceEmail, PAYMENT_ACCOUNT } from '@/lib/invoicePdf';
import { formatCurrency, getMonthKey, getTodayISO } from '@/lib/utils';
import type { BusinessExpense, Client, Invoice, InvoiceLineItem, Project, Transaction } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';

export const BusinessPage: React.FC = () => {
  const { user, preferences } = useAuth();
  const { success, error: showError, info } = useToast();
  const { hideBalance, toggleHideBalance, mask } = useBalancePrivacy();

  const clientCacheKey = `clients-${user?.id || 'anon'}`;
  const invoiceCacheKey = `invoices-${user?.id || 'anon'}`;
  const bizExpCacheKey = `biz-expenses-${user?.id || 'anon'}`;
  const currentMonth = getMonthKey();
  const currency = preferences?.currency || 'PKR';

  const [tab, setTab] = useState<'clients' | 'invoices' | 'expenses'>('clients');
  const [timeRange, setTimeRange] = useState<'all' | '1m' | '3m' | '6m' | '1y'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [clients, setClients] = useState<Client[]>(() => readCache<Client[]>(clientCacheKey, []));
  const [invoices, setInvoices] = useState<Invoice[]>(() => readCache<Invoice[]>(invoiceCacheKey, []));
  const [bizExpenses, setBizExpenses] = useState<BusinessExpense[]>(() => readCache<BusinessExpense[]>(bizExpCacheKey, []));
  const billMonthCacheKey = `atlas-client-bill-months-${user?.id || 'anon'}`;
  const billDayCacheKey = `atlas-client-bill-days-${user?.id || 'anon'}`;
  const [clientBillMonths, setClientBillMonths] = useState<Record<string, string>>(() =>
    readCache<Record<string, string>>(billMonthCacheKey, {})
  );
  const [clientBillDays, setClientBillDays] = useState<Record<string, number>>(() =>
    readCache<Record<string, number>>(billDayCacheKey, {})
  );

  // Business Expense, Summary & Shift-to-Personal modals
  const [bizExpModalOpen, setBizExpModalOpen] = useState(false);
  const [editingBizExp, setEditingBizExp] = useState<BusinessExpense | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [summaryFlowFilter, setSummaryFlowFilter] = useState<'all' | 'in' | 'out'>('all');
  const [undoStack, setUndoStack] = useState<Array<{ label: string; run: () => Promise<void> }>>([]);

  const pushUndo = (label: string, run: () => Promise<void>) => {
    setUndoStack((prev) => [{ label, run }, ...prev].slice(0, 15));
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const [latest, ...rest] = undoStack;
    setUndoStack(rest);
    await latest.run();
    success(`Undone: ${latest.label}`);
  };

  // Global Ctrl+Z / Cmd+Z shortcut on Business page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack]);
  const [bizExpTitle, setBizExpTitle] = useState('');
  const [bizExpCategory, setBizExpCategory] = useState<BusinessExpense['category']>('Tools & Software');
  const [bizExpFrequency, setBizExpFrequency] = useState<'one_time' | 'monthly'>('one_time');
  const [bizExpStatus, setBizExpStatus] = useState<'paid' | 'pending'>('pending');
  const [bizExpBank, setBizExpBank] = useState('');
  const [bizExpAmount, setBizExpAmount] = useState('');
  const [bizExpDate, setBizExpDate] = useState(getTodayISO());
  const [bizExpNotes, setBizExpNotes] = useState('');
  const [shiftAmount, setShiftAmount] = useState('');
  const [shiftNote, setShiftNote] = useState('Business Profit Transfer to Personal');

  const parseBizExpenseMeta = (rawNotes?: string) => {
    let str = (rawNotes || '').trim();
    const isMonthly = /\[Monthly\]/i.test(str);
    const isPending = /\[Pending\]/i.test(str);
    const bankMatch = str.match(/\[Bank:\s*([^\]]+)\]/i);
    const bankDetails = bankMatch ? bankMatch[1].trim() : '';
    str = str
      .replace(/\[Monthly\]\s*/gi, '')
      .replace(/\[Pending\]\s*/gi, '')
      .replace(/\[Bank:\s*[^\]]+\]\s*/gi, '')
      .trim();
    return {
      frequency: isMonthly ? ('monthly' as const) : ('one_time' as const),
      payStatus: isPending ? ('pending' as const) : ('paid' as const),
      bankDetails,
      cleanNotes: str,
    };
  };

  const encodeBizExpenseNotes = (
    freq: 'one_time' | 'monthly',
    payStatus: 'paid' | 'pending',
    bankDetails: string,
    rawNotes: string
  ) => {
    const clean = rawNotes
      .replace(/\[Monthly\]\s*/gi, '')
      .replace(/\[Pending\]\s*/gi, '')
      .replace(/\[Bank:\s*[^\]]+\]\s*/gi, '')
      .trim();
    const cleanBank = bankDetails.replace(/[\[\]]/g, '').trim();
    const tags: string[] = [];
    if (freq === 'monthly') tags.push('[Monthly]');
    if (payStatus === 'pending') tags.push('[Pending]');
    if (cleanBank) tags.push(`[Bank: ${cleanBank}]`);
    return [...tags, clean].filter(Boolean).join(' ');
  };

  const getBillMonth = (clientId: string) => clientBillMonths[clientId] || currentMonth;
  const setBillMonth = (clientId: string, ym: string) =>
    setClientBillMonths((prev) => {
      const next = { ...prev, [clientId]: ym };
      writeCache(billMonthCacheKey, next);
      return next;
    });
  const getBillDay = (clientId: string) => clientBillDays[clientId] || 1;
  const setBillDay = (clientId: string, day: number) =>
    setClientBillDays((prev) => {
      const next = { ...prev, [clientId]: day };
      writeCache(billDayCacheKey, next);
      return next;
    });

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deleteInvoiceTarget, setDeleteInvoiceTarget] = useState<Invoice | null>(null);

  // Client form
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [services, setServices] = useState('');
  const [billingType, setBillingType] = useState<'one_time' | 'monthly'>('monthly');
  const [clientFormMonth, setClientFormMonth] = useState(currentMonth);
  const [clientFormDay, setClientFormDay] = useState<number>(new Date().getDate());
  const [projectValue, setProjectValue] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState<Client['payment_status']>('pending');
  const [status, setStatus] = useState<Client['status']>('active');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');

  // Invoice builder form
  const [invClientId, setInvClientId] = useState('');
  const [invClientName, setInvClientName] = useState('');
  const [invClientBusiness, setInvClientBusiness] = useState('');
  const [invClientEmail, setInvClientEmail] = useState('');
  const [invMonth, setInvMonth] = useState(currentMonth);
  const [invDueDate, setInvDueDate] = useState(getTodayISO());
  const [invItems, setInvItems] = useState<InvoiceLineItem[]>([{ description: '', amount: 0 }]);
  const [invNotes, setInvNotes] = useState('');

  const loadAll = async () => {
    if (!user?.id) return;
    const [cRes, iRes, bRes] = await Promise.all([
      supabase.from('clients').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }),
      supabase.from('invoices').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('business_expenses').select('*').eq('user_id', user.id).order('expense_date', { ascending: false }),
    ]);
    if (!cRes.error && cRes.data) {
      setClients(cRes.data as Client[]);
      writeCache(clientCacheKey, cRes.data);
    }
    if (!iRes.error && iRes.data) {
      setInvoices(iRes.data as Invoice[]);
      writeCache(invoiceCacheKey, iRes.data);
    }
    if (!bRes.error && bRes.data) {
      setBizExpenses(bRes.data as BusinessExpense[]);
      writeCache(bizExpCacheKey, bRes.data);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  const openNewClient = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setServices('');
    setBillingType('monthly');
    setClientFormMonth(currentMonth);
    setClientFormDay(new Date().getDate());
    setProjectValue(0);
    setAmountPaid(0);
    setPaymentStatus('pending');
    setStatus('active');
    setFollowUpDate('');
    setNotes('');
    setModalOpen(true);
  };

  const openEditClient = (c: Client) => {
    setEditing(c);
    setName(c.name);
    setCompany(c.company);
    setEmail(c.email);
    setPhone(c.phone);
    setServices(c.services);
    setBillingType(c.billing_type || 'one_time');
    setClientFormMonth(getBillMonth(c.id));
    setClientFormDay(getBillDay(c.id));
    setProjectValue(Number(c.project_value));
    setAmountPaid(Number(c.amount_paid));
    setPaymentStatus(c.payment_status);
    setStatus(c.status);
    setFollowUpDate(c.follow_up_date || '');
    setNotes(c.notes);
    setModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const id = editing?.id || crypto.randomUUID();
    const nowISO = new Date().toISOString();
    const projVal = Number(projectValue) || 0;
    const paidVal = Number(amountPaid) || 0;
    // Automatically move to PAID status when full amount is paid
    const autoPaymentStatus: Client['payment_status'] =
      projVal > 0 && paidVal >= projVal
        ? 'paid'
        : paidVal > 0 && paidVal < projVal
          ? 'partial'
          : paymentStatus;
    const record: Client = {
      id,
      user_id: user.id,
      name: name.trim(),
      company: company.trim(),
      email: email.trim(),
      phone: phone.trim(),
      services: services.trim(),
      billing_type: billingType,
      project_value: projVal,
      amount_paid: paidVal,
      payment_status: autoPaymentStatus,
      status,
      follow_up_date: followUpDate || null,
      notes: notes.trim(),
      created_at: editing?.created_at || nowISO,
      updated_at: nowISO,
    };

    const nextList = editing ? clients.map((c) => (c.id === editing.id ? record : c)) : [record, ...clients];
    setClients(nextList);
    writeCache(clientCacheKey, nextList);
    if (record.billing_type === 'monthly' && clientFormMonth) {
      setBillMonth(id, clientFormMonth);
      setBillDay(id, clientFormDay);
      // If marked Paid for this Billing Month, ensure a paid record exists for that exact month
      if (record.payment_status === 'paid' && !isClientPaidForMonth(id, clientFormMonth)) {
        const invId = crypto.randomUUID();
        const invNumber = `INV-${clientFormMonth.replace('-', '')}-${String(invoices.length + 1).padStart(3, '0')}`;
        const paidInv: Invoice = {
          id: invId,
          user_id: user.id,
          client_id: id,
          invoice_number: invNumber,
          client_name: record.name,
          client_business: record.company || record.name,
          client_email: record.email || '',
          invoice_month: clientFormMonth,
          due_date: getTodayISO(),
          items: [{ description: `${record.services || 'Monthly Retainer'} (${formatInvoiceMonthLabel(clientFormMonth)})`, amount: record.project_value || record.amount_paid }],
          total_amount: record.project_value || record.amount_paid,
          status: 'paid',
          sent_at: nowISO,
          paid_at: nowISO,
          notes: 'Auto-logged from Monthly Client Paid status',
          created_at: nowISO,
        };
        const nextInvs = [paidInv, ...invoices];
        setInvoices(nextInvs);
        writeCache(invoiceCacheKey, nextInvs);
        mutateWithOfflineSync({
          table: 'invoices',
          action: 'insert',
          payload: {
            id: invId,
            user_id: user.id,
            client_id: id,
            invoice_number: paidInv.invoice_number,
            client_name: paidInv.client_name,
            client_business: paidInv.client_business,
            client_email: paidInv.client_email,
            invoice_month: paidInv.invoice_month,
            due_date: paidInv.due_date,
            items: paidInv.items,
            total_amount: paidInv.total_amount,
            status: 'paid',
            sent_at: nowISO,
            paid_at: nowISO,
            notes: paidInv.notes,
          },
        });
      }
    }
    setModalOpen(false);

    const payload = {
      id,
      user_id: user.id,
      name: record.name,
      company: record.company,
      email: record.email,
      phone: record.phone,
      services: record.services,
      billing_type: record.billing_type,
      project_value: record.project_value,
      amount_paid: record.amount_paid,
      payment_status: record.payment_status,
      status: record.status,
      follow_up_date: record.follow_up_date,
      notes: record.notes,
    };

    const { synced } = await mutateWithOfflineSync(
      editing
        ? { table: 'clients', action: 'update', payload, match: { id: editing.id } }
        : { table: 'clients', action: 'insert', payload }
    );

    // Auto-create linked Project in Projects module when adding a new client with services/project
    if (!editing && record.services) {
      const projId = crypto.randomUUID();
      const projName = `${record.company || record.name} — ${record.services}`;
      const newProj: Project = {
        id: projId,
        user_id: user.id,
        client_id: record.id,
        name: projName,
        description: `Client: ${record.name}${record.company ? ` (${record.company})` : ''} • Service: ${record.services}`,
        category: 'Business',
        status: record.status === 'completed' ? 'completed' : 'active',
        start_date: getTodayISO(),
        deadline: record.follow_up_date,
        progress: record.status === 'completed' ? 100 : 0,
        notes: record.notes || '',
        created_at: nowISO,
        updated_at: nowISO,
      };
      const projKey = `projects-${user.id}`;
      const existingProjects = readCache<Project[]>(projKey, []);
      writeCache(projKey, [newProj, ...existingProjects]);
      await mutateWithOfflineSync({
        table: 'projects',
        action: 'insert',
        payload: {
          id: projId,
          user_id: user.id,
          client_id: record.id,
          name: newProj.name,
          description: newProj.description,
          category: newProj.category,
          status: newProj.status,
          start_date: newProj.start_date,
          deadline: newProj.deadline,
          progress: newProj.progress,
          notes: newProj.notes,
        },
      });
    }

    if (synced) success(editing ? 'Client updated!' : 'Client & linked Project saved!');
    else info('Saved locally — will sync automatically.');
  };

  const endClientProject = async (c: Client) => {
    const nextList = clients.map((item) => (item.id === c.id ? { ...item, status: 'completed' as const } : item));
    setClients(nextList);
    writeCache(clientCacheKey, nextList);
    await Promise.all([
      mutateWithOfflineSync({
        table: 'clients',
        action: 'update',
        payload: { status: 'completed' },
        match: { id: c.id },
      }),
      mutateWithOfflineSync({
        table: 'projects',
        action: 'update',
        payload: { status: 'completed', progress: 100 },
        match: { client_id: c.id },
      }),
    ]);
    success(`Project ended & marked completed for ${c.name}.`);
  };

  // Monthly Client: check if paid for currentMonth via saved invoices
  const isClientPaidForMonth = (clientId: string, ym: string) =>
    invoices.some((inv) => inv.client_id === clientId && inv.invoice_month === ym && inv.status === 'paid');

  const markMonthlyPaid = async (c: Client, targetMonth: string) => {
    if (!user) return;
    const existingInv = invoices.find((inv) => inv.client_id === c.id && inv.invoice_month === targetMonth);
    if (existingInv) {
      await markInvoicePaid(existingInv);
      return;
    }
    const id = crypto.randomUUID();
    const nowISO = new Date().toISOString();
    const invNum = `INV-${targetMonth.replace('-', '')}-${String(invoices.length + 1).padStart(3, '0')}`;
    const amount = Number(c.project_value) || 0;
    const paidInv: Invoice = {
      id,
      user_id: user.id,
      client_id: c.id,
      client_name: c.name,
      client_business: c.company || c.name,
      client_email: c.email,
      invoice_number: invNum,
      invoice_month: targetMonth,
      items: [{ description: c.services || `Monthly Retainer — ${formatInvoiceMonthLabel(targetMonth)}`, amount }],
      total_amount: amount,
      status: 'paid',
      sent_at: null,
      paid_at: nowISO,
      notes: '',
      created_at: nowISO,
    };
    const nextInvs = [paidInv, ...invoices];
    setInvoices(nextInvs);
    writeCache(invoiceCacheKey, nextInvs);

    // Update client's total amount_paid + log income in Finance
    const nextClients = clients.map((item) =>
      item.id === c.id
        ? { ...item, amount_paid: Number(item.amount_paid) + amount, payment_status: 'paid' as const }
        : item
    );
    setClients(nextClients);
    writeCache(clientCacheKey, nextClients);

    await Promise.all([
      mutateWithOfflineSync({
        table: 'invoices',
        action: 'insert',
        payload: {
          id,
          user_id: user.id,
          client_id: c.id,
          client_name: paidInv.client_name,
          client_business: paidInv.client_business,
          client_email: paidInv.client_email,
          invoice_number: paidInv.invoice_number,
          invoice_month: paidInv.invoice_month,
          items: paidInv.items,
          total_amount: paidInv.total_amount,
          status: 'paid',
          paid_at: nowISO,
        },
      }),
      mutateWithOfflineSync({
        table: 'clients',
        action: 'update',
        payload: { amount_paid: Number(c.amount_paid) + amount, payment_status: 'paid' },
        match: { id: c.id },
      }),
    ]);

    success(`${c.name} marked PAID for ${formatInvoiceMonthLabel(targetMonth)}! Added to Business Balance.`);
  };

  // Invoice Builder Helpers
  const openInvoiceBuilder = (prefillClient?: Client, prefillMonth?: string) => {
    setEditingInvoice(null);
    if (prefillClient) {
      setInvClientId(prefillClient.id);
      setInvClientName(prefillClient.name);
      setInvClientBusiness(prefillClient.company || prefillClient.name);
      setInvClientEmail(prefillClient.email || '');
      setInvItems([
        {
          description: prefillClient.services || 'Monthly Services',
          amount: Number(prefillClient.project_value) || 0,
        },
      ]);
    } else {
      setInvClientId('');
      setInvClientName('');
      setInvClientBusiness('');
      setInvClientEmail('');
      setInvItems([{ description: '', amount: 0 }]);
    }
    setInvMonth(prefillMonth || currentMonth);
    setInvDueDate(prefillClient?.follow_up_date || getTodayISO());
    setInvNotes('');
    setInvoiceModalOpen(true);
  };

  const openEditInvoice = (inv: Invoice) => {
    setEditingInvoice(inv);
    setInvClientId(inv.client_id || '');
    setInvClientName(inv.client_name);
    setInvClientBusiness(inv.client_business || inv.client_name);
    setInvClientEmail(inv.client_email || '');
    setInvMonth(inv.invoice_month || currentMonth);
    setInvDueDate(inv.due_date || getTodayISO());
    setInvItems(
      inv.items && inv.items.length > 0
        ? inv.items.map((it) => ({ description: it.description, amount: Number(it.amount) }))
        : [{ description: 'Services', amount: Number(inv.total_amount) || 0 }]
    );
    setInvNotes(inv.notes || '');
    setInvoiceModalOpen(true);
  };

  const handleSelectInvoiceClient = (cid: string) => {
    setInvClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setInvClientName(found.name);
      setInvClientBusiness(found.company || found.name);
      setInvClientEmail(found.email || '');
      setInvItems([{ description: found.services || 'Services', amount: Number(found.project_value) || 0 }]);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const validItems = invItems.filter((it) => it.description.trim() && Number(it.amount) > 0);
    if (!invClientName.trim() || validItems.length === 0) {
      showError('Select or enter a client and at least one payment item.');
      return;
    }

    const total = validItems.reduce((s, it) => s + Number(it.amount), 0);
    const cleanedItems = validItems.map((it) => ({ description: it.description.trim(), amount: Number(it.amount) }));

    if (editingInvoice) {
      const updatedInv: Invoice = {
        ...editingInvoice,
        client_id: invClientId || null,
        client_name: invClientName.trim(),
        client_business: invClientBusiness.trim() || invClientName.trim(),
        client_email: invClientEmail.trim(),
        invoice_month: invMonth,
        due_date: invDueDate || null,
        items: cleanedItems,
        total_amount: total,
        notes: invNotes.trim(),
      };
      const nextInvs = invoices.map((i) => (i.id === editingInvoice.id ? updatedInv : i));
      setInvoices(nextInvs);
      writeCache(invoiceCacheKey, nextInvs);
      setEditingInvoice(null);
      setInvoiceModalOpen(false);

      await mutateWithOfflineSync({
        table: 'invoices',
        action: 'update',
        match: { id: editingInvoice.id },
        payload: {
          client_id: updatedInv.client_id,
          client_name: updatedInv.client_name,
          client_business: updatedInv.client_business,
          client_email: updatedInv.client_email,
          invoice_month: updatedInv.invoice_month,
          due_date: updatedInv.due_date,
          items: updatedInv.items,
          total_amount: updatedInv.total_amount,
          notes: updatedInv.notes,
        },
      });
      success(`Invoice ${updatedInv.invoice_number} updated!`);
      return;
    }

    const id = crypto.randomUUID();
    const invNum = `INV-${invMonth.replace('-', '')}-${String(invoices.length + 1).padStart(3, '0')}`;
    const newInv: Invoice = {
      id,
      user_id: user.id,
      client_id: invClientId || null,
      client_name: invClientName.trim(),
      client_business: invClientBusiness.trim() || invClientName.trim(),
      client_email: invClientEmail.trim(),
      invoice_number: invNum,
      invoice_month: invMonth,
      due_date: invDueDate || null,
      items: cleanedItems,
      total_amount: total,
      status: 'unpaid',
      sent_at: null,
      paid_at: null,
      notes: invNotes.trim(),
      created_at: new Date().toISOString(),
    };

    const nextInvs = [newInv, ...invoices];
    setInvoices(nextInvs);
    writeCache(invoiceCacheKey, nextInvs);
    setInvoiceModalOpen(false);
    setTab('invoices');

    await mutateWithOfflineSync({
      table: 'invoices',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        client_id: newInv.client_id,
        client_name: newInv.client_name,
        client_business: newInv.client_business,
        client_email: newInv.client_email,
        invoice_number: newInv.invoice_number,
        invoice_month: newInv.invoice_month,
        due_date: newInv.due_date,
        items: newInv.items,
        total_amount: newInv.total_amount,
        status: 'unpaid',
        notes: newInv.notes,
      },
    });
    success(`Invoice ${invNum} created & saved!`);
  };

  const handleSendInvoiceEmail = async (inv: Invoice, isPaidReceipt: boolean) => {
    if (!inv.client_email) {
      showError('No email saved for this client. Edit the client to add their email first.');
      return;
    }
    openInvoiceEmail(inv, isPaidReceipt, currency);
    if (!isPaidReceipt) {
      const nowISO = new Date().toISOString();
      const next = invoices.map((x) => (x.id === inv.id ? { ...x, sent_at: nowISO } : x));
      setInvoices(next);
      writeCache(invoiceCacheKey, next);
      await mutateWithOfflineSync({
        table: 'invoices',
        action: 'update',
        payload: { sent_at: nowISO },
        match: { id: inv.id },
      });
    }
    success(isPaidReceipt ? 'Paid status email opened — ready to send!' : 'Invoice email opened — ready to send!');
  };

  const markInvoicePaid = async (inv: Invoice) => {
    if (!user || inv.status === 'paid') return;
    const nowISO = new Date().toISOString();
    const nextInvs = invoices.map((x) => (x.id === inv.id ? { ...x, status: 'paid' as const, paid_at: nowISO } : x));
    setInvoices(nextInvs);
    writeCache(invoiceCacheKey, nextInvs);

    await mutateWithOfflineSync({
      table: 'invoices',
      action: 'update',
      payload: { status: 'paid', paid_at: nowISO },
      match: { id: inv.id },
    });

    // Update client's total amount_paid so Business Revenue reflects this paid invoice
    if (inv.client_id && Number(inv.total_amount) > 0) {
      const targetClient = clients.find((c) => c.id === inv.client_id);
      if (targetClient) {
        const newPaid = Number(targetClient.amount_paid) + Number(inv.total_amount);
        const nextClients = clients.map((c) => (c.id === targetClient.id ? { ...c, amount_paid: newPaid, payment_status: 'paid' as const } : c));
        setClients(nextClients);
        writeCache(clientCacheKey, nextClients);
        await mutateWithOfflineSync({
          table: 'clients',
          action: 'update',
          payload: { amount_paid: newPaid, payment_status: 'paid' },
          match: { id: targetClient.id },
        });
      }
    }
    success(`Invoice ${inv.invoice_number} marked PAID & added to Business Balance!`);
  };

  // Business Expenses (Tools, Employees, Outsource) — supports One-Time, Monthly, Pending/Paid, Bank Details & Edit
  const openNewBizExpense = () => {
    setEditingBizExp(null);
    setBizExpTitle('');
    setBizExpCategory('Tools & Software');
    setBizExpFrequency('one_time');
    setBizExpStatus('pending');
    setBizExpBank('');
    setBizExpAmount('');
    setBizExpDate(getTodayISO());
    setBizExpNotes('');
    setBizExpModalOpen(true);
  };

  const openEditBizExpense = (exp: BusinessExpense) => {
    const meta = parseBizExpenseMeta(exp.notes);
    setEditingBizExp(exp);
    setBizExpTitle(exp.title);
    setBizExpCategory(exp.category);
    setBizExpFrequency(meta.frequency);
    setBizExpStatus(meta.payStatus);
    setBizExpBank(meta.bankDetails);
    setBizExpAmount(String(exp.amount));
    setBizExpDate(exp.expense_date);
    setBizExpNotes(meta.cleanNotes);
    setBizExpModalOpen(true);
  };

  const toggleBizExpensePaid = async (exp: BusinessExpense) => {
    const meta = parseBizExpenseMeta(exp.notes);
    const nextStatus = meta.payStatus === 'pending' ? 'paid' : 'pending';
    const nextNotes = encodeBizExpenseNotes(meta.frequency, nextStatus, meta.bankDetails, meta.cleanNotes);
    const updated: BusinessExpense = { ...exp, notes: nextNotes };
    const next = bizExpenses.map((x) => (x.id === exp.id ? updated : x));
    setBizExpenses(next);
    writeCache(bizExpCacheKey, next);
    await mutateWithOfflineSync({
      table: 'business_expenses',
      action: 'update',
      match: { id: exp.id },
      payload: { notes: nextNotes },
    });
    success(`${exp.title} marked as ${nextStatus === 'paid' ? 'PAID' : 'PENDING (Dene Hain)'}!`);
  };

  const copyBankDetails = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      success('Account details copied!');
    } catch {
      showError('Could not copy to clipboard.');
    }
  };

  const handleSaveBizExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(bizExpAmount);
    if (!bizExpTitle.trim() || !numeric || numeric <= 0) {
      showError('Enter expense title and a valid amount.');
      return;
    }
    const encodedNotes = encodeBizExpenseNotes(bizExpFrequency, bizExpStatus, bizExpBank, bizExpNotes);

    if (editingBizExp) {
      const updated: BusinessExpense = {
        ...editingBizExp,
        expense_date: bizExpDate,
        category: bizExpCategory,
        title: bizExpTitle.trim(),
        amount: numeric,
        notes: encodedNotes,
      };
      const next = bizExpenses.map((x) => (x.id === editingBizExp.id ? updated : x));
      setBizExpenses(next);
      writeCache(bizExpCacheKey, next);
      setEditingBizExp(null);
      setBizExpTitle('');
      setBizExpAmount('');
      setBizExpNotes('');
      setBizExpModalOpen(false);

      await mutateWithOfflineSync({
        table: 'business_expenses',
        action: 'update',
        match: { id: editingBizExp.id },
        payload: {
          expense_date: updated.expense_date,
          category: updated.category,
          title: updated.title,
          amount: updated.amount,
          notes: updated.notes,
        },
      });
      success(`Business expense updated: ${updated.title}`);
      return;
    }

    const id = crypto.randomUUID();
    const record: BusinessExpense = {
      id,
      user_id: user.id,
      expense_date: bizExpDate,
      category: bizExpCategory,
      title: bizExpTitle.trim(),
      amount: numeric,
      notes: encodedNotes,
      created_at: new Date().toISOString(),
    };
    const next = [record, ...bizExpenses];
    setBizExpenses(next);
    writeCache(bizExpCacheKey, next);
    setBizExpTitle('');
    setBizExpAmount('');
    setBizExpNotes('');
    setBizExpModalOpen(false);

    await mutateWithOfflineSync({
      table: 'business_expenses',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        expense_date: record.expense_date,
        category: record.category,
        title: record.title,
        amount: record.amount,
        notes: record.notes,
      },
    });
    success(
      `${bizExpFrequency === 'monthly' ? 'Monthly' : 'One-Time'} expense recorded: ${formatCurrency(numeric, currency)}`
    );
  };

  const logMonthlyExpenseAgain = async (exp: BusinessExpense) => {
    if (!user) return;
    const meta = parseBizExpenseMeta(exp.notes);
    const id = crypto.randomUUID();
    const nextNotes = encodeBizExpenseNotes('monthly', 'pending', meta.bankDetails, meta.cleanNotes);
    const record: BusinessExpense = {
      id,
      user_id: user.id,
      expense_date: getTodayISO(),
      category: exp.category,
      title: exp.title,
      amount: Number(exp.amount),
      notes: nextNotes,
      created_at: new Date().toISOString(),
    };
    const next = [record, ...bizExpenses];
    setBizExpenses(next);
    writeCache(bizExpCacheKey, next);
    await mutateWithOfflineSync({
      table: 'business_expenses',
      action: 'insert',
      payload: {
        id,
        user_id: user.id,
        expense_date: record.expense_date,
        category: record.category,
        title: record.title,
        amount: record.amount,
        notes: record.notes,
      },
    });
    success(`Logged monthly expense "${exp.title}" as Pending (Dene Hain)!`);
  };

  const deleteBizExpense = async (id: string) => {
    const deleted = bizExpenses.find((e) => e.id === id);
    const next = bizExpenses.filter((e) => e.id !== id);
    setBizExpenses(next);
    writeCache(bizExpCacheKey, next);
    await mutateWithOfflineSync({ table: 'business_expenses', action: 'delete', match: { id } });
    if (deleted && user) {
      pushUndo(`Delete "${deleted.title}"`, async () => {
        setBizExpenses((prev) => {
          const restored = [deleted, ...prev];
          writeCache(bizExpCacheKey, restored);
          return restored;
        });
        await mutateWithOfflineSync({
          table: 'business_expenses',
          action: 'insert',
          payload: {
            id: deleted.id,
            user_id: user.id,
            expense_date: deleted.expense_date,
            category: deleted.category,
            title: deleted.title,
            amount: deleted.amount,
            notes: deleted.notes,
          },
        });
      });
    }
    success('Business expense removed. (Press Ctrl+Z to Undo)');
  };

  // Shift Remaining Business Balance -> Personal Account (zeros out Business Balance!)
  const handleShiftToPersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const numeric = Number(shiftAmount);
    if (!numeric || numeric <= 0) {
      showError('Enter a valid amount to shift to Personal Account.');
      return;
    }
    const today = getTodayISO();
    const nowISO = new Date().toISOString();

    const bizId = crypto.randomUUID();
    const bizTransfer: BusinessExpense = {
      id: bizId,
      user_id: user.id,
      expense_date: today,
      category: 'Transfer to Personal',
      title: shiftNote.trim() || 'Transferred to Personal Account',
      amount: numeric,
      notes: 'Shifted to Personal Finance',
      created_at: nowISO,
    };
    const nextBiz = [bizTransfer, ...bizExpenses];
    setBizExpenses(nextBiz);
    writeCache(bizExpCacheKey, nextBiz);

    const txId = crypto.randomUUID();
    const txKey = `tx-${user.id}`;
    const personalIn: Transaction = {
      id: txId,
      user_id: user.id,
      type: 'income',
      amount: numeric,
      category: 'From Business Account',
      transaction_date: today,
      payment_method: 'Business Transfer',
      description: shiftNote.trim() || 'Transferred from Business Account',
      created_at: nowISO,
    };
    writeCache(txKey, [personalIn, ...readCache<Transaction[]>(txKey, [])]);

    setShiftModalOpen(false);
    setShiftAmount('');

    await Promise.all([
      mutateWithOfflineSync({
        table: 'business_expenses',
        action: 'insert',
        payload: {
          id: bizId,
          user_id: user.id,
          expense_date: today,
          category: 'Transfer to Personal',
          title: bizTransfer.title,
          amount: numeric,
          notes: bizTransfer.notes,
        },
      }),
      mutateWithOfflineSync({
        table: 'transactions',
        action: 'insert',
        payload: {
          id: txId,
          user_id: user.id,
          type: 'income',
          amount: numeric,
          category: 'From Business Account',
          transaction_date: today,
          payment_method: 'Business Transfer',
          description: personalIn.description,
        },
      }),
    ]);

    pushUndo(`Shift ${formatCurrency(numeric, currency)} to Personal`, async () => {
      setBizExpenses((prev) => {
        const nextList = prev.filter((x) => x.id !== bizId);
        writeCache(bizExpCacheKey, nextList);
        return nextList;
      });
      writeCache(
        txKey,
        readCache<Transaction[]>(txKey, []).filter((x) => x.id !== txId)
      );
      await Promise.all([
        mutateWithOfflineSync({ table: 'business_expenses', action: 'delete', match: { id: bizId } }),
        mutateWithOfflineSync({ table: 'transactions', action: 'delete', match: { id: txId } }),
      ]);
    });
    success(`Shifted ${formatCurrency(numeric, currency)} to your Personal Account! (Ctrl+Z to Undo)`);
  };

  // Clear Available Business Balance to 0 without transferring to Personal Finance
  const handleClearBalanceToZero = async () => {
    if (!user) return;
    const numeric = Number(shiftAmount) || availableBusinessBalance;
    if (!numeric || numeric <= 0) return;
    const today = getTodayISO();
    const nowISO = new Date().toISOString();
    const bizId = crypto.randomUUID();
    const clearEntry: BusinessExpense = {
      id: bizId,
      user_id: user.id,
      expense_date: today,
      category: 'Other',
      title: shiftNote.trim() || 'Balance Cleared to 0',
      amount: numeric,
      notes: 'Cleared Available Business Balance to 0',
      created_at: nowISO,
    };
    const nextBiz = [clearEntry, ...bizExpenses];
    setBizExpenses(nextBiz);
    writeCache(bizExpCacheKey, nextBiz);
    setShiftModalOpen(false);
    setShiftAmount('');
    await mutateWithOfflineSync({
      table: 'business_expenses',
      action: 'insert',
      payload: {
        id: bizId,
        user_id: user.id,
        expense_date: today,
        category: clearEntry.category,
        title: clearEntry.title,
        amount: numeric,
        notes: clearEntry.notes,
      },
    });
    pushUndo('Clear Balance to 0', async () => {
      setBizExpenses((prev) => {
        const nextList = prev.filter((x) => x.id !== bizId);
        writeCache(bizExpCacheKey, nextList);
        return nextList;
      });
      await mutateWithOfflineSync({ table: 'business_expenses', action: 'delete', match: { id: bizId } });
    });
    success('Available Business Balance set to PKR 0! (Ctrl+Z to Undo)');
  };

  const confirmDeleteClient = async () => {
    if (!deleteTarget) return;
    const deleted = deleteTarget;
    const next = clients.filter((c) => c.id !== deleted.id);
    setClients(next);
    writeCache(clientCacheKey, next);
    await mutateWithOfflineSync({ table: 'clients', action: 'delete', match: { id: deleted.id } });
    if (user) {
      pushUndo(`Delete Client "${deleted.name}"`, async () => {
        setClients((prev) => {
          const restored = [deleted, ...prev];
          writeCache(clientCacheKey, restored);
          return restored;
        });
        await mutateWithOfflineSync({
          table: 'clients',
          action: 'insert',
          payload: {
            id: deleted.id,
            user_id: user.id,
            name: deleted.name,
            company: deleted.company,
            email: deleted.email,
            phone: deleted.phone,
            services: deleted.services,
            billing_type: deleted.billing_type,
            project_value: deleted.project_value,
            amount_paid: deleted.amount_paid,
            payment_status: deleted.payment_status,
            status: deleted.status,
            follow_up_date: deleted.follow_up_date,
            notes: deleted.notes,
          },
        });
      });
    }
    success('Client deleted. (Press Ctrl+Z to Undo)');
    setDeleteTarget(null);
  };

  const confirmDeleteInvoice = async () => {
    if (!deleteInvoiceTarget) return;
    const next = invoices.filter((i) => i.id !== deleteInvoiceTarget.id);
    setInvoices(next);
    writeCache(invoiceCacheKey, next);
    await mutateWithOfflineSync({ table: 'invoices', action: 'delete', match: { id: deleteInvoiceTarget.id } });
    success('Invoice deleted.');
    setDeleteInvoiceTarget(null);
  };

  const markOneTimePaid = async (c: Client) => {
    if (!user) return;
    const fullVal = Number(c.project_value) || Number(c.amount_paid);
    const nowISO = new Date().toISOString();
    const updated: Client = {
      ...c,
      amount_paid: fullVal,
      payment_status: 'paid',
      updated_at: nowISO,
    };
    const next = clients.map((x) => (x.id === c.id ? updated : x));
    setClients(next);
    writeCache(clientCacheKey, next);
    await mutateWithOfflineSync({
      table: 'clients',
      action: 'update',
      payload: { amount_paid: fullVal, payment_status: 'paid', updated_at: nowISO },
      match: { id: c.id },
    });
    success(`${c.name} marked as PAID!`);
  };

  // Time range cutoff helper (default: All Time)
  const rangeStartISO = (() => {
    if (timeRange === 'all') return null;
    const d = new Date();
    if (timeRange === '1m') d.setMonth(d.getMonth() - 1);
    else if (timeRange === '3m') d.setMonth(d.getMonth() - 3);
    else if (timeRange === '6m') d.setMonth(d.getMonth() - 6);
    else if (timeRange === '1y') d.setFullYear(d.getFullYear() - 1);
    return d.toISOString().slice(0, 10);
  })();

  const rangeLabel =
    timeRange === 'all'
      ? 'All Time'
      : timeRange === '1m'
        ? 'Last 1 Month'
        : timeRange === '3m'
          ? 'Last 3 Months'
          : timeRange === '6m'
            ? 'Last 6 Months'
            : 'Last 1 Year';

  const filteredInvoicesByRange = rangeStartISO
    ? invoices.filter((inv) => (inv.paid_at || inv.created_at).slice(0, 10) >= rangeStartISO)
    : invoices;

  const filteredBizExpensesByRange = rangeStartISO
    ? bizExpenses.filter((e) => e.expense_date >= rangeStartISO)
    : bizExpenses;

  // Single source of truth for RECEIVED Business In (never counts unpaid/pending & never double-counts)
  const hasPaidInvoiceForClient = (c: Client) =>
    invoices.some(
      (inv) =>
        inv.status === 'paid' &&
        (inv.client_id === c.id ||
          (inv.client_name && inv.client_name.trim().toLowerCase() === c.name.trim().toLowerCase()))
    );

  const receivedRevenueEntries = [
    ...filteredInvoicesByRange
      .filter((inv) => inv.status === 'paid' && Number(inv.total_amount) > 0)
      .map((inv) => ({
        id: `inv-${inv.id}`,
        date: (inv.paid_at || inv.created_at).slice(0, 10),
        title: `${inv.client_business || inv.client_name} (${inv.invoice_number})`,
        category: formatInvoiceMonthLabel(inv.invoice_month),
        amount: Number(inv.total_amount),
        flow: 'in' as const,
      })),
    ...clients
      .filter(
        (c) =>
          (c.payment_status === 'paid' || c.payment_status === 'partial') &&
          Number(c.amount_paid) > 0 &&
          !hasPaidInvoiceForClient(c) &&
          (!rangeStartISO || (c.updated_at || c.created_at).slice(0, 10) >= rangeStartISO)
      )
      .map((c) => ({
        id: `cli-${c.id}`,
        date: (c.updated_at || c.created_at).slice(0, 10),
        title: c.company ? `${c.company} (${c.name})` : c.name,
        category: c.services || 'Client Payment',
        amount: Number(c.amount_paid),
        flow: 'in' as const,
      })),
  ];

  const totalRevenue = receivedRevenueEntries.reduce((s, r) => s + r.amount, 0);

  const totalOperatingExpenses = filteredBizExpensesByRange
    .filter((e) => e.category !== 'Transfer to Personal' && parseBizExpenseMeta(e.notes).payStatus === 'paid')
    .reduce((s, e) => s + Number(e.amount), 0);
  const totalShiftedToPersonal = filteredBizExpensesByRange
    .filter((e) => e.category === 'Transfer to Personal')
    .reduce((s, e) => s + Number(e.amount), 0);
  const availableBusinessBalance = Math.max(0, totalRevenue - totalOperatingExpenses - totalShiftedToPersonal);
  const monthlyClientsCount = clients.filter((c) => c.billing_type === 'monthly' && c.status === 'active').length;

  const visibleBizExpenses = filteredBizExpensesByRange.filter((e) => {
    if (paymentFilter === 'all') return true;
    const isPaid = e.category === 'Transfer to Personal' || parseBizExpenseMeta(e.notes).payStatus === 'paid';
    return paymentFilter === 'paid' ? isPaid : !isPaid;
  });

  const isClientCurrentlyPaid = (c: Client) => {
    if (c.billing_type === 'monthly') {
      return isClientPaidForMonth(c.id, getBillMonth(c.id));
    }
    return c.payment_status === 'paid' || (Number(c.project_value) > 0 && Number(c.amount_paid) >= Number(c.project_value));
  };

  const visibleClients = clients.filter((c) => {
    if (paymentFilter === 'all') return true;
    const paid = isClientCurrentlyPaid(c);
    return paymentFilter === 'paid' ? paid : !paid;
  });

  const visibleInvoices = filteredInvoicesByRange.filter((inv) => {
    if (paymentFilter === 'all') return true;
    return paymentFilter === 'paid' ? inv.status === 'paid' : inv.status !== 'paid';
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Business, Clients &amp; Invoices</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-atlas-muted">
            Client revenue, business expenses (tools, employees, outsource), PDF invoices &amp; shift profit to Personal Account.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 transition hover:bg-amber-500 hover:text-white dark:text-amber-300"
              title={`Undo: ${undoStack[0].label} (Ctrl+Z)`}
            >
              <Undo2 className="h-4 w-4" /> Undo (Ctrl+Z)
            </button>
          )}
          <button
            onClick={() => {
              setSummaryFlowFilter('all');
              setSummaryModalOpen(true);
            }}
            className="atlas-btn-secondary"
          >
            <BarChart3 className="h-4 w-4 text-sky-600" /> Summary
          </button>
          <button onClick={openNewBizExpense} className="atlas-btn-secondary">
            <TrendingDown className="h-4 w-4 text-rose-500" /> + Business Expense
          </button>
          <button onClick={() => openInvoiceBuilder()} className="atlas-btn-secondary">
            <FileText className="h-4 w-4 text-sky-600" /> Create Invoice
          </button>
          <button onClick={openNewClient} className="atlas-btn-primary">
            <Plus className="h-4 w-4" /> Add Client
          </button>
        </div>
      </div>

      {/* Time Range Filter Bar (Default: All Time) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: 'All Time' },
            { id: '1m' as const, label: '1 Month' },
            { id: '3m' as const, label: '3 Months' },
            { id: '6m' as const, label: '6 Months' },
            { id: '1y' as const, label: '1 Year' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTimeRange(opt.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                timeRange === opt.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'border border-sky-950/10 bg-white text-slate-600 hover:bg-sky-50 dark:border-slate-800 dark:bg-atlas-card dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-medium text-slate-500 dark:text-atlas-muted">
          Showing: <strong>{rangeLabel}</strong>
        </span>
      </div>

      {/* Business Account Balance & Shift to Personal Banner */}
      <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-[#033A6B] via-[#0274BD] to-[#2596FF] p-5 text-white shadow-glow">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                Available Business Balance
              </p>
              <button
                type="button"
                onClick={toggleHideBalance}
                className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm transition hover:bg-white/25"
                title={hideBalance ? 'Show Balance' : 'Hide Balance'}
              >
                {hideBalance ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {hideBalance ? 'Show' : 'Hide'}
              </button>
            </div>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight">
              {mask(formatCurrency(availableBusinessBalance, currency))}
            </h2>
            <p className="mt-1 text-xs text-sky-100/90">
              Revenue In: {mask(formatCurrency(totalRevenue, currency))} • Expenses Out:{' '}
              {mask(formatCurrency(totalOperatingExpenses, currency))} • Shifted to Personal:{' '}
              {mask(formatCurrency(totalShiftedToPersonal, currency))}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSummaryFlowFilter('in');
                setSummaryModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/25"
            >
              ↓ Business In
            </button>
            <button
              type="button"
              onClick={() => {
                setSummaryFlowFilter('out');
                setSummaryModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/25"
            >
              ↑ Business Out
            </button>
            <button
              onClick={() => {
                setShiftAmount(String(availableBusinessBalance));
                setShiftModalOpen(true);
              }}
              disabled={availableBusinessBalance <= 0}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0284C7] shadow-sm transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowRightLeft className="h-4 w-4" /> Shift to Personal Account
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Clients', val: String(clients.length), cls: '' },
          { label: 'Active Monthly Retainers', val: String(monthlyClientsCount), cls: 'text-sky-600 dark:text-sky-400' },
          { label: 'Business Expenses Out', val: mask(formatCurrency(totalOperatingExpenses, currency)), cls: 'text-rose-500' },
          { label: 'Shifted to Personal', val: mask(formatCurrency(totalShiftedToPersonal, currency)), cls: 'text-sky-700 dark:text-sky-300' },
        ].map((kpi) => (
          <div key={kpi.label} className="atlas-card p-4">
            <p className="text-xs text-slate-500 dark:text-atlas-muted">{kpi.label}</p>
            <p className={`mt-1 text-xl font-bold ${kpi.cls}`}>{kpi.val}</p>
          </div>
        ))}
      </div>

      {/* Tabs + Payment Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab('clients')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'clients' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
            }`}
          >
            Clients ({visibleClients.length})
          </button>
          <button
            onClick={() => setTab('invoices')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'invoices' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
            }`}
          >
            Invoices ({visibleInvoices.length})
          </button>
          <button
            onClick={() => setTab('expenses')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'expenses' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
            }`}
          >
            Business Expenses &amp; Transfers ({visibleBizExpenses.length})
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-sky-950/10 bg-white p-1 dark:border-slate-800 dark:bg-atlas-card">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'unpaid' as const, label: 'Pending' },
            { id: 'paid' as const, label: 'Paid ✓' },
          ].map((pf) => (
            <button
              key={pf.id}
              type="button"
              onClick={() => setPaymentFilter(pf.id)}
              className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition ${
                paymentFilter === pf.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-sky-700 dark:text-slate-300'
              }`}
            >
              {pf.label}
            </button>
          ))}
        </div>
      </div>

      {/* CLIENTS TAB */}
      {tab === 'clients' &&
        (visibleClients.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title={clients.length === 0 ? 'No clients yet' : `No ${paymentFilter} clients`}
            description={
              clients.length === 0
                ? 'Add a Monthly or One-Time client to track payments and generate PDF invoices.'
                : 'Switch status filter to All to view all your clients.'
            }
            actionLabel={clients.length === 0 ? 'Add Client' : 'Show All Clients'}
            onAction={() => (clients.length === 0 ? openNewClient() : setPaymentFilter('all'))}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleClients.map((c) => {
              const isMonthly = c.billing_type === 'monthly';
              const billMonth = getBillMonth(c.id);
              const paidSelectedMonth = isMonthly && isClientPaidForMonth(c.id, billMonth);
              const pending = Math.max(0, Number(c.project_value) - Number(c.amount_paid));
              const isOneTimePaid = !isMonthly && (c.payment_status === 'paid' || (Number(c.project_value) > 0 && pending === 0));

              return (
                <div key={c.id} className="atlas-card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold">{c.name}</h3>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              isMonthly
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                                : 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                            }`}
                          >
                            {isMonthly && <Repeat className="h-3 w-3" />}
                            {isMonthly ? 'Monthly' : 'One-Time'}
                          </span>
                          {c.status === 'completed' && (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              Project Ended
                            </span>
                          )}
                        </div>
                        {c.company && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                            <Building2 className="h-3.5 w-3.5" /> {c.company}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditClient(c)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-50 hover:text-sky-600"
                          title="Edit client"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(c)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                          title="Delete client"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {c.services && <p className="mt-2 text-xs text-slate-500 dark:text-atlas-muted">{c.services}</p>}

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-sky-50/50 p-3 text-xs dark:bg-atlas-secondary">
                      <div>
                        <span className="text-slate-500">{isMonthly ? 'Monthly Fee' : 'Project Value'}</span>
                        <p className="font-bold">{mask(formatCurrency(Number(c.project_value), currency))}</p>
                      </div>
                      <div>
                        {isMonthly ? (
                          <>
                            <span className="text-[11px] text-slate-500">
                              {formatInvoiceMonthLabel(billMonth)} • Day {getBillDay(c.id)}
                            </span>
                            <div className="mt-1">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  paidSelectedMonth
                                    ? 'bg-[#0284C7] text-white'
                                    : 'bg-amber-500 text-white'
                                }`}
                              >
                                {paidSelectedMonth ? 'Paid ✓' : 'Pending'}
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-500">{isOneTimePaid ? 'Status' : 'Pending'}</span>
                            <div className="mt-1 flex items-center gap-1.5">
                              {isOneTimePaid ? (
                                <span className="inline-block rounded-full bg-[#0284C7] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                                  Paid ✓
                                </span>
                              ) : (
                                <span className="font-bold text-amber-600 dark:text-amber-400">
                                  {mask(formatCurrency(pending, currency))}
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
                      {c.email && <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> {c.email}</span>}
                      {c.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {c.phone}</span>}
                      {c.follow_up_date && <span className="flex items-center gap-1 text-sky-600"><Calendar className="h-3 w-3" /> Follow-up: {c.follow_up_date}</span>}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-sky-950/10 pt-3 dark:border-slate-800">
                    <button onClick={() => openInvoiceBuilder(c, isMonthly ? billMonth : undefined)} className="atlas-btn-secondary py-1.5 text-xs">
                      <FileText className="h-3.5 w-3.5" /> Invoice
                    </button>
                    {isMonthly && c.status !== 'completed' && !paidSelectedMonth && (
                      <button onClick={() => markMonthlyPaid(c, billMonth)} className="atlas-btn-primary py-1.5 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark {formatInvoiceMonthLabel(billMonth).split(' ')[0]} Paid
                      </button>
                    )}
                    {!isMonthly && !isOneTimePaid && (
                      <button onClick={() => markOneTimePaid(c)} className="atlas-btn-primary py-1.5 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                      </button>
                    )}
                    {c.status !== 'completed' && (
                      <button
                        onClick={() => endClientProject(c)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                      >
                        <XCircle className="h-3.5 w-3.5" /> End Project
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* INVOICES TAB */}
      {tab === 'invoices' &&
        (visibleInvoices.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={invoices.length === 0 ? 'No invoices generated yet' : `No ${paymentFilter} invoices in ${rangeLabel}`}
            description="Create a clean PDF invoice with your NayaPay account details (03302079066 — Muhammad Ammar Fakhar)."
            actionLabel="Create Invoice"
            onAction={() => openInvoiceBuilder()}
          />
        ) : (
          <div className="space-y-3">
            {visibleInvoices.map((inv) => {
              const isPaid = inv.status === 'paid';
              return (
                <div key={inv.id} className="atlas-card flex flex-wrap items-center justify-between gap-4 p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{inv.invoice_number}</span>
                      <span className="text-sm font-semibold text-sky-700 dark:text-sky-400">
                        {inv.client_business || inv.client_name}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          isPaid ? 'bg-sky-500/15 text-sky-600' : 'bg-amber-500/15 text-amber-700'
                        }`}
                      >
                        {isPaid ? 'PAID' : 'UNPAID'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Month: <strong>{formatInvoiceMonthLabel(inv.invoice_month)}</strong>
                      {inv.due_date ? <> • Due: <strong className="text-amber-700 dark:text-amber-400">{inv.due_date}</strong></> : null} • Total:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {formatCurrency(Number(inv.total_amount), currency)}
                      </strong>
                      {inv.client_email ? ` • ${inv.client_email}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => openEditInvoice(inv)}
                      className="atlas-btn-secondary py-1.5 text-xs"
                      title="Edit invoice"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => downloadInvoicePDF(inv, currency)}
                      className="atlas-btn-secondary py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" /> {isPaid ? 'Paid PDF' : 'PDF'}
                    </button>

                    {!isPaid ? (
                      <>
                        <button
                          onClick={() => handleSendInvoiceEmail(inv, false)}
                          className="atlas-btn-secondary py-1.5 text-xs"
                        >
                          <Send className="h-3.5 w-3.5" /> Send Invoice Email
                        </button>
                        <button
                          onClick={() => markInvoicePaid(inv)}
                          className="atlas-btn-primary py-1.5 text-xs"
                        >
                          <CheckSquare className="h-3.5 w-3.5" /> Payment Completed
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleSendInvoiceEmail(inv, true)}
                        className="atlas-btn-primary py-1.5 text-xs"
                      >
                        <Mail className="h-3.5 w-3.5" /> Send Paid Status Email
                      </button>
                    )}

                    <button
                      onClick={() => setDeleteInvoiceTarget(inv)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500"
                      title="Delete invoice"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* BUSINESS EXPENSES & TRANSFERS TAB */}
      {tab === 'expenses' &&
        (visibleBizExpenses.length === 0 ? (
          <EmptyState
            icon={TrendingDown}
            title={`No business expenses or transfers in ${rangeLabel}`}
            description="Log one-time or monthly tools, employee salaries, outsource charges, or shift your business profit to your Personal Account."
            actionLabel="+ Business Expense"
            onAction={openNewBizExpense}
          />
        ) : (
          <div className="atlas-card divide-y divide-sky-950/10 p-5 dark:divide-slate-800">
            {visibleBizExpenses.map((e) => {
              const isShift = e.category === 'Transfer to Personal';
              const meta = parseBizExpenseMeta(e.notes);
              const isPending = !isShift && meta.payStatus === 'pending';
              return (
                <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold">{e.title}</p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          isShift
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {e.category}
                      </span>
                      {!isShift && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            meta.frequency === 'monthly'
                              ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-atlas-secondary dark:text-slate-300'
                          }`}
                        >
                          {meta.frequency === 'monthly' && <Repeat className="h-2.5 w-2.5" />}
                          {meta.frequency === 'monthly' ? 'Monthly' : 'One-Time'}
                        </span>
                      )}
                      {!isShift && (
                        <button
                          type="button"
                          onClick={() => toggleBizExpensePaid(e)}
                          title="Click to toggle Paid / Pending"
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase shadow-sm transition ${
                            isPending
                              ? 'bg-amber-500 text-white hover:bg-amber-600'
                              : 'bg-[#0284C7] text-white hover:bg-sky-700'
                          }`}
                        >
                          {isPending ? 'Pending' : 'Paid ✓'}
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {e.expense_date} {meta.cleanNotes && `• ${meta.cleanNotes}`}
                    </p>
                    {meta.bankDetails && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-sky-500/20 bg-sky-50/70 px-2.5 py-1 text-[11px] font-medium text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300">
                        <Landmark className="h-3 w-3 shrink-0" />
                        <span>{meta.bankDetails}</span>
                        <button
                          type="button"
                          onClick={() => copyBankDetails(meta.bankDetails)}
                          className="ml-1 rounded p-0.5 text-sky-600 hover:bg-sky-200/60 dark:text-sky-400"
                          title="Copy account details"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-bold ${
                        isShift
                          ? 'text-sky-600 dark:text-sky-400'
                          : isPending
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      -{mask(formatCurrency(Number(e.amount), currency))}
                    </span>
                    {isPending && (
                      <button
                        onClick={() => toggleBizExpensePaid(e)}
                        className="rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-600 hover:text-white dark:text-sky-300"
                        title="Mark Expense Paid"
                      >
                        Mark Paid
                      </button>
                    )}
                    {!isShift && meta.frequency === 'monthly' && (
                      <button
                        onClick={() => logMonthlyExpenseAgain(e)}
                        className="rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-600 hover:text-white dark:text-sky-300"
                        title="Log this monthly expense again for today"
                      >
                        + Log Month
                      </button>
                    )}
                    {!isShift && (
                      <button
                        onClick={() => openEditBizExpense(e)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-sky-500/15 hover:text-sky-600"
                        title="Edit Expense"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => deleteBizExpense(e.id)} className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500" title="Delete Expense">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* Business Financial Summary Modal */}
      <Modal
        open={summaryModalOpen}
        onClose={() => setSummaryModalOpen(false)}
        title="Business Money Summary"
        subtitle="Complete overview of all money received, expenses paid, and transfers to Personal Account."
        maxWidth="max-w-2xl"
      >
        {(() => {
          const inEntries = receivedRevenueEntries;

          const outEntries = filteredBizExpensesByRange
            .filter((e) => e.category === 'Transfer to Personal' || parseBizExpenseMeta(e.notes).payStatus === 'paid')
            .map((e) => ({
              id: `exp-${e.id}`,
              date: e.expense_date,
              title: e.title,
              category: e.category,
              amount: Number(e.amount),
              flow: 'out' as const,
            }));

          const combinedLedger = [...inEntries, ...outEntries].sort((a, b) => b.date.localeCompare(a.date));
          const shownLedger =
            summaryFlowFilter === 'all'
              ? combinedLedger
              : combinedLedger.filter((row) => row.flow === summaryFlowFilter);

          const categoryTotals: Record<string, number> = {};
          bizExpenses
            .filter((e) => e.category !== 'Transfer to Personal')
            .forEach((e) => {
              categoryTotals[e.category] = (categoryTotals[e.category] || 0) + Number(e.amount);
            });

          return (
            <div className="space-y-5">
              {/* Top 4 Numbers */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-sky-500/10 p-3">
                  <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">Total Aaye (In)</p>
                  <p className="mt-1 text-base font-extrabold text-sky-700 dark:text-sky-300">
                    +{formatCurrency(totalRevenue, currency)}
                  </p>
                </div>
                <div className="rounded-xl bg-rose-500/10 p-3">
                  <p className="text-[11px] font-semibold text-rose-600">Expenses (Out)</p>
                  <p className="mt-1 text-base font-extrabold text-rose-600">
                    -{formatCurrency(totalOperatingExpenses, currency)}
                  </p>
                </div>
                <div className="rounded-xl bg-sky-500/10 p-3">
                  <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">To Personal</p>
                  <p className="mt-1 text-base font-extrabold text-sky-700 dark:text-sky-300">
                    -{formatCurrency(totalShiftedToPersonal, currency)}
                  </p>
                </div>
                <div className="rounded-xl bg-gradient-to-br from-[#0284C7] to-[#2596FF] p-3 text-white">
                  <p className="text-[11px] font-semibold text-[#D9F99D]">Net Remaining</p>
                  <p className="mt-1 text-base font-extrabold">{formatCurrency(availableBusinessBalance, currency)}</p>
                </div>
              </div>

              {/* Expense Breakdown by Category */}
              {Object.keys(categoryTotals).length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Business Expenses Breakdown
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(categoryTotals).map(([cat, amt]) => (
                      <span
                        key={cat}
                        className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
                      >
                        {cat}: {formatCurrency(amt, currency)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Money In / Money Out Ledger (Current & Past) */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {summaryFlowFilter === 'in'
                      ? `Business In — Paise Kahan Se Aaye (${inEntries.length})`
                      : summaryFlowFilter === 'out'
                        ? `Business Out — Paise Kahan Gaye (${outEntries.length})`
                        : `Complete History — Current & Past (${combinedLedger.length})`}
                  </p>
                  <div className="inline-flex rounded-xl border border-sky-950/10 bg-slate-50 p-1 dark:border-slate-800 dark:bg-atlas-secondary">
                    {[
                      { id: 'all' as const, label: 'All' },
                      { id: 'in' as const, label: 'Business In' },
                      { id: 'out' as const, label: 'Business Out' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSummaryFlowFilter(f.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          summaryFlowFilter === f.id
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-sky-700 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                {shownLedger.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-500 dark:bg-atlas-secondary">
                    No {summaryFlowFilter === 'in' ? 'Business In' : summaryFlowFilter === 'out' ? 'Business Out' : 'business'} entries recorded yet.
                  </p>
                ) : (
                  <div className="max-h-72 divide-y divide-sky-950/10 overflow-y-auto rounded-xl border border-sky-950/10 px-3 dark:divide-slate-800 dark:border-slate-800">
                    {shownLedger.map((row) => (
                      <div key={row.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                        <div>
                          <p className="font-semibold">{row.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {row.date} • {row.category}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-bold ${
                            row.flow === 'in' ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {row.flow === 'in' ? '+' : '-'}
                          {formatCurrency(row.amount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Add / Edit Business Expense Modal */}
      <Modal
        open={bizExpModalOpen}
        onClose={() => {
          setBizExpModalOpen(false);
          setEditingBizExp(null);
        }}
        title={editingBizExp ? 'Edit Business Expense' : 'Add Business Expense'}
        subtitle="Deducts directly from your Business Balance (Tools, Employees, Outsource)."
      >
        <form onSubmit={handleSaveBizExpense} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setBizExpFrequency('one_time')}
              className={`rounded-xl py-2.5 text-xs font-semibold transition ${
                bizExpFrequency === 'one_time' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
              }`}
            >
              One-Time Expense
            </button>
            <button
              type="button"
              onClick={() => setBizExpFrequency('monthly')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                bizExpFrequency === 'monthly' ? 'bg-sky-600 text-white shadow-sm' : 'atlas-btn-secondary'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" /> Monthly Expense
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select
                value={bizExpCategory}
                onChange={(e) => setBizExpCategory(e.target.value as BusinessExpense['category'])}
                className="atlas-input"
              >
                <option value="Tools & Software">Tools &amp; Software</option>
                <option value="Employee Salary">Employee Salary</option>
                <option value="Outsource Project">Outsource Project</option>
                <option value="Marketing / Ads">Marketing / Ads</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" required value={bizExpDate} onChange={(e) => setBizExpDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Description / Who Paid</label>
              <input required value={bizExpTitle} onChange={(e) => setBizExpTitle(e.target.value)} className="atlas-input" placeholder="e.g. Ahrefs Tool, Dev Salary, Logo Outsource" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Amount ({currency})</label>
              <input type="number" required min={1} value={bizExpAmount} onChange={(e) => setBizExpAmount(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Payment Status</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBizExpStatus('pending')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  bizExpStatus === 'pending'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'atlas-btn-secondary'
                }`}
              >
                Pending (Dene Hain)
              </button>
              <button
                type="button"
                onClick={() => setBizExpStatus('paid')}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  bizExpStatus === 'paid'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'atlas-btn-secondary'
                }`}
              >
                Paid ✓ (De Diye)
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium">
              <Landmark className="h-3.5 w-3.5 text-sky-600" /> Bank / Account Details (optional)
            </label>
            <input
              value={bizExpBank}
              onChange={(e) => setBizExpBank(e.target.value)}
              className="atlas-input"
              placeholder="e.g. Meezan Bank / NayaPay / SadaPay — Account Title — Account No / IBAN"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes (optional)</label>
            <input value={bizExpNotes} onChange={(e) => setBizExpNotes(e.target.value)} className="atlas-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setBizExpModalOpen(false);
                setEditingBizExp(null);
              }}
              className="atlas-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="atlas-btn-primary">
              {editingBizExp ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Shift Business Balance -> Personal Account Modal */}
      <Modal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title="Shift Balance to Personal Account"
        subtitle={`Available Business Balance: ${formatCurrency(availableBusinessBalance, currency)}. Shifting the full amount brings Business Balance to 0 and adds it to Personal Finance (Money In).`}
      >
        <form onSubmit={handleShiftToPersonal} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Amount to Shift ({currency})</label>
            <input
              type="number"
              required
              min={1}
              max={availableBusinessBalance || undefined}
              value={shiftAmount}
              onChange={(e) => setShiftAmount(e.target.value)}
              className="atlas-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transfer Note</label>
            <input value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} className="atlas-input" />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setShiftModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button
              type="button"
              onClick={handleClearBalanceToZero}
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 transition hover:bg-amber-500 hover:text-white dark:text-amber-300"
            >
              Clear to 0 Only
            </button>
            <button type="submit" className="atlas-btn-primary">
              <ArrowRightLeft className="h-4 w-4" /> Shift to Personal
            </button>
          </div>
        </form>
      </Modal>

      {/* Client Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Client' : 'Add Client'}>
        <form onSubmit={handleSaveClient} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setBillingType('monthly')}
              className={`rounded-xl py-2.5 text-xs font-semibold ${
                billingType === 'monthly' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
              }`}
            >
              Monthly Client (Recurring)
            </button>
            <button
              type="button"
              onClick={() => setBillingType('one_time')}
              className={`rounded-xl py-2.5 text-xs font-semibold ${
                billingType === 'one_time' ? 'bg-sky-600 text-white' : 'atlas-btn-secondary'
              }`}
            >
              One-Time Payment
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Client Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Client Business Name</label>
              <input value={company} onChange={(e) => setCompany(e.target.value)} className="atlas-input" placeholder="Shown on invoice header" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Email (for sending invoices)</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Services</label>
            <input value={services} onChange={(e) => setServices(e.target.value)} className="atlas-input" placeholder="Web Development, Management, Ads..." />
          </div>
          {billingType === 'monthly' && (() => {
            const [yStr, mStr] = (clientFormMonth || currentMonth).split('-');
            const selectedYr = Number(yStr) || new Date().getFullYear();
            const selectedMo = Number(mStr) || new Date().getMonth() + 1;
            const monthNames = [
              'January', 'February', 'March', 'April', 'May', 'June',
              'July', 'August', 'September', 'October', 'November', 'December',
            ];
            const years = [selectedYr - 1, selectedYr, selectedYr + 1, selectedYr + 2];
            return (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium">Billing Month</label>
                  <select
                    value={selectedMo}
                    onChange={(e) =>
                      setClientFormMonth(`${selectedYr}-${String(Number(e.target.value)).padStart(2, '0')}`)
                    }
                    className="atlas-input"
                  >
                    {monthNames.map((mn, idx) => (
                      <option key={mn} value={idx + 1}>
                        {mn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Date (Day)</label>
                  <select
                    value={clientFormDay}
                    onChange={(e) => setClientFormDay(Number(e.target.value))}
                    className="atlas-input"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Year</label>
                  <select
                    value={selectedYr}
                    onChange={(e) =>
                      setClientFormMonth(`${Number(e.target.value)}-${String(selectedMo).padStart(2, '0')}`)
                    }
                    className="atlas-input"
                  >
                    {years.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">
                {billingType === 'monthly' ? `Monthly Rate (${currency})` : `Project Value (${currency})`}
              </label>
              <input type="number" min={0} value={projectValue} onChange={(e) => setProjectValue(Number(e.target.value))} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Amount Paid So Far ({currency})</label>
              <input type="number" min={0} value={amountPaid} onChange={(e) => setAmountPaid(Number(e.target.value))} className="atlas-input" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Status</label>
              <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as Client['payment_status'])} className="atlas-input">
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Project Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as Client['status'])} className="atlas-input">
                <option value="lead">Lead</option>
                <option value="active">Active</option>
                <option value="completed">Project Ended</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Follow-up Date</label>
              <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className="atlas-input" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="atlas-input" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="atlas-btn-secondary">Cancel</button>
            <button type="submit" className="atlas-btn-primary">{editing ? 'Update Client' : 'Save Client'}</button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={invoiceModalOpen}
        onClose={() => {
          setInvoiceModalOpen(false);
          setEditingInvoice(null);
        }}
        title={editingInvoice ? `Edit Invoice (${editingInvoice.invoice_number})` : 'Create Client Invoice'}
        subtitle="Generates a downloadable PDF invoice with your NayaPay payment details."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Select Saved Client</label>
              <select
                value={invClientId}
                onChange={(e) => handleSelectInvoiceClient(e.target.value)}
                className="atlas-input"
              >
                <option value="">-- Choose client or type below --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company ? `${c.company} (${c.name})` : c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Invoice &amp; Payment Month</label>
              <input type="month" required value={invMonth} onChange={(e) => setInvMonth(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Due Date</label>
              <input type="date" required value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className="atlas-input" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Recipient Business Name</label>
              <input
                required
                value={invClientBusiness}
                onChange={(e) => setInvClientBusiness(e.target.value)}
                className="atlas-input"
                placeholder="Client Business Name"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Client Name</label>
              <input required value={invClientName} onChange={(e) => setInvClientName(e.target.value)} className="atlas-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Client Email</label>
              <input type="email" value={invClientEmail} onChange={(e) => setInvClientEmail(e.target.value)} className="atlas-input" />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">Payment Items</label>
              <button
                type="button"
                onClick={() => setInvItems([...invItems, { description: '', amount: 0 }])}
                className="text-xs font-semibold text-sky-600 hover:underline"
              >
                + Add Item
              </button>
            </div>
            {invItems.map((it, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  required
                  value={it.description}
                  onChange={(e) =>
                    setInvItems(invItems.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))
                  }
                  placeholder="Service / Milestone description"
                  className="atlas-input flex-1"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={it.amount || ''}
                  onChange={(e) =>
                    setInvItems(invItems.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) } : x)))
                  }
                  placeholder={currency}
                  className="atlas-input w-32"
                />
                {invItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setInvItems(invItems.filter((_, i) => i !== idx))}
                    className="rounded-xl px-2 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Embedded Payment Details Preview */}
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 text-xs">
            <p className="font-bold text-sky-700 dark:text-sky-400">Payment Details Included on Invoice:</p>
            <p className="mt-1">
              <strong>Account Holder:</strong> {PAYMENT_ACCOUNT.accountTitle} •{' '}
              <strong>Account:</strong> {PAYMENT_ACCOUNT.bankName} •{' '}
              <strong>Number:</strong> {PAYMENT_ACCOUNT.accountNumber}
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Notes (optional)</label>
            <input value={invNotes} onChange={(e) => setInvNotes(e.target.value)} className="atlas-input" placeholder="Thank you for your business!" />
          </div>

          <div className="flex items-center justify-between border-t border-sky-950/10 pt-4 dark:border-slate-800">
            <p className="text-sm font-bold">
              Total: {formatCurrency(invItems.reduce((s, it) => s + Number(it.amount || 0), 0), currency)}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setInvoiceModalOpen(false);
                  setEditingInvoice(null);
                }}
                className="atlas-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="atlas-btn-primary">
                {editingInvoice ? 'Update Invoice' : 'Save Invoice'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteClient}
        title="Delete Client"
        message={`Delete client "${deleteTarget?.name}"?`}
      />

      <ConfirmDialog
        open={Boolean(deleteInvoiceTarget)}
        onClose={() => setDeleteInvoiceTarget(null)}
        onConfirm={confirmDeleteInvoice}
        title="Delete Invoice"
        message={`Delete invoice "${deleteInvoiceTarget?.invoice_number}"?`}
      />
    </div>
  );
};
