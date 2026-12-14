(function (root) {
  const STORAGE_PREFIX = "stocksense:company:";
  const SESSION_KEY = "stocksense:session";

  function companyKey(company) {
    return String(company).trim().toLocaleLowerCase();
  }

  function storageKey(company) {
    return STORAGE_PREFIX + encodeURIComponent(companyKey(company));
  }

  function emptyDataset(company) {
    return {
      company: company.trim(),
      users: [],
      products: [],
      suppliers: [],
      orders: [],
      returns: [],
      financialEntries: [],
      activities: [],
      pendingPrices: [],
      rules: { ...root.StockLogic.defaults }
    };
  }

  function readCompany(company) {
    const raw = localStorage.getItem(storageKey(company));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.products)) {
      throw new Error("Stored company data is not valid.");
    }
    return parsed;
  }

  function save(dataset) {
    try {
      localStorage.setItem(storageKey(dataset.company), JSON.stringify(dataset));
    } catch (error) {
      throw new Error("Could not save browser data.", { cause: error });
    }
  }

  async function passwordDigest(password, salt) {
    if (!root.crypto || !root.crypto.subtle) throw new Error("Secure password storage is unavailable in this browser.");
    const encoder = new TextEncoder();
    const material = await root.crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await root.crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: encoder.encode(salt), iterations: 120000, hash: "SHA-256" },
      material,
      256
    );
    return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function register(details) {
    const dataset = readCompany(details.company) || emptyDataset(details.company);
    const username = details.username.trim().toLocaleLowerCase();
    const employeeId = details.employeeId.trim().toLocaleLowerCase();
    if (dataset.users.some(user => user.username === username || user.employeeId === employeeId)) {
      throw new Error("companyExists");
    }
    const salt = root.crypto.randomUUID();
    dataset.users.push({
      fullName: details.fullName.trim(),
      employeeId,
      username,
      role: details.role,
      salt,
      passwordHash: await passwordDigest(details.password, salt)
    });
    save(dataset);
    setSession(dataset.company, username);
    return { dataset, user: dataset.users[dataset.users.length - 1] };
  }

  async function signIn(details) {
    const dataset = readCompany(details.company);
    const username = details.username.trim().toLocaleLowerCase();
    const employeeId = details.employeeId.trim().toLocaleLowerCase();
    const user = dataset?.users.find(item => item.username === username && item.employeeId === employeeId && item.role === details.role);
    if (!user || await passwordDigest(details.password, user.salt) !== user.passwordHash) throw new Error("invalidCredentials");
    setSession(dataset.company, username);
    return { dataset, user };
  }

  async function ensureDemoAccount() {
    const company = "Demo Market";
    const dataset = readCompany(company) || emptyDataset(company);
    if (!dataset.users.some(user => user.username === "demo")) {
      const salt = root.crypto.randomUUID();
      dataset.users.push({
        fullName: "Demo Manager",
        employeeId: "emp001",
        username: "demo",
        role: "manager",
        salt,
        passwordHash: await passwordDigest("demo123", salt)
      });
    }

    if (dataset.products.length === 0) {
      const today = new Date();
      const expiry = days => {
        const date = new Date(today);
        date.setDate(date.getDate() + days);
        return date.toISOString().slice(0, 10);
      };
      const supplierId = root.crypto.randomUUID();
      dataset.suppliers = [{
        id: supplierId,
        name: "Fresh Foods Wholesale",
        phone: "555-0100",
        email: "orders@example.com"
      }];
      dataset.products = [
        { id: root.crypto.randomUUID(), barcode: "890100000001", name: "Whole Milk", category: "Dairy", price: 70, cost: 55, batches: [{ id: root.crypto.randomUUID(), quantity: 24, expiry: expiry(12), discountApproved: 0 }] },
        { id: root.crypto.randomUUID(), barcode: "890100000002", name: "Fresh Bread", category: "Bakery", price: 45, cost: 28, batches: [{ id: root.crypto.randomUUID(), quantity: 18, expiry: expiry(2), discountApproved: 0 }] },
        { id: root.crypto.randomUUID(), barcode: "890100000003", name: "Strawberries", category: "Produce", price: 180, cost: 120, batches: [{ id: root.crypto.randomUUID(), quantity: 10, expiry: expiry(-1), discountApproved: 0 }] }
      ];
      dataset.activities = [{
        id: root.crypto.randomUUID(),
        at: today.toISOString(),
        user: "Demo Manager",
        message: "Demo company data loaded.",
        details: ""
      }];
    }
    save(dataset);
  }

  function setSession(company, username) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ company, username }));
  }

  function getSession() {
    try {
      const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (!session?.company || !session?.username) return null;
      const dataset = readCompany(session.company);
      const user = dataset?.users.find(item => item.username === session.username);
      return user ? { dataset, user } : null;
    } catch (error) {
      console.error("Could not load the saved StockSense session.", error);
      return null;
    }
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  root.StockStore = { readCompany, save, register, signIn, ensureDemoAccount, getSession, clearSession };
})(globalThis);
