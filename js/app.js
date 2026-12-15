(function () {
  const { t } = window.StockI18n;
  const root = document.getElementById("app");
  const dialog = document.getElementById("form-dialog");
  const dialogForm = document.getElementById("dialog-form");
  const dialogTitle = document.getElementById("dialog-title");
  const dialogFields = document.getElementById("dialog-fields");
  const toast = document.getElementById("toast");
  const roles = ["manager", "assistantManager", "employee"];
  const views = ["dashboard", "addProduct", "products", "expiryAlerts", "discountRecommendations", "reports", "supplyChain", "scan", "suppliers", "orders", "returns", "finance", "activity", "settings"];
  const navigationIcons = { dashboard: "🏠", addProduct: "＋", products: "📦", expiryAlerts: "⏳", discountRecommendations: "🏷️", reports: "📊", supplyChain: "🚚", scan: "▦", suppliers: "🚚", orders: "🧾", returns: "↩️", finance: "💰", activity: "📋", settings: "⚙️" };
  let language = localStorage.getItem("stocksense:language") || "en";
  let authMode = "signin";
  let view = "dashboard";
  let dataset = null;
  let user = null;
  let scanResult = "";
  let toastTimer;

  const can = {
    get manageSuppliers() { return user?.role === "manager" || user?.role === "assistantManager"; },
    get manageOrders() { return user?.role === "manager" || user?.role === "assistantManager"; },
    get manageReturns() { return user?.role === "manager" || user?.role === "assistantManager"; },
    get changePrice() { return user?.role === "manager" || user?.role === "assistantManager"; },
    get approveDiscount() { return user?.role === "manager" || user?.role === "assistantManager"; },
    get setCost() { return user?.role === "manager"; },
    get approveBelowCost() { return user?.role === "manager"; },
    get changeRules() { return user?.role === "manager"; },
    get receiveGoods() { return Boolean(user); },
    get addStock() { return Boolean(user); }
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function text(key) {
    return t(key, language);
  }

  function currency(value) {
    return new Intl.NumberFormat(language === "hi" || language === "mwr" ? "hi-IN" : language === "te" ? "te-IN" : language === "mr" ? "mr-IN" : "en-IN", {
      style: "currency", currency: "INR", maximumFractionDigits: 2
    }).format(Number(value) || 0);
  }

  function displayCurrency(value) {
    return value === null || value === undefined ? text("notAvailable") : currency(value);
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
  }

  function errorMessage(error) {
    const key = ["companyExists", "invalidCredentials", "passwordsMismatch", "fillRequired", "invalidNumber",
      "invalidDate", "duplicateBarcode", "duplicateProductId", "permissionDenied", "belowCostDenied",
      "costRequired", "invalidImportFile", "invalidImportHeaders"].includes(error.message)
      ? error.message
      : "writeFailed";
    return text(key);
  }

  function save() {
    try {
      window.StockStore.save(dataset);
    } catch (error) {
      console.error("Could not save StockSense data.", error);
      throw new Error("writeFailed");
    }
  }

  function recordActivity(message, details = "") {
    dataset.activities.unshift({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      user: user.fullName,
      message,
      details
    });
    dataset.activities = dataset.activities.slice(0, 250);
  }

  function normalizeDataset() {
    if (!Array.isArray(dataset.orders)) dataset.orders = [];
    if (!Array.isArray(dataset.returns)) dataset.returns = [];
    if (!Array.isArray(dataset.financialEntries)) dataset.financialEntries = [];
    for (const order of dataset.orders) {
      if (!Number.isFinite(Number(order.receivedQuantity))) order.receivedQuantity = order.status === "received" ? Number(order.quantity) || 0 : 0;
    }
    for (const item of dataset.returns) {
      if (!["recorded", "sent", "accepted", "declined"].includes(item.status)) item.status = "recorded";
    }
  }

  function recordFinanceEntry(type, product, supplierName, quantity, unitCost, sourceId) {
    dataset.financialEntries.unshift({
      id: crypto.randomUUID(),
      type,
      productName: product.name,
      supplierName,
      quantity,
      unitCost: window.StockLogic.hasKnownCost(unitCost) ? Number(unitCost) : null,
      value: window.StockLogic.hasKnownCost(unitCost) ? quantity * Number(unitCost) : null,
      sourceId,
      at: new Date().toISOString()
    });
  }

  function field(name, labelKey, type = "text", required = true, value = "", extra = "") {
    const wide = extra.includes("wide") ? " wide" : "";
    return `<div class="field${wide}"><label for="field-${esc(name)}">${text(labelKey)}</label><input id="field-${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}"${required ? " required" : ""}${extra.replace("wide", "")}></div>`;
  }

  function barcodeField() {
    return `<div class="field barcode-field"><label for="field-barcode">${text("barcode")}</label>
      <div class="barcode-input-row"><input id="field-barcode" name="barcode" type="text" placeholder="${esc(text("searchBarcode"))}" required>
        <button class="button secondary" type="button" data-action="product-camera">${text("scanCamera")}</button></div>
      <video id="product-camera-video" class="camera-video hidden" aria-label="${esc(text("cameraLabel"))}" playsinline></video></div>`;
  }

  function productFormFields(suppliers) {
    return field("productId", "productId") + barcodeField() + field("name", "productName") +
      field("category", "category", "text", false) +
      field("quantity", "quantity", "number", true, "", ' min="0.01" step="any"') +
      field("price", "sellingPrice", "number", true, "", ' min="0" step="0.01"') +
      (can.setCost ? field("cost", "costPrice", "number", true, "", ' min="0" step="0.01"') : "") +
      field("manufacturingDate", "manufacturingDate", "date") +
      field("expiry", "expiryDate", "date") +
      (suppliers.length ? selectField("supplierId", "supplier", [{ value: "", label: text("selectSupplier") }, ...suppliers], false) : "");
  }

  function selectField(name, labelKey, options, required = true, selected = "") {
    return `<div class="field"><label for="field-${esc(name)}">${text(labelKey)}</label><select id="field-${esc(name)}" name="${esc(name)}"${required ? " required" : ""}>${options.map(option => `<option value="${esc(option.value)}"${option.value === selected ? " selected" : ""}>${esc(option.label)}</option>`).join("")}</select></div>`;
  }

  function languageSelector() {
    const choices = [
      ["en", "English"], ["hi", "हिन्दी"], ["te", "తెలుగు"], ["mr", "मराठी"], ["mwr", "मारवाड़ी"]
    ];
    return `<label class="sr-only" for="language-select">${text("language")}</label><select id="language-select" aria-label="${esc(text("language"))}">${choices.map(([code, label]) => `<option value="${code}"${language === code ? " selected" : ""}>${label}</option>`).join("")}</select>`;
  }

  function renderAuth() {
    const signup = authMode === "signup";
    const formFields = signup
      ? field("company", "company") +
        selectField("role", "role", roles.map(role => ({ value: role, label: text(role) })), true, "manager") +
        field("fullName", "fullName") + field("employeeId", "employeeId") +
        field("username", "username") + field("password", "password", "password") +
        field("confirmPassword", "confirmPassword", "password")
      : field("company", "company", "text", true, "Demo Market") +
        selectField("role", "role", roles.map(role => ({ value: role, label: text(role) })), true, "manager") +
        field("employeeId", "employeeId", "text", true, "EMP001") +
        field("username", "username", "text", true, "demo") +
        field("password", "password", "password", true, "demo123");
    root.innerHTML = `<main class="welcome"><section class="welcome-card">
      <div class="top-actions">${languageSelector()}</div>
      <h1>📦 ${text("appName")}</h1><p>${text("tagline")}</p>
      <p class="notice">${text("demoWarning")}</p>
      <form id="auth-form" data-mode="${signup ? "signup" : "signin"}">
        <div class="form-grid">${formFields}</div>
        <div class="auth-actions"><button class="button primary" type="submit">${signup ? text("signUp") : text("signIn")}</button>
        <button class="button secondary" type="button" data-action="auth-toggle">${signup ? text("signIn") : text("signUp")}</button></div>
      </form><p class="footnote">${text("localOnly")}</p>
    </section></main>`;
    document.documentElement.lang = language;
  }

  function navItems() {
    return views.filter(item => {
      if (item === "addProduct") return can.changePrice;
      if (item === "suppliers" || item === "returns") return can.manageSuppliers;
      if (item === "settings") return can.changeRules;
      return true;
    });
  }

  function renderShell(content) {
    root.innerHTML = `<div class="app-layout"><aside class="sidebar">
      <div class="sidebar-brand"><span class="brand-mark" aria-hidden="true">📦</span><span>${text("appName")}</span></div>
      <p class="sidebar-label">${text("storeWorkspace")}</p>
      <nav class="sidebar-nav" aria-label="${esc(text("workspace"))}">${navItems().map((item, index) =>
        `<button class="nav-item${view === item ? " active" : ""}" data-view="${item}" aria-current="${view === item ? "page" : "false"}">
          <span class="nav-number">${String(index + 1).padStart(2, "0")}</span>
          <span class="nav-icon" aria-hidden="true">${navigationIcons[item]}</span><span>${text(item)}</span>
        </button>`
      ).join("")}</nav></aside><div class="workspace">
      <header class="workspace-header"><div class="breadcrumbs"><span>${text("workspace")}</span><span aria-hidden="true">/</span><strong>${text(view)}</strong></div>
        <div class="topbar-right"><span class="account-label">${esc(dataset.company)} · ${esc(user.fullName)} · ${text(user.role)}</span>${languageSelector()}
        <button class="button secondary small" data-action="signout">${text("signOut")}</button></div></header>
      <main class="shell"><h1 class="page-title">${text(view)}</h1>${content}</main></div></div>`;
    document.documentElement.lang = language;
  }

  function batchMetrics(product, batch) {
    const days = window.StockLogic.daysUntil(batch.expiry);
    const status = window.StockLogic.expiryStatus(days, dataset.rules);
    return { days, status, discount: window.StockLogic.discountPercent(status, dataset.rules) };
  }

  function allBatches() {
    return dataset.products.flatMap(product => product.batches.map(batch => ({ product, batch, ...batchMetrics(product, batch) })));
  }

  function renderDashboard() {
    const batches = allBatches();
    const units = batches.reduce((sum, item) => sum + Number(item.batch.quantity), 0);
    const urgent = batches.filter(item => item.status === "urgent" || item.status === "expired");
    const costKnown = dataset.products.every(product => window.StockLogic.hasKnownCost(product.cost));
    const costValue = costKnown ? batches.reduce((sum, item) => sum + item.batch.quantity * Number(item.product.cost), 0) : null;
    const statusCounts = ["safe", "watch", "near", "urgent", "expired"].map(status => ({
      status,
      count: batches.filter(item => item.status === status).length
    }));
    const urgentCards = urgent.length ? `<div class="stack">${urgent.map(item => `<div class="card-row">
      <div><strong>${esc(item.product.name)}</strong><p>${text("batch")}: ${esc(item.batch.expiry)} · ${text("quantity")}: ${esc(item.batch.quantity)}</p></div>
      <span class="badge ${item.status}">${text(item.status)}</span></div>`).join("")}</div>` : `<p class="empty">${text("noItems")}</p>`;
    const approvals = dataset.pendingPrices.filter(item => item.status === "pending");
    const approvalPanel = can.approveBelowCost && approvals.length ? `<section class="panel" style="margin-top:1rem"><h2>${text("approvalQueue")}</h2><div class="stack">${approvals.map(item => {
      const product = dataset.products.find(entry => entry.id === item.productId);
      return `<div class="card-row"><span>${esc(product?.name || text("unknown"))}: ${currency(item.price)}</span>
        <button class="button primary small" data-action="approve-price" data-id="${esc(item.id)}">${text("approve")}</button></div>`;
    }).join("")}</div></section>` : "";
    renderShell(`<section class="grid">
      <div class="metric"><strong>${dataset.products.length}</strong><span>${text("productsCount")}</span></div>
      <div class="metric"><strong>${units}</strong><span>${text("unitsOnHand")}</span></div>
      ${statusCounts.map(item => `<div class="metric"><strong>${item.count}</strong><span>${text(item.status)}</span></div>`).join("")}
      <div class="metric"><strong>${displayCurrency(costValue)}</strong><span>${text("stockValue")}</span></div>
    </section><section class="panel" style="margin-top:1rem"><div class="panel-heading"><h2>${text("urgentBatches")}</h2>
      <button class="button primary" data-view="expiryAlerts">${text("expiryAlerts")}</button></div>${urgentCards}</section>
      ${costKnown ? "" : `<p class="notice">${text("costDataIncomplete")}</p>`}
      ${approvalPanel}<p class="footnote">${text("localOnly")}</p>`);
  }

  function renderSupplyChain() {
    const summary = window.StockLogic.summarizeFinance(dataset.products, dataset.orders, dataset.financialEntries);
    const openOrders = dataset.orders.filter(order => order.status === "open");
    const pendingUnits = openOrders.reduce((sum, order) => sum + Math.max(0, order.quantity - (order.receivedQuantity || 0)), 0);
    const atRisk = allBatches().filter(item => item.status === "urgent" || item.status === "expired").length;
    renderShell(`<section class="grid">
      <div class="metric"><strong>${dataset.suppliers.length}</strong><span>${text("suppliersCount")}</span></div>
      <div class="metric"><strong>${openOrders.length}</strong><span>${text("openOrders")}</span></div>
      <div class="metric"><strong>${pendingUnits}</strong><span>${text("pendingUnits")}</span></div>
      <div class="metric"><strong>${atRisk}</strong><span>${text("urgentBatches")}</span></div>
      <div class="metric"><strong>${currency(summary.committedPurchases)}</strong><span>${text("committedPurchases")}</span></div>
    </section><section class="panel" style="margin-top:1rem"><div class="panel-heading"><h2>${text("supplyChain")}</h2></div>
      <div class="top-actions">
        <button class="button secondary" data-view="products">📦 ${text("products")}</button>
        <button class="button secondary" data-view="orders">🧾 ${text("orders")}</button>
        ${can.manageSuppliers ? `<button class="button secondary" data-view="suppliers">🚚 ${text("suppliers")}</button>` : ""}
        ${can.manageReturns ? `<button class="button secondary" data-view="returns">↩️ ${text("returns")}</button>` : ""}
      </div><p class="footnote">${text("receivingNote")}</p></section>`);
  }

  function renderAddProduct() {
    const suppliers = dataset.suppliers.map(item => ({ value: item.id, label: item.name }));
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("productDetails")}</h2></div>
      <form id="product-form"><div class="form-grid">${productFormFields(suppliers)}</div>
        <div id="product-expiry-preview" class="grid expiry-preview hidden" aria-live="polite"></div>
        <button class="button primary" type="submit">${text("addProduct")}</button>
      </form></section>`);
  }

  function renderProducts() {
    const rows = allBatches().map(item => {
      const approved = item.batch.discountApproved;
      const productId = item.product.productId || item.product.barcode;
      const search = `${productId} ${item.product.name} ${item.product.barcode}`.toLocaleLowerCase();
      const controls = `<div class="row">
        <button class="button secondary small" data-action="add-stock" data-id="${esc(item.product.id)}">${text("addStock")}</button>
        ${can.changePrice ? `<button class="button secondary small" data-action="change-price" data-id="${esc(item.product.id)}">${text("changePrice")}</button>` : ""}
        ${can.setCost ? `<button class="button secondary small" data-action="change-cost" data-id="${esc(item.product.id)}">${text("changeCost")}</button>` : ""}
        ${can.setCost && item.status === "expired" ? `<button class="button danger small" data-action="write-off" data-product="${esc(item.product.id)}" data-batch="${esc(item.batch.id)}">${text("writeOffExpired")}</button>` : ""}
      </div>`;
      const discountLabel = item.status === "expired" ? "—" : item.batch.discountRejected ? text("rejected") : `${approved || item.discount}%`;
      return `<tr data-inventory-row data-status="${item.status}" data-search="${esc(search)}">
        <td>${esc(productId)}</td><td><strong>${esc(item.product.name)}</strong><br><span class="muted">${esc(item.product.barcode)}</span></td>
        <td>${esc(item.batch.quantity)}</td><td>${esc(item.batch.manufacturingDate || "—")}</td><td>${esc(item.batch.expiry)}</td>
        <td>${item.days}</td>
        <td><span class="badge ${item.status}">${text(item.status)}</span></td>
        <td>${discountLabel}</td>
        <td>${currency(item.product.price)}</td>
        <td>${approved && item.status !== "expired" ? currency(item.product.price * (100 - Number(approved)) / 100) : "—"}</td>
        <td>${controls}</td></tr>`;
    }).join("");
    const filterStatuses = ["safe", "watch", "near", "urgent", "expired"];
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("products")}</h2>
      <div class="top-actions">${can.changePrice ? `<button class="button primary" data-view="addProduct">＋ ${text("addProduct")}</button>
        <button class="button secondary" data-action="import-products">${text("importCsv")}</button>
        <input id="product-import-file" class="hidden" type="file" accept=".csv,text/csv">` : ""}
      <button class="button secondary" data-action="export">${text("exportCsv")}</button></div></div>
      ${can.changePrice ? `<p class="footnote">${text("importCsvHelp")}</p>` : ""}
      <div class="inventory-filters"><label class="sr-only" for="inventory-search">${text("searchInventory")}</label>
        <input id="inventory-search" type="search" placeholder="${esc(text("searchInventory"))}">
        <label class="sr-only" for="inventory-status">${text("status")}</label>
        <select id="inventory-status" aria-label="${esc(text("status"))}"><option value="all">${text("allStatuses")}</option>
          ${filterStatuses.map(status => `<option value="${status}">${text(status)}</option>`).join("")}</select></div>
      <div class="table-wrap"><table><thead><tr><th>${text("productId")}</th><th>${text("productName")}</th><th>${text("quantity")}</th><th>${text("manufacturingDate")}</th><th>${text("expiryDate")}</th><th>${text("daysLeft")}</th><th>${text("status")}</th><th>${text("discount")}</th><th>${text("sellingPrice")}</th><th>${text("discountedPrice")}</th><th></th></tr></thead>
      <tbody>${rows}<tr id="inventory-empty"${rows ? ' class="hidden"' : ""}><td colspan="11">${text(rows ? "noMatchingProducts" : "noProducts")}</td></tr></tbody></table></div>
      <p class="footnote">${text("noDiscountExpired")}</p></section>`);
  }

  function renderExpiryAlerts() {
    const items = allBatches().filter(item => item.status !== "safe").sort((a, b) => a.days - b.days);
    const list = items.map(item => `<div class="card-row expiry-alert ${item.status}">
      <div><strong>${esc(item.product.name)}</strong>
        <p>${text("productId")}: ${esc(item.product.productId || item.product.barcode)} · ${text("quantity")}: ${esc(item.batch.quantity)}</p>
        <p>${text("expiryDate")}: ${esc(item.batch.expiry)} · ${text("daysLeft")}: ${item.days}</p>
        <span class="badge ${item.status}">${text(item.status)}</span>
        ${item.status !== "expired" ? `<span class="badge">${text("recommendedDiscount")}: ${item.batch.discountRejected ? text("rejected") : `${item.batch.discountApproved || item.discount}%`}</span>` : ""}
      </div>
      ${can.setCost && item.status === "expired" ? `<button class="button danger small" data-action="write-off" data-product="${esc(item.product.id)}" data-batch="${esc(item.batch.id)}">${text("writeOffExpired")}</button>` : ""}
    </div>`).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("expiryAlerts")}</h2>
      <button class="button secondary" data-view="discountRecommendations">${text("discountRecommendations")}</button></div>
      <p class="notice">${text("noDiscountExpired")}</p>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderDiscountRecommendations() {
    const items = allBatches().filter(item => item.status !== "expired" && item.discount > 0 &&
      !item.batch.discountApproved && !item.batch.discountRejected);
    const list = items.map(item => {
      const proposedPrice = window.StockLogic.discountedPrice(item.product.price, item.status, dataset.rules);
      return `<div class="card-row"><div><strong>${esc(item.product.name)}</strong>
        <p>${text("productId")}: ${esc(item.product.productId || item.product.barcode)} · ${text("expiryDate")}: ${esc(item.batch.expiry)}</p>
        <p>${text("daysLeft")}: ${item.days} · ${text("recommendedDiscount")}: ${item.discount}%</p>
        <p>${text("sellingPrice")}: ${currency(item.product.price)} · ${text("proposedDiscountedPrice")}: ${currency(proposedPrice)}</p>
        </div>${can.approveDiscount ? `<div class="row">
          <button class="button primary small" data-action="discount" data-product="${esc(item.product.id)}" data-batch="${esc(item.batch.id)}">${text("approve")}</button>
          <button class="button danger small" data-action="reject-discount" data-product="${esc(item.product.id)}" data-batch="${esc(item.batch.id)}">${text("reject")}</button>
        </div>` : `<span class="badge">${text("pendingApproval")}</span>`}</div>`;
    }).join("");
    renderShell(`<section class="panel"><h2>${text("discountRecommendations")}</h2>
      <p class="notice">${text("noDiscountExpired")}</p>
      <div class="stack">${list || `<p class="empty">${text("noDiscountRecommendations")}</p>`}</div></section>`);
  }

  function renderReports() {
    const batches = allBatches();
    const statuses = ["safe", "watch", "near", "urgent", "expired"];
    const summaryRows = statuses.map(status => {
      const items = batches.filter(item => item.status === status);
      const units = items.reduce((sum, item) => sum + Number(item.batch.quantity), 0);
      const discount = status === "expired" ? "—" : `${window.StockLogic.discountPercent(status, dataset.rules)}%`;
      return `<tr><td><span class="badge ${status}">${text(status)}</span></td><td>${items.length}</td><td>${units}</td><td>${discount}</td></tr>`;
    }).join("");
    const detailRows = batches.map(item => `<tr><td>${esc(item.product.productId || item.product.barcode)}</td>
      <td>${esc(item.product.name)}</td><td>${esc(item.batch.quantity)}</td><td>${esc(item.batch.expiry)}</td>
      <td>${item.days}</td><td><span class="badge ${item.status}">${text(item.status)}</span></td>
      <td>${item.status === "expired" ? "—" : item.batch.discountRejected ? text("rejected") : `${item.batch.discountApproved || item.discount}%`}</td></tr>`).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("expiryReportSummary")}</h2>
      <button class="button secondary" data-action="export">${text("exportCsv")}</button></div>
      <div class="table-wrap"><table><thead><tr><th>${text("status")}</th><th>${text("batch")}</th><th>${text("unitsOnHand")}</th><th>${text("recommendedDiscount")}</th></tr></thead>
        <tbody>${summaryRows}</tbody></table></div>
      <h3>${text("products")}</h3><div class="table-wrap"><table><thead><tr><th>${text("productId")}</th><th>${text("productName")}</th><th>${text("quantity")}</th><th>${text("expiryDate")}</th><th>${text("daysLeft")}</th><th>${text("status")}</th><th>${text("recommendedDiscount")}</th></tr></thead>
        <tbody>${detailRows || `<tr><td colspan="7">${text("noProducts")}</td></tr>`}</tbody></table></div></section>`);
  }

  function updateProductPreview() {
    const form = root.querySelector("#product-form");
    const preview = root.querySelector("#product-expiry-preview");
    const expiry = form?.elements.expiry.value;
    if (!form || !preview || !expiry) {
        preview?.classList.add("hidden");
        return;
    }
    const days = window.StockLogic.daysUntil(expiry);
    const status = window.StockLogic.expiryStatus(days, dataset.rules);
    const discount = window.StockLogic.discountPercent(status, dataset.rules);
    preview.innerHTML = `<div class="metric"><span>${text("daysLeft")}</span><strong>${days}</strong></div>
        <div class="metric"><span>${text("status")}</span><strong>${text(status)}</strong></div>
        <div class="metric"><span>${text("recommendedDiscount")}</span><strong>${discount}%</strong></div>`;
    preview.classList.remove("hidden");
  }

  function filterInventory() {
    const searchInput = root.querySelector("#inventory-search");
    const statusInput = root.querySelector("#inventory-status");
    const rows = [...root.querySelectorAll("[data-inventory-row]")];
    if (!searchInput || !statusInput) return;
    const query = searchInput.value.trim().toLocaleLowerCase();
    const status = statusInput.value;
    let visibleCount = 0;
    for (const row of rows) {
        const matches = (!query || row.dataset.search.includes(query)) &&
          (status === "all" || row.dataset.status === status);
        row.classList.toggle("hidden", !matches);
        if (matches) visibleCount++;
    }
    const emptyRow = root.querySelector("#inventory-empty");
    if (emptyRow && rows.length) {
        emptyRow.classList.toggle("hidden", visibleCount > 0);
        emptyRow.querySelector("td").textContent = text("noMatchingProducts");
    }
  }

  function renderScan() {
    const result = scanResult ? `<div class="notice">${scanResult}</div>` : "";
    renderShell(`<section class="panel"><div class="panel-heading"><h2>▦ ${text("scan")}</h2>
      <button class="button secondary" data-action="camera">${text("scanCamera")}</button></div>
      <form id="scan-form" class="inline-form">${field("barcode", "searchBarcode", "text", true, "", ' class="wide"')}<button class="button primary" type="submit">${text("findProduct")}</button></form>
      <video id="camera-video" class="camera-video hidden" aria-label="${esc(text("cameraLabel"))}" playsinline></video>${result}
      <p class="footnote">${text("receivingNote")}</p></section>`);
  }

  function renderSuppliers() {
    const list = dataset.suppliers.map(item => `<div class="card-row"><div><strong>${esc(item.name)}</strong>
      <p>${esc(item.phone || "")} ${item.email ? `· ${esc(item.email)}` : ""}</p></div></div>`).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("suppliers")}</h2>
      <button class="button primary" data-action="add-supplier">＋ ${text("addSupplier")}</button></div>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderOrders() {
    const list = dataset.orders.map(order => {
      const product = dataset.products.find(item => item.id === order.productId);
      const receivedQuantity = Number(order.receivedQuantity) || 0;
      const remainingQuantity = Math.max(0, order.quantity - receivedQuantity);
      const rawUnitCost = order.unitCost ?? product?.cost;
      const unitCost = window.StockLogic.hasKnownCost(rawUnitCost) ? Number(rawUnitCost) : null;
      return `<div class="card-row"><div><strong>${text("orderNumber")} #${esc(order.number)} · ${esc(product?.name || text("unknown"))}</strong>
        <p>${text("supplier")}: ${esc(dataset.suppliers.find(item => item.id === order.supplierId)?.name || text("unknown"))}</p>
        <p>${text("orderedQty")}: ${esc(order.quantity)} · ${text("receivedQty")}: ${esc(receivedQuantity)} · ${text("remainingQty")}: ${esc(remainingQuantity)}</p>
        <p>${text("expectedCost")}: ${displayCurrency(unitCost === null ? null : remainingQuantity * unitCost)}</p>
        <span class="badge">${text(order.status === "received" ? "received" : "open")}</span></div>
        ${order.status === "open" && remainingQuantity > 0 && can.receiveGoods ? `<button class="button primary small" data-action="receive" data-id="${esc(order.id)}">${text("receiveGoods")}</button>` : ""}</div>`;
    }).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("orders")}</h2>
      ${can.manageOrders ? `<button class="button primary" data-action="create-order">＋ ${text("createOrder")}</button>` : ""}</div>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderReturns() {
    const statusOptions = [
      ["recorded", "returnRecorded"], ["sent", "returnSent"],
      ["accepted", "returnAccepted"], ["declined", "returnDeclined"]
    ];
    const list = dataset.returns.map(item => `<div class="card-row"><div><strong>${esc(item.productName)}</strong>
      <p>${text("supplier")}: ${esc(item.supplierName)} · ${text("quantity")}: ${esc(item.quantity)} · ${esc(item.reason)}</p>
      <small>${esc(new Date(item.at).toLocaleDateString())}</small></div>
      ${can.manageReturns ? `<label class="return-status-control">${text("returnStatus")}
        <select data-return-status data-id="${esc(item.id)}" aria-label="${esc(text("returnStatus"))}">
          ${statusOptions.map(([value, key]) => `<option value="${value}"${item.status === value ? " selected" : ""}>${text(key)}</option>`).join("")}
        </select></label>` : `<span class="badge">${text(statusOptions.find(([value]) => value === item.status)?.[1] || "returnRecorded")}</span>`}</div>`).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("returns")}</h2>
      <button class="button primary" data-action="record-return">＋ ${text("recordReturn")}</button></div>
      <p class="notice">${text("noSupplierRefund")} ${text("returnStatusNote")}</p>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderFinance() {
    const summary = window.StockLogic.summarizeFinance(dataset.products, dataset.orders, dataset.financialEntries);
    const rows = dataset.products.map(product => {
      const quantity = product.batches.reduce((sum, batch) => sum + batch.quantity, 0);
      const costKnown = window.StockLogic.hasKnownCost(product.cost);
      return `<tr><td>${esc(product.name)}</td><td>${quantity}</td><td>${costKnown ? currency(quantity * Number(product.cost)) : text("notAvailable")}</td>
        <td>${currency(quantity * product.price)}</td><td>${costKnown ? currency(quantity * (product.price - Number(product.cost))) : text("notAvailable")}</td></tr>`;
    }).join("");
    const entries = dataset.financialEntries.slice().sort((a, b) => b.at.localeCompare(a.at)).map(entry =>
      `<tr><td>${esc(new Date(entry.at).toLocaleDateString())}</td>
        <td>${text(entry.type === "receipt" ? "goodsReceipt" : entry.type === "supplierReturn" ? "supplierReturns" : entry.type === "writeOff" ? "expiredWriteOff" : "unknown")}</td>
        <td>${esc(entry.productName)}</td><td>${esc(entry.supplierName)}</td>
        <td>${esc(entry.quantity)}</td><td>${displayCurrency(entry.value)}</td></tr>`
    ).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("finance")}</h2>
      <button class="button secondary" data-action="export">${text("exportCsv")}</button></div>
      <div class="grid">
        <div class="metric"><strong>${displayCurrency(summary.stockAtCost)}</strong><span>${text("inventoryAtCost")}</span></div>
        <div class="metric"><strong>${currency(summary.potentialSales)}</strong><span>${text("potentialSales")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.estimatedMargin)}</strong><span>${text("estimatedGrossMargin")}</span></div>
        <div class="metric"><strong>${currency(summary.discountedPotentialSales)}</strong><span>${text("discountedPotentialSales")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.estimatedDiscountedMargin)}</strong><span>${text("estimatedDiscountedMargin")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.committedPurchases)}</strong><span>${text("committedPurchases")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.recordedPurchases)}</strong><span>${text("recordedPurchases")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.supplierReturnValue)}</strong><span>${text("supplierReturnValue")}</span></div>
        <div class="metric"><strong>${displayCurrency(summary.writeOffValue)}</strong><span>${text("writeOffValue")}</span></div>
      </div>
      <p class="notice">${text("financeDisclaimer")} ${text("returnValueDisclaimer")} ${text("salesUnavailable")}
        ${dataset.products.some(product => !window.StockLogic.hasKnownCost(product.cost)) ? ` ${text("costDataIncomplete")}` : ""}</p>
      <h3>${text("inventoryBreakdown")}</h3>
      <div class="table-wrap"><table><thead><tr><th>${text("productName")}</th><th>${text("unitsOnHand")}</th><th>${text("stockValue")}</th><th>${text("sellingPrice")}</th><th>${text("margin")}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="5">${text("noItems")}</td></tr>`}</tbody></table></div>
      <h3>${text("financeHistory")}</h3>
      <div class="table-wrap"><table><thead><tr><th>${text("date")}</th><th>${text("status")}</th><th>${text("productName")}</th><th>${text("supplier")}</th><th>${text("quantity")}</th><th>${text("amount")}</th></tr></thead>
      <tbody>${entries || `<tr><td colspan="6">${text("noFinanceEntries")}</td></tr>`}</tbody></table></div>
      <p class="footnote">${text("localOnly")}</p></section>`);
  }

  function renderActivity() {
    const list = dataset.activities.map(item => `<div class="card-row"><div><strong>${esc(item.message)}</strong>
      <p>${esc(item.details)} · ${text("by")} ${esc(item.user)}</p><small>${esc(new Date(item.at).toLocaleString())}</small></div></div>`).join("");
    renderShell(`<section class="panel"><h2>${text("recentActivity")}</h2>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderSettings() {
    const rules = dataset.rules;
    renderShell(`<section class="panel"><h2>${text("settings")}</h2>
      <p class="notice">${text("settingsManagerOnly")}</p><form id="rules-form"><div class="form-grid">
      ${field("safeDays", "ruleSafe", "number", true, rules.safeDays, ' min="1" step="1"')}
      ${field("watchDays", "ruleWatch", "number", true, rules.watchDays, ' min="1" step="1"')}
      ${field("nearDays", "ruleNear", "number", true, rules.nearDays, ' min="1" step="1"')}
      ${field("urgentDays", "ruleUrgent", "number", true, rules.urgentDays, ' min="0" step="1"')}
      ${field("watchDiscount", "discountWatch", "number", true, rules.watchDiscount, ' min="0" max="100" step="1"')}
      ${field("nearDiscount", "discountNear", "number", true, rules.nearDiscount, ' min="0" max="100" step="1"')}
      ${field("urgentDiscount", "discountUrgent", "number", true, rules.urgentDiscount, ' min="0" max="100" step="1"')}
      </div><button class="button primary" type="submit">${text("save")}</button></form></section>`);
  }

  function render() {
    if (!dataset || !user) return renderAuth();
    if (!views.includes(view)) view = "dashboard";
    const renderers = {
      dashboard: renderDashboard,
      addProduct: renderAddProduct,
      products: renderProducts,
      expiryAlerts: renderExpiryAlerts,
      discountRecommendations: renderDiscountRecommendations,
      reports: renderReports,
      supplyChain: renderSupplyChain,
      scan: renderScan,
      suppliers: renderSuppliers,
      orders: renderOrders,
      returns: renderReturns,
      finance: renderFinance,
      activity: renderActivity,
      settings: renderSettings
    };
    renderers[view]();
  }

  function openForm(type, id = "") {
    const product = dataset.products.find(item => item.id === id);
    const order = dataset.orders.find(item => item.id === id);
    const suppliers = dataset.suppliers.map(item => ({ value: item.id, label: item.name }));
    const products = dataset.products.map(item => ({ value: item.id, label: item.name }));
    let title;
    let fields;
    switch (type) {
      case "product":
        if (!can.changePrice) throw new Error("permissionDenied");
        title = text("addProduct");
        fields = productFormFields(suppliers);
        break;
      case "stock":
        if (!can.addStock) throw new Error("permissionDenied");
        title = text("addStock");
        fields = field("quantity", "quantity", "number", true, "", ' min="0.01" step="any"') + field("expiry", "expiryDate", "date");
        break;
      case "supplier":
        if (!can.manageSuppliers) throw new Error("permissionDenied");
        title = text("addSupplier");
        fields = field("name", "supplierName") + field("phone", "phone", "tel", false) + field("email", "email", "email", false);
        break;
      case "order":
        if (!can.manageOrders) throw new Error("permissionDenied");
        title = text("createOrder");
        fields = selectField("supplierId", "supplier", suppliers) + selectField("productId", "productName", products) +
          field("quantity", "quantity", "number", true, "", ' min="1" step="1"') + field("expiry", "expiryDate", "date");
        break;
      case "receive":
        if (!can.receiveGoods) throw new Error("permissionDenied");
        if (!order || order.status !== "open") throw new Error("fillRequired");
        title = text("receiveGoods");
        fields = field("quantity", "quantity", "number", true, Math.max(0, order.quantity - (order.receivedQuantity || 0)), ' min="1" step="1"') + field("expiry", "expiryDate", "date");
        break;
      case "return":
        if (!can.manageReturns) throw new Error("permissionDenied");
        title = text("recordReturn");
        fields = selectField("productId", "productName", products) +
          selectField("supplierId", "supplier", suppliers, false, suppliers[0]?.value || "") +
          field("quantity", "returnedQty", "number", true, "", ' min="1" step="1"') + field("reason", "returnReason");
        break;
      case "price":
        if (!can.changePrice) throw new Error("permissionDenied");
        title = text("changePrice");
        fields = field("price", "sellingPrice", "number", true, product?.price ?? "", ' min="0" step="0.01"');
        break;
      case "cost":
        if (!can.setCost) throw new Error("permissionDenied");
        title = text("changeCost");
        fields = field("cost", "costPrice", "number", true, product?.cost ?? "", ' min="0" step="0.01"');
        break;
      default: throw new Error("permissionDenied");
    }
    dialogTitle.textContent = title;
    dialogFields.innerHTML = fields;
    dialogForm.dataset.type = type;
    dialogForm.dataset.id = id;
    dialog.showModal();
  }

  function productById(id) {
    const product = dataset.products.find(item => item.id === id);
    if (!product) throw new Error("fillRequired");
    return product;
  }

  function addBatch(product, quantity, expiry, manufacturingDate = "") {
    try { window.StockLogic.daysUntil(expiry); }
    catch { throw new Error("invalidDate"); }
    if (manufacturingDate) {
      try { window.StockLogic.daysUntil(manufacturingDate); }
      catch { throw new Error("invalidDate"); }
      if (manufacturingDate > expiry) throw new Error("invalidDate");
    }
    product.batches.push({ id: crypto.randomUUID(), quantity, expiry, manufacturingDate, discountApproved: 0 });
  }

  function positive(value) {
    if (!window.StockLogic.validPositiveNumber(value)) throw new Error("invalidNumber");
    return Number(value);
  }

  function required(form, name) {
    const value = new FormData(form).get(name);
    if (typeof value !== "string" || !value.trim()) throw new Error("fillRequired");
    return value.trim();
  }

  function createProduct(form) {
    if (!can.changePrice) throw new Error("permissionDenied");
    const values = Object.fromEntries(new FormData(form).entries());
    const productId = required(form, "productId");
    if (dataset.products.some(item => (item.productId || item.barcode).toLocaleLowerCase() === productId.toLocaleLowerCase())) {
      throw new Error("duplicateProductId");
    }
    const barcode = required(form, "barcode");
    if (dataset.products.some(item => item.barcode === barcode)) throw new Error("duplicateBarcode");
    const name = required(form, "name");
    const price = Number(required(form, "price"));
    if (!Number.isFinite(price) || price < 0) throw new Error("invalidNumber");
    const cost = can.setCost ? Number(required(form, "cost")) : 0;
    if (!Number.isFinite(cost) || cost < 0) throw new Error("invalidNumber");
    const quantity = positive(required(form, "quantity"));
    const manufacturingDate = required(form, "manufacturingDate");
    const expiry = required(form, "expiry");
    const product = {
      id: crypto.randomUUID(),
      productId,
      barcode,
      name,
      category: values.category?.trim() || "",
      price,
      cost,
      batches: []
    };
    addBatch(product, quantity, expiry, manufacturingDate);
    dataset.products.push(product);
    recordActivity(text("addProduct"), name);
    return product;
  }

  async function importProductsFromCsv(file) {
    if (!can.changePrice) throw new Error("permissionDenied");
    if (!file?.name?.toLocaleLowerCase().endsWith(".csv")) throw new Error("invalidImportFile");
    const rows = window.StockLogic.parseCsv(await file.text());
    if (rows.length < 2) throw new Error("invalidImportFile");

    const headers = rows[0].map(value => value.trim().replace(/^\uFEFF/, "").toLocaleLowerCase());
    const column = (names, optional = false) => {
      const index = headers.findIndex(header => names.includes(header));
      if (index < 0 && !optional) throw new Error("invalidImportHeaders");
      return index;
    };
    const columns = {
      productId: column(["product id", "productid"]),
      barcode: column(["plu code", "barcode"]),
      name: column(["product name", "name"]),
      quantity: column(["quantity"]),
      price: column(["mrp (₹)", "mrp", "selling price"]),
      manufacturingDate: column(["manufacturing date*", "manufacturing date", "mfg date"]),
      expiry: column(["expiry date*", "expiry date"]),
      cost: column(["cost price", "cost"], true),
      category: column(["category"], true)
    };
    const productIds = new Set(dataset.products.map(product => (product.productId || product.barcode).toLocaleLowerCase()));
    const barcodes = new Set(dataset.products.map(product => product.barcode.toLocaleLowerCase()));
    const imported = [];

    for (const row of rows.slice(1)) {
      const value = index => index < 0 ? "" : String(row[index] ?? "").trim();
      const productId = value(columns.productId);
      const barcode = value(columns.barcode);
      const name = value(columns.name);
      if (!productId || !barcode || !name) throw new Error("fillRequired");
      if (productIds.has(productId.toLocaleLowerCase())) throw new Error("duplicateProductId");
      if (barcodes.has(barcode.toLocaleLowerCase())) throw new Error("duplicateBarcode");

      const quantity = Number(value(columns.quantity).replace(/,/g, ""));
      const price = Number(value(columns.price).replace(/[₹,\s]/g, ""));
      const costText = value(columns.cost);
      const cost = costText ? Number(costText.replace(/[₹,\s]/g, "")) : null;
      if (!window.StockLogic.validPositiveNumber(quantity) ||
          !Number.isFinite(price) || price < 0 ||
          (cost !== null && (!Number.isFinite(cost) || cost < 0))) throw new Error("invalidNumber");

      const manufacturingDate = value(columns.manufacturingDate);
      const expiry = value(columns.expiry);
      for (const date of [manufacturingDate, expiry]) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
        if (!match) throw new Error("invalidDate");
        const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        if (parsed.getUTCFullYear() !== Number(match[1]) ||
            parsed.getUTCMonth() !== Number(match[2]) - 1 ||
            parsed.getUTCDate() !== Number(match[3])) throw new Error("invalidDate");
      }
      if (manufacturingDate > expiry) throw new Error("invalidDate");

      productIds.add(productId.toLocaleLowerCase());
      barcodes.add(barcode.toLocaleLowerCase());
      imported.push({
        id: crypto.randomUUID(),
        productId,
        barcode,
        name,
        category: value(columns.category),
        price,
        cost,
        batches: [{
          id: crypto.randomUUID(),
          quantity,
          expiry,
          manufacturingDate,
          discountApproved: 0
        }]
      });
    }

    if (!imported.length) throw new Error("invalidImportFile");
    const message = text("importedProducts").replace("{count}", String(imported.length));
    const previousProducts = dataset.products;
    const previousActivities = dataset.activities;
    dataset.products = previousProducts.concat(imported);
    recordActivity(message);
    try {
      save();
    } catch (error) {
      dataset.products = previousProducts;
      dataset.activities = previousActivities;
      throw error;
    }
    view = "products";
    render();
    showToast(message);
    return imported.length;
  }

  function handleAuth(form) {
    const values = Object.fromEntries(new FormData(form).entries());
    if (Object.values(values).some(value => !String(value).trim())) throw new Error("fillRequired");
    if (values.mode === "signup" && values.password !== values.confirmPassword) throw new Error("passwordsMismatch");
    return values;
  }

  async function submitAuth(form) {
    const values = Object.fromEntries(new FormData(form).entries());
    if (Object.values(values).some(value => !String(value).trim())) throw new Error("fillRequired");
    if (form.dataset.mode === "signup") {
      if (values.password !== values.confirmPassword) throw new Error("passwordsMismatch");
      const result = await window.StockStore.register(values);
      dataset = result.dataset;
      normalizeDataset();
      user = result.user;
      recordActivity(text("signupSuccess"));
      save();
      showToast(text("signupSuccess"));
    } else {
      const result = await window.StockStore.signIn(values);
      dataset = result.dataset;
      normalizeDataset();
      user = result.user;
      showToast(text("loginSuccess"));
    }
    view = "dashboard";
    render();
  }

  function setPrice(product, price) {
    if (!window.StockLogic.hasKnownCost(product.cost)) throw new Error("costRequired");
    if (window.StockLogic.isBelowCost(price, product.cost)) {
      if (can.approveBelowCost) {
        product.price = price;
        recordActivity(text("priceApproved"), product.name);
      } else {
        dataset.pendingPrices.push({ id: crypto.randomUUID(), productId: product.id, price, status: "pending", requestedBy: user.fullName });
        recordActivity(text("pendingApproval"), product.name);
      }
    } else {
      product.price = price;
      recordActivity(text("changePrice"), product.name);
    }
  }

  function handleDialogSubmit(form) {
    const values = Object.fromEntries(new FormData(form).entries());
    const id = form.dataset.id;
    switch (form.dataset.type) {
      case "product": {
        createProduct(form);
        break;
      }
      case "stock": {
        if (!can.addStock) throw new Error("permissionDenied");
        const product = productById(id);
        addBatch(product, positive(required(form, "quantity")), required(form, "expiry"));
        recordActivity(text("addStock"), product.name);
        break;
      }
      case "supplier": {
        if (!can.manageSuppliers) throw new Error("permissionDenied");
        dataset.suppliers.push({ id: crypto.randomUUID(), name: required(form, "name"), phone: values.phone.trim(), email: values.email.trim() });
        recordActivity(text("addSupplier"), values.name.trim());
        break;
      }
      case "order": {
        if (!can.manageOrders) throw new Error("permissionDenied");
        const supplier = dataset.suppliers.find(item => item.id === required(form, "supplierId"));
        const product = productById(required(form, "productId"));
        if (!supplier) throw new Error("fillRequired");
        const quantity = positive(required(form, "quantity"));
        const expiry = required(form, "expiry");
        dataset.orders.push({
          id: crypto.randomUUID(),
          number: String(dataset.orders.length + 1).padStart(4, "0"),
          supplierId: supplier.id,
          productId: product.id,
          quantity,
          receivedQuantity: 0,
          unitCost: window.StockLogic.hasKnownCost(product.cost) ? Number(product.cost) : null,
          expiry,
          status: "open"
        });
        recordActivity(text("createOrder"), product.name);
        break;
      }
      case "receive": {
        if (!can.receiveGoods) throw new Error("permissionDenied");
        const order = dataset.orders.find(item => item.id === id);
        if (!order || order.status !== "open") throw new Error("fillRequired");
        const product = productById(order.productId);
        const quantity = positive(required(form, "quantity"));
        const remainingQuantity = Math.max(0, order.quantity - (order.receivedQuantity || 0));
        if (quantity > remainingQuantity) throw new Error("invalidNumber");
        addBatch(product, quantity, required(form, "expiry"));
        order.receivedQuantity = (order.receivedQuantity || 0) + quantity;
        if (order.receivedQuantity >= order.quantity) order.status = "received";
        const supplier = dataset.suppliers.find(item => item.id === order.supplierId);
        const unitCost = order.unitCost ?? product.cost;
        recordFinanceEntry("receipt", product, supplier?.name || text("unknown"), quantity, unitCost, order.id);
        recordActivity(text("receiveGoods"), product.name);
        showToast(text("receivedSuccess"));
        break;
      }
      case "return": {
        if (!can.manageReturns) throw new Error("permissionDenied");
        const product = productById(required(form, "productId"));
        const quantity = positive(required(form, "quantity"));
        const total = product.batches.reduce((sum, batch) => sum + batch.quantity, 0);
        if (quantity > total) throw new Error("invalidNumber");
        let remaining = quantity;
        for (const batch of product.batches.slice().sort((a, b) => a.expiry.localeCompare(b.expiry))) {
          const removed = Math.min(remaining, batch.quantity);
          batch.quantity -= removed;
          remaining -= removed;
          if (!remaining) break;
        }
        product.batches = product.batches.filter(batch => batch.quantity > 0);
        const supplier = dataset.suppliers.find(item => item.id === values.supplierId);
        dataset.returns.unshift({
          id: crypto.randomUUID(), productName: product.name, supplierName: supplier?.name || text("unknown"),
          quantity, reason: required(form, "reason"), status: "recorded", at: new Date().toISOString()
        });
        recordFinanceEntry("supplierReturn", product, supplier?.name || text("unknown"), quantity, product.cost, dataset.returns[0].id);
        recordActivity(text("recordReturn"), product.name);
        showToast(text("returnSuccess"));
        break;
      }
      case "price": {
        if (!can.changePrice) throw new Error("permissionDenied");
        const product = productById(id);
        const price = Number(required(form, "price"));
        if (!Number.isFinite(price) || price < 0) throw new Error("invalidNumber");
        setPrice(product, price);
        showToast(window.StockLogic.isBelowCost(price, product.cost) && !can.approveBelowCost ? text("priceChangePending") : text("saved"));
        break;
      }
      case "cost": {
        if (!can.setCost) throw new Error("permissionDenied");
        const product = productById(id);
        const cost = Number(required(form, "cost"));
        if (!Number.isFinite(cost) || cost < 0) throw new Error("invalidNumber");
        product.cost = cost;
        recordActivity(text("changeCost"), product.name);
        break;
      }
      default: throw new Error("permissionDenied");
    }
    save();
    dialog.close();
    render();
    showToast(text("saved"));
  }

  function handleRules(form) {
    if (!can.changeRules) throw new Error("permissionDenied");
    const values = Object.fromEntries(new FormData(form).entries());
    const rules = {
      safeDays: Number(values.safeDays), watchDays: Number(values.watchDays), nearDays: Number(values.nearDays), urgentDays: Number(values.urgentDays),
      watchDiscount: Number(values.watchDiscount), nearDiscount: Number(values.nearDiscount), urgentDiscount: Number(values.urgentDiscount)
    };
    if (!window.StockLogic.validateRules(rules)) {
      throw new Error("invalidNumber");
    }
    dataset.rules = rules;
    recordActivity(text("rulesSaved"));
    save();
    render();
    showToast(text("rulesSaved"));
  }

  function approvePrice(id) {
    if (!can.approveBelowCost) throw new Error("belowCostDenied");
    const request = dataset.pendingPrices.find(item => item.id === id && item.status === "pending");
    if (!request) throw new Error("fillRequired");
    const product = productById(request.productId);
    if (!window.StockLogic.hasKnownCost(product.cost)) throw new Error("costRequired");
    if (!window.StockLogic.isBelowCost(request.price, product.cost)) {
      product.price = request.price;
    } else {
      product.price = request.price;
    }
    request.status = "approved";
    request.approvedBy = user.fullName;
    recordActivity(text("priceApproved"), product.name);
    save();
    render();
    showToast(text("priceApproved"));
  }

  function approveDiscount(productId, batchId) {
    if (!can.approveDiscount) throw new Error("permissionDenied");
    const product = productById(productId);
    if (!window.StockLogic.hasKnownCost(product.cost)) throw new Error("costRequired");
    const batch = product.batches.find(item => item.id === batchId);
    if (!batch || batch.discountApproved || batch.discountRejected) throw new Error("fillRequired");
    const { status, discount } = batchMetrics(product, batch);
    if (status === "expired" || discount <= 0) throw new Error("permissionDenied");
    const newPrice = window.StockLogic.discountedPrice(product.price, status, dataset.rules);
    if (window.StockLogic.isBelowCost(newPrice, product.cost) && !can.approveBelowCost) throw new Error("belowCostDenied");
    batch.discountApproved = discount;
    recordActivity(text("approveDiscount"), product.name);
    save();
    render();
    showToast(text("discountSaved"));
  }

  function rejectDiscount(productId, batchId) {
    if (!can.approveDiscount) throw new Error("permissionDenied");
    const product = productById(productId);
    const batch = product.batches.find(item => item.id === batchId);
    if (!batch || batch.discountApproved || batch.discountRejected) throw new Error("fillRequired");
    const { status, discount } = batchMetrics(product, batch);
    if (status === "expired" || discount <= 0) throw new Error("fillRequired");
    batch.discountRejected = true;
    recordActivity(text("reject"), product.name);
    save();
    render();
    showToast(text("saved"));
  }

  function updateReturnStatus(id, status) {
    if (!can.manageReturns) throw new Error("permissionDenied");
    if (!["recorded", "sent", "accepted", "declined"].includes(status)) throw new Error("fillRequired");
    const item = dataset.returns.find(entry => entry.id === id);
    if (!item) throw new Error("fillRequired");
    item.status = status;
    const statusKey = `return${status[0].toUpperCase()}${status.slice(1)}`;
    recordActivity(text("returnStatusUpdated"), `${item.productName}: ${text(statusKey)}`);
    save();
    render();
    showToast(text("saved"));
  }

  function writeOffBatch(productId, batchId) {
    if (!can.setCost) throw new Error("permissionDenied");
    const product = productById(productId);
    const batch = product.batches.find(item => item.id === batchId);
    if (!batch || batchMetrics(product, batch).status !== "expired" || !(Number(batch.quantity) > 0)) {
      throw new Error("permissionDenied");
    }
    if (!window.confirm(text("confirmWriteOff"))) return;
    const quantity = Number(batch.quantity);
    recordFinanceEntry("writeOff", product, "", quantity, product.cost, batch.id);
    product.batches = product.batches.filter(item => item.id !== batch.id);
    recordActivity(text("expiredWriteOff"), `${product.name} · ${quantity}`);
    save();
    render();
    showToast(text("saved"));
  }

  function downloadCsv() {
    let rows;
    let filename;
    if (view === "finance") {
      rows = [[text("date"), text("status"), text("productName"), text("supplier"), text("quantity"), text("amount")]];
      for (const entry of dataset.financialEntries) {
        rows.push([
          new Date(entry.at).toISOString(),
          text(entry.type === "receipt" ? "goodsReceipt" : entry.type === "supplierReturn" ? "supplierReturns" : entry.type === "writeOff" ? "expiredWriteOff" : "unknown"),
          entry.productName,
          entry.supplierName,
          entry.quantity,
          entry.value ?? ""
        ]);
      }
      filename = "stocksense-finance.csv";
    } else if (view === "reports") {
      rows = [[text("productId"), text("productName"), text("barcode"), text("quantity"), text("manufacturingDate"),
        text("expiryDate"), text("daysLeft"), text("status"), text("recommendedDiscount"), text("discountedPrice")]];
      for (const item of allBatches()) {
        const approved = Number(item.batch.discountApproved) || 0;
        rows.push([
          item.product.productId || item.product.barcode,
          item.product.name,
          item.product.barcode,
          item.batch.quantity,
          item.batch.manufacturingDate || "",
          item.batch.expiry,
          item.days,
          text(item.status),
          item.status === "expired" ? 0 : item.batch.discountRejected ? text("rejected") : approved || item.discount,
          approved && item.status !== "expired" ? item.product.price * (100 - approved) / 100 : ""
        ]);
      }
      filename = "stocksense-expiry-report.csv";
    } else {
      rows = [[text("barcode"), text("productName"), text("quantity"), text("expiryDate"), text("costPrice"), text("sellingPrice"), text("status")]];
      for (const { product, batch, status } of allBatches()) {
        rows.push([product.barcode, product.name, batch.quantity, batch.expiry, product.cost ?? "", product.price, text(status)]);
      }
      filename = "stocksense-inventory.csv";
    }
    const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  root.addEventListener("input", event => {
    if (event.target.id === "inventory-search") filterInventory();
    else if (event.target.id === "field-expiry") updateProductPreview();
  });

  root.addEventListener("change", async event => {
    if (event.target.id === "product-import-file") {
      try {
        await importProductsFromCsv(event.target.files[0]);
      } catch (error) {
        console.error("Could not import StockSense products.", error);
        showToast(errorMessage(error));
      } finally {
        event.target.value = "";
      }
      return;
    }
    if (event.target.id === "language-select") {
      language = event.target.value;
      try { localStorage.setItem("stocksense:language", language); } catch (error) { console.error("Could not save language preference.", error); }
      render();
      return;
    }
    if (event.target.id === "inventory-status") {
      filterInventory();
      return;
    }
    if (event.target.id === "field-expiry") {
      updateProductPreview();
      return;
    }
    if (event.target.matches("[data-return-status]")) {
      try {
        updateReturnStatus(event.target.dataset.id, event.target.value);
      } catch (error) {
        console.error("Could not update supplier return status.", error);
        showToast(errorMessage(error));
      }
    }
  });

  dialog.addEventListener("close", () => StockBarcode.stop());
  dialog.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    try {
      if (button.dataset.action === "close-dialog") dialog.close();
      else if (button.dataset.action === "product-camera") await startProductCamera();
    } catch (error) {
      console.error("StockSense dialog action failed.", error);
      showToast(errorMessage(error));
    }
  });

  root.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    try {
      if (button.dataset.view) {
        view = button.dataset.view;
        render();
      } else if (button.dataset.action === "auth-toggle") {
        authMode = authMode === "signin" ? "signup" : "signin";
        render();
      } else if (button.dataset.action === "signout") {
        if (!window.confirm(text("confirmSignOut"))) return;
        window.StockStore.clearSession();
        dataset = null;
        user = null;
        authMode = "signin";
        StockBarcode.stop();
        render();
      } else if (button.dataset.action === "import-products") {
        if (!can.changePrice) throw new Error("permissionDenied");
        root.querySelector("#product-import-file").click();
      } else if (button.dataset.action === "add-product") openForm("product");
      else if (button.dataset.action === "add-stock") openForm("stock", button.dataset.id);
      else if (button.dataset.action === "add-supplier") openForm("supplier");
      else if (button.dataset.action === "create-order") openForm("order");
      else if (button.dataset.action === "receive") openForm("receive", button.dataset.id);
      else if (button.dataset.action === "record-return") openForm("return");
      else if (button.dataset.action === "change-price") openForm("price", button.dataset.id);
      else if (button.dataset.action === "change-cost") openForm("cost", button.dataset.id);
      else if (button.dataset.action === "approve-price") approvePrice(button.dataset.id);
      else if (button.dataset.action === "discount") approveDiscount(button.dataset.product, button.dataset.batch);
      else if (button.dataset.action === "reject-discount") rejectDiscount(button.dataset.product, button.dataset.batch);
      else if (button.dataset.action === "write-off") writeOffBatch(button.dataset.product, button.dataset.batch);
      else if (button.dataset.action === "export") downloadCsv();
      else if (button.dataset.action === "camera") startCamera();
    } catch (error) {
      console.error("StockSense action failed.", error);
      showToast(errorMessage(error));
    }
  });

  root.addEventListener("submit", async event => {
    event.preventDefault();
    try {
      if (event.target.id === "product-form") {
        createProduct(event.target);
        save();
        view = "products";
        render();
        showToast(text("added"));
      } else if (event.target.id === "auth-form") await submitAuth(event.target);
      else if (event.target.id === "scan-form") {
        const barcode = required(event.target, "barcode");
        const product = dataset.products.find(item => item.barcode === barcode);
        scanResult = product
          ? `${text("foundProduct")}: ${esc(product.name)} · ${esc(product.barcode)}`
          : text("barcodeNotFound");
        renderScan();
      }
    } catch (error) {
      console.error("StockSense form failed.", error);
      showToast(errorMessage(error));
    }
  });

  dialogForm.addEventListener("submit", event => {
    event.preventDefault();
    try { handleDialogSubmit(dialogForm); }
    catch (error) {
      console.error("StockSense dialog form failed.", error);
      showToast(errorMessage(error));
    }
  });

  root.addEventListener("submit", event => {
    if (event.target.id !== "rules-form") return;
    event.preventDefault();
    try { handleRules(event.target); }
    catch (error) {
      console.error("StockSense rules form failed.", error);
      showToast(errorMessage(error));
    }
  });

  async function startCamera() {
    const video = document.getElementById("camera-video");
    video.classList.remove("hidden");
    try {
      await window.StockBarcode.start(video, value => {
        scanResult = `${text("scanned")} ${esc(value)}`;
        renderScan();
      }, () => showToast(text("cameraUnavailable")));
    } catch (error) {
      console.error("Could not start barcode camera.", error);
      showToast(text("cameraUnavailable"));
    }
  }

  async function startProductCamera() {
    if (!can.changePrice) throw new Error("permissionDenied");
    const video = dialogFields.querySelector("#product-camera-video");
    const input = dialogFields.querySelector("#field-barcode");
    if (!video || !input) throw new Error("fillRequired");
    video.classList.remove("hidden");
    try {
      await window.StockBarcode.start(video, value => {
        input.value = value;
        video.classList.add("hidden");
        input.focus();
        showToast(text("scanned"));
      }, () => {
        video.classList.add("hidden");
        showToast(text("cameraUnavailable"));
      });
    } catch (error) {
      console.error("Could not scan a product barcode.", error);
      video.classList.add("hidden");
      showToast(text("cameraUnavailable"));
    }
  }

  document.querySelectorAll("[data-i18n]").forEach(node => {
    node.textContent = text(node.dataset.i18n);
  });

  async function initialize() {
    try {
      await window.StockStore.ensureDemoAccount();
    } catch (error) {
      console.error("Could not seed the demo account.", error);
    }
    const saved = window.StockStore.getSession();
    if (saved) {
      dataset = saved.dataset;
      normalizeDataset();
      user = saved.user;
    }
    render();
  }

  initialize();
})();
