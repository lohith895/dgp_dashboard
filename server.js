/**
 * DGP Financial Dashboard — Node.js + Tally Prime API Server
 * ===========================================================
 * Uses the DGPAPICollection TDL (already configured in Tally)
 * to fetch all ledger entries with Unit, Company, Main Group,
 * Sub Group, Asset info, etc. — then transforms into the
 * dashboard's RAW_DATA format.
 *
 * SETUP:
 *   1. Open Tally Prime → Load your DGP company
 *   2. F12 → Connectivity → Act as Server = Yes, Port = 9000
 *   3. npm install
 *   4. node server.js
 *   5. Open http://localhost:3000
 */

// Load environment variables from .env FIRST (before anything else)
require("dotenv").config();

const express = require("express");
const { XMLParser } = require("fast-xml-parser");
const fs = require("fs");
const path = require("path");

// ===== DB & AUTH =====
const connectDB = require("./server/db/database");
const authRoutes = require("./server/routes/auth");
const adminRoutes = require("./server/routes/admin");
const assetsRoutes = require("./server/routes/assets");
const fuelStationsRoutes = require("./server/routes/fuelStations");

const Unit = require("./server/models/Unit");
const { authenticate } = require("./server/middleware/auth");

const app = express();
app.use(express.json()); // Parse JSON request bodies (needed for auth & admin routes)

// ===== CONFIGURATION =====
const PORT = process.env.PORT || 3000;
const TALLY_HOST = process.env.TALLY_HOST || "localhost";   // Change to Tally PC's IP for remote
const TALLY_PORT = parseInt(process.env.TALLY_PORT) || 9000;
const TALLY_URL = `http://${TALLY_HOST}:${TALLY_PORT}`;
const POLL_INTERVAL = 10000;      // Refresh from Tally every 10 seconds for real-time status

// ===== AUDIT LOGGER =====
const AUDIT_LOG_FILE = path.join(__dirname, "audit.log");

function auditLog(event, details = {}, level = "INFO") {
    const timestamp = new Date().toISOString();
    const logEntryStr = `[AUDIT] [${timestamp}] [${level}] ${event} ${Object.keys(details).length ? JSON.stringify(details) : ""}\n`;

    // Console log
    console.log(`📌 [AUDIT] [${level}] ${event}`, Object.keys(details).length ? details : "");

    // Asynchronously append to audit.log
    fs.appendFile(AUDIT_LOG_FILE, logEntryStr, (err) => {
        if (err) console.error("  ⚠ Failed to write to audit.log:", err.message);
    });
}

// ===== REQUEST AUDIT MIDDLEWARE =====
app.use((req, res, next) => {
    const start = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress;

    res.on("finish", () => {
        // Skip spammy polling if desired or log all endpoints
        auditLog("HTTP_REQUEST", {
            method: req.method,
            path: req.path,
            status: res.statusCode,
            ip: clientIp,
            durationMs: Date.now() - start
        });
    });

    next();
});

// ===== AUTH, ADMIN & ASSET ROUTES =====
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/assets", assetsRoutes);
app.use("/api/fuel-stations", fuelStationsRoutes);

// ===== SERVE STATIC FILES (from Public folder with UTF-8 charset) =====
app.use(express.static(path.join(__dirname, "Public"), {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.html')) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
        } else if (filePath.endsWith('.css')) {
            res.setHeader('Content-Type', 'text/css; charset=utf-8');
        }
    }
}));

// ===== XML PARSER (Configured to preserve attributes like NAME="...") =====
const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseAttributeValue: false,
    trimValues: true
});

// ===== CACHED DATA =====
let cachedData = null;
let lastFetchTime = 0;
let tallyConnected = false;
let tallyCompany = "";

// ===================================================
// COLLECTION EXTRACTION & NORMALIZATION HELPERS
// ===================================================

/** Find list of items in Tally collection response */
function findCollectionItems(data, primaryKeys = []) {
    const coll = data?.ENVELOPE?.BODY?.DATA?.COLLECTION;
    if (!coll) return [];

    for (const key of primaryKeys) {
        if (coll[key]) {
            return Array.isArray(coll[key]) ? coll[key] : [coll[key]];
        }
        const matchingKey = Object.keys(coll).find(k => k.toLowerCase() === key.toLowerCase());
        if (matchingKey && coll[matchingKey]) {
            return Array.isArray(coll[matchingKey]) ? coll[matchingKey] : [coll[matchingKey]];
        }
    }

    for (const [key, val] of Object.entries(coll)) {
        if (Array.isArray(val) && val.length > 0) return val;
        if (val && typeof val === "object" && Object.keys(val).length > 0) {
            return [val];
        }
    }

    return [];
}

/** Extract ledger name from any Tally XML representation */
function extractLedgerName(item) {
    if (!item) return "";
    if (typeof item === "string") return item.trim();

    // 1. Direct string fields
    if (typeof item.NAME === "string" && item.NAME.trim()) return item.NAME.trim();
    if (typeof item["@_NAME"] === "string" && item["@_NAME"].trim()) return item["@_NAME"].trim();
    if (typeof item.LEDGERNAME === "string" && item.LEDGERNAME.trim()) return item.LEDGERNAME.trim();
    if (typeof item.LEDGER === "string" && item.LEDGER.trim()) return item.LEDGER.trim();
    if (typeof item.PARTYNAME === "string" && item.PARTYNAME.trim()) return item.PARTYNAME.trim();
    if (typeof item.PARTYLEDGERNAME === "string" && item.PARTYLEDGERNAME.trim()) return item.PARTYLEDGERNAME.trim();
    if (typeof item.ACCNAME === "string" && item.ACCNAME.trim()) return item.ACCNAME.trim();
    if (typeof item.STOCKITEMNAME === "string" && item.STOCKITEMNAME.trim()) return item.STOCKITEMNAME.trim();
    if (typeof item.STOCKITEM === "string" && item.STOCKITEM.trim()) return item.STOCKITEM.trim();
    if (typeof item.ITEM === "string" && item.ITEM.trim()) return item.ITEM.trim();

    // 2. Case-insensitive attribute/field search
    for (const [k, v] of Object.entries(item)) {
        const lowerK = k.toLowerCase();
        if (lowerK === "@_name" || lowerK === "name" || lowerK === "@_ledgername" || lowerK === "@_partyname") {
            if (typeof v === "string" && v.trim()) return v.trim();
        }
    }

    // 3. Nested LANGUAGENAME.LIST / NAME.LIST (Tally native XML structure)
    const langList = item["LANGUAGENAME.LIST"] || item.LANGUAGENAME;
    if (langList) {
        const langObj = Array.isArray(langList) ? langList[0] : langList;
        const nameList = langObj?.["NAME.LIST"] || langObj?.NAME || langObj?.NAMELIST;
        if (typeof nameList === "string" && nameList.trim()) return nameList.trim();
        if (Array.isArray(nameList) && nameList.length > 0) {
            const first = nameList[0];
            if (typeof first === "string" && first.trim()) return first.trim();
            if (first && typeof first === "object") {
                const inner = first["NAME.LIST_ITEM"] || first.NAME || first["#text"] || Object.values(first)[0];
                if (typeof inner === "string" && inner.trim()) return inner.trim();
            }
        }
        if (nameList && typeof nameList === "object") {
            const inner = nameList["NAME.LIST_ITEM"] || nameList.NAME || nameList["#text"] || Object.values(nameList)[0];
            if (typeof inner === "string" && inner.trim()) return inner.trim();
        }
    }

    // 4. Text node inside NAME object
    if (item.NAME && typeof item.NAME === "object") {
        if (typeof item.NAME["#text"] === "string") return item.NAME["#text"].trim();
        const firstVal = Object.values(item.NAME).find(v => typeof v === "string" && v.trim());
        if (firstVal) return firstVal.trim();
    }

    return "";
}

/** Extract ledger group / sub head */
function extractLedgerGroup(item, fallback = "General") {
    if (!item) return fallback;
    const candidates = [
        item.LEDGERGROUP, item["@_LEDGERGROUP"], item.DGPLEDGERGROUP, item["@_DGPLEDGERGROUP"],
        item.SUBGROUP, item["@_SUBGROUP"], item.DGPSUBGROUP, item["@_DGPSUBGROUP"],
        item.SUBHEAD, item["@_SUBHEAD"], item.DGPSUBHEAD, item["@_DGPSUBHEAD"],
        item.GROUP, item["@_GROUP"], item.DGPGROUP, item["@_DGPGROUP"],
        item.STOCKGROUP, item["@_STOCKGROUP"],
        item.PARENT, item["@_PARENT"], item.DGPPARENT, item["@_DGPPARENT"]
    ];
    for (const c of candidates) {
        const val = str(c);
        if (val && val.trim()) return val.trim();
    }
    return fallback;
}

/** Extract main group / category */
function extractMainGroup(item, fallback = "") {
    if (!item) return fallback;
    const candidates = [
        item.MAINGROUP, item["@_MAINGROUP"], item.DGPMAINGROUP, item["@_DGPMAINGROUP"],
        item.MAINHEAD, item["@_MAINHEAD"], item.DGPMAINHEAD, item["@_DGPMAINHEAD"],
        item.PRIMARYGROUP, item["@_PRIMARYGROUP"], item.DGPPRIMARYGROUP, item["@_DGPPRIMARYGROUP"],
        item.PARENTGROUP, item["@_PARENTGROUP"], item.DGPPARENTGROUP, item["@_DGPPARENTGROUP"],
        item.CATEGORY, item["@_CATEGORY"], item.DGPCATEGORY, item["@_DGPCATEGORY"],
        item.PARENT, item["@_PARENT"], item.DGPPARENT, item["@_DGPPARENT"],
        item.LEDGERGROUP, item["@_LEDGERGROUP"], item.DGPLEDGERGROUP, item["@_DGPLEDGERGROUP"]
    ];
    for (const c of candidates) {
        const val = str(c);
        if (val && val.trim()) return val.trim();
    }
    return fallback;
}

