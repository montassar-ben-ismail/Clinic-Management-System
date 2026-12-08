-- Facturation et paiements (TND, montants en MILLIMES : 1 TND = 1000).

-- ─────────────────────────────────────────────────────────────
-- 1. Les prix existants passent de "centimes" (2 décimales) à "millimes" (3 décimales).
--    On conserve la MÊME valeur numérique : 25,00 devient 25,000 (donc x10).
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "ConsultationType" RENAME COLUMN "priceCents" TO "priceMinor";
ALTER TABLE "Appointment" RENAME COLUMN "priceCents" TO "priceMinor";
UPDATE "ConsultationType" SET "priceMinor" = "priceMinor" * 10;
UPDATE "Appointment" SET "priceMinor" = "priceMinor" * 10;

-- ─────────────────────────────────────────────────────────────
-- 2. Types
-- ─────────────────────────────────────────────────────────────
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'OTHER');
CREATE TYPE "InvoiceKind" AS ENUM ('PROFORMA', 'INVOICE');
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'ISSUED', 'CANCELLED', 'CONVERTED');
CREATE TYPE "PaymentKind" AS ENUM ('PAYMENT', 'REFUND');
CREATE TYPE "CounterKind" AS ENUM ('PROFORMA', 'INVOICE', 'RECEIPT');

-- ─────────────────────────────────────────────────────────────
-- 3. Cabinet : mentions légales + moyens de paiement acceptés
-- ─────────────────────────────────────────────────────────────
ALTER TABLE "Clinic" ADD COLUMN "taxId" TEXT;
ALTER TABLE "Clinic" ADD COLUMN "invoiceFooter" TEXT;
ALTER TABLE "Clinic" ADD COLUMN "enabledPaymentMethods" "PaymentMethod"[]
  DEFAULT ARRAY['CASH', 'CARD', 'BANK_TRANSFER', 'CHEQUE']::"PaymentMethod"[];

-- ─────────────────────────────────────────────────────────────
-- 4. Tables
-- ─────────────────────────────────────────────────────────────
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "priceMinor" INTEGER NOT NULL,
    "taxRateBp" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Service_price_check" CHECK ("priceMinor" BETWEEN 0 AND 1000000000),
    CONSTRAINT "Service_tax_check" CHECK ("taxRateBp" BETWEEN 0 AND 10000)
);

CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "kind" "InvoiceKind" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "number" TEXT,
    "fiscalYear" INTEGER,
    "patientName" TEXT NOT NULL,
    "patientAddress" TEXT,
    "appointmentId" TEXT,
    "sourceProformaId" TEXT,
    "convertedInvoiceId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "issuedAt" TIMESTAMP(3),
    "dueDate" DATE,
    "notes" TEXT,
    "grossMinor" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "cancelReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Invoice_amounts_check" CHECK (
        "grossMinor" >= 0 AND "discountMinor" >= 0 AND "taxMinor" >= 0
        AND "totalMinor" BETWEEN 0 AND 2000000000
        AND "totalMinor" = "grossMinor" - "discountMinor" + "taxMinor"
    ),
    -- un document émis a toujours un numéro
    CONSTRAINT "Invoice_number_check" CHECK ("status" = 'DRAFT' OR "number" IS NOT NULL)
);

CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceMinor" INTEGER NOT NULL,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "taxRateBp" INTEGER NOT NULL DEFAULT 0,
    "grossMinor" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL,
    "netMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "serviceId" TEXT,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvoiceLine_inputs_check" CHECK (
        "quantity" BETWEEN 1 AND 1000 AND "unitPriceMinor" BETWEEN 0 AND 1000000000
        AND "discountBp" BETWEEN 0 AND 10000 AND "taxRateBp" BETWEEN 0 AND 10000
    ),
    -- la cohérence arithmétique est exigée par la base elle-même
    CONSTRAINT "InvoiceLine_amounts_check" CHECK (
        "grossMinor" = "quantity" * "unitPriceMinor"
        AND "grossMinor" BETWEEN 0 AND 1000000000
        AND "discountMinor" BETWEEN 0 AND "grossMinor"
        AND "netMinor" = "grossMinor" - "discountMinor"
        AND "taxMinor" >= 0
        AND "totalMinor" = "netMinor" + "taxMinor"
    )
);

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "refundOfId" TEXT,
    "receiptNumber" TEXT NOT NULL DEFAULT '',
    "fiscalYear" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Payment_amount_check" CHECK ("amountMinor" BETWEEN 1 AND 2000000000),
    CONSTRAINT "Payment_refund_check" CHECK (
        ("kind" = 'PAYMENT' AND "refundOfId" IS NULL) OR ("kind" = 'REFUND' AND "refundOfId" IS NOT NULL)
    )
);

CREATE TABLE "DocumentCounter" (
    "clinicId" TEXT NOT NULL,
    "kind" "CounterKind" NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "DocumentCounter_pkey" PRIMARY KEY ("clinicId", "kind", "year")
);

-- ─────────────────────────────────────────────────────────────
-- 5. Index et clés étrangères
-- ─────────────────────────────────────────────────────────────
CREATE INDEX "Service_clinicId_idx" ON "Service"("clinicId");
CREATE UNIQUE INDEX "Invoice_sourceProformaId_key" ON "Invoice"("sourceProformaId");
CREATE UNIQUE INDEX "Invoice_clinicId_number_key" ON "Invoice"("clinicId", "number");
CREATE INDEX "Invoice_clinicId_kind_status_idx" ON "Invoice"("clinicId", "kind", "status");
CREATE INDEX "Invoice_patientId_idx" ON "Invoice"("patientId");
CREATE INDEX "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId");
CREATE UNIQUE INDEX "Payment_clinicId_receiptNumber_key" ON "Payment"("clinicId", "receiptNumber");
CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");
CREATE INDEX "Payment_refundOfId_idx" ON "Payment"("refundOfId");

-- une seule facture ACTIVE (brouillon ou émise) par rendez-vous : pas de double facturation
CREATE UNIQUE INDEX "Invoice_one_active_invoice_per_appointment"
  ON "Invoice"("appointmentId")
  WHERE "kind" = 'INVOICE' AND "status" IN ('DRAFT', 'ISSUED') AND "appointmentId" IS NOT NULL;

ALTER TABLE "Service" ADD CONSTRAINT "Service_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DocumentCounter" ADD CONSTRAINT "DocumentCounter_clinicId_fkey"
  FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────
