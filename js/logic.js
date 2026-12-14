(function (root) {
  const defaults = Object.freeze({
    safeDays: 10,
    watchDays: 6,
    nearDays: 3,
    urgentDays: 2,
    watchDiscount: 5,
    nearDiscount: 15,
    urgentDiscount: 30
  });

  function expiryStatus(daysLeft, rules = defaults) {
    if (!Number.isFinite(daysLeft)) throw new TypeError("daysLeft must be a number");
    if (daysLeft < 0) return "expired";
    if (daysLeft <= rules.urgentDays) return "urgent";
    if (daysLeft < rules.watchDays) return "near";
    if (daysLeft <= rules.safeDays) return "watch";
    return "safe";
  }

  function daysUntil(expiry, today = new Date()) {
    const date = new Date(`${expiry}T00:00:00`);
    if (Number.isNaN(date.getTime())) throw new TypeError("expiry must be a valid date");
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.floor((date.getTime() - start.getTime()) / 86400000);
  }

  function discountPercent(status, rules = defaults) {
    if (status === "watch") return rules.watchDiscount;
    if (status === "near") return rules.nearDiscount;
    if (status === "urgent") return rules.urgentDiscount;
    return 0;
  }

  function discountedPrice(price, status, rules = defaults) {
    if (!Number.isFinite(price) || price < 0) throw new TypeError("price must be a non-negative number");
    return Math.round(price * (100 - discountPercent(status, rules))) / 100;
  }

  function isBelowCost(price, cost) {
    if (!Number.isFinite(price) || !Number.isFinite(cost)) throw new TypeError("price and cost must be numbers");
    return price < cost;
  }

  function validPositiveNumber(value) {
    return Number.isFinite(Number(value)) && Number(value) > 0;
  }

  function validateRules(rules) {
    const thresholds = [rules.safeDays, rules.watchDays, rules.nearDays, rules.urgentDays];
    const discounts = [rules.watchDiscount, rules.nearDiscount, rules.urgentDiscount];
    return thresholds.every(Number.isInteger) &&
      rules.safeDays > rules.watchDays &&
      rules.watchDays > rules.nearDays &&
      rules.nearDays > rules.urgentDays &&
      rules.urgentDays >= 0 &&
      discounts.every(value => Number.isFinite(value) && value >= 0 && value <= 100) &&
      rules.watchDiscount <= rules.nearDiscount &&
      rules.nearDiscount <= rules.urgentDiscount;
  }

  function summarizeFinance(products = [], orders = [], entries = [], rules = defaults) {
    const inventory = products.reduce((totals, product) => {
      let quantity = 0;
      let saleableQuantity = 0;
      const cost = Number(product.cost) || 0;
      const price = Number(product.price) || 0;
      for (const batch of product.batches || []) {
        const batchQuantity = Number(batch.quantity) || 0;
        quantity += batchQuantity;
        if (!batch.expiry || expiryStatus(daysUntil(batch.expiry), rules) !== "expired") {
          saleableQuantity += batchQuantity;
          const discount = Math.min(100, Math.max(0, Number(batch.discountApproved) || 0));
          const discountedPrice = price * (100 - discount) / 100;
          totals.discountedPotentialSales += batchQuantity * discountedPrice;
          totals.estimatedDiscountedMargin += batchQuantity * (discountedPrice - cost);
        }
      }
      totals.stockAtCost += quantity * cost;
      totals.potentialSales += saleableQuantity * price;
      totals.estimatedMargin += saleableQuantity * (price - cost);
      return totals;
    }, {
      stockAtCost: 0,
      potentialSales: 0,
      estimatedMargin: 0,
      discountedPotentialSales: 0,
      estimatedDiscountedMargin: 0
    });

    const productsById = new Map(products.map(product => [product.id, product]));
    const committedPurchases = orders.reduce((sum, order) => {
      if (order.status !== "open") return sum;
      const remaining = Math.max(0, Number(order.quantity) - (Number(order.receivedQuantity) || 0));
      const unitCost = Number(order.unitCost ?? productsById.get(order.productId)?.cost) || 0;
      return sum + remaining * unitCost;
    }, 0);

    const recordedPurchases = entries
      .filter(entry => entry.type === "receipt")
      .reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
    const supplierReturnValue = entries
      .filter(entry => entry.type === "supplierReturn")
      .reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
    const writeOffValue = entries
      .filter(entry => entry.type === "writeOff")
      .reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);

    return { ...inventory, committedPurchases, recordedPurchases, supplierReturnValue, writeOffValue };
  }

  const api = { defaults, expiryStatus, daysUntil, discountPercent, discountedPrice, isBelowCost, validPositiveNumber, validateRules, summarizeFinance };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StockLogic = api;
})(globalThis);
