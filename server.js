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
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL) || 900000; // Refresh from Tally every 15 minutes (900 seconds)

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
app.get("/favicon.ico", (req, res) => res.status(204).end());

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
        item.MAINHEAD, item["@_MAINHEAD"], item.DGPMAINHEAD, item["@_DGPMAINHEAD"],
        item.MAIN_HEAD, item["@_MAIN_HEAD"], item.HEAD, item["@_HEAD"],
        item.MAINGROUP, item["@_MAINGROUP"], item.DGPMAINGROUP, item["@_DGPMAINGROUP"],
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
 * - Assets (Fixed Asset, Current Asset): Debit is Positive (+), Credit is Negative (-)
 * - Liabilities (Capital Liability, Long-term Liability, Current Liability): Credit is Positive (+), Debit is Negative (-)
 * - General rule: Debit is Debit (obDr), Credit is Credit (obCr)
 */
function parseOpeningBalanceValue(obRaw, isDeemedPos = null, categoryOrHead = null) {
    if (obRaw === undefined || obRaw === null || obRaw === "") {
        return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit", headType: "Other", isAsset: false, isLiability: false };
    }

    let obDr = 0;
    let obCr = 0;

    // Handle object inputs with explicit Dr/Cr or debit/credit properties
    if (typeof obRaw === "object" && obRaw !== null && obRaw["#text"] === undefined) {
        if (obRaw.obDr !== undefined || obRaw.obCr !== undefined) {
            obDr = parseAmount(obRaw.obDr || 0);
            obCr = parseAmount(obRaw.obCr || 0);
        } else if (obRaw.dr !== undefined || obRaw.cr !== undefined) {
            obDr = parseAmount(obRaw.dr || 0);
            obCr = parseAmount(obRaw.cr || 0);
        } else if (obRaw.debit !== undefined || obRaw.credit !== undefined) {
            obDr = parseAmount(obRaw.debit || 0);
            obCr = parseAmount(obRaw.credit || 0);
        }
    }

    if (obDr === 0 && obCr === 0) {
        const strVal = str(obRaw);
        if (!strVal) {
            return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit", headType: "Other", isAsset: false, isLiability: false };
        }

        const cleanNum = parseAmount(strVal);
        if (cleanNum === 0) {
            return { obDr: 0, obCr: 0, amount: 0, isDebit: true, balanceType: "Debit", headType: "Other", isAsset: false, isLiability: false };
        }

        const lower = strVal.toLowerCase();
        const val = Math.abs(cleanNum);
        const deemedStr = str(isDeemedPos).toLowerCase().trim();
        const hasNegative = cleanNum < 0 || strVal.includes("-");

        const hasExplicitDr = lower.includes("dr");
        const hasExplicitCr = lower.includes("cr");

        // 1. Explicit text labels: "Dr" is Debit, "Cr" is Credit
        if (hasExplicitDr && !hasExplicitCr) {
            obDr = val;             // Debit is Debit
            obCr = 0;
        } else if (hasExplicitCr && !hasExplicitDr) {
            obDr = 0;
            obCr = val;             // Credit is Credit
        } else if (deemedStr === "yes" || deemedStr === "1" || deemedStr === "true") {
            // 2. Explicit deemed positive / negative flag: Yes is Debit, No is Credit
            obDr = val;             // Debit is Debit
            obCr = 0;
        } else if (deemedStr === "no" || deemedStr === "0" || deemedStr === "false") {
            obDr = 0;
            obCr = val;             // Credit is Credit
        } else if (hasNegative) {
            // 3. Tally raw XML numeric format:
            // Tally XML exports Debit as negative (e.g. -11299) and Credit as positive (e.g. 73277)
            obDr = val;             // Debit is Debit
            obCr = 0;
        } else {
            obDr = 0;
            obCr = val;             // Credit is Credit
        }
    }

    const isDebit = obDr >= obCr;
    const balanceType = isDebit ? "Debit" : "Credit";

    // Determine Asset vs Liability classification for Opening Balance
    const hStr = str(categoryOrHead).toLowerCase();
    const isLiability = hStr.includes("liability") || hStr.includes("liabilities") ||
        hStr.includes("capital") || hStr.includes("loan") ||
        hStr === "capital funds" || hStr === "current liabilities" ||
        hStr === "long-term liabilities" || hStr === "long term liabilities";
    const isAsset = !isLiability && (
        hStr.includes("asset") || hStr.includes("debtor") ||
        hStr.includes("bank") || hStr.includes("cash") ||
        hStr.includes("stock") || hStr === "current assets" ||
        hStr === "capital expenditure" || hStr === "fixed assets" ||
        hStr === "fixed asset"
    );

    // Opening balance signed amount logic:
    // Assets (Fixed Asset, Current Asset): Debit is positive (+), Credit is negative (-)
    // Liabilities (Capital Liability, Long-term Liability, Current Liability): Credit is positive (+), Debit is negative (-)
    let signedAmount = obDr - obCr;
    let headType = "Other";
    if (isLiability) {
        signedAmount = obCr - obDr; // Credit is positive (+), Debit is negative (-)
        headType = "Liability";
    } else if (isAsset) {
        signedAmount = obDr - obCr; // Debit is positive (+), Credit is negative (-)
        headType = "Asset";
    } else {
        signedAmount = isDebit ? obDr : -obCr;
    }

    return {
        obDr,
        obCr,
        amount: signedAmount,
        isDebit,
        balanceType,
        headType,
        isAsset,
        isLiability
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
        const bankODLedgers = new Set();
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
                const obRaw = item.OPENINGBALANCE !== undefined ? item.OPENINGBALANCE : (item.AMOUNT !== undefined ? item.AMOUNT : (item.OPENINGBAL !== undefined ? item.OPENINGBAL : (item.OPBALANCE !== undefined ? item.OPBALANCE : (item.OPENING !== undefined ? item.OPENING : item.OB))));

                const cat = classifyMainHead(mGroup, lGroup, lName);
                const { obDr, obCr, amount, isDebit, balanceType, headType, isAsset, isLiability } = parseOpeningBalanceValue(
                    obRaw,
                    str(item.ISDEEMEDPOSITIVE || item["@_ISDEEMEDPOSITIVE"]),
                    cat || mGroup || lGroup
                );
                if (obDr > 0 || obCr > 0) {
                    const obKey = `${uName}::${cName}::${aSubType}::${cat}::${lGroup}::${lName}`;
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
                        amount: amount,              // Assets: Debit (+), Credit (-); Liabilities: Credit (+), Debit (-)
                        isDebit: isDebit,
                        balanceType: balanceType,    // "Debit" or "Credit"
                        headType: headType,          // "Asset" or "Liability"
                        isAsset: isAsset,
                        isLiability: isLiability
                    });
                    if (uName && uName.toUpperCase() !== "CITY POLICE SERVICE STATION") {
                        units.add(uName);
                    }
                    const lgLower = lName.toLowerCase();
                    const shLower = lGroup.trim().toLowerCase();
                    const mhLower = mGroup.trim().toLowerCase();

                    const isOD = shLower === "bank od a/c" || shLower === "bank occ a/c" || shLower === "bank od" || shLower === "bank occ" ||
                        shLower.includes("bank od") || shLower.includes("bank occ") || shLower.includes("overdraft") || shLower.includes("cash credit") ||
                        mhLower.includes("bank od") || mhLower.includes("bank occ") ||
                        lgLower.includes("bank od") || lgLower.includes("bank occ") || lgLower.includes("od a/c") || lgLower.includes("occ a/c") ||
                        lgLower.includes("od ac") || lgLower.includes("occ ac") || lgLower.includes("overdraft") || lgLower.includes("cash credit") ||
                        /\b(od|occ)\b/i.test(lgLower) || /\b(od|occ)\b/i.test(shLower);

                    if (isOD && !lgLower.includes("charge") && !lgLower.includes("fee") && !lgLower.includes("interest") && !lgLower.includes("audit") && !lgLower.includes("commission")) {
                        bankODLedgers.add(lName);
                    }

                    const isExpenseOrLiab = cat === "Revenue Expenditure" || cat === "District Expenditure" || cat === "Revenue Income" || cat === "Indirect Incomes" || cat === "Direct Incomes" || cat === "Indirect Expenses" || cat === "Operational Expenses" || cat === "Current Liabilities" || cat === "Capital Funds" || lgLower.includes("charge") || lgLower.includes("fee") || lgLower.includes("expense") || lgLower.includes("interest") || lgLower.includes("received") || lgLower.includes("bill") || lgLower.includes("fund") || lgLower.includes("commission") || lgLower.includes("tax") || lgLower.includes("tds") || lgLower.includes("gst");
                    if (!isExpenseOrLiab && !isOD && (
                        shLower === "bank accounts" ||
                        shLower === "bank account" ||
                        shLower.includes("bank account") ||
                        shLower.includes("bank accounts") ||
                        shLower.includes("bank") ||
                        shLower.includes("bnak") ||
                        lgLower.includes("bank") ||
                        lgLower.includes("bnak") ||
                        lgLower.startsWith("sbi ") ||
                        lgLower.startsWith("hdfc ") ||
                        lgLower.startsWith("icici ") ||
                        lgLower.startsWith("axis ") ||
                        lgLower.startsWith("canara ") ||
                        lgLower.startsWith("pnb ") ||
                        lgLower.startsWith("bob ") ||
                        lgLower.startsWith("kotak ") ||
                        lgLower.startsWith("union bank") ||
                        lgLower.includes(" a/c") ||
                        lgLower.includes(" ac ") ||
                        lgLower.endsWith(" a/c")
                    )) {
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
                    const isDeemedPosRaw = entry.ISDEEMEDPOSITIVE ?? entry["@_ISDEEMEDPOSITIVE"] ?? entry.ISDEEMEDPOS ?? entry["@_ISDEEMEDPOS"];
                    const isDeemedPositive = str(isDeemedPosRaw);

                    const cat = classifyMainHead(mainGroup, ledgerGroup, ledgerName);
                    const lgLower = ledgerName.toLowerCase();
                    const shLower = ledgerGroup.trim().toLowerCase();
                    const mhLower = mainGroup.trim().toLowerCase();
                    const vtLower = (vchType || "").toLowerCase();

                    const parsedAmt = parseAmount(rawAmtVal);
                    const rawAmtStr = str(rawAmtVal);
                    const cleanAmt = Math.abs(parsedAmt);
                    const hasNegative = rawAmtStr.includes("-") || parsedAmt < 0;
                    const isRoundOff = lgLower.includes("round") || shLower.includes("round");

                    // Debit / Credit calculation
                    let dr = 0, cr = 0;

                    if (isRoundOff) {
                        // Round Off (Indirect Expenses) behavior across voucher types:
                        const isCreditNote = vtLower.includes("credit note") || vtLower.includes("creditnote") || vtLower.includes("credit_note") || vtLower.includes("credit-note") || vtLower.includes("cr note") || vtLower.includes("cr. note") || vtLower.includes("sales return") || vtLower.includes("return inward");
                        const isDebitNote = vtLower.includes("debit note") || vtLower.includes("debitnote") || vtLower.includes("debit_note") || vtLower.includes("debit-note") || vtLower.includes("dr note") || vtLower.includes("dr. note") || vtLower.includes("purchase return") || vtLower.includes("return outward");

                        if (isCreditNote) {
                            // Credit Note (in Tally: Negative -> Dr, Positive -> Cr):
                            if (hasNegative) dr = cleanAmt;
                            else cr = cleanAmt;
                        } else if (isDebitNote) {
                            // Debit Note (in Tally: Negative -> Cr, Positive -> Dr):
                            if (hasNegative) cr = cleanAmt;
                            else dr = cleanAmt;
                        } else if (vtLower.includes("purchase")) {
                            // Purchase (in Tally: Negative -> Dr, Positive -> Cr):
                            if (hasNegative) dr = cleanAmt;
                            else cr = cleanAmt;
                        } else if (vtLower.includes("sale") || vtLower.includes("sales")) {
                            // Sales (in Tally: Negative -> Dr, Positive -> Cr):
                            if (hasNegative) dr = cleanAmt;
                            else cr = cleanAmt;
                        } else {
                            // Journal and other vouchers: rely on deemed positive & negative sign
                            if (hasNegative) {
                                if (isDeemedPositive === "Yes") dr = cleanAmt;
                                else cr = cleanAmt;
                            } else {
                                if (isDeemedPositive === "Yes") dr = cleanAmt;
                                else cr = cleanAmt;
                            }
                        }
                    } else if (cat === "Revenue Income" && (vtLower.includes("purchase") || vtLower.includes("payment"))) {
                        // Revenue Income line in Purchase/Payment vouchers belongs to Credit
                        cr = cleanAmt;
                    } else if (isDeemedPositive === "Yes") {
                        dr = cleanAmt;
                    } else {
                        cr = cleanAmt;
                    }

                    const isOD = shLower === "bank od a/c" || shLower === "bank occ a/c" || shLower === "bank od" || shLower === "bank occ" ||
                        shLower.includes("bank od") || shLower.includes("bank occ") || shLower.includes("overdraft") || shLower.includes("cash credit") ||
                        mhLower.includes("bank od") || mhLower.includes("bank occ") ||
                        lgLower.includes("bank od") || lgLower.includes("bank occ") || lgLower.includes("od a/c") || lgLower.includes("occ a/c") ||
                        lgLower.includes("od ac") || lgLower.includes("occ ac") || lgLower.includes("overdraft") || lgLower.includes("cash credit") ||
                        /\b(od|occ)\b/i.test(lgLower) || /\b(od|occ)\b/i.test(shLower);

                    if (isOD && !lgLower.includes("charge") && !lgLower.includes("fee") && !lgLower.includes("interest") && !lgLower.includes("audit") && !lgLower.includes("commission")) {
                        bankODLedgers.add(ledgerName);
                    }

                    const isExpenseOrLiab = cat === "Revenue Expenditure" || cat === "District Expenditure" || cat === "Revenue Income" || cat === "Indirect Incomes" || cat === "Direct Incomes" || cat === "Indirect Expenses" || cat === "Operational Expenses" || cat === "Current Liabilities" || cat === "Capital Funds" || lgLower.includes("charge") || lgLower.includes("fee") || lgLower.includes("expense") || lgLower.includes("interest") || lgLower.includes("received") || lgLower.includes("bill") || lgLower.includes("fund") || lgLower.includes("commission") || lgLower.includes("tax") || lgLower.includes("tds") || lgLower.includes("gst");
                    if (!isExpenseOrLiab && !isOD && (
                        shLower === "bank accounts" ||
                        shLower === "bank account" ||
                        shLower.includes("bank account") ||
                        shLower.includes("bank accounts") ||
                        shLower.includes("bank") ||
                        shLower.includes("bnak") ||
                        lgLower.includes("bank") ||
                        lgLower.includes("bnak") ||
                        lgLower.startsWith("sbi ") ||
                        lgLower.startsWith("hdfc ") ||
                        lgLower.startsWith("icici ") ||
                        lgLower.startsWith("axis ") ||
                        lgLower.startsWith("canara ") ||
                        lgLower.startsWith("pnb ") ||
                        lgLower.startsWith("bob ") ||
                        lgLower.startsWith("kotak ") ||
                        lgLower.startsWith("union bank") ||
                        lgLower.includes(" a/c") ||
                        lgLower.includes(" ac ") ||
                        lgLower.endsWith(" a/c")
                    )) {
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
                        const { obDr: parsedObDr, obCr: parsedObCr, amount: parsedAmount, isDebit: parsedIsDebit, balanceType: parsedBalType, headType: parsedHeadType, isAsset: parsedIsAsset, isLiability: parsedIsLiab } = parseOpeningBalanceValue(
                            entry.OPENINGBALANCE || (isOpeningVoucher ? (dr > 0 ? dr : -cr) : 0),
                            isDeemedPositive,
                            cat || mainGroup || ledgerGroup
                        );
                        if (parsedObDr > 0 || parsedObCr > 0) {
                            const obKey = `${unitName}::${companyName}::${assetSubType}::${cat}::${ledgerGroup}::${ledgerName}`;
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
                                amount: parsedAmount,        // Assets: Debit (+), Credit (-); Liabilities: Credit (+), Debit (-)
                                isDebit: parsedIsDebit,
                                balanceType: parsedBalType,  // "Debit" or "Credit"
                                headType: parsedHeadType,    // "Asset" or "Liability"
                                isAsset: parsedIsAsset,
                                isLiability: parsedIsLiab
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
                bankODLedgers: [...bankODLedgers].sort(),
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
        .replace(/^[,\s•]+|[,\s•]+$/g, "")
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

    // Classification is strictly based on Main Head (m) and Sub Head (s) ONLY.
    // Ledger name (l) is only consulted as a last-resort fallback if both Main Head and Sub Head are completely missing.
    const hasHead = !!(m || s);
    const comb = hasHead ? `${m} ${s}`.trim() : l;

    // 1. Check for District Expenditure (depending on Main Head ONLY)
    const mNorm = m.replace(/[\r\n\t._\-\/]/g, " ").replace(/\s+/g, " ");
    const isBankOrCash = m.includes("bank") || m.includes("cash");
    const isFund = (m.includes("capital") && m.includes("fund")) || m.includes("welfare fund") || m.includes("corpus fund");

    if (!isBankOrCash && !isFund && (
        mNorm.includes("district expenditure") || mNorm.includes("dist expenditure") ||
        mNorm.includes("district expense") || mNorm.includes("dist expense") ||
        mNorm.includes("district exp") || mNorm.includes("dist exp") ||
        mNorm.includes("distexp") ||
        mNorm.includes("district level") || mNorm.includes("dist level") ||
        mNorm.includes("district office") || mNorm.includes("dist office") ||
        mNorm.includes("district admin") || mNorm.includes("dist admin") ||
        mNorm.includes("district head") || mNorm.includes("dist head") ||
        mNorm.includes("district police") || mNorm.includes("dist police") ||
        mNorm.includes("district share") || mNorm.includes("dist share") ||
        mNorm.includes("district charge") || mNorm.includes("dist charge") ||
        mNorm.includes("district fee") || mNorm.includes("dist fee") ||
        mNorm.includes("district") ||
        /\bdist\b/i.test(m)
    )) {
        return "District Expenditure";
    }

    // 2. Revenue Incomes, Direct Incomes, Indirect Incomes, Sales Accounts -> Revenue Income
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
        m === "sales" || m === "sale" || s === "sales" || (!hasHead && l.includes("sales income"))
    ) {
        return "Revenue Income";
    }

    // 3. Revenue Expenses, Direct Expenses, Indirect Expenses (not District Expenses), Round Off -> Revenue Expenditure
    if (
        s.includes("round off") || s.includes("round-off") || s.includes("roundoff") || s.includes("rounding off") || s === "round" ||
        (!hasHead && (l.includes("round off") || l.includes("round-off") || l.includes("roundoff") || l.includes("rounding off") || l === "round")) ||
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

    // Fallbacks if m had an explicit value (or s had an explicit value)
    if (m.includes("income") || m.includes("sale") || s.includes("income") || s.includes("sale")) return "Revenue Income";
    if (m.includes("expense") || m.includes("purchase") || m.includes("exp") || s.includes("expense") || s.includes("purchase") || s.includes("exp")) return "Revenue Expenditure";
    if (m.includes("liab") || m.includes("creditor") || m.includes("tax") || s.includes("liab") || s.includes("creditor") || s.includes("tax")) return "Current Liabilities";
    if (m.includes("asset") || m.includes("debtor") || m.includes("cash") || m.includes("bank") || s.includes("asset") || s.includes("debtor") || s.includes("cash") || s.includes("bank")) return "Current Assets";

    // Last resort fallback when neither m nor s matches, check ledger name
    if (!hasHead) {
        if (l.includes("income") || l.includes("sale")) return "Revenue Income";
        if (l.includes("expense") || l.includes("purchase") || l.includes("exp") || l.includes("charges") || l.includes("fee")) return "Revenue Expenditure";
        if (l.includes("liab") || l.includes("creditor") || l.includes("tax")) return "Current Liabilities";
        if (l.includes("asset") || l.includes("debtor") || l.includes("cash") || l.includes("bank")) return "Current Assets";
    }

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
            message: isLive ? "Loading data from Tally..." : "Root Tally is Offline"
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
        message: isLive ? "Root Tally Online" : "Root Tally is Offline"
    });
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
// SPA CATCH-ALL: Serve index.html for all unmatched routes
// This is required for React SPA routing so that navigating
// directly to /login, /dashboard, etc. doesn't return 500.
// Must be placed AFTER all API routes and static file serving.
// ===================================================
app.use((req, res) => {
    // Only serve HTML for browser navigation (non-API, non-asset requests)
    const isApiRequest = req.path.startsWith("/api/");
    const isAssetRequest = req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot|map)$/);
    if (isApiRequest) {
        return res.status(404).json({ success: false, error: `API route not found: ${req.method} ${req.path}` });
    }
    if (isAssetRequest) {
        return res.status(404).send("Asset not found");
    }
    // SPA fallback: serve the React app for all other routes
    res.sendFile(path.join(__dirname, "Public", "index.html"));
});

// ===================================================
// GLOBAL ERROR HANDLER — prevents unhandled errors from crashing
// ===================================================
app.use((err, req, res, next) => {
    console.error("[ERROR]", req.method, req.path, err.message);
    auditLog("SERVER_ERROR", { method: req.method, path: req.path, error: err.message }, "ERROR");
    if (res.headersSent) return next(err);
    if (req.path.startsWith("/api/")) {
        return res.status(500).json({ success: false, error: "Internal server error", message: err.message });
    }
    res.status(500).sendFile(path.join(__dirname, "Public", "index.html"));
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