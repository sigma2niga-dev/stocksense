const test = require("node:test");
const assert = require("node:assert/strict");
const logic = require("../js/logic.js");

test("expiry statuses use the documented day boundaries", () => {
  assert.equal(logic.expiryStatus(11), "safe");
  assert.equal(logic.expiryStatus(10), "watch");
  assert.equal(logic.expiryStatus(6), "watch");
  assert.equal(logic.expiryStatus(5), "near");
  assert.equal(logic.expiryStatus(3), "near");
  assert.equal(logic.expiryStatus(2), "urgent");
  assert.equal(logic.expiryStatus(0), "urgent");
  assert.equal(logic.expiryStatus(-1), "expired");
});

test("discounts match each active status and never discount expired stock", () => {
  assert.equal(logic.discountPercent("safe"), 0);
  assert.equal(logic.discountPercent("watch"), 5);
  assert.equal(logic.discountPercent("near"), 15);
  assert.equal(logic.discountPercent("urgent"), 30);
  assert.equal(logic.discountPercent("expired"), 0);
  assert.equal(logic.discountedPrice(10, "urgent"), 7);
});

test("expiry rules can be customized", () => {
  const rules = { ...logic.defaults, safeDays: 20, watchDays: 12, nearDays: 5, urgentDays: 1 };
  assert.equal(logic.expiryStatus(20, rules), "watch");
  assert.equal(logic.expiryStatus(11, rules), "near");
  assert.equal(logic.expiryStatus(4, rules), "near");
  assert.equal(logic.expiryStatus(1, rules), "urgent");
});

test("below-cost prices are identified and positive quantities validated", () => {
  assert.equal(logic.isBelowCost(9, 10), true);
  assert.equal(logic.isBelowCost(10, 10), false);
  assert.equal(logic.validPositiveNumber("0.5"), true);
  assert.equal(logic.validPositiveNumber("0"), false);
  assert.equal(logic.validPositiveNumber("no"), false);
});

test("CSV parsing handles quoted commas and escaped quotes", () => {
  assert.deepEqual(logic.parseCsv('Product,Note\r\n"Bread, milk","say ""fresh"""\r\n'), [
    ["Product", "Note"],
    ["Bread, milk", 'say "fresh"']
  ]);
  assert.throws(() => logic.parseCsv('"unfinished'), { message: "invalidImportFile" });
});

test("unknown costs stay unavailable in finance estimates", () => {
  assert.equal(logic.hasKnownCost(null), false);
  assert.equal(logic.hasKnownCost(0), true);
  const summary = logic.summarizeFinance(
    [{ id: "milk", cost: null, price: 8, batches: [{ quantity: 4, expiry: "2100-01-01" }] }],
    [{ productId: "milk", quantity: 2, status: "open" }],
    [{ type: "receipt", value: null }]
  );
  assert.equal(summary.stockAtCost, null);
  assert.equal(summary.potentialSales, 32);
  assert.equal(summary.estimatedMargin, null);
  assert.equal(summary.estimatedDiscountedMargin, null);
  assert.equal(summary.committedPurchases, null);
  assert.equal(summary.recordedPurchases, null);
});

test("custom expiry rules must be ordered and discounts stay within 0 to 100", () => {
  assert.equal(logic.validateRules(logic.defaults), true);
  assert.equal(logic.validateRules({ ...logic.defaults, urgentDays: 3 }), false);
  assert.equal(logic.validateRules({ ...logic.defaults, nearDiscount: 101 }), false);
});

test("finance summary separates inventory, open purchase commitments, receipts, and returns", () => {
  const products = [
    { id: "milk", cost: 5, price: 8, batches: [{ quantity: 4, expiry: "2100-01-01" }] },
    { id: "bread", cost: 2, price: 3, batches: [{ quantity: 3, expiry: "2100-01-01" }, { quantity: 2, expiry: "2000-01-01" }] }
  ];
  const orders = [
    { productId: "milk", quantity: 10, receivedQuantity: 4, unitCost: 5, status: "open" },
    { productId: "bread", quantity: 2, unitCost: 2, status: "received" }
  ];
  const entries = [
    { type: "receipt", value: 20 },
    { type: "supplierReturn", value: 5 }
  ];

  assert.deepEqual(logic.summarizeFinance(products, orders, entries), {
    stockAtCost: 30,
    potentialSales: 41,
    estimatedMargin: 15,
    discountedPotentialSales: 41,
    estimatedDiscountedMargin: 15,
    committedPurchases: 30,
    recordedPurchases: 20,
    supplierReturnValue: 5,
    writeOffValue: 0
  });
});

test("finance estimates approved discounts and records expired-stock write-offs", () => {
  const products = [{
    id: "milk",
    cost: 2,
    price: 10,
    batches: [
      { quantity: 3, expiry: "2100-01-01", discountApproved: 10 },
      { quantity: 5, expiry: "2000-01-01", discountApproved: 50 }
    ]
  }];
  const entries = [{ type: "writeOff", value: 4 }];

  assert.deepEqual(logic.summarizeFinance(products, [], entries), {
    stockAtCost: 16,
    potentialSales: 30,
    estimatedMargin: 24,
    discountedPotentialSales: 27,
    estimatedDiscountedMargin: 21,
    committedPurchases: 0,
    recordedPurchases: 0,
    supplierReturnValue: 0,
    writeOffValue: 4
  });
});