-- 6. GARDES DANS LA BASE (valables quel que soit le code de l'application)
-- ─────────────────────────────────────────────────────────────

-- 6a. Facture / proforma : numérotation à l'émission, puis immuabilité.
CREATE OR REPLACE FUNCTION invoice_before_change() RETURNS trigger AS $$
DECLARE
    n integer;
    line_count integer;
    sum_gross bigint;
    sum_discount bigint;
    sum_tax bigint;
    sum_total bigint;
    net_paid bigint;
    counter "CounterKind";
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."status" <> 'DRAFT' THEN
            RAISE EXCEPTION 'Un document emis ne peut pas etre supprime' USING ERRCODE = '23000';
        END IF;
        RETURN OLD;
    END IF;

    -- BROUILLON : librement modifiable, sauf pour être émis (voir ci-dessous)
    IF OLD."status" = 'DRAFT' THEN
        IF NEW."status" = 'DRAFT' THEN
            RETURN NEW;
        END IF;
        IF NEW."status" <> 'ISSUED' THEN
            RAISE EXCEPTION 'Un brouillon ne peut qu etre emis' USING ERRCODE = '23000';
        END IF;

        -- ÉMISSION : les totaux enregistrés doivent être EXACTEMENT la somme des lignes
        SELECT count(*), coalesce(sum("grossMinor"), 0), coalesce(sum("discountMinor"), 0),
               coalesce(sum("taxMinor"), 0), coalesce(sum("totalMinor"), 0)
          INTO line_count, sum_gross, sum_discount, sum_tax, sum_total
          FROM "InvoiceLine" WHERE "invoiceId" = NEW."id";
        IF line_count = 0 THEN
            RAISE EXCEPTION 'Un document sans ligne ne peut pas etre emis' USING ERRCODE = '23000';
        END IF;
        IF sum_gross <> NEW."grossMinor" OR sum_discount <> NEW."discountMinor"
           OR sum_tax <> NEW."taxMinor" OR sum_total <> NEW."totalMinor" THEN
            RAISE EXCEPTION 'Les totaux du document ne correspondent pas a ses lignes' USING ERRCODE = '23000';
        END IF;
        IF NEW."totalMinor" <= 0 THEN
            RAISE EXCEPTION 'Un document emis doit avoir un total superieur a zero' USING ERRCODE = '23000';
        END IF;
        IF NEW."fiscalYear" IS NULL OR NEW."issuedAt" IS NULL THEN
            RAISE EXCEPTION 'Annee fiscale et date d emission obligatoires' USING ERRCODE = '23000';
        END IF;

        -- numéro SANS TROU : l'incrément du compteur est dans la même instruction que l'émission ;
        -- si l'émission échoue, l'incrément est annulé avec elle
        counter := NEW."kind"::text::"CounterKind";
        INSERT INTO "DocumentCounter" ("clinicId", "kind", "year", "last")
             VALUES (NEW."clinicId", counter, NEW."fiscalYear", 1)
        ON CONFLICT ("clinicId", "kind", "year")
          DO UPDATE SET "last" = "DocumentCounter"."last" + 1
        RETURNING "last" INTO n;
        NEW."number" := CASE NEW."kind" WHEN 'PROFORMA' THEN 'PRO' ELSE 'FAC' END
                        || '-' || NEW."fiscalYear" || '-' || lpad(n::text, 6, '0');
        RETURN NEW;
    END IF;

    -- DOCUMENT ÉMIS : plus rien ne change, hormis l'annulation ou la conversion
    IF (to_jsonb(NEW) - 'status' - 'cancelledAt' - 'cancelReason' - 'convertedInvoiceId' - 'updatedAt')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'cancelledAt' - 'cancelReason' - 'convertedInvoiceId' - 'updatedAt') THEN
        RAISE EXCEPTION 'Un document emis ne peut plus etre modifie' USING ERRCODE = '23000';
    END IF;

    IF OLD."status" = 'ISSUED' AND NEW."status" = 'CANCELLED' THEN
        SELECT coalesce(sum(CASE WHEN "kind" = 'PAYMENT' THEN "amountMinor" ELSE -"amountMinor" END), 0)
          INTO net_paid FROM "Payment" WHERE "invoiceId" = NEW."id";
        IF net_paid <> 0 THEN
            RAISE EXCEPTION 'Remboursez les paiements avant d annuler la facture' USING ERRCODE = '23000';
        END IF;
        IF NEW."cancelReason" IS NULL OR length(trim(NEW."cancelReason")) < 3 THEN
            RAISE EXCEPTION 'Un motif d annulation est obligatoire' USING ERRCODE = '23000';
        END IF;
    ELSIF OLD."status" = 'ISSUED' AND NEW."status" = 'CONVERTED' AND OLD."kind" = 'PROFORMA' THEN
        NULL;
    ELSIF NEW."status" = OLD."status" THEN
        NULL;
    ELSE
        RAISE EXCEPTION 'Changement de statut interdit' USING ERRCODE = '23000';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Invoice_numbering_and_immutability"
  BEFORE UPDATE OR DELETE ON "Invoice"
  FOR EACH ROW EXECUTE FUNCTION invoice_before_change();

-- 6b. Lignes : modifiables seulement tant que le document est un brouillon.
CREATE OR REPLACE FUNCTION invoice_line_before_change() RETURNS trigger AS $$
DECLARE
    parent text;
    doc_status "DocumentStatus";