/** Extract unit name from any Tally XML representation */
function extractUnitName(item, defaultFallback = "") {
    if (!item) return defaultFallback;
    if (typeof item === "string") {
        const s = item.trim();
        return s.toUpperCase() !== "CITY POLICE SERVICE STATION" ? s : defaultFallback;
    }

    // 1. Direct unit fields with str() support for #text / objects
    const directFields = [
        item.UNITNAME, item["@_UNITNAME"],
        item.DGPUNITNAME, item["@_DGPUNITNAME"],
        item.UNIT, item["@_UNIT"],
        item.TALLYUNITNAME, item["@_TALLYUNITNAME"],
        item.COSTCENTRENAME, item["@_COSTCENTRENAME"],
        item.COSTCENTRE, item["@_COSTCENTRE"],
        item.COSTCENTER, item["@_COSTCENTER"],
        item.COSTCENTERNAME, item["@_COSTCENTERNAME"],
        item.DEPARTMENT, item["@_DEPARTMENT"],
        item.BRANCH, item["@_BRANCH"],
        item.DIVISION, item["@_DIVISION"],
        item.LOCATION, item["@_LOCATION"],
        item.DISTRICT, item["@_DISTRICT"],
        item.SITE, item["@_SITE"]
    ];

    for (const f of directFields) {
        const val = str(f);
        if (val && val.toUpperCase() !== "CITY POLICE SERVICE STATION") return val;
    }

    // 2. Nested Cost Centre Lists (Tally native XML structure)
    const costCentres = item["COSTCENTRE.LIST"] || item["ALLCOSTCENTRES.LIST"] || item["COSTCENTRES.LIST"] || item["CATEGORY.LIST"] || item.COSTCENTRE;
    if (costCentres) {
        const ccList = Array.isArray(costCentres) ? costCentres : [costCentres];
        for (const cc of ccList) {
            const ccName = str(cc.NAME || cc["@_NAME"] || cc.COSTCENTRENAME || cc["#text"]);
            if (ccName && ccName.toUpperCase() !== "CITY POLICE SERVICE STATION") return ccName;
            if (cc["COSTCENTRE.LIST"]) {
                const subList = Array.isArray(cc["COSTCENTRE.LIST"]) ? cc["COSTCENTRE.LIST"] : [cc["COSTCENTRE.LIST"]];
                for (const sub of subList) {
                    const subName = str(sub.NAME || sub["@_NAME"] || sub["#text"]);
                    if (subName && subName.toUpperCase() !== "CITY POLICE SERVICE STATION") return subName;
                }
            }
        }
    }

    // 3. Case-insensitive key scan
    for (const [k, v] of Object.entries(item)) {
        const lowerK = k.toLowerCase().replace(/[^a-z]/g, "");
        if (["unitname", "dgpunitname", "unit", "costcentrename", "costcentre", "costcenter", "costcentername", "department", "branch", "tallyunitname"].includes(lowerK)) {
            const val = str(v);
            if (val && val.toUpperCase() !== "CITY POLICE SERVICE STATION") return val;
        }
    }

    // 4. Company Name fallback (if company name represents the unit)
    const cmp = extractCompanyName(item);
    if (cmp && cmp.toUpperCase() !== "CITY POLICE SERVICE STATION") {
        return cmp;
    }

    return defaultFallback;
}

/** Extract company name */
function extractCompanyName(item) {
    if (!item) return "";
    if (typeof item === "string") return item.trim();
    if (item.CMPNAME !== undefined) return str(item.CMPNAME);
    if (item.COMPANYNAME !== undefined) return str(item.COMPANYNAME);
    if (item["@_CMPNAME"] !== undefined) return str(item["@_CMPNAME"]);
    if (item["@_COMPANYNAME"] !== undefined) return str(item["@_COMPANYNAME"]);
    if (item.COMPANY !== undefined) return str(item.COMPANY);
    return "";
}

/** 
 * Parse Opening Balance:
 * - Debit  = POSITIVE (+) -> obDr > 0, obCr = 0, amount = +val
 * - Credit = NEGATIVE (-) -> obDr = 0, obCr > 0, amount = -val
 */
function parseOpeningBalanceValue(obRaw, isDeemedPos = null) {
    if (obRaw === undefined || obRaw === null || obRaw === "") {
        return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit" };
    }

    const strVal = str(obRaw);
    if (!strVal) {
        return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit" };
    }

    const cleanNum = parseAmount(strVal);
    if (cleanNum === 0) {
        return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit" };
    }

    const lower = strVal.toLowerCase();
    const val = Math.abs(cleanNum);
    const deemedStr = str(isDeemedPos).toLowerCase();
    const hasNegative = cleanNum < 0 || strVal.includes("-");

    const isExplicitDr = lower.includes("dr") || deemedStr === "yes" || deemedStr === "1" || deemedStr === "true";
    const isExplicitCr = lower.includes("cr") || deemedStr === "no" || deemedStr === "0" || deemedStr === "false";

    // Rule A: Negative Debit -> Flips to Credit
    if (isExplicitDr && hasNegative) {
        return {
            obDr: 0,
            obCr: val,             // Credit
            amount: -val,          // Credit is NEGATIVE (-)
            isDebit: false,
            balanceType: "Credit"
        };
    }

    // Rule B: Negative Credit -> Flips to Debit
    if (isExplicitCr && hasNegative) {
        return {
            obDr: val,             // Debit
            obCr: 0,
            amount: val,           // Debit is POSITIVE (+)
            isDebit: true,
            balanceType: "Debit"
        };
    }

    // Normal Debit (Positive)
    if (isExplicitDr) {
        return {
            obDr: val,
            obCr: 0,
            amount: val,
            isDebit: true,
            balanceType: "Debit"
        };
    }

    // Normal Credit (Positive)
    if (isExplicitCr) {
        return {
            obDr: 0,
            obCr: val,
            amount: -val,
            isDebit: false,
            balanceType: "Credit"
        };
    }

    // Unlabeled number: Negative is Credit, Positive is Debit
    if (hasNegative) {
        return {
            obDr: 0,
            obCr: val,
            amount: -val,
            isDebit: false,
            balanceType: "Credit"
        };
    }

    return {
        obDr: val,
        obCr: 0,
        amount: val,
        isDebit: true,
        balanceType: "Debit"
    };
}

/** Safe signed amount extraction (handles numbers, Cr/Dr, negative signs, deemed positive, parentheses) */
function parseSignedAmount(val, isDeemedPos = null) {
    if (val === undefined || val === null) return 0;
    if (typeof val === "object") {
        if (val["#text"] !== undefined) val = val["#text"];
        else {
            const first = Object.values(val).find(v => typeof v === "string" || typeof v === "number");
            val = first !== undefined ? first : 0;
        }
    }
    const strVal = String(val).trim();
    if (!strVal) return 0;
    const lower = strVal.toLowerCase();

    let num = parseFloat(strVal.replace(/[^0-9.\-]/g, "")) || 0;
    const hasNeg = strVal.includes("-") || num < 0;

    if (strVal.startsWith("(") && strVal.endsWith(")")) {
        num = -Math.abs(num);
    }
    if (lower.includes("cr") && !lower.includes("dr")) {
        num = hasNeg ? Math.abs(num) : -Math.abs(num);
    } else if (lower.includes("dr") && !lower.includes("cr")) {
        num = hasNeg ? -Math.abs(num) : Math.abs(num);
    } else if (isDeemedPos !== null && isDeemedPos !== undefined) {
        const d = String(isDeemedPos).toLowerCase().trim();
        if (d === "no" || d === "false" || d === "0") {
            num = hasNeg ? Math.abs(num) : -Math.abs(num);
        } else if (d === "yes" || d === "true" || d === "1") {
            num = hasNeg ? -Math.abs(num) : Math.abs(num);
        }
    }
    return num;
}

/** Helper to unwrap nested Tally object values */
function unwrapTallyVal(val) {
    if (val === undefined || val === null) return 0;
    if (typeof val === "object") {
        if (val["#text"] !== undefined) return val["#text"];
        return Object.values(val).find(v => typeof v === "string" || typeof v === "number") ?? 0;
    }
    return val;
}

/** Stock QUANTITY: " 100 Nos" → +100, "-10 Nos" → -10 */
function parseStockQty(val) {
    val = unwrapTallyVal(val);
    const s = String(val ?? "").trim();
    if (!s) return 0;
    const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);   // first number only
    return m ? parseFloat(m[0]) : 0;
}

/** Stock VALUE: Tally exports Debit (normal stock) as negative → flip to + for dashboard UI */
function parseStockValue(val, isDeemedPos = null) {
    val = unwrapTallyVal(val);
    const s = String(val ?? "").trim();
    if (!s) return 0;

    const deemedStr = isDeemedPos !== null && isDeemedPos !== undefined ? String(isDeemedPos).toLowerCase().trim() : "";
    if (deemedStr === "yes" || deemedStr === "true" || deemedStr === "1") {
        const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
        return m ? Math.abs(parseFloat(m[0])) : 0;
    }
    if (deemedStr === "no" || deemedStr === "false" || deemedStr === "0") {
        const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
        return m ? -Math.abs(parseFloat(m[0])) : 0;
    }

    const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
    if (!m) return 0;
    let num = parseFloat(m[0]);
    if (/\bcr\b/i.test(s)) return -Math.abs(num);   // explicit Cr = negative stock
    if (/\bdr\b/i.test(s)) return Math.abs(num);   // explicit Dr = positive stock

    // Tally XML convention: raw "-50000" = Debit = positive stock
    if (s.startsWith("-")) return Math.abs(num);

    // Default: raw positive in Tally stock XML = Credit deficit (-)
    return -Math.abs(num);
}

