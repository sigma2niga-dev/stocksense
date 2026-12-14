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

  root.StockStore = { readCompany, save, register, signIn, getSession, clearSession };
})(globalThis);
