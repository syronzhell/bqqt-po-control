export type View = "stock" | "overview" | "batches" | "orders" | "finance" | "activity" | "generate" | "settings" | "menu";

export type ActivityItem = {
  id: string;
  timestamp: string;
  type: "ORDER" | "FINANCE" | "BATCH" | "IMPORT" | "SYSTEM";
  title: string;
  detail: string;
  batch?: number | string;
  referenceId?: string;
  source?: string;
};

export type Batch = {
  id: string;
  number: number | string;
  name: string;
  status: string;
  orders: number;
  items: number;
  formUrl: string;
  editFormUrl?: string;
  sheetUrl: string;
  color: string;
  note?: string;
  sourceMode?: "LEGACY_READ_ONLY" | "MASTER";
};

export type OrderItem = {
  id?: string;
  article: string;
  size: string;
  qty: number;
  stockType?: "PO" | "READY_STOCK";
  priceIdr?: number;
  priceUsd?: number;
};

export type Product = {
  id: string;
  batch: number;
  article: string;
  priceIdr: number;
  priceUsd: number;
  sizes: string[];
};

export type Order = {
  id: string;
  batch: number;
  batchLabel?: string;
  batchGroup?: string;
  source: "FORM" | "MANUAL" | "MANUAL LAMA";
  row?: number;
  sourceKey?: string;
  createdAt?: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  country: string;
  article: string;
  size: string;
  qty: number;
  shipping: string;
  note: string;
  shipmentNote?: string;
  shippingPaid?: boolean;
  shippingPaidAt?: string;
  items: OrderItem[];
  legacyLocked: boolean;
  hasOverride?: boolean;
  labelUrl?: string;
  proofUrl?: string;
};

export type RecapItem = {
  article: string;
  M?: number;
  L?: number;
  XL?: number;
  XXL?: number;
  XXXL?: number;
  OTHER?: number;
  total: number;
};

export type FinanceTransaction = {
  id: string;
  date: string;
  batch: number | string;
  label: string;
  type: string;
  currency: "IDR" | "USD";
  idrIn: number;
  idrOut: number;
  usdGross: number;
  fee: number;
  usdOut: number;
  status: string;
  holdUntil?: string;
  paymentMethod?: string;
  orderId?: string;
  note?: string;
  correctedAt?: string;
  legacyLocked?: boolean;
};

export type FinanceSummary = {
  batch: number | string;
  idrIncome: number;
  idrExpense: number;
  usdGross: number;
  paypalFee: number;
  usdOut: number;
  usdNet: number;
  idrBalance: number;
  usdBalance: number;
  usdHeld: number;
  usdAvailable: number;
  transactions: FinanceTransaction[];
};

export type FinanceSettings = {
  usdIdrRate: number;
};

export type Snapshot = {
  ok: boolean;
  mode: "demo" | "live";
  generatedAt: string;
  activeBatch: number;
  batches: Batch[];
  orders: Order[];
  ordersAll?: Order[];
  products: Product[];
  recap: RecapItem[];
  finance: FinanceSummary;
  financeAll: FinanceSummary;
  financeSettings: FinanceSettings;
  activity: ActivityItem[];
  productSync?: {
    added: number;
    message: string;
  };
  deferred?: {
    ordersAll: boolean;
    financeAll: boolean;
  };
  connection: {
    configured: boolean;
    masterIndexUrl: string;
    message: string;
    legacyReadOnly: boolean;
    cutoverAt?: string;
  };
};