/** Parse Closing Stock Item */
function parseClosingStockItem(item) {
    const fallbackUnit = tallyCompany && tallyCompany.toUpperCase() !== "CITY POLICE SERVICE STATION" ? tallyCompany : "";
    const unitName = extractUnitName(item, fallbackUnit);
    const companyName = extractCompanyName(item) || fallbackUnit;
    const assetType = str(item.ASSETTYPE || item["@_ASSETTYPE"] || item.DGPASSETTYPE || "Inventory");
    const assetSubType = str(item.ASSETSUBTYPE || item["@_ASSETSUBTYPE"] || item.DGPASSETSUBTYPE || item.STOCKGROUP || item.SUBGROUP || "Stock & Inventory");
    const assetLocation = str(item.ASSETLOCATION || item["@_ASSETLOCATION"] || item.DGPASSETLOCATION || "Main Location");
    const stockGroup = extractLedgerGroup(item, "Stock");
    const mainGroup = extractMainGroup(item, "Stock-in-Hand");
    const itemName = extractLedgerName(item) || str(item.STOCKITEMNAME || item.STOCKITEM || item.ITEM || item.NAME) || "Stock Item";

    // --- Raw field values from Tally XML ---
    const csRaw = item.CLOSINGVALUE ?? item.AMOUNT ?? item.VALUE ?? item.CLOSINGSTOCK ?? item.BALANCE;
    const qtyRaw = item.CLOSINGBALANCE ?? item.CLOSINGQTY ?? item.STOCKQTY ?? item.QTY ?? item.ACTUALQTY;
    const rateRaw = item.CLOSINGRATE ?? item.RATE;
    const opValRaw = item.OPENINGVALUE ?? item.OPVALUE;
    const opQtyRaw = item.OPENINGBALANCE ?? item.OPQTY ?? item.OPENINGQTY;
    const opRateRaw = item.OPENINGRATE ?? item.OPRATE;

    const deemedPos = item.ISDEEMEDPOSITIVE ?? item["@_ISDEEMEDPOSITIVE"];

    let val = parseStockValue(csRaw, deemedPos);
    let qty = parseStockQty(qtyRaw);
    let rate = Math.abs(parseStockQty(rateRaw));

    // Fallback: if val is 0 but qty + rate exist, compute value
    if (val === 0 && rate > 0 && qty !== 0) {
        val = Math.round(qty * rate * 100) / 100;
    }
    // Fallback: compute rate from val/qty if rate is 0
    if (rate === 0 && qty !== 0 && val !== 0) {
        rate = Math.round(Math.abs(val / qty) * 100) / 100;
    }

    let opVal = parseStockValue(opValRaw, deemedPos);
    let opQty = parseStockQty(opQtyRaw);
    let opRate = Math.abs(parseStockQty(opRateRaw));

    if (opVal === 0 && opRate > 0 && opQty !== 0) {
        opVal = Math.round(opQty * opRate * 100) / 100;
    }
    if (opRate === 0 && opQty !== 0 && opVal !== 0) {
        opRate = Math.round(Math.abs(opVal / opQty) * 100) / 100;
    }

    // Carry forward opening balance ONLY if closing stock fields were completely absent in XML
    if (csRaw === undefined && qtyRaw === undefined) {
        val = opVal;
        qty = opQty;
        rate = opRate;
    }

    // Extract unit of measure (strip digits, signs, spaces, parentheses)
    let uom = String(str(qtyRaw) || str(opQtyRaw) || "").replace(/[\d.\-\s,()]/g, "")
        || str(item.BASEUNITS || item.UOM || item.STOCKUNIT) || "";
    uom = uom.replace(/\bquantity\b/gi, "").replace(/\bqty\b/gi, "")
        .replace(/^[,\s•\-]+|[,\s•\-]+$/g, "").trim();

    return { unitName, companyName, assetType, assetSubType, assetLocation, stockGroup, mainGroup, itemName, val, qty, rate, opVal, opQty, opRate, uom };
}

// ===================================================

// CORE: FETCH FROM TALLY (DAYBOOK + OB + CS)
// ===================================================

