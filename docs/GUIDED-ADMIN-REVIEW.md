# Guided administrator panel — development review
This branch is a development-only proposal. Do not merge or deploy without owner approval and a green complete release gate.

## Navigation and data boundaries
- Orders open in the five-step guided workflow. Only the active or explicitly reviewed past step is visible; future steps are disabled. Old non-fiscal-controlled orders retain the previous fiscal policy (step 3 marked as a legacy/optional step).
- Stock settings, courier exports, reports and inquiry delivery are separate workspace views, not removed.
- Each action uses the original authenticated Worker endpoint and existing optimistic revision or validation. Preparation sends only fulfillment + reason; delivery, risk/notes and payment use separate forms. Local handover uses saved verified bank proof with no second entry. Earlier real payments can be recorded explicitly via the existing operations endpoint.
- Existing Minimax draft, fiscal import/record, refund, email retry and IPS resend controls remain. No migrations, bulk update, inventory debit, invoice creation, payment recording or email is triggered by this refactoring alone.
- Courier name and required shipment/address-label number are saved by the existing ship endpoint, not by print/export. No new courier-provider integration is included.
- Views, operational filters and search are handled before the 100-order page limit; full-name/tracking search resets prior filters. Existing filters and CSV column format remain; CSV is explicitly for the displayed page, and page navigation is not a point-in-time reconciliation snapshot.
- Only the authenticated GET /admin/orders listing query has changed in Worker code. Default limit and legacy request parameters are preserved; new fields listingVersion, offset and hasMore are additive. The client refuses to silently present unfiltered results when a newer view/ops/offset is requested against an older API.
- "Isporučene i naplaćene" describes operational state only, not independent evidence of fiscal completion. "Otpremljene / predate" includes historical shipments, local handovers and later delivery outcomes.

## Review checklist with synthetic data
1. Newly received → confirm → ready → fiscal original / email status → courier handover → actual delivery → actual settlement. Future steps cannot be opened.
2. Local schedule/IPS → fiscal → handover; already verified bank proof is displayed without redundant entry. Earlier payment is optional and explicitly recorded (no automatic financial state changes).
3. Reopen previously confirmed, shipped, delivered, returned, cancelled and legacy orders. Check Minimax links, original PDFs, event history, saved bank reference and BEX number; no POST by merely viewing/filtering.
4. Search from a queue for a previously shipped order; tracking and full-name search; paginate beyond 100. Export still contains only displayed page, with existing columns. 
5. Desktop and mobile browser checks, 320/390/1440 px. Browser screenshots use only synthetic data. 
6. Before any production rollout verify release gate, compare current main, and inspect synthetic browser artifacts. The deployment requires separate owner approval.
