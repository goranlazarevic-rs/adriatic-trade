# Read-only fiscal PDF import

The operator issues a sales invoice in Minimax, then selects **Preuzmi izdati fiskalni PDF iz Minimax-a** in the order's fiscal panel. The importer only reads the invoice ID already associated with the verified webshop draft. It checks the issued status, reference, numbering, shared retail customer, currency, gross total, item IDs/quantities/prices/VAT and payment method. It uses the documented IssuedInvoice PDF attachment, including its foreign-key representation (InvoiceAttachment.ID with the linked Document.ID), or a unique invoice PDF attachment. If an invoice supplies an explicit attachment ID, an unrelated PDF is never selected. The service constructs only its organisation-scoped document attachment GET route; no ResourceUrl is followed. No arbitrary invoice ID or remote URL is accepted.

The browser lazily loads the locally hosted Apache-2.0 PDF.js 5.6.205 library and extracts the original text without rendering, OCR, third-party processing or PDF modification. The taxpayer, webshop location, ordinary sales document heading, PFR number, time, total and payment line must be unambiguous. Local fiscal time is interpreted in Europe/Belgrade. The original bytes remain the file to archive/send through the existing, idempotent fiscal accounting flow.

For local delivery/pickup using the webshop’s NBS IPS QR transfer instruction (including legacy labels), the issued PDF must say `Prenos na račun`. The Minimax draft already uses `Tekući račun` (payment method 622053). `Instant plaćanje` is distinct: it refers to merchant point-of-sale instant payment, which this webshop does not implement. The importer rejects that and other mismatched labels; COD validation is unchanged. See Article 6 of the Serbian fiscal-receipt rulebook and https://ips.nbs.rs/sr_lat/ips-mesta-i-nacini-placanja/placanje-racuna-putem-nbs-ips-qr-koda. The read-only import does not establish that payment actually arrived.

The import request never writes an invoice, sends a message, marks the order shipped, saves evidence, or creates an archive object. Operators still inspect the original, confirm its integrity, check items and actual payment, confirm the customer's email and, if applicable, review advances. Existing optional Tax Administration portal evidence is unchanged. A successful local text read is not signature verification or validation by the Tax Administration. Manual PDF attachment and manual data entry remain available, including for refund documents, non-linked invoices, ambiguous attachments, unsupported PDF templates or browsers.

Official API references:
- https://moj.minimax.rs/RS/API/Home/ModuleDetails/IssuedInvoice
- https://moj.minimax.rs/RS/API/Help/Api/GET-api-orgs-organisationId-issuedinvoices-issuedInvoiceId-attachments
- https://moj.minimax.rs/RS/API/Help/Api/GET-api-orgs-organisationId-documents-documentId-attachments-documentAttachmentId

## Release checks

- Actual privately supplied sample: text layer and exact PFR/time/amount/IPS extracted; sample is not stored in GitHub.
- Synthetic endpoint tests: only OAuth authentication POST and GET reads; fail closed on wrong reference, draft status, amount, items, PDF or ambiguous attachments; auth/origin required; no state or email side effects.
- Browser regression: use synthetic non-fiscal fixture to test the import button, original bytes, prefilled details and unchanged confirmation/archive/email guards; existing mobile manual workflow also tested by CI.
- Production smoke check remains required after explicit release approval: read a known issued order with no prior fiscal record; compare PDF byte hash and PFR time to manually downloaded original; do not send or record until operator explicitly confirms. The live Minimax attachment payload shape/availability has not been verified by a live call in development.

The importer also distinguishes missing or ambiguous PDFs, attachment identity mismatches, timeout and upstream HTTP errors in its user-facing diagnostics. A closed or already linked order remains ineligible for import; it must not be reopened to reproduce an import failure. The specific reported production failure cannot be attributed to the FK representation without a live Minimax response or detailed prior error.