async function fetchFromTally(triggerSource = "periodic") {
    console.log("\n🔄 Fetching data from Tally...");
    auditLog("TALLY_FETCH_START", { triggerSource, tallyUrl: TALLY_URL });

    try {
        const xmlDaybookPath = path.join(__dirname, "xml", "dgpdaybook.xml");
        const xmlOBPath = path.join(__dirname, "xml", "dgpopb.xml");
        const xmlCSPath = path.join(__dirname, "xml", "dgpstock.xml");

        const daybookReq = fs.existsSync(xmlDaybookPath) ? fs.readFileSync(xmlDaybookPath, "utf8") : null;
        const obReq = fs.existsSync(xmlOBPath) ? fs.readFileSync(xmlOBPath, "utf8") : null;
        const csReq = fs.existsSync(xmlCSPath) ? fs.readFileSync(xmlCSPath, "utf8") : null;

        const sendTallyPost = async (reqBody, label) => {
            if (!reqBody) return null;
            try {
                const res = await fetch(TALLY_URL, {
                    method: "POST",
                    headers: { "Content-Type": "text/xml" },
                    body: reqBody
                });
                const text = await res.text();
                return parser.parse(text);
            } catch (err) {
                console.warn(`  ⚠ Warning querying Tally for ${label}:`, err.message);
                return null;
            }
        };

        const [daybookData, obData, csData] = await Promise.all([
            sendTallyPost(daybookReq, "Daybook (DGPAPICollection)"),
            sendTallyPost(obReq, "Opening Balances (DGPOPBAPICollection)"),
            sendTallyPost(csReq, "Stock (DGPSTOCKAPICollection)")
        ]);

        if (!daybookData && !obData && !csData) {
            tallyConnected = false;
            throw new Error("Could not connect to Tally server at " + TALLY_URL);
        }

        tallyConnected = true;

        const rows = [];
        const bankLedgers = new Set();
        const cashSubHeads = new Set();
        const units = new Set();
        const dates = new Set();
        const openingBalancesMap = new Map();
        const closingStockMap = new Map();

        // ----------------------------------------------------
        // 1. PROCESS DEDICATED OPENING BALANCES COLLECTION (DGPOPBAPICollection)
        // ----------------------------------------------------
        if (obData) {
            const obItems = findCollectionItems(obData, [
                "DGPOPBAPICOLLECTION",
                "DGPOPBAPICOLLECTION.LIST",
                "DGPOPENINGBALANCEAPICOLLECTION",
                "DGPOPENINGBALANCEAPICOLLECTION.LIST",
                "DGPALLOPENINGLEDGERS.LIST",
                "DGPALLOPENINGLEDGERS",
                "LEDGER",
                "LEDGER.LIST"
            ]);
            for (const item of obItems) {
                const uName = extractUnitName(item);
                const cName = extractCompanyName(item);
                const aType = str(item.ASSETTYPE || item["@_ASSETTYPE"] || item.DGPASSETTYPE);
                const aSubType = str(item.ASSETSUBTYPE || item["@_ASSETSUBTYPE"] || item.DGPASSETSUBTYPE) || uName;
                const aLoc = str(item.ASSETLOCATION || item["@_ASSETLOCATION"] || item.DGPASSETLOCATION);
                const mGroup = extractMainGroup(item, "");
                const lGroup = extractLedgerGroup(item, "General");
                const lName = extractLedgerName(item) || lGroup || "General Ledger";
                const obRaw = item.OPENINGBALANCE !== undefined ? item.OPENINGBALANCE : item.AMOUNT;

                const cat = classifyMainHead(mGroup, lGroup, lName);
                let { obDr, obCr, amount, isDebit, balanceType } = parseOpeningBalanceValue(obRaw, str(item.ISDEEMEDPOSITIVE || item["@_ISDEEMEDPOSITIVE"]));
                const lgLowerOB = lName.toLowerCase();
                const shLowerOB = lGroup.trim().toLowerCase();
                const mLowerOB = mGroup.trim().toLowerCase();
                if (lgLowerOB.includes("program payout") || lgLowerOB.includes("programme payout") || shLowerOB.includes("program payout") || shLowerOB.includes("programme payout") || lgLowerOB === "payout" || shLowerOB === "payout") {
                    if (obDr > 0) {
                        obCr = obDr;
                        obDr = 0;
                        amount = -obCr;
                        isDebit = false;
                        balanceType = "Credit";
                    }
                }
                if (obDr > 0 || obCr > 0) {
                    const obKey = `${uName}::${cat}::${lGroup}::${lName}`;
                    openingBalancesMap.set(obKey, {
                        u: uName,
                        c: cName,
                        cat: cat,
                        mh: mGroup,
                        sh: lGroup,
                        lg: lName,
                        at: aType,
                        as: aSubType,
                        l: aLoc,
                        obDr: obDr,
                        obCr: obCr,
                        amount: amount,              // Positive for Debit (+), Negative for Credit (-)
                        isDebit: isDebit,
                        balanceType: balanceType     // "Debit" or "Credit"
                    });
                    if (uName && uName.toUpperCase() !== "CITY POLICE SERVICE STATION") {
                        units.add(uName);
                    }
                    const lgLower = lName.toLowerCase();
                    const shLower = lGroup.trim().toLowerCase();
                    const isExpenseOrLiab = cat === "Revenue Expenditure" || cat === "District Expenditure" || cat === "Current Liabilities" || cat === "Capital Funds" || lgLower.includes("charge") || lgLower.includes("fee") || lgLower.includes("expense") || lgLower.includes("interest") || lgLower.includes("bill") || lgLower.includes("fund");
                    if (!isExpenseOrLiab && (shLower === "bank accounts" || shLower === "bank account" || shLower.includes("bank account") || shLower.includes("bank accounts") || shLower.includes("bank od") || shLower.includes("bank occ"))) {
                        bankLedgers.add(lName);
                    }
                    if (!isExpenseOrLiab && (shLower === "cash in hand" || shLower === "cash-in-hand" || shLower === "cash" || shLower.includes("cash in hand") || shLower.includes("cash-in-hand"))) {
                        cashSubHeads.add(lGroup);
                    }
                }
            }
            if (obItems.length > 0) {
                console.log(`  ✓ Received ${obItems.length} ledger opening balances from Tally`);
            }
        }

        // ----------------------------------------------------
        // 2. PROCESS DEDICATED STOCK COLLECTION (DGPSTOCKAPICollection)
        // ----------------------------------------------------
        if (csData) {
            const csItems = findCollectionItems(csData, [
                "DGPSTOCKAPICOLLECTION",
                "DGPSTOCKAPICOLLECTION.LIST",
                "DGPCLOSINGSTOCKAPICOLLECTION",
                "DGPCLOSINGSTOCKAPICOLLECTION.LIST",
                "DGPALLCLOSINGSTOCK.LIST",
                "DGPALLCLOSINGSTOCK",
                "STOCKITEM",
                "STOCKITEM.LIST"
            ]);
            for (const item of csItems) {
                const parsed = parseClosingStockItem(item);
                if (parsed.itemName && (parsed.val !== 0 || parsed.qty !== 0 || parsed.opVal !== 0 || parsed.opQty !== 0)) {
                    const csKey = `${parsed.unitName}::${parsed.stockGroup || parsed.mainGroup}::${parsed.itemName}`;
                    closingStockMap.set(csKey, {
                        u: parsed.unitName,
                        c: parsed.companyName,
                        mh: parsed.mainGroup,
                        sh: parsed.stockGroup,
                        lg: parsed.itemName,
                        at: parsed.assetType,
                        as: parsed.assetSubType || parsed.itemName,
                        l: parsed.assetLocation,
                        val: parsed.val,
                        value: parsed.val,
                        qty: parsed.qty,
                        rate: parsed.rate,
                        unit: parsed.uom,
                        opVal: parsed.opVal,
                        opQty: parsed.opQty,
                        opRate: parsed.opRate
                    });
                    if (parsed.unitName && parsed.unitName.toUpperCase() !== "CITY POLICE SERVICE STATION") {
                        units.add(parsed.unitName);
                    }
                }
            }
            if (csItems.length > 0) {
                console.log(`  ✓ Received ${csItems.length} closing stock items from Tally`);
            }
        }

        // Fallback: If stock collection was empty, query direct StockItem collection on the fly
        if (closingStockMap.size === 0) {
            try {
                const fallbackStockXml = `
<ENVELOPE>
    <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>DGPDirectStock</ID></HEADER>
    <BODY>
        <DESC>
            <STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES>
            <TDL>
                <TDLMESSAGE>
                    <COLLECTION NAME="DGPDirectStock">
                        <TYPE>StockItem</TYPE>
                        <FETCH>Name, Parent, BaseUnits, StockUnit, OpeningBalance, OpeningRate, OpeningValue, ClosingBalance, ClosingRate, ClosingValue, Amount, Qty, Rate, Value, IsDeemedPositive, DGPUnitName, DGPAssetType, DGPAssetSubType, DGPAssetLocation</FETCH>
                    </COLLECTION>
                </TDLMESSAGE>
            </TDL>
        </DESC>
    </BODY>
</ENVELOPE>`;
                const fallbackCsData = await sendTallyPost(fallbackStockXml, "Fallback Stock Items");
                if (fallbackCsData) {
                    const fbItems = findCollectionItems(fallbackCsData, ["DGPDIRECTSTOCK", "DGPDIRECTSTOCK.LIST", "STOCKITEM", "STOCKITEM.LIST"]);
                    for (const item of fbItems) {
                        const parsed = parseClosingStockItem(item);
                        if (parsed.itemName && (parsed.val !== 0 || parsed.qty !== 0 || parsed.opVal !== 0 || parsed.opQty !== 0)) {
                            const csKey = `${parsed.unitName}::${parsed.stockGroup || parsed.mainGroup}::${parsed.itemName}`;
                            closingStockMap.set(csKey, {
                                u: parsed.unitName,
                                c: parsed.companyName,
                                mh: parsed.mainGroup,
                                sh: parsed.stockGroup,
                                lg: parsed.itemName,
                                at: parsed.assetType,
                                as: parsed.assetSubType || parsed.itemName,
                                l: parsed.assetLocation,
                                val: parsed.val,
                                value: parsed.val,
                                qty: parsed.qty,
                                rate: parsed.rate,
                                unit: parsed.uom,
                                opVal: parsed.opVal,
                                opQty: parsed.opQty,
                                opRate: parsed.opRate
                            });
                            if (parsed.unitName && parsed.unitName.toUpperCase() !== "CITY POLICE SERVICE STATION") {
                                units.add(parsed.unitName);
                            }
                        }
                    }
                    if (fbItems.length > 0) {
                        console.log(`  ✓ Received ${fbItems.length} fallback stock items from Tally`);
                    }
                }
            } catch (fbErr) {
                console.warn("  ⚠ Fallback stock query error:", fbErr.message);
            }
        }

        // ----------------------------------------------------
        // 3. PROCESS DAYBOOK ENTRIES COLLECTION
        // ----------------------------------------------------
        if (daybookData) {
            const entries = findCollectionItems(daybookData, [
                "LEDGERENTRY",
                "ALLWALKEDENTRIES.LIST",
                "DGPAPICOLLECTION",
                "DGPAPICOLLECTION.LIST",
                "VOUCHER"
            ]);

            if (entries.length > 0) {
                if (entries[0].CMPNAME) {
                    tallyCompany = String(entries[0].CMPNAME);
                }
                console.log(`  ✓ Received ${entries.length} daybook ledger entries from Tally`);

                // Flatten daybook entries in case Tally returns vouchers with nested ALLLEDGERENTRIES.LIST
                const flatEntries = [];
                for (const item of entries) {
                    const subEntries = item["ALLLEDGERENTRIES.LIST"] || item["LEDGERENTRIES.LIST"] || item["ALLLEDGERENTRIES"] || item["LEDGERENTRIES"];
                    if (subEntries) {
                        const subList = Array.isArray(subEntries) ? subEntries : [subEntries];
                        for (const le of subList) {
                            flatEntries.push({
                                ...item,
                                ...le,
                                DATE: le.DATE || item.DATE || item.VOUCHERDATE || item.DGPREALENTRYDATE,
                                VOUCHERTYPENAME: le.VOUCHERTYPENAME || item.VOUCHERTYPENAME || item.VCHTYPE,
                                VOUCHERNUMBER: le.VOUCHERNUMBER || item.VOUCHERNUMBER || item.VCHNO,
                                NARRATION: le.NARRATION || item.NARRATION,
                                CMPNAME: le.CMPNAME || item.CMPNAME,
                                UNITNAME: le.UNITNAME || item.UNITNAME || le.DGPUNITNAME || item.DGPUNITNAME
                            });
                        }
                    } else {
                        flatEntries.push(item);
                    }
                }

                for (const entry of flatEntries) {
                    const unitName = extractUnitName(entry);
                    const companyName = extractCompanyName(entry);
                    const assetType = str(entry.ASSETTYPE || entry["@_ASSETTYPE"] || entry.DGPASSETTYPE);
                    const assetSubType = str(entry.ASSETSUBTYPE || entry["@_ASSETSUBTYPE"] || entry.DGPASSETSUBTYPE) || unitName;
                    const assetLocation = str(entry.ASSETLOCATION || entry["@_ASSETLOCATION"] || entry.DGPASSETLOCATION);
                    const dateFormatted = extractDate(entry);
                    const mainGroup = extractMainGroup(entry, "");
                    const ledgerGroup = extractLedgerGroup(entry, "General");
                    const ledgerName = extractLedgerName(entry) || ledgerGroup || "General Ledger";
                    const vchType = str(entry.VOUCHERTYPENAME || entry["@_VOUCHERTYPENAME"] || entry.VCHTYPE);
                    const vchNo = str(entry.VOUCHERNUMBER || entry["@_VOUCHERNUMBER"] || entry.VCHNO);
                    const narration = str(entry.NARRATION || entry.NARRATIONS);

                    const rawAmtVal = entry.AMOUNT ?? entry["@_AMOUNT"] ?? entry.DGPAMOUNT ?? entry["@_DGPAMOUNT"] ?? entry.BILLEDQTY ?? entry.VOUCHERAMOUNT ?? entry.LEDGERAMOUNT ?? entry.TOTALAMOUNT ?? entry.NETAMOUNT ?? entry.VALUE ?? entry.BALANCE ?? "";
                    const cleanAmtNum = Math.abs(parseAmount(rawAmtVal));
                    const isDeemedPosRaw = entry.ISDEEMEDPOSITIVE ?? entry["@_ISDEEMEDPOSITIVE"] ?? entry.ISDEEMEDPOS ?? entry["@_ISDEEMEDPOS"];
                    const isDeemedPositive = str(isDeemedPosRaw);
                    const rawAmtStr = str(rawAmtVal);

                    const cat = classifyMainHead(mainGroup, ledgerGroup, ledgerName);
                    const lgLower = ledgerName.toLowerCase();
                    const shLower = ledgerGroup.trim().toLowerCase();
                    const mLower = mainGroup.trim().toLowerCase();
                    const vchLower = vchType.trim().toLowerCase();

                    const isProgramPayout = lgLower.includes("program payout") || lgLower.includes("programme payout") || shLower.includes("program payout") || shLower.includes("programme payout") || lgLower === "payout" || shLower === "payout";

                    let dr = 0, cr = 0;
                    const deemedLower = isDeemedPositive.toLowerCase();
                    const rawAmtLower = rawAmtStr.toLowerCase();
                    const hasNegative = rawAmtStr.includes("-") || parseAmount(rawAmtVal) < 0;

                    const isExplicitDr = deemedLower === "yes" || deemedLower === "1" || deemedLower === "true" || rawAmtLower.includes("dr") || entry.DEBIT !== undefined || entry.DR !== undefined || entry.DGPDEBIT !== undefined;
                    const isExplicitCr = deemedLower === "no" || deemedLower === "0" || deemedLower === "false" || rawAmtLower.includes("cr") || entry.CREDIT !== undefined || entry.CR !== undefined || entry.DGPCREDIT !== undefined;

                    if (isProgramPayout && isExplicitDr) {
                        // For Program Payout, debit amount is shown in CREDIT
                        cr = cleanAmtNum;
                        dr = 0;
                    } else if (isExplicitDr && hasNegative) {
                        // Negative Debit -> Flips to Credit
                        cr = cleanAmtNum;
                    } else if (isExplicitCr && hasNegative) {
                        // Negative Credit -> Flips to Debit
                        dr = cleanAmtNum;
                    } else if (isExplicitDr) {
                        // Normal Positive Debit
                        dr = cleanAmtNum;
                    } else if (isExplicitCr) {
                        // Normal Positive Credit
                        cr = cleanAmtNum;
                    } else {
                        // Unlabeled: Negative is Credit, Positive is Debit
                        if (hasNegative) {
                            cr = cleanAmtNum;
                        } else {
                            dr = cleanAmtNum;
                        }
                    }

                    const isExpenseOrLiab = cat === "Revenue Expenditure" || cat === "District Expenditure" || cat === "Current Liabilities" || cat === "Capital Funds" || lgLower.includes("charge") || lgLower.includes("fee") || lgLower.includes("expense") || lgLower.includes("interest") || lgLower.includes("bill") || lgLower.includes("fund");
                    if (!isExpenseOrLiab && (shLower === "bank accounts" || shLower === "bank account" || shLower.includes("bank account") || shLower.includes("bank accounts") || shLower.includes("bank od") || shLower.includes("bank occ"))) {
                        bankLedgers.add(ledgerName);
                    }
                    if (!isExpenseOrLiab && (shLower === "cash in hand" || shLower === "cash-in-hand" || shLower === "cash" || shLower.includes("cash in hand") || shLower.includes("cash-in-hand"))) {
                        cashSubHeads.add(ledgerGroup);
                    }

                    if (unitName && String(unitName).trim().toUpperCase() !== "CITY POLICE SERVICE STATION") {
                        units.add(unitName);
                    }
                    if (dateFormatted) dates.add(dateFormatted);

                    const nozzlesRaw = str(entry.NOZZLE || entry.NOZZLES || entry.NOZZLECOUNT || entry.DISPENSERS || entry.PUMPS);
                    const capacityRaw = str(entry.CAPACITY || entry.TANKCAPACITY || entry.CAPACITYLITERS || entry.VOLUME || entry.QTY);

                    const isOpeningVoucher = (vchType && vchType.toLowerCase().includes("opening")) || (str(entry.ISOPENING) === "Yes");

                    // Fallback OB extraction from daybook if dedicated OB collection was empty
                    if (openingBalancesMap.size === 0 && (isOpeningVoucher || entry.OPENINGBALANCE !== undefined)) {
                        const { obDr: parsedObDr, obCr: parsedObCr, amount: parsedAmount, isDebit: parsedIsDebit, balanceType: parsedBalType } = parseOpeningBalanceValue(
                            entry.OPENINGBALANCE || (isOpeningVoucher ? (dr > 0 ? dr : -cr) : 0),
                            isDeemedPositive
                        );
                        if (parsedObDr > 0 || parsedObCr > 0) {
                            const obKey = `${unitName}::${cat}::${ledgerGroup}::${ledgerName}`;
                            openingBalancesMap.set(obKey, {
                                u: unitName,
                                c: companyName,
                                cat: cat,
                                mh: mainGroup,
                                sh: ledgerGroup,
                                lg: ledgerName,
                                as: assetSubType,
                                obDr: parsedObDr,
                                obCr: parsedObCr,
                                amount: parsedAmount,        // Positive for Debit (+), Negative for Credit (-)
                                isDebit: parsedIsDebit,
                                balanceType: parsedBalType   // "Debit" or "Credit"
                            });
                        }
                    }

                    if (!isOpeningVoucher) {
                        rows.push({
                            u: unitName,
                            c: companyName,
                            at: assetType,
                            as: assetSubType,
                            l: assetLocation,
                            d: dateFormatted,
                            mh: mainGroup,
                            sh: ledgerGroup,
                            lg: ledgerName,
                            vt: vchType,
                            vn: vchNo,
                            di: narration,
                            dr: dr,
                            cr: cr,
                            cat: cat,
                            nz: nozzlesRaw || null,
                            cap: capacityRaw || null
                        });
                    }
                }
            }
        }

        const openingBalancesList = Array.from(openingBalancesMap.values());
        const closingStockList = Array.from(closingStockMap.values());
        const sortedDates = [...dates].filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();

        // Build cached data in the format the dashboard expects
        cachedData = {
            rows: rows,
            openingBalances: openingBalancesList,
            closingStock: closingStockList,
            meta: {
                units: [...units].sort(),
                activities: [],
                bankLedgers: [...bankLedgers].sort(),
                cashSubHeads: [...cashSubHeads].sort(),
                dateRange: sortedDates.length > 0
                    ? [sortedDates[0], sortedDates[sortedDates.length - 1]]
                    : [],
                totalRows: rows.length,
                totalOpeningBalances: openingBalancesList.length,
                totalClosingStock: closingStockList.length,
                parsedAt: new Date().toISOString(),
                dataSource: "tally",
                tallyCompany: tallyCompany
            },
            modTime: Date.now(),
            fileName: `Tally: ${tallyCompany}`,
            dataSource: "tally"
        };

        app.locals.cachedData = cachedData;
        lastFetchTime = Date.now();
        console.log(`  ✅ Ready: ${rows.length} rows, ${openingBalancesList.length} OBs, ${closingStockList.length} Stock items, ${units.size} units, dates ${sortedDates[0] || '?'} → ${sortedDates[sortedDates.length - 1] || '?'}`);
        auditLog("TALLY_FETCH_SUCCESS", {
            daybookRows: rows.length,
            openingBalancesCount: openingBalancesList.length,
            closingStockCount: closingStockList.length,
            company: tallyCompany,
            unitsCount: units.size,
            dateMin: sortedDates[0] || null,
            dateMax: sortedDates[sortedDates.length - 1] || null
        });

    } catch (err) {
        tallyConnected = false;
        console.error("  ✗ Error:", err.message);
        auditLog("TALLY_FETCH_FAILED", { error: err.message, tallyUrl: TALLY_URL }, "ERROR");
    }
}


