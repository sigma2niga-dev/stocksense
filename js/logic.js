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

  function hasKnownCost(value) {
    return value !== null && value !== undefined && value !== "" &&
      Number.isFinite(Number(value)) && Number(value) >= 0;
  }

  function parseCsv(input) {
    if (typeof input !== "string") throw new TypeError("CSV input must be text.");
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;
    let afterQuote = false;

    for (let index = 0; index < input.length; index += 1) {
      const character = input[index];
      if (quoted) {
        if (character === '"' && input[index + 1] === '"') {
          value += '"';
          index += 1;
        } else if (character === '"') {
          quoted = false;
          afterQuote = true;
        } else {
          value += character;
        }
      } else if (afterQuote) {
        if (character === ",") {
          row.push(value);
          value = "";
          afterQuote = false;
        } else if (character === "\n" || character === "\r") {
          row.push(value);
          rows.push(row);
          row = [];
          value = "";
          afterQuote = false;
          if (character === "\r" && input[index + 1] === "\n") index += 1;
        } else if (!/\s/.test(character)) {
          throw new Error("invalidImportFile");
        }
      } else if (character === '"') {
        if (value.trim()) throw new Error("invalidImportFile");
        value = "";
        quoted = true;
      } else if (character === ",") {
        row.push(value);
        value = "";
      } else if (character === "\n" || character === "\r") {
        row.push(value);
        rows.push(row);
        row = [];
        value = "";
        if (character === "\r" && input[index + 1] === "\n") index += 1;
      } else {
        value += character;
      }
    }

    if (quoted) throw new Error("invalidImportFile");
    if (value || row.length || afterQuote) {
      row.push(value);
      rows.push(row);
    }
    return rows.filter(cells => cells.some(cell => cell.trim()));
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
      const costKnown = hasKnownCost(product.cost);
      const cost = costKnown ? Number(product.cost) : 0;
      if (!costKnown) totals.costComplete = false;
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
      estimatedDiscountedMargin: 0,
      costComplete: true
    });

    const productsById = new Map(products.map(product => [product.id, product]));
    const committedPurchases = orders.reduce((sum, order) => {
      if (order.status !== "open") return sum;
      const remaining = Math.max(0, Number(order.quantity) - (Number(order.receivedQuantity) || 0));
      const rawUnitCost = order.unitCost ?? productsById.get(order.productId)?.cost;
      if (!hasKnownCost(rawUnitCost) || sum === null) return null;
      const unitCost = Number(rawUnitCost);
      return sum + remaining * unitCost;
    }, 0);

    const sumEntries = type => {
      const matching = entries.filter(entry => entry.type === type);
      if (matching.some(entry => entry.value === null || !Number.isFinite(Number(entry.value)))) return null;
      return matching.reduce((sum, entry) => sum + Number(entry.value), 0);
    };

    const { costComplete, ...totals } = inventory;
    return {
      ...totals,
      stockAtCost: costComplete ? inventory.stockAtCost : null,
      estimatedMargin: costComplete ? inventory.estimatedMargin : null,
      estimatedDiscountedMargin: costComplete ? inventory.estimatedDiscountedMargin : null,
      committedPurchases,
      recordedPurchases: sumEntries("receipt"),
      supplierReturnValue: sumEntries("supplierReturn"),
      writeOffValue: sumEntries("writeOff")
    };
  }

  const api = { defaults, expiryStatus, daysUntil, discountPercent, discountedPrice, isBelowCost, validPositiveNumber, hasKnownCost, parseCsv, validateRules, summarizeFinance };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StockLogic = api;
})(globalThis);
