# StockSense

Expiry-first stock tracking for supermarkets. The app is plain HTML, CSS, and
JavaScript and has no build step.

The main pages are Dashboard, Add product, Product inventory, Expiry alerts,
Discount recommendations, and Reports, followed by the Supply Chain and
Finance tools. Product entry supports a separate product ID and scanned or
typed barcode; shelf-life, expiry status, and discount suggestions update from
the expiry date. Inventory can be searched and filtered by expiry status.
Managers can import product CSV files with product ID, barcode/PLU, name,
quantity, selling price or MRP, manufacturing date, and expiry date. Cost price
is optional; when it is missing, cost-based finance totals remain unavailable
and price or discount approvals wait until a real cost is entered. Convert
Excel workbooks to CSV before importing.

The Supply Chain screen brings stock, suppliers, purchase orders, receiving,
and supplier returns together. Receiving can be recorded in multiple batches
with their own expiry dates. The Finance screen summarizes stock cost, open
purchase commitments, received-goods cost, and supplier-return stock value.
It also shows estimates after approved discounts and manager-recorded expired
stock write-offs. Supplier-return statuses are entered manually for tracking;
they do not initiate supplier contact or a refund. These are local estimates
and stock records, not bills, payments, or accounting entries. There is no
live Odoo or other ERP connection.

## Run it

Open `index.html` in a recent browser, or serve this folder from a static web
server. Camera barcode scanning requires HTTPS or localhost and browser support
for `BarcodeDetector`; USB scanners can type into the barcode field.

## Publish on GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes the repository root
when changes are pushed to `main`. In the repository's **Settings → Pages**,
choose **GitHub Actions** as the build and deployment source if Pages is not
already enabled. After the workflow succeeds, the site is available at:

https://sigma2niga-dev.github.io/stocksense/

## Important data limits

The fresh Demo Market account includes 21 products marked `[SAMPLE]`. Their
manufacturing and expiry dates are simulated, not verified batch dates. Use
them for demonstration only. On upgrade, these items are added once to the
Demo Market's browser data; other companies' data is not modified.

This static demo saves company data in the current browser's local storage.
Accounts and data are not shared across devices and there is no server backup
or production-grade access control. Do not use it for sensitive or business-
critical records. It is not connected to a POS, ERP, billing system, or
suppliers. Supplier returns are recorded for tracking only; no refund is sent.