// Real-time ping to check if Root Tally Prime is active & running
async function checkTallyConnection() {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500); // 1.5s fast ping timeout
        const res = await fetch(TALLY_URL, {
            method: "POST",
            headers: { "Content-Type": "text/xml" },
            body: "<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>Dummy</ID></HEADER></ENVELOPE>",
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        return res.ok || res.status === 200;
    } catch (err) {
        return false;
    }
}

// ===================================================
// HELPER FUNCTIONS
// ===================================================

/** Safe string conversion (handles undefined, numbers, objects with #text, etc.) */
function cleanXmlEntities(s) {
    if (!s) return "";
    return String(s)
        .replace(/&amp;#\d+;?/gi, "")
        .replace(/&#\d+;?/gi, "")
        .replace(/[\x00-\x1F\x7F]/g, "")
        .replace(/^[,\s•\-]+|[,\s•\-]+$/g, "")
        .trim();
}

function str(val) {
    if (val === undefined || val === null) return "";
    let s = "";
    if (typeof val === "object") {
        if (val["#text"] !== undefined) s = String(val["#text"]);
        else {
            const first = Object.values(val).find(v => typeof v === "string" || typeof v === "number");
            s = first !== undefined ? String(first) : "";
        }
    } else {
        s = String(val);
    }
    return cleanXmlEntities(s);
}

/** Safe amount extraction (handles numbers, comma strings, objects with #text) */
function parseAmount(val) {
    if (val === undefined || val === null) return 0;
    if (typeof val === "object") {
        if (val["#text"] !== undefined) val = val["#text"];
        else {
            const first = Object.values(val).find(v => typeof v === "string" || typeof v === "number");
            val = first !== undefined ? first : 0;
        }
    }
    const s = String(val).replace(/[^0-9.\-]/g, "");
    return parseFloat(s) || 0;
}

/** Convert Tally date (YYYYMMDD or various formats) to YYYY-MM-DD */
function parseTallyDate(dateStr) {
    if (!dateStr) return "";
    const s = str(dateStr);
    if (!s) return "";

    // 1. YYYYMMDD (most common from Tally)
    if (/^\d{8}$/.test(s)) {
        return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }
    // 2. Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        return s.slice(0, 10);
    }
    // 3. DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
    // 4. DD-Mon-YYYY or DD-Mon-YY (e.g. 1-Apr-2025, 01-Apr-25, 1-Apr-25)
    const months = {
        jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
        jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12"
    };
    const monMatch = s.match(/^(\d{1,2})[\/\-\s]+([a-zA-Z]{3,})[\/\-\s]+(\d{2,4})$/);
    if (monMatch) {
        const day = monMatch[1].padStart(2, "0");
        const monKey = monMatch[2].slice(0, 3).toLowerCase();
        const month = months[monKey] || "01";
        let year = monMatch[3];
        if (year.length === 2) year = (parseInt(year) > 50 ? "19" : "20") + year;
        return `${year}-${month}-${day}`;
    }
    // 5. JavaScript Date fallback
    try {
        const parsed = new Date(s);
        if (!isNaN(parsed.getTime())) {
            return parsed.toISOString().slice(0, 10);
        }
    } catch (e) { }

    return s;
}

/** Extract formatted YYYY-MM-DD date from entry */
function extractDate(entry) {
    if (!entry) return "";
    const raw = entry.DATE ?? entry["@_DATE"] ?? entry.DGPREALENTRYDATE ?? entry["@_DGPREALENTRYDATE"] ?? entry.VOUCHERDATE ?? entry["@_VOUCHERDATE"] ?? entry.ENTRYDATE ?? entry.REALDATE ?? entry.EFFECTIVEDATE ?? entry.VCHDATE ?? entry.DATE_FORMATTED;
    const s = str(raw);
    if (s) {
        const parsed = parseTallyDate(s);
        if (parsed) return parsed;
    }
    for (const [k, v] of Object.entries(entry)) {
        const lowerK = k.toLowerCase().replace(/[^a-z]/g, "");
        if (["date", "voucherdate", "entrydate", "dgprealentrydate", "realdate", "vchdate"].includes(lowerK)) {
            const valStr = str(v);
            if (valStr) {
                const parsed = parseTallyDate(valStr);
                if (parsed) return parsed;
            }
        }
    }
    return "";
}

/** Classify Main Group / Main Head / Ledger Name into the 7 dashboard categories */
function classifyMainHead(mh, sh, lg) {
    const m = (mh || "").toLowerCase().replace(/[\r\n]/g, "").trim();
    const s = (sh || "").toLowerCase().replace(/[\r\n]/g, "").trim();
    const l = (lg || "").toLowerCase().replace(/[\r\n]/g, "").trim();
    const all = `${m} ${s} ${l}`;
    const comb = all; // alias — every comb.includes(...) check uses the same combined lowercase string

    // 1. Check for District Expenditure (main head / sub head / group / ledger contains district exp)
    if (
        all.includes("district expenditure") || all.includes("dist expenditure") || all.includes("dist. expenditure") ||
        all.includes("district expenses") || all.includes("dist expenses") || all.includes("dist. expenses") ||
        all.includes("district exp") || all.includes("dist exp") || all.includes("dist. exp") ||
        all.includes("district expense") || all.includes("district level") || all.includes("dist level")
    ) {
        return "District Expenditure";
    }

    // 2. Revenue Incomes, Direct Incomes, Indirect Incomes, Sales Accounts, Program Payouts -> Revenue Income
    if (
        m.includes("revenue income") || m.includes("revenue incomes") ||
        m.includes("direct income") || m.includes("direct incomes") ||
        m.includes("indirect income") || m.includes("indirect incomes") ||
        m.includes("sales account") || m.includes("sales accounts") ||
        m.includes("sale account") || m.includes("sale accounts") ||
        comb.includes("revenue income") || comb.includes("revenue incomes") ||
        comb.includes("direct income") || comb.includes("direct incomes") ||
        comb.includes("indirect income") || comb.includes("indirect incomes") ||
        comb.includes("sales account") || comb.includes("sales accounts") ||
        comb.includes("sale account") || comb.includes("sale accounts") ||
        comb.includes("revenue receipt") || comb.includes("revenue receipts") ||
        comb.includes("program payout") || comb.includes("programme payout") || l.includes("program payout") || l.includes("programme payout") || comb.includes("payout") || l.includes("payout") ||
        m === "sales" || m === "sale" || s === "sales" || l.includes("sales income")
    ) {
        return "Revenue Income";
    }

    // 3. Revenue Expenses, Direct Expenses, Indirect Expenses (not District Expenses) -> Revenue Expenditure
    if (
        m.includes("revenue expenditure") || m.includes("revenue exp") ||
        m.includes("revenue expense") || m.includes("revenue expenses") ||
        m.includes("direct expense") || m.includes("direct expenses") || m.includes("direct exp") ||
        m.includes("indirect expense") || m.includes("indirect expenses") || m.includes("indirect exp") ||
        m.includes("purchase account") || m.includes("purchase accounts") || m.includes("purchases") ||
        comb.includes("revenue expenditure") || comb.includes("revenue exp") ||
        comb.includes("revenue expense") || comb.includes("revenue expenses") ||
        comb.includes("direct expense") || comb.includes("direct expenses") || comb.includes("direct exp") ||
        comb.includes("indirect expense") || comb.includes("indirect expenses") || comb.includes("indirect exp") ||
        comb.includes("purchase account") || comb.includes("purchase accounts") ||
        comb.includes("purchases") || comb.includes("operating expenses") ||
        comb.includes("bank charge") || comb.includes("bank fee") || comb.includes("expense") || comb.includes("charges") || comb.includes("fee")
    ) {
        return "Revenue Expenditure";
    }

    // 4. Capital Funds
    if (
        m.includes("capital fund") || m.includes("capital account") ||
        m.includes("capital reserve") || m.includes("reserves & surplus") ||
        m.includes("reserves and surplus") || m.includes("corpus fund") ||
        comb.includes("capital fund") || comb.includes("capital account") ||
        comb.includes("capital reserve") || comb.includes("reserves & surplus") ||
        comb.includes("reserves and surplus") || comb.includes("corpus fund") ||
        comb.includes("retained earnings") || comb.includes("share capital") ||
        comb.includes("borrowings") || comb.includes("capital liab")
    ) {
        return "Capital Funds";
    }

    // 5. Capital Expenditure / Fixed Assets
    if (
        m.includes("capital expenditure") || m.includes("capital exp") ||
        m.includes("fixed asset") || m.includes("fixed assets") ||
        comb.includes("capital expenditure") || comb.includes("capital exp") ||
        comb.includes("fixed asset") || comb.includes("fixed assets") ||
        comb.includes("investment") || comb.includes("investments")
    ) {
        return "Capital Expenditure";
    }

    // 6. Current Liabilities
    if (
        m.includes("current liabilities") || m.includes("current liability") ||
        m.includes("sundry creditors") || m.includes("sundry creditor") ||
        m.includes("duties & taxes") || m.includes("duties and taxes") ||
        m.includes("provisions") ||
        comb.includes("current liabilities") || comb.includes("current liability") ||
        comb.includes("sundry creditors") || comb.includes("sundry creditor") ||
        comb.includes("duties & taxes") || comb.includes("duties and taxes") ||
        comb.includes("provisions") || comb.includes("provision") ||
        comb.includes("unsecured loans") || comb.includes("secured loans")
    ) {
        return "Current Liabilities";
    }

    // 7. Current Assets
    if (
        m.includes("current assets") || m.includes("current asset") ||
        m.includes("cash") || m.includes("bank") ||
        m.includes("sundry debtors") || m.includes("sundry debtor") ||
        comb.includes("current assets") || comb.includes("current asset") ||
        comb.includes("cash") || comb.includes("bank") ||
        comb.includes("sundry debtors") || comb.includes("sundry debtor") ||
        comb.includes("loans & advances") || comb.includes("deposits") ||
        comb.includes("stock") || comb.includes("inventory")
    ) {
        return "Current Assets";
    }

    // Fallbacks if m had an explicit value
    if (m.includes("income") || m.includes("sale")) return "Revenue Income";
    if (m.includes("expense") || m.includes("purchase") || m.includes("exp")) return "Revenue Expenditure";
    if (m.includes("liab") || m.includes("creditor") || m.includes("tax")) return "Current Liabilities";
    if (m.includes("asset") || m.includes("debtor") || m.includes("cash") || m.includes("bank")) return "Current Assets";

    return "Current Assets";
}


// ===================================================
// API ENDPOINTS
// ===================================================

// Status check — polled by dashboard every 3 seconds
app.get("/api/status", async (req, res) => {
    const isLive = await checkTallyConnection();
    tallyConnected = isLive;

    if (!cachedData) {
        return res.json({
            connected: isLive,
            ready: false,
            message: isLive ? "Loading data from Tally..." : "Root Tally is Offline (Tally Prime shut down)"
        });
    }

    res.json({
        connected: isLive,
        ready: true,
        modTime: cachedData.modTime,
        fileName: cachedData.fileName,
        totalRows: cachedData.rows.length,
        dataSource: "tally",
        tallyCompany: tallyCompany,
        message: isLive ? "Root Tally Online" : "Root Tally Offline (Tally Prime shut down)"
    });
});

// ── DIAGNOSTIC: inspect distinct cat/mh/sh values in live data ──────────────
// Visit http://localhost:3000/api/debug-cats in your browser to see what
// categories and group names are actually being assigned to each row.
// Helps identify why distExp = 0 (district keywords not matching group names).
// REMOVE this endpoint once the classification is confirmed correct.
app.get("/api/debug-cats", (req, res) => {
    if (!cachedData) return res.json({ error: "No cached data yet" });
    const rows = cachedData.rows || [];

    // Distinct category counts
    const catCounts = {};
    // All unique mh/sh combos for rows classified as "Current Assets" (likely mis-classified district entries)
    const distLike = [];
    // All unique mh/sh/lg for "District Expenditure" cat
    const distRows = [];

    rows.forEach((r) => {
        const cat = r.cat || "(none)";
        catCounts[cat] = (catCounts[cat] || 0) + 1;

        if (cat === "District Expenditure") {
            distRows.push({ mh: r.mh, sh: r.sh, lg: r.lg });
        }

        // Flag rows whose mh/sh/lg text looks like district but weren't tagged as such
        const allText = `${(r.mh||"").toLowerCase()} ${(r.sh||"").toLowerCase()} ${(r.lg||"").toLowerCase()}`;
        if ((allText.includes("district") || allText.includes("dist")) && cat !== "District Expenditure") {
            distLike.push({ cat, mh: r.mh, sh: r.sh, lg: r.lg });
        }
    });

    // Also show top-20 distinct mh values to reveal how group names look
    const mhSet = {};
    rows.forEach((r) => { if (r.mh) mhSet[r.mh] = (mhSet[r.mh] || 0) + 1; });
    const topMH = Object.entries(mhSet).sort((a, b) => b[1] - a[1]).slice(0, 30);

    res.json({ catCounts, distRows: distRows.slice(0, 30), distLike: distLike.slice(0, 30), topMH });
});

// ── EXACT REVENUE INCOME FROM TALLY (group-hierarchy aware) ──────────────────
// Fetches every ledger's closing balance + PARENT from Tally, resolves the full
// group tree, and returns exact category totals using Tally's own group names.
// No keyword matching — uses PARENT hierarchy exactly as Tally stores it.
// Visit: GET /api/tally-group-totals
app.get("/api/tally-group-totals", async (req, res) => {
    try {
        const xmlPath = path.join(__dirname, "xml", "dgpgroupsummary.xml");
        if (!fs.existsSync(xmlPath)) {
            return res.status(500).json({ error: "dgpgroupsummary.xml not found in xml/ folder" });
        }
        const xmlBody = fs.readFileSync(xmlPath, "utf8");

        let tallyRes;
        try {
            const httpRes = await fetch(TALLY_URL, {
                method: "POST",
                headers: { "Content-Type": "text/xml" },
                body: xmlBody
            });
            const text = await httpRes.text();
            tallyRes = parser.parse(text);
        } catch (err) {
            return res.status(503).json({ error: "Cannot reach Tally: " + err.message });
        }

        // ── Extract ledger list ──────────────────────────────────────────────
        const coll = tallyRes?.ENVELOPE?.BODY?.DATA?.COLLECTION;
        if (!coll) return res.status(500).json({ error: "Unexpected Tally response structure", raw: tallyRes });

        let ledgerItems = coll.LEDGER || coll["LEDGER.LIST"] || [];
        if (!Array.isArray(ledgerItems)) ledgerItems = [ledgerItems].filter(Boolean);

        // ── Tally's authoritative root-group → dashboard category map ────────
        // These are the standard Tally Prime root groups. Extend if your TDL
        // defines custom root groups (e.g. "District Expenditure").
        const ROOT_TO_CAT = {
            // Revenue Income
            "sales accounts":         "Revenue Income",
            "direct incomes":         "Revenue Income",
            "indirect incomes":       "Revenue Income",
            "revenue incomes":        "Revenue Income",
            "revenue income":         "Revenue Income",
            // Revenue Expenditure
            "purchase accounts":      "Revenue Expenditure",
            "direct expenses":        "Revenue Expenditure",
            "indirect expenses":      "Revenue Expenditure",
            "revenue expenditure":    "Revenue Expenditure",
            "revenue expenditures":   "Revenue Expenditure",
            // District Expenditure (custom DGP root groups)
            "district expenditure":   "District Expenditure",
            "dist expenditure":       "District Expenditure",
            "district expenses":      "District Expenditure",
            "district exp":           "District Expenditure",
            // Capital Expenditure / Fixed Assets
            "fixed assets":           "Capital Expenditure",
            "capital expenditure":    "Capital Expenditure",
            "investments":            "Capital Expenditure",
            // Current Assets
            "current assets":         "Current Assets",
            "cash-in-hand":           "Current Assets",
            "bank accounts":          "Current Assets",
            "sundry debtors":         "Current Assets",
            "loans & advances (asset)": "Current Assets",
            "stock-in-hand":          "Current Assets",
            // Capital Funds / Liabilities
            "capital account":        "Capital Funds",
            "reserves & surplus":     "Capital Funds",
            "corpus fund":            "Capital Funds",
            // Current Liabilities
            "current liabilities":    "Current Liabilities",
            "sundry creditors":       "Current Liabilities",
            "duties & taxes":         "Current Liabilities",
            "provisions":             "Current Liabilities",
            "loans (liability)":      "Current Liabilities",
        };

        // ── Build parent lookup: ledgerName/groupName → PARENT ───────────────
        // Tally returns PARENT for each ledger — we walk up until we hit a root.
        const parentOf = {}; // name.lower → parent.lower
        const ledgerData = []; // { name, parent, closingBal, isDeemedPos }

        ledgerItems.forEach((item) => {
            if (!item) return;
            const name   = str(item.NAME   || item["@_NAME"]   || "").trim();
            const parent = str(item.PARENT || item["@_PARENT"] || "").trim();
            const closingRaw  = item.CLOSINGBALANCE  || item.BALANCE  || item.CLOSINGBAL || "";
            const openingRaw  = item.OPENINGBALANCE  || item.OPBAL    || "";
            const isDeemedPos = str(item.ISDEEMEDPOSITIVE || item["@_ISDEEMEDPOSITIVE"] || "");

            if (!name) return;
            parentOf[name.toLowerCase()] = parent.toLowerCase();

            // Parse balance: Tally returns signed strings like "-50000 Cr" or "25000 Dr"
            const parseBal = (raw) => {
                const s = str(raw).trim();
                if (!s) return 0;
                const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
                if (!m) return 0;
                let num = parseFloat(m[0]);
                if (/\bcr\b/i.test(s)) num = -Math.abs(num);   // Credit = negative in Tally double-entry
                else if (/\bdr\b/i.test(s)) num = Math.abs(num); // Debit = positive
                return num;
            };

            const closingBal = parseBal(closingRaw);
            const openingBal = parseBal(openingRaw);

            ledgerData.push({ name, nameLower: name.toLowerCase(), parent: parent.toLowerCase(), closingBal, openingBal, isDeemedPos });
        });

        // ── Resolve root group for a ledger by walking PARENT chain ──────────
        const resolveRoot = (startLower, depth = 0) => {
            if (depth > 15) return startLower; // Prevent infinite loops
            const p = parentOf[startLower];
            if (!p || p === startLower || p === "") return startLower;
            return resolveRoot(p, depth + 1);
        };

        // ── Accumulate exact totals ──────────────────────────────────────────
        const totals = {
            "Revenue Income":       { cr: 0, dr: 0, ledgers: [] },
            "Revenue Expenditure":  { cr: 0, dr: 0, ledgers: [] },
            "District Expenditure": { cr: 0, dr: 0, ledgers: [] },
            "Capital Expenditure":  { cr: 0, dr: 0, ledgers: [] },
            "Current Assets":       { cr: 0, dr: 0, ledgers: [] },
            "Capital Funds":        { cr: 0, dr: 0, ledgers: [] },
            "Current Liabilities":  { cr: 0, dr: 0, ledgers: [] },
            "_unclassified":        { cr: 0, dr: 0, ledgers: [] },
        };

        // Also surface all distinct root groups for debugging
        const rootGroups = {};

        ledgerData.forEach((ld) => {
            const root = resolveRoot(ld.nameLower);
            rootGroups[root] = (rootGroups[root] || 0) + 1;

            const cat = ROOT_TO_CAT[root] || ROOT_TO_CAT[ld.parent] || "_unclassified";
            const bucket = totals[cat] || totals["_unclassified"];

            // closingBal: negative = Credit balance, positive = Debit balance (Tally convention)
            const bal = ld.closingBal;
            if (bal < 0) {
                bucket.cr += Math.abs(bal);
            } else {
                bucket.dr += bal;
            }

            bucket.ledgers.push({
                name:   ld.name,
                parent: ld.parent,
                root,
                cat,
                closingBal: ld.closingBal,
                openingBal: ld.openingBal,
            });
        });

        // Net amounts (sign-convention: Income = cr-dr, Expense = dr-cr)
        const summary = {};
        for (const [cat, bkt] of Object.entries(totals)) {
            const isIncomeCat = cat === "Revenue Income" || cat === "Capital Funds" || cat === "Current Liabilities";
            summary[cat] = {
                net: isIncomeCat ? (bkt.cr - bkt.dr) : (bkt.dr - bkt.cr),
                cr: bkt.cr,
                dr: bkt.dr,
                count: bkt.ledgers.length,
            };
        }

        return res.json({
            summary,
            rootGroups: Object.entries(rootGroups).sort((a, b) => b[1] - a[1]),
            ledgerCount: ledgerData.length,
            detail: totals, // Full ledger list per category — useful for debugging
        });

    } catch (err) {
        console.error("tally-group-totals error:", err);
        return res.status(500).json({ error: err.message });
    }
});

// Full data — fetched by dashboard when modTime changes (protected & filtered)
app.get("/api/data", authenticate, async (req, res) => {
    try {
        if (!cachedData) {
            return res.status(503).json({
                success: false,
                error: "Data not yet available"
            });
        }

        // =================================================
        // ADMIN
        // =================================================

        if (req.user.accountType === "admin") {
            return res.json({
                ...cachedData,
                accessScope: {
                    type: "all",
                    businessId: null,
                    districtId: null
                }
            });
        }

        // =================================================
        // BUSINESS USER
        // =================================================

        if (req.user.accountType !== "business_user") {
            return res.status(403).json({
                success: false,
                error: "Invalid account type"
            });
        }

        const businessId = req.user.businessId;
        const districtId = req.user.districtId;
        const userUnitName = req.user.unitName ? String(req.user.unitName).trim() : null;

        const allowedTallyUnitNames = new Set();
        let authorizedUnits = [];

        if (userUnitName) {
            // Strictly fetch data for the assigned unit only
            allowedTallyUnitNames.add(userUnitName.toLowerCase());

            const unitDoc = await Unit.findOne({
                $or: [
                    { name: { $regex: new RegExp("^" + userUnitName.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&") + "$", "i") } },
                    { tallyUnitName: { $regex: new RegExp("^" + userUnitName.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&") + "$", "i") } }
                ]
            }).lean();

            if (unitDoc) {
                if (unitDoc.name) allowedTallyUnitNames.add(String(unitDoc.name).trim().toLowerCase());
                if (unitDoc.tallyUnitName) allowedTallyUnitNames.add(String(unitDoc.tallyUnitName).trim().toLowerCase());
                authorizedUnits = [unitDoc];
            }
        } else if (businessId && districtId) {
            // Fallback for legacy district-wide accounts
            authorizedUnits = await Unit.find({
                business: businessId,
                district: districtId,
                status: "active"
            })
                .select("name code tallyUnitName")
                .lean();

            authorizedUnits.forEach(unit => {
                if (unit.tallyUnitName) {
                    allowedTallyUnitNames.add(String(unit.tallyUnitName).trim().toLowerCase());
                }
                if (unit.name) {
                    allowedTallyUnitNames.add(String(unit.name).trim().toLowerCase());
                }
            });
        }

        // -------------------------------------------------
        // Filter existing Tally rows
        //
        // Existing row structure:
        // row.u = Tally UNITNAME
        // -------------------------------------------------

        const filteredRows = cachedData.rows.filter(row => {
            if (allowedTallyUnitNames.size === 0) return true;
            const rowUnit = String(row.u || "").trim().toLowerCase();
            return allowedTallyUnitNames.has(rowUnit);
        });

        const filteredOB = (cachedData.openingBalances || []).filter(ob => {
            if (allowedTallyUnitNames.size === 0) return true;
            const obUnit = String(ob.u || "").trim().toLowerCase();
            return allowedTallyUnitNames.has(obUnit);
        });

        const filteredClosingStock = (cachedData.closingStock || []).filter(cs => {
            if (allowedTallyUnitNames.size === 0) return true;
            const csUnit = String(cs.u || "").trim().toLowerCase();
            return allowedTallyUnitNames.has(csUnit);
        });

        // -------------------------------------------------
        // Build metadata for filtered dataset
        // -------------------------------------------------

        const filteredUnits = [
            ...new Set(
                filteredRows
                    .map(row => String(row.u || "").trim())
                    .filter(Boolean)
            )
        ].sort();

        const filteredDates = [
            ...new Set(
                filteredRows
                    .map(row => row.d)
                    .filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d))
            )
        ].sort();

        const filteredData = {
            ...cachedData,

            rows: filteredRows,
            openingBalances: filteredOB,
            closingStock: filteredClosingStock,

            meta: {
                ...cachedData.meta,

                units: filteredUnits,

                dateRange:
                    filteredDates.length > 0
                        ? [
                            filteredDates[0],
                            filteredDates[filteredDates.length - 1]
                        ]
                        : [],

                totalRows: filteredRows.length,
                totalOpeningBalances: filteredOB.length,
                totalClosingStock: filteredClosingStock.length
            },

            accessScope: {
                type: userUnitName ? "unit" : "district",
                unitName: userUnitName,
                businessId,
                districtId,
                authorizedUnits: authorizedUnits.map(unit => ({
                    id: unit._id,
                    name: unit.name,
                    code: unit.code,
                    tallyUnitName: unit.tallyUnitName
                }))
            }
        };

        auditLog(
            "FILTERED_DATA_REQUEST",
            {
                userId: req.user.id,
                businessId,
                districtId,
                authorizedUnitCount: authorizedUnits.length,
                rowsReturned: filteredRows.length
            }
        );

        return res.json(filteredData);

    } catch (error) {
        console.error("Protected /api/data error:", error);

        return res.status(500).json({
            success: false,
            error: "Failed to retrieve authorized data"
        });
    }
});

// ===================================================
// SEPARATE RAW TALLY COLLECTION ENDPOINTS
// ===================================================

// 1. Raw Daybook API (DGPAPICollection)
app.get(["/api/dgp", "/api/dgp/daybook"], async (req, res) => {
    try {
        const xmlPath = path.join(__dirname, "xml", "dgpdaybook.xml");
        const dgpRequest = fs.readFileSync(xmlPath, "utf8");

        const tallyResponse = await fetch(TALLY_URL, {
            method: "POST",
            headers: { "Content-Type": "text/xml" },
            body: dgpRequest
        });

        const tallyXml = await tallyResponse.text();
        const data = parser.parse(tallyXml);

        res.json({ success: true, collection: "DGPAPICollection", parsedData: data });
    } catch (err) {
        console.error("Error fetching Daybook from Tally:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 2. Raw Opening Ledger API (DGPOPBAPICollection)
app.get(["/api/dgp/opb", "/api/dgp/opening-balances", "/api/dgp/opening-ledger"], async (req, res) => {
    try {
        const xmlPath = path.join(__dirname, "xml", "dgpopb.xml");
        const dgpRequest = fs.readFileSync(xmlPath, "utf8");

        const tallyResponse = await fetch(TALLY_URL, {
            method: "POST",
            headers: { "Content-Type": "text/xml" },
            body: dgpRequest
        });

        const tallyXml = await tallyResponse.text();
        const data = parser.parse(tallyXml);

        res.json({ success: true, collection: "DGPOPBAPICollection", parsedData: data });
    } catch (err) {
        console.error("Error fetching Opening Balances from Tally:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 3. Raw Stock API (DGPSTOCKAPICollection)
app.get(["/api/dgp/stock", "/api/dgp/closing-stock"], async (req, res) => {
    try {
        const xmlPath = path.join(__dirname, "xml", "dgpstock.xml");
        const dgpRequest = fs.readFileSync(xmlPath, "utf8");

        const tallyResponse = await fetch(TALLY_URL, {
            method: "POST",
            headers: { "Content-Type": "text/xml" },
            body: dgpRequest
        });

        const tallyXml = await tallyResponse.text();
        const data = parser.parse(tallyXml);

        res.json({ success: true, collection: "DGPSTOCKAPICollection", parsedData: data });
    } catch (err) {
        console.error("Error fetching Stock from Tally:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// ===================================================
// SEPARATE PARSED & AUTHENTICATED JSON API ENDPOINTS
// ===================================================

// Opening Balances API (Authenticated & Unit Filtered)
app.get(["/api/opb", "/api/opening-balances"], authenticate, (req, res) => {
    if (!cachedData) {
        return res.status(503).json({ success: false, error: "Data not yet available" });
    }
    const userUnitName = req.user.unitName ? String(req.user.unitName).trim().toLowerCase() : null;
    let list = cachedData.openingBalances || [];
    if (userUnitName) {
        list = list.filter(ob => String(ob.u || "").trim().toLowerCase() === userUnitName);
    }
    res.json({
        success: true,
        collection: "DGPOPBAPICollection",
        total: list.length,
        openingBalances: list
    });
});

// Stock API (Authenticated & Unit Filtered)
app.get(["/api/stock", "/api/closing-stock"], authenticate, (req, res) => {
    if (!cachedData) {
        return res.status(503).json({ success: false, error: "Data not yet available" });
    }
    const userUnitName = req.user.unitName ? String(req.user.unitName).trim().toLowerCase() : null;
    let list = cachedData.closingStock || [];
    if (userUnitName) {
        list = list.filter(cs => String(cs.u || "").trim().toLowerCase() === userUnitName);
    }
    res.json({
        success: true,
        collection: "DGPSTOCKAPICollection",
        total: list.length,
        stock: list
    });
});

// Force refresh
app.post("/api/refresh", async (req, res) => {
    auditLog("FORCE_REFRESH_REQUESTED", { ip: req.ip });
    await fetchFromTally("manual_refresh");
    res.json({
        success: true,
        rows: cachedData ? cachedData.rows.length : 0,
        company: tallyCompany
    });
});

// Root → serve dashboard
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "Public", "index.html"));
});


// ===================================================
// START SERVER
// ===================================================

const { exec } = require("child_process");

function openBrowser(url) {
    try {
        const startCmd = process.platform === "win32" ? "start" : process.platform === "darwin" ? "open" : "xdg-open";
        exec(`${startCmd} ${url}`);
    } catch (e) {
        // Silently fail if environment doesn't allow GUI browser open
    }
}

async function startServer() {
    // 1. Connect to MongoDB
    await connectDB();

    // 2. Start Express
    const serverUrl = `http://localhost:${PORT}`;
    app.listen(PORT, () => {
        console.log("\n================================══════════════════════════");
        console.log("  🚀 APP Finance Dashboard Server Started Successfully!");
        console.log("================================══════════════════════════");
        console.log(`  🌐 Dashboard URL : ${serverUrl}`);
        console.log(`  🔗 Local Access  : http://127.0.0.1:${PORT}`);
        console.log(`  📊 Tally Source  : ${TALLY_URL}`);
        console.log("================================══════════════════════════\n");
        console.log(`  👉 Opening ${serverUrl} in your default browser...\n`);

        auditLog("SERVER_STARTUP", { port: PORT, tallyUrl: TALLY_URL, pollIntervalMs: POLL_INTERVAL });

        // Auto-open in browser
        openBrowser(serverUrl);

        // Initial data fetch from Tally (non-blocking so server responds instantly)
        fetchFromTally("startup").catch(err => {
            console.error("  ⚠ Startup Tally fetch note:", err.message);
        });

        // Periodic refresh from Tally
        setInterval(() => fetchFromTally("periodic_poll"), POLL_INTERVAL);
    });
}

startServer();