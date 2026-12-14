# StockSense

Expiry-first stock tracking for supermarkets. The app is plain HTML, CSS, and
JavaScript and has no build step.

The Supply Chain screen brings stock, suppliers, purchase orders, receiving,
and supplier returns together. Receiving can be recorded in multiple batches
with their own expiry dates. The Finance screen summarizes stock cost, open
purchase commitments, received-goods cost, and supplier-return stock value.
These are local estimates and receipt records, not bills, payments, refunds,
or accounting entries. There is no live Odoo or other ERP connection.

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

This static demo saves company data in the current browser's local storage.
Accounts and data are not shared across devices and there is no server backup
or production-grade access control. Do not use it for sensitive or business-
critical records. It is not connected to a POS, ERP, billing system, or
suppliers. Supplier returns are recorded for tracking only; no refund is sent.
