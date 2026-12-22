import { sql } from "drizzle-orm";
import {
  boolean, check, customType, date, foreignKey, index, integer, jsonb, numeric, pgTable,
  primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

/*
 * Regras do modelo:
 * - Dinheiro é sempre inteiro em cêntimos (`*_cents`). Preços unitários têm 4 casas decimais.
 * - Todas as tabelas de negócio têm `org_id`, RLS forçada (ver drizzle/*_rls.sql) e chaves
 *   estrangeiras compostas (org_id, id): uma linha nunca aponta para dados de outra organização.
 * - Totais de notas de crédito guardam-se positivos; o sinal vem do tipo do documento.
 */

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const org = () => uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" });

// ── Autenticação (Better Auth). Fora da RLS: só o servidor de autenticação lhes toca. ──
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_idx").on(t.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
/** Contador de tentativas de login, partilhado entre instâncias (Better Auth, storage "database"). */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: numeric("last_request", { mode: "number" }).notNull(),
});

// ── Organização ──
export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  nif: text("nif"),
  /** Subida mínima, em %, para um preço contar como alerta. */
  priceAlertPct: numeric("price_alert_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(3),
  /** Parte local do endereço de email de faturas. Funciona como segredo: não é adivinhável. */
  inboxToken: text("inbox_token").notNull().unique(),
  createdAt: createdAt(),
});
export const memberships = pgTable("memberships", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  orgId: org(),
  role: text("role", { enum: ["owner", "manager"] }).notNull().default("owner"),
}, (t) => [primaryKey({ columns: [t.userId, t.orgId] })]);
export const locations = pgTable("locations", {
  id: id(), orgId: org(),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, (t) => [unique("locations_org_id_uq").on(t.orgId, t.id)]);

// ── Catálogo ──
export const categories = pgTable("categories", {
  id: id(), orgId: org(),
  name: text("name").notNull(),
  monthlyBudgetCents: integer("monthly_budget_cents"),
}, (t) => [unique("categories_org_id_uq").on(t.orgId, t.id), unique("categories_name_uq").on(t.orgId, t.name)]);
export const suppliers = pgTable("suppliers", {
  id: id(), orgId: org(),
  name: text("name").notNull(),
  nif: text("nif"),
  email: text("email"),
  phone: text("phone"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  categoryId: uuid("category_id"),
  createdAt: createdAt(),
}, (t) => [
  unique("suppliers_org_id_uq").on(t.orgId, t.id),
  uniqueIndex("suppliers_nif_uq").on(t.orgId, t.nif).where(sql`${t.nif} is not null`),
  foreignKey({ columns: [t.orgId, t.categoryId], foreignColumns: [categories.orgId, categories.id], name: "suppliers_category_fk" }),
]);
export const BASE_UNITS = ["kg", "l", "un"] as const;
/** Artigo: aquilo que se compra, independente de como cada fornecedor o escreve na fatura. */
export const items = pgTable("items", {
  id: id(), orgId: org(),
  name: text("name").notNull(),
  baseUnit: text("base_unit", { enum: BASE_UNITS }).notNull(),
  createdAt: createdAt(),
}, (t) => [unique("items_org_id_uq").on(t.orgId, t.id), unique("items_name_uq").on(t.orgId, t.name)]);
/** Memória: "esta descrição deste fornecedor é este artigo, e 1 unidade faturada = `factor` unidades base". */
export const supplierItems = pgTable("supplier_items", {
  id: id(), orgId: org(),
  supplierId: uuid("supplier_id").notNull(),
  descriptionKey: text("description_key").notNull(),
  unitKey: text("unit_key").notNull(),
  itemId: uuid("item_id").notNull(),
  factor: numeric("factor", { precision: 12, scale: 4, mode: "number" }).notNull(),
}, (t) => [
  unique("supplier_items_key_uq").on(t.orgId, t.supplierId, t.descriptionKey, t.unitKey),
  foreignKey({ columns: [t.orgId, t.supplierId], foreignColumns: [suppliers.orgId, suppliers.id], name: "supplier_items_supplier_fk" }).onDelete("cascade"),
  foreignKey({ columns: [t.orgId, t.itemId], foreignColumns: [items.orgId, items.id], name: "supplier_items_item_fk" }).onDelete("cascade"),
  check("supplier_items_factor_ck", sql`${t.factor} > 0`),
]);

// ── Documentos ──
export const documents = pgTable("documents", {
  id: id(), orgId: org(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256").notNull(),
  bytes: bytea("bytes").notNull(),
  source: text("source", { enum: ["upload", "photo", "email", "sample"] }).notNull(),
  createdAt: createdAt(),
}, (t) => [unique("documents_org_id_uq").on(t.orgId, t.id), index("documents_sha_idx").on(t.orgId, t.sha256)]);

export const recurringExpenses = pgTable("recurring_expenses", {
  id: id(), orgId: org(),
  supplierId: uuid("supplier_id").notNull(),
  categoryId: uuid("category_id"),
  locationId: uuid("location_id"),
  description: text("description").notNull(),
  netCents: integer("net_cents").notNull(),
  vatCents: integer("vat_cents").notNull().default(0),
  frequency: text("frequency", { enum: ["monthly", "quarterly", "yearly"] }).notNull(),
  dayOfMonth: integer("day_of_month").notNull(),
  /** Data da próxima despesa a gerar. */
  nextDate: date("next_date", { mode: "string" }).notNull(),
  active: boolean("active").notNull().default(true),
  /** Débito direto: a despesa nasce paga no próprio dia. */
  autoPaid: boolean("auto_paid").notNull().default(false),
}, (t) => [
  unique("recurring_org_id_uq").on(t.orgId, t.id),
  foreignKey({ columns: [t.orgId, t.supplierId], foreignColumns: [suppliers.orgId, suppliers.id], name: "recurring_supplier_fk" }),
  foreignKey({ columns: [t.orgId, t.categoryId], foreignColumns: [categories.orgId, categories.id], name: "recurring_category_fk" }),
  foreignKey({ columns: [t.orgId, t.locationId], foreignColumns: [locations.orgId, locations.id], name: "recurring_location_fk" }),
  check("recurring_day_ck", sql`${t.dayOfMonth} between 1 and 31`),
  check("recurring_amount_ck", sql`${t.netCents} >= 0 and ${t.vatCents} >= 0`),
]);

/** FT fatura · FS simplificada · FR fatura-recibo · NC nota de crédito · ND nota de débito · DR despesa recorrente sem fatura */
export const DOC_TYPES = ["FT", "FS", "FR", "NC", "ND", "DR"] as const;
export const invoices = pgTable("invoices", {
  id: id(), orgId: org(),
  locationId: uuid("location_id"),
  supplierId: uuid("supplier_id"),
  categoryId: uuid("category_id"),
  documentId: uuid("document_id"),
  docType: text("doc_type", { enum: DOC_TYPES }).notNull().default("FT"),
  number: text("number"),
  numberKey: text("number_key"),
  atcud: text("atcud"),
  issueDate: date("issue_date", { mode: "string" }),
  dueDate: date("due_date", { mode: "string" }),
  netCents: integer("net_cents").notNull().default(0),
  vatCents: integer("vat_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull().default(0),
  /** review = por rever (não conta para nada) · confirmed = conta · void = anulada */
  status: text("status", { enum: ["review", "confirmed", "void"] }).notNull().default("review"),
  creditedInvoiceId: uuid("credited_invoice_id"),
  recurringId: uuid("recurring_id"),
  source: text("source", { enum: ["upload", "photo", "email", "manual", "recurring", "sample"] }).notNull(),
  qrRaw: text("qr_raw"),
  /** Como os dados foram lidos e o que ficou por verificar. */
  extraction: jsonb("extraction").$type<ExtractionInfo>(),
  notes: text("notes"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  unique("invoices_org_id_uq").on(t.orgId, t.id),
  // Última defesa contra duplicados: a mesma fatura do mesmo fornecedor só pode contar uma vez.
  uniqueIndex("invoices_confirmed_uq").on(t.orgId, t.supplierId, t.docType, t.numberKey).where(sql`${t.status} = 'confirmed' and ${t.numberKey} is not null`),
  uniqueIndex("invoices_recurring_uq").on(t.orgId, t.recurringId, t.issueDate).where(sql`${t.recurringId} is not null and ${t.status} <> 'void'`),
  index("invoices_status_idx").on(t.orgId, t.status, t.issueDate),
  index("invoices_supplier_idx").on(t.orgId, t.supplierId),
  foreignKey({ columns: [t.orgId, t.locationId], foreignColumns: [locations.orgId, locations.id], name: "invoices_location_fk" }),
  foreignKey({ columns: [t.orgId, t.supplierId], foreignColumns: [suppliers.orgId, suppliers.id], name: "invoices_supplier_fk" }),
  foreignKey({ columns: [t.orgId, t.categoryId], foreignColumns: [categories.orgId, categories.id], name: "invoices_category_fk" }),
  foreignKey({ columns: [t.orgId, t.documentId], foreignColumns: [documents.orgId, documents.id], name: "invoices_document_fk" }),
  foreignKey({ columns: [t.orgId, t.recurringId], foreignColumns: [recurringExpenses.orgId, recurringExpenses.id], name: "invoices_recurring_fk" }),
  foreignKey({ columns: [t.orgId, t.creditedInvoiceId], foreignColumns: [t.orgId, t.id], name: "invoices_credited_fk" }),
  check("invoices_total_ck", sql`${t.totalCents} >= 0 and ${t.netCents} >= 0 and ${t.vatCents} >= 0`),
  check("invoices_credit_ck", sql`${t.creditedInvoiceId} is null or ${t.docType} = 'NC'`),
  check("invoices_confirmed_ck", sql`${t.status} <> 'confirmed' or (${t.supplierId} is not null and ${t.issueDate} is not null)`),
]);
export type ExtractionInfo = {
  header: "qr" | "ai" | "none";
  lines: "ai" | "sample" | "none";
  warnings: string[];
  /** Conteúdo da embalagem lido no documento, pela ordem das linhas. É só sugestão para a revisão. */
  packaging?: ({ factor: number; baseUnit: (typeof BASE_UNITS)[number] } | null)[];
};
export const invoiceLines = pgTable("invoice_lines", {
  id: id(), orgId: org(),
  invoiceId: uuid("invoice_id").notNull(),
  position: integer("position").notNull(),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3, mode: "number" }).notNull(),
  unit: text("unit").notNull().default("un"),
  /** Valor líquido da linha: já com desconto, sem IVA. */
  netCents: integer("net_cents").notNull(),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2, mode: "number" }),
  itemId: uuid("item_id"),
  /** Quantas unidades base do artigo há numa unidade faturada (ex.: 1 CX = 6 kg). */
  factor: numeric("factor", { precision: 12, scale: 4, mode: "number" }),
}, (t) => [
  unique("invoice_lines_position_uq").on(t.orgId, t.invoiceId, t.position),
  index("invoice_lines_item_idx").on(t.orgId, t.itemId),
  foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id], name: "invoice_lines_invoice_fk" }).onDelete("cascade"),
  foreignKey({ columns: [t.orgId, t.itemId], foreignColumns: [items.orgId, items.id], name: "invoice_lines_item_fk" }),
  check("invoice_lines_item_ck", sql`(${t.itemId} is null) = (${t.factor} is null) and (${t.factor} is null or ${t.factor} > 0)`),
]);
export const payments = pgTable("payments", {
  id: id(), orgId: org(),
  invoiceId: uuid("invoice_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidOn: date("paid_on", { mode: "string" }).notNull(),
  method: text("method", { enum: ["transfer", "direct_debit", "cash", "card", "mbway", "other"] }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("payments_invoice_idx").on(t.orgId, t.invoiceId),
  foreignKey({ columns: [t.orgId, t.invoiceId], foreignColumns: [invoices.orgId, invoices.id], name: "payments_invoice_fk" }).onDelete("cascade"),
  check("payments_amount_ck", sql`${t.amountCents} > 0`),
]);

/** Tabelas de negócio protegidas por RLS. O teste tests/rls.test.ts falha se alguma ficar de fora. */
export const TENANT_TABLES = [
  "locations", "categories", "suppliers", "items", "supplier_items", "documents",
  "recurring_expenses", "invoices", "invoice_lines", "payments",
] as const;
