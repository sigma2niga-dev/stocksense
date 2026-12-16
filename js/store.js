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

    const sampleProducts = [
      ["P003", "02954302", "KAPIVA JUICE AMLA 1L", "Drinks/Juices", 1, 280, "2026-10-01", "2027-03-31"],
      ["P004", "00031501", "PEPPY CHEESE BALLS 50G", "Crunchy snacks/Wafers", 18, 60, "2026-10-15", "2027-04-15"],
      ["P005", "00125101", "PEPPY PANJABI TADAKA CORN BALLS 50G", "Crunchy snacks/Wafers", 7, 60, "2026-10-12", "2027-04-12"],
      ["P006", "00124901", "PIKNIK POPS CHEESE & CHILLI 50G", "Crunchy snacks/Wafers", 4, 60, "2026-10-10", "2027-04-10"],
      ["P007", "00127601", "PIKNIK POPS JALAPENO 50G", "Crunchy snacks/Wafers", 2, 60, "2026-10-11", "2027-04-11"],
      ["P008", "03581902", "AMERICANO WAFER CRUNCHY BUTTER SCOTCH 13G", "Crunchy snacks/Wafers", 1, 100, "2026-10-01", "2027-04-01"],
      ["P009", "03094002", "AMERICANO WAFER CRUNCHY BUTTER SCOTCH 60G", "Crunchy snacks/Wafers", 3, 50, "2026-10-05", "2027-04-05"],
      ["P010", "03094003", "AMERICANO WAFER CRUNCHY CARAMEL 60G", "Crunchy snacks/Wafers", 8, 50, "2026-10-06", "2027-04-06"],
      ["P011", "03582102", "AMERICANO WAFER CRUNCHY CHOCOLATE 60G", "Crunchy snacks/Wafers", 1, 50, "2026-10-07", "2027-04-07"],
      ["P012", "03581702", "AMERICANO WAFER CRUNCHY ORANGE 130G", "Crunchy snacks/Wafers", 1, 100, "2026-09-15", "2027-03-15"],
      ["P013", "03581402", "AMERICANO WAFER CRUNCHY ORANGE 60G", "Crunchy snacks/Wafers", 3, 50, "2026-10-08", "2027-04-08"],
      ["P014", "0302402", "AMERICANO WAFER CRUNCHY VANILLA 60G", "Crunchy snacks/Wafers", 1, 50, "2026-10-09", "2027-04-09"],
      ["P015", "03262902", "COCO ROYAL BASIL SEED BLUEBERRY 290ML", "Drinks/Juices", 2, 99, "2026-10-01", "2027-01-31"],
      ["P016", "03263202", "COCO ROYAL BASIL SEED STRAWBERRY 290ML", "Drinks/Juices", 2, 99, "2026-10-02", "2027-02-01"],
      ["P017", "03514901", "COCO ROYAL COCONUT WATER PULP 290ML", "Drinks/Juices", 2, 99, "2026-09-25", "2027-01-25"],
      ["P018", "01393501", "COCO ROYAL TENDER COCONUT WATER 200ML", "Drinks/Juices", 2, 60, "2026-10-01", "2027-02-01"],
      ["P023", "02727801", "DOBRA POP GOLI SODA APPLE MOJITO 225ML", "Drinks/Juices", 4, 75, "2026-10-01", "2027-01-01"],
      ["P024", "02728401", "DOBRA POP GOLI SODA BLUEBERRY 225ML", "Drinks/Juices", 2, 75, "2026-09-25", "2026-12-25"],
      ["P025", "02729601", "DOBRA POP GOLI SODA GRAPE 225ML", "Drinks/Juices", 1, 75, "2026-09-20", "2026-12-20"],
      ["P026", "02729501", "DOBRA POP GOLI SODA NIMBU MASALA 225ML", "Drinks/Juices", 4, 75, "2026-09-22", "2026-12-22"],
      ["P028", "01111102", "INACO JELLY DRINK MANGO 120ML", "Drinks/Juices", 4, 60, "2026-09-01", "2026-12-15"]
    ];
    if (dataset.products.length === 0) {
      const today = new Date();
      const supplierId = root.crypto.randomUUID();
      dataset.suppliers = [{
        id: supplierId,
        name: "Fresh Foods Wholesale",
        phone: "555-0100",
        email: "orders@example.com"
      }];
      dataset.products = sampleProducts.map(([productId, barcode, name, category, quantity, price, manufacturingDate, expiry]) => ({
        id: root.crypto.randomUUID(),
        productId,
        barcode,
        name: `[SAMPLE] ${name}`,
        category: `SAMPLE DATA - ${category}`,
        price,
        cost: null,
        batches: [{
          id: root.crypto.randomUUID(),
          quantity,
          expiry,
          manufacturingDate,
          discountApproved: 0
        }]
      }));
      dataset.activities = [{
        id: root.crypto.randomUUID(),
        at: today.toISOString(),
        user: "Demo Manager",
        message: "Demo company data loaded.",
        details: ""
      }];
    }
    if (dataset.demoSampleVersion !== 1) {
      const productIds = new Set(dataset.products.map(product =>
        String(product.productId || product.barcode || "").toLocaleLowerCase()));
      const barcodes = new Set(dataset.products.map(product =>
        String(product.barcode || "").toLocaleLowerCase()));
      const additions = sampleProducts.filter(([productId, barcode]) =>
        !productIds.has(productId.toLocaleLowerCase()) && !barcodes.has(barcode.toLocaleLowerCase()));
      dataset.products.push(...additions.map(([productId, barcode, name, category, quantity, price, manufacturingDate, expiry]) => ({
        id: root.crypto.randomUUID(),
        productId,
        barcode,
        name: `[SAMPLE] ${name}`,
        category: `SAMPLE DATA - ${category}`,
        price,
        cost: null,
        batches: [{
          id: root.crypto.randomUUID(),
          quantity,
          expiry,
          manufacturingDate,
          discountApproved: 0
        }]
      })));
      dataset.demoSampleVersion = 1;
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
