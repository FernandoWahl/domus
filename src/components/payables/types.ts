// Tipos compartilhados da tela A pagar (view + modais em src/components/payables).
import type { AmortizationSystem, ChargeRule, FineMode, PayableKind, PayableSummary } from '@/utils/payables';

export interface PayableItemRow {
  id: string;
  description: string | null;
  amount: number;
  due_date: string | null;
  position: number;
  installment_number: number | null;
  amortization: number | null;
  interest: number | null;
  insurance: number | null;
  admin_fee: number | null;
  correction?: number | null;
  payable_payments: { amount: number }[];
}

export interface FinancingRow {
  bank: string | null;
  contract_number: string | null;
  system: AmortizationSystem;
  annual_rate: number;
  indexer: 'tr' | 'ipca' | 'none';
  reference_balance: number;
  reference_date: string;
  remaining_months: number;
  due_day: number;
  insurance_monthly: number;
  admin_fee_monthly: number;
}

export interface PayableRow {
  id: string;
  creditor: string;
  description: string | null;
  category_id: string | null;
  kind: PayableKind;
  reference: string | null;
  notes: string | null;
  in_cashflow: boolean;
  payment_account_id: string | null;
  fine_mode: FineMode;
  fine_pct: number;
  fine_cap_pct: number | null;
  interest_monthly_pct: number;
  payable_items: PayableItemRow[];
  payable_financing: FinancingRow | null;
}

export interface PayableCard {
  id: string;
  creditor: string;
  subtitle: string;
  kind: PayableKind;
  categoryName: string | null;
  summary: PayableSummary;
  rule: ChargeRule;
  // Multa + juros estimados se pagar hoje, por item vencido.
  chargesToday: Record<string, number>;
  chargesTotal: number;
  pct: number;
  visibleItems: PayableSummary['items'];
  hiddenCount: number;
  // Financiamento: saldo devedor atual (RPC), parcelas em aberto, quitação prevista.
  financing: { balance: number | null; remaining: number; lastDue: string | null } | null;
  raw: PayableRow;
}

export interface Option { id: string; label: string }

/** Conta para o seletor padrão (AccountPicker): nome, logo da instituição e arquivada. */
export interface AccountOption extends Option {
  name: string;
  archived?: boolean;
  institutions?: { logo_base64?: string | null } | null;
}