BEGIN
    IF TG_OP = 'DELETE' THEN parent := OLD."invoiceId"; ELSE parent := NEW."invoiceId"; END IF;
    SELECT "status" INTO doc_status FROM "Invoice" WHERE "id" = parent;
    -- (parent absent = suppression en cascade d'un brouillon : autorisé)
    IF doc_status IS NOT NULL AND doc_status <> 'DRAFT' THEN
        RAISE EXCEPTION 'Les lignes d un document emis ne peuvent plus etre modifiees' USING ERRCODE = '23000';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "InvoiceLine_only_while_draft"
  BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceLine"
  FOR EACH ROW EXECUTE FUNCTION invoice_line_before_change();

-- 6c. Paiements : contrôle du solde SOUS VERROU + numéro de reçu sans trou.
--     Le verrou sur la facture (FOR UPDATE) sérialise les paiements simultanés :
--     deux caissiers ne peuvent pas encaisser en même temps le même solde.
CREATE OR REPLACE FUNCTION payment_before_insert() RETURNS trigger AS $$
DECLARE
    inv "Invoice"%ROWTYPE;
    orig "Payment"%ROWTYPE;
    net_paid bigint;
    already_refunded bigint;
    n integer;
BEGIN
    SELECT * INTO inv FROM "Invoice" WHERE "id" = NEW."invoiceId" FOR UPDATE;
    IF NOT FOUND OR inv."clinicId" <> NEW."clinicId" THEN
        RAISE EXCEPTION 'Facture introuvable' USING ERRCODE = '23000';
    END IF;
    IF inv."kind" <> 'INVOICE' OR inv."status" <> 'ISSUED' THEN
        RAISE EXCEPTION 'Seule une facture emise peut recevoir des paiements' USING ERRCODE = '23000';
    END IF;

    SELECT coalesce(sum(CASE WHEN "kind" = 'PAYMENT' THEN "amountMinor" ELSE -"amountMinor" END), 0)
      INTO net_paid FROM "Payment" WHERE "invoiceId" = NEW."invoiceId";

    IF NEW."kind" = 'PAYMENT' THEN
        IF net_paid + NEW."amountMinor" > inv."totalMinor" THEN
            RAISE EXCEPTION 'Le paiement depasse le solde du' USING ERRCODE = '23000';
        END IF;
    ELSE
        SELECT * INTO orig FROM "Payment" WHERE "id" = NEW."refundOfId";
        IF NOT FOUND OR orig."invoiceId" <> NEW."invoiceId" OR orig."kind" <> 'PAYMENT' THEN
            RAISE EXCEPTION 'Paiement d origine invalide' USING ERRCODE = '23000';
        END IF;
        SELECT coalesce(sum("amountMinor"), 0) INTO already_refunded
          FROM "Payment" WHERE "refundOfId" = NEW."refundOfId";
        IF already_refunded + NEW."amountMinor" > orig."amountMinor" THEN
            RAISE EXCEPTION 'Le remboursement depasse le paiement d origine' USING ERRCODE = '23000';
        END IF;
    END IF;

    INSERT INTO "DocumentCounter" ("clinicId", "kind", "year", "last")
         VALUES (NEW."clinicId", 'RECEIPT', NEW."fiscalYear", 1)
    ON CONFLICT ("clinicId", "kind", "year")
      DO UPDATE SET "last" = "DocumentCounter"."last" + 1
    RETURNING "last" INTO n;
    NEW."receiptNumber" := 'REC-' || NEW."fiscalYear" || '-' || lpad(n::text, 6, '0');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Payment_check_and_number"
  BEFORE INSERT ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION payment_before_insert();

-- 6d. Paiements en ajout seul : une erreur se corrige par un remboursement.
CREATE OR REPLACE FUNCTION payment_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Un paiement ne peut etre ni modifie ni supprime' USING ERRCODE = '23000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Payment_append_only"
  BEFORE UPDATE OR DELETE ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION payment_append_only();
