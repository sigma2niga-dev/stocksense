(function () {
  const { t } = window.StockI18n;
  const root = document.getElementById("app");
  const dialog = document.getElementById("form-dialog");
  const dialogForm = document.getElementById("dialog-form");
  const dialogTitle = document.getElementById("dialog-title");
  const dialogFields = document.getElementById("dialog-fields");
  const toast = document.getElementById("toast");
  const roles = ["manager", "assistantManager", "employee"];
  const views = ["dashboard", "supplyChain", "products", "scan", "suppliers", "orders", "returns", "finance", "activity", "settings"];
  const navigationIcons = { dashboard: "🏠", supplyChain: "🚚", products: "📦", scan: "▦", suppliers: "🚚", orders: "🧾", returns: "↩️", finance: "💰", activity: "📋", settings: "⚙️" };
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

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
  }

  function errorMessage(error) {
    const key = ["companyExists", "invalidCredentials", "passwordsMismatch", "fillRequired", "invalidNumber",
      "invalidDate", "duplicateBarcode", "permissionDenied", "belowCostDenied"].includes(error.message)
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
    if (!Array.isArray(dataset.financialEntries)) dataset.financialEntries = [];
    for (const order of dataset.orders) {
      if (!Number.isFinite(Number(order.receivedQuantity))) order.receivedQuantity = order.status === "received" ? Number(order.quantity) || 0 : 0;
    }
  }

  function recordFinanceEntry(type, product, supplierName, quantity, unitCost, sourceId) {
    dataset.financialEntries.unshift({
      id: crypto.randomUUID(),
      type,
      productName: product.name,
      supplierName,
      quantity,
      unitCost,
      value: quantity * unitCost,
      sourceId,
      at: new Date().toISOString()
    });
  }

  function field(name, labelKey, type = "text", required = true, value = "", extra = "") {
    const wide = extra.includes("wide") ? " wide" : "";
    return `<div class="field${wide}"><label for="field-${esc(name)}">${text(labelKey)}</label><input id="field-${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}"${required ? " required" : ""}${extra.replace("wide", "")}></div>`;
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
      if (item === "suppliers" || item === "returns") return can.manageSuppliers;
      if (item === "settings") return can.changeRules;
      return true;
    });
  }

  function renderShell(content) {
    root.innerHTML = `<header class="topbar"><h1 class="brand">📦 ${text("appName")}</h1>
      <div class="topbar-right"><span>${esc(user.fullName)} · ${text(user.role)}</span>${languageSelector()}
      <button class="button secondary small" data-action="signout">${text("signOut")}</button></div></header>
      <main class="shell"><nav class="tabs" aria-label="${esc(text("dashboard"))}">${navItems().map(item =>
        `<button class="tab${view === item ? " active" : ""}" data-view="${item}">${navigationIcons[item]} ${text(item)}</button>`
      ).join("")}</nav>${content}</main>`;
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
    const costValue = batches.reduce((sum, item) => sum + item.batch.quantity * item.product.cost, 0);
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
      <div class="metric"><strong>${urgent.length}</strong><span>${text("urgentBatches")}</span></div>
      <div class="metric"><strong>${currency(costValue)}</strong><span>${text("stockValue")}</span></div>
    </section><section class="panel" style="margin-top:1rem"><div class="panel-heading"><h2>${text("urgentBatches")}</h2>
      <button class="button primary" data-view="products">📦 ${text("products")}</button></div>${urgentCards}</section>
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

  function renderProducts() {
    const rows = allBatches().map(item => {
      const approved = item.batch.discountApproved;
      const controls = `<div class="row">
        <button class="button secondary small" data-action="add-stock" data-id="${esc(item.product.id)}">${text("addStock")}</button>
        ${can.changePrice ? `<button class="button secondary small" data-action="change-price" data-id="${esc(item.product.id)}">${text("changePrice")}</button>` : ""}
        ${can.setCost ? `<button class="button secondary small" data-action="change-cost" data-id="${esc(item.product.id)}">${text("changeCost")}</button>` : ""}
        ${can.approveDiscount && item.discount && !approved && item.status !== "expired" ? `<button class="button primary small" data-action="discount" data-product="${esc(item.product.id)}" data-batch="${esc(item.batch.id)}">${text("approveDiscount")} ${item.discount}%</button>` : ""}
      </div>`;
      return `<tr><td><strong>${esc(item.product.name)}</strong><br><span class="muted">${esc(item.product.barcode)}</span></td>
        <td>${esc(item.batch.quantity)}</td><td>${esc(item.batch.expiry)}</td>
        <td><span class="badge ${item.status}">${text(item.status)}</span></td>
        <td>${item.status === "expired" ? "—" : `${approved ? approved : item.discount}%`}</td>
        <td>${currency(item.product.price)}</td><td>${controls}</td></tr>`;
    }).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("products")}</h2>
      <div class="top-actions">${can.changePrice ? `<button class="button primary" data-action="add-product">＋ ${text("addProduct")}</button>` : ""}
      <button class="button secondary" data-action="export">${text("exportCsv")}</button></div></div>
      ${rows ? `<div class="table-wrap"><table><thead><tr><th>${text("productName")}</th><th>${text("quantity")}</th><th>${text("expiryDate")}</th><th>${text("status")}</th><th>${text("discount")}</th><th>${text("sellingPrice")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">${text("noProducts")}</p>`}
      <p class="footnote">${text("noDiscountExpired")}</p></section>`);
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
      const unitCost = Number(order.unitCost ?? product?.cost) || 0;
      return `<div class="card-row"><div><strong>${text("orderNumber")} #${esc(order.number)} · ${esc(product?.name || text("unknown"))}</strong>
        <p>${text("supplier")}: ${esc(dataset.suppliers.find(item => item.id === order.supplierId)?.name || text("unknown"))}</p>
        <p>${text("orderedQty")}: ${esc(order.quantity)} · ${text("receivedQty")}: ${esc(receivedQuantity)} · ${text("remainingQty")}: ${esc(remainingQuantity)}</p>
        <p>${text("expectedCost")}: ${currency(remainingQuantity * unitCost)}</p>
        <span class="badge">${text(order.status === "received" ? "received" : "open")}</span></div>
        ${order.status === "open" && remainingQuantity > 0 && can.receiveGoods ? `<button class="button primary small" data-action="receive" data-id="${esc(order.id)}">${text("receiveGoods")}</button>` : ""}</div>`;
    }).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("orders")}</h2>
      ${can.manageOrders ? `<button class="button primary" data-action="create-order">＋ ${text("createOrder")}</button>` : ""}</div>
      <div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderReturns() {
    const list = dataset.returns.map(item => `<div class="card-row"><div><strong>${esc(item.productName)}</strong>
      <p>${text("supplier")}: ${esc(item.supplierName)} · ${text("quantity")}: ${esc(item.quantity)} · ${esc(item.reason)}</p>
      <small>${esc(new Date(item.at).toLocaleDateString())}</small></div></div>`).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("returns")}</h2>
      <button class="button primary" data-action="record-return">＋ ${text("recordReturn")}</button></div>
      <p class="notice">${text("noSupplierRefund")}</p><div class="stack">${list || `<p class="empty">${text("noItems")}</p>`}</div></section>`);
  }

  function renderFinance() {
    const summary = window.StockLogic.summarizeFinance(dataset.products, dataset.orders, dataset.financialEntries);
    const rows = dataset.products.map(product => {
      const quantity = product.batches.reduce((sum, batch) => sum + batch.quantity, 0);
      return `<tr><td>${esc(product.name)}</td><td>${quantity}</td><td>${currency(quantity * product.cost)}</td>
        <td>${currency(quantity * product.price)}</td><td>${currency(quantity * (product.price - product.cost))}</td></tr>`;
    }).join("");
    const entries = dataset.financialEntries.slice().sort((a, b) => b.at.localeCompare(a.at)).map(entry =>
      `<tr><td>${esc(new Date(entry.at).toLocaleDateString())}</td>
        <td>${text(entry.type === "receipt" ? "goodsReceipt" : "supplierReturns")}</td>
        <td>${esc(entry.productName)}</td><td>${esc(entry.supplierName)}</td>
        <td>${esc(entry.quantity)}</td><td>${currency(entry.value)}</td></tr>`
    ).join("");
    renderShell(`<section class="panel"><div class="panel-heading"><h2>${text("finance")}</h2>
      <button class="button secondary" data-action="export">${text("exportCsv")}</button></div>
      <div class="grid">
        <div class="metric"><strong>${currency(summary.stockAtCost)}</strong><span>${text("inventoryAtCost")}</span></div>
        <div class="metric"><strong>${currency(summary.potentialSales)}</strong><span>${text("potentialSales")}</span></div>
        <div class="metric"><strong>${currency(summary.estimatedMargin)}</strong><span>${text("estimatedGrossMargin")}</span></div>
        <div class="metric"><strong>${currency(summary.committedPurchases)}</strong><span>${text("committedPurchases")}</span></div>
        <div class="metric"><strong>${currency(summary.recordedPurchases)}</strong><span>${text("recordedPurchases")}</span></div>
        <div class="metric"><strong>${currency(summary.supplierReturnValue)}</strong><span>${text("supplierReturnValue")}</span></div>
      </div>
      <p class="notice">${text("financeDisclaimer")} ${text("returnValueDisclaimer")}</p>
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
    const renderers = { dashboard: renderDashboard, supplyChain: renderSupplyChain, products: renderProducts, scan: renderScan, suppliers: renderSuppliers, orders: renderOrders, returns: renderReturns, finance: renderFinance, activity: renderActivity, settings: renderSettings };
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
        fields = field("barcode", "barcode") + field("name", "productName") + field("category", "category", "text", false) +
          field("price", "sellingPrice", "number", true, "", ' min="0" step="0.01"') +
          (can.setCost ? field("cost", "costPrice", "number", true, "", ' min="0" step="0.01"') : "") +
          field("quantity", "quantity", "number", true, "", ' min="0.01" step="any"') +
          field("expiry", "expiryDate", "date") +
          (suppliers.length ? selectField("supplierId", "supplier", [{ value: "", label: text("selectSupplier") }, ...suppliers], false) : "");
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

  function addBatch(product, quantity, expiry) {
    try { window.StockLogic.daysUntil(expiry); }
    catch { throw new Error("invalidDate"); }
    product.batches.push({ id: crypto.randomUUID(), quantity, expiry, discountApproved: 0 });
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
        if (!can.changePrice) throw new Error("permissionDenied");
        const barcode = required(form, "barcode");
        if (dataset.products.some(item => item.barcode === barcode)) throw new Error("duplicateBarcode");
        const name = required(form, "name");
        const price = Number(required(form, "price"));
        if (!Number.isFinite(price) || price < 0) throw new Error("invalidNumber");
        const cost = can.setCost ? Number(required(form, "cost")) : 0;
        if (!Number.isFinite(cost) || cost < 0) throw new Error("invalidNumber");
        const quantity = positive(required(form, "quantity"));
        const expiry = required(form, "expiry");
        const product = { id: crypto.randomUUID(), barcode, name, category: values.category.trim(), price, cost, batches: [] };
        addBatch(product, quantity, expiry);
        dataset.products.push(product);
        recordActivity(text("addProduct"), name);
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
          unitCost: Number(product.cost) || 0,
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
        const unitCost = Number(order.unitCost ?? product.cost) || 0;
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
          quantity, reason: required(form, "reason"), at: new Date().toISOString()
        });
        recordFinanceEntry("supplierReturn", product, supplier?.name || text("unknown"), quantity, Number(product.cost) || 0, dataset.returns[0].id);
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
    const batch = product.batches.find(item => item.id === batchId);
    if (!batch) throw new Error("fillRequired");
    const { status, discount } = batchMetrics(product, batch);
    if (status === "expired") throw new Error("permissionDenied");
    batch.discountApproved = discount;
    recordActivity(text("approveDiscount"), product.name);
    save();
    render();
    showToast(text("discountSaved"));
  }

  function downloadCsv() {
    let rows;
    let filename;
    if (view === "finance") {
      rows = [[text("date"), text("status"), text("productName"), text("supplier"), text("quantity"), text("amount")]];
      for (const entry of dataset.financialEntries) {
        rows.push([
          new Date(entry.at).toISOString(),
          text(entry.type === "receipt" ? "goodsReceipt" : "supplierReturns"),
          entry.productName,
          entry.supplierName,
          entry.quantity,
          entry.value
        ]);
      }
      filename = "stocksense-finance.csv";
    } else {
      rows = [[text("barcode"), text("productName"), text("quantity"), text("expiryDate"), text("costPrice"), text("sellingPrice"), text("status")]];
      for (const { product, batch, status } of allBatches()) {
        rows.push([product.barcode, product.name, batch.quantity, batch.expiry, product.cost, product.price, text(status)]);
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

  root.addEventListener("change", event => {
    if (event.target.id !== "language-select") return;
    language = event.target.value;
    try { localStorage.setItem("stocksense:language", language); } catch (error) { console.error("Could not save language preference.", error); }
    render();
  });

  root.addEventListener("click", event => {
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
      } else if (button.dataset.action === "close-dialog") {
        dialog.close();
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
      if (event.target.id === "auth-form") await submitAuth(event.target);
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
