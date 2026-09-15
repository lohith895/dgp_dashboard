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

// ===== XML PARSER (same simple config as your working version) =====
const parser = new XMLParser();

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

/** Parse Opening Balance numeric / Dr / Cr value */
function parseOpeningBalanceValue(obRaw) {
    if (obRaw === undefined || obRaw === null || obRaw === "") return { obDr: 0, obCr: 0 };
    const strVal = String(obRaw).trim();
    const cleanNum = parseFloat(strVal.replace(/[^0-9.\-]/g, "")) || 0;
    if (cleanNum === 0) return { obDr: 0, obCr: 0 };

    const lower = strVal.toLowerCase();
    if (lower.includes("cr") || cleanNum < 0) {
        return { obDr: 0, obCr: Math.abs(cleanNum) };
    }
    if (lower.includes("dr") || cleanNum > 0) {
        return { obDr: Math.abs(cleanNum), obCr: 0 };
    }
    return { obDr: Math.abs(cleanNum), obCr: 0 };
}

/** Parse Closing Stock Item */
function parseClosingStockItem(item) {
    const unitName = str(item.UNITNAME);
    const companyName = str(item.CMPNAME || item.COMPANYNAME);
    const assetType = str(item.ASSETTYPE);
    const assetSubType = str(item.ASSETSUBTYPE);
    const assetLocation = str(item.ASSETLOCATION);
    const stockGroup = str(item.STOCKGROUP || item.PARENT || item.SUBGROUP || item.GROUP || "Stock");
    const mainGroup = str(item.MAINGROUP || item.MAINHEAD || "Stock-in-Hand");
    const itemName = str(item.NAME || item.STOCKITEMNAME || item.STOCKITEM || item.ITEM);

    const csRaw = item.CLOSINGVALUE || item.AMOUNT || item.VALUE || item.CLOSINGSTOCK || item.BALANCE;
    const qtyRaw = item.CLOSINGBALANCE || item.CLOSINGQTY || item.STOCKQTY || item.QTY || item.ACTUALQTY;
    const rateRaw = item.CLOSINGRATE || item.RATE;

    const val = Math.abs(parseFloat(String(csRaw || "").replace(/[^0-9.\-]/g, "")) || 0);
    const qty = parseFloat(String(qtyRaw || "").replace(/[^0-9.\-]/g, "")) || 0;
    const rate = parseFloat(String(rateRaw || "").replace(/[^0-9.\-]/g, "")) || 0;
    const uom = String(qtyRaw || "").replace(/[0-9.\-\s]/g, "") || str(item.BASEUNITS || item.UOM || item.STOCKUNIT) || "Ltrs";

    return {
        unitName,
        companyName,
        assetType,
        assetSubType,
        assetLocation,
        stockGroup,
        mainGroup,
        itemName,
        val,
        qty,
        rate,
        uom
    };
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
                const uName = str(item.UNITNAME);
                const cName = str(item.CMPNAME || item.COMPANYNAME);
                const aType = str(item.ASSETTYPE);
                const aSubType = str(item.ASSETSUBTYPE);
                const aLoc = str(item.ASSETLOCATION);
                const mGroup = str(item.MAINGROUP || item.MAINHEAD || "Current Assets");
                const lGroup = str(item.LEDGERGROUP || item.PARENT || item.SUBGROUP || item.GROUP || "General");
                const lName = str(item.NAME || item.LEDGERNAME || item.LEDGER);
                const obRaw = item.OPENINGBALANCE !== undefined ? item.OPENINGBALANCE : item.AMOUNT;

                const { obDr, obCr } = parseOpeningBalanceValue(obRaw);
                if (obDr > 0 || obCr > 0) {
                    const cat = classifyMainHead(mGroup, lGroup, lName);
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
                        obCr: obCr
                    });
                    if (uName && uName.toUpperCase() !== "CITY POLICE SERVICE STATION") {
                        units.add(uName);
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
                if (parsed.itemName && (parsed.val > 0 || parsed.qty > 0)) {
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
                        value: parsed.val,
                        qty: parsed.qty,
                        rate: parsed.rate,
                        unit: parsed.uom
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

                for (const entry of entries) {
                    const unitName = str(entry.UNITNAME);
                    const companyName = str(entry.CMPNAME);
                    const assetType = str(entry.ASSETTYPE);
                    const assetSubType = str(entry.ASSETSUBTYPE);
                    const assetLocation = str(entry.ASSETLOCATION);
                    const dateRaw = str(entry.DATE);
                    const mainGroup = str(entry.MAINGROUP);
                    const ledgerGroup = str(entry.LEDGERGROUP);
                    const ledgerName = str(entry.LEDGERNAME);
                    const vchType = str(entry.VOUCHERTYPENAME);
                    const vchNo = str(entry.VOUCHERNUMBER);
                    const narration = str(entry.NARRATION);
                    const amount = parseFloat(entry.AMOUNT) || 0;
                    const isDeemedPositive = str(entry.ISDEEMEDPOSITIVE);

                    const dateFormatted = parseTallyDate(dateRaw);
                    let dr = 0, cr = 0;
                    if (isDeemedPositive === "Yes") {
                        dr = Math.abs(amount);
                    } else {
                        cr = Math.abs(amount);
                    }

                    const cat = classifyMainHead(mainGroup, ledgerGroup, ledgerName);

                    const lgLower = ledgerName.toLowerCase();
                    if (["bank", "sbi", "icici", "hdfc", "axis", "pnb", "canara", "bob"].some(b => lgLower.includes(b))) {
                        bankLedgers.add(ledgerName);
                    }
                    if (["cash", "petty cash", "cash in hand", "cash-in-hand"].some(c => lgLower.includes(c))) {
                        cashSubHeads.add("Cash-in-Hand");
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
                        const { obDr: parsedObDr, obCr: parsedObCr } = parseOpeningBalanceValue(entry.OPENINGBALANCE || (isOpeningVoucher ? (dr > 0 ? dr : -cr) : 0));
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
                                obCr: parsedObCr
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
        const sortedDates = [...dates].sort();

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


// ===================================================
// HELPER FUNCTIONS
// ===================================================

/** Safe string conversion (handles undefined, numbers, etc.) */
function str(val) {
    if (val === undefined || val === null) return "";
    return String(val).trim();
}

/** Convert Tally date (YYYYMMDD or various formats) to YYYY-MM-DD */
function parseTallyDate(dateStr) {
    if (!dateStr) return "";
    const s = dateStr.toString().trim();

    // YYYYMMDD (most common from Tally)
    if (/^\d{8}$/.test(s)) {
        return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }
    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        return s.slice(0, 10);
    }
    // DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
    return s;
}

/** Classify Main Group / Main Head / Ledger Name into the 7 dashboard categories */
function classifyMainHead(mh, sh, lg) {
    const m = (mh || "").toLowerCase().replace(/\r\n/g, "").replace(/\n/g, "").trim();
    const s = (sh || "").toLowerCase().replace(/\r\n/g, "").replace(/\n/g, "").trim();
    const l = (lg || "").toLowerCase().replace(/\r\n/g, "").replace(/\n/g, "").trim();
    const comb = `${m} ${s} ${l}`;

    if (comb.includes("district expenditure") || comb.includes("dist expenditure") || comb.includes("district exp") || comb.includes("dist exp") || comb.includes("district expense")) return "District Expenditure";
    if (comb.includes("capital fund") || comb.includes("capital receipt") || comb.includes("capital account") || comb.includes("capital reserve") || comb.includes("reserves & surplus") || comb.includes("reserves and surplus") || comb.includes("reserve & surplus") || comb.includes("reserve and surplus") || comb.includes("corpus fund") || comb.includes("capital liab") || comb.includes("retained earnings") || comb.includes("share capital") || comb.includes("equity capital")) return "Capital Funds";
    if (comb.includes("revenue income") || comb.includes("revenue receipts") || comb.includes("revenue receipt") || m === "revenue incomes" || s.includes("sales income") || comb.includes("direct incomes") || comb.includes("direct income") || comb.includes("indirect incomes") || comb.includes("indirect income") || comb.includes("sales accounts") || comb.includes("sales account")) return "Revenue Income";
    if (comb.includes("revenue expenditure") || comb.includes("revenue exp") || comb.includes("indirect expenses") || comb.includes("indirect expense") || comb.includes("direct expenses") || comb.includes("direct expense") || comb.includes("operating expenses") || comb.includes("purchase accounts")) return "Revenue Expenditure";
    if (comb.includes("capital expenditure") || comb.includes("capital exp") || comb.includes("fixed asset") || comb.includes("fixed assets") || comb.includes("investments") || comb.includes("investment")) return "Capital Expenditure";
    if (comb.includes("current liabilities") || comb.includes("current liability") || comb.includes("sundry creditors") || comb.includes("duties & taxes") || comb.includes("duties and taxes") || comb.includes("provisions") || comb.includes("unsecured loans") || comb.includes("secured loans")) return "Current Liabilities";
    if (comb.includes("current assets") || comb.includes("current asset") || comb.includes("cash-in-hand") || comb.includes("bank accounts") || comb.includes("bank account") || comb.includes("sundry debtors") || comb.includes("loans & advances") || comb.includes("loans and advances") || comb.includes("deposits (asset)")) return "Current Assets";

    return "Current Assets";
}


// ===================================================
// API ENDPOINTS
// ===================================================

// Status check — polled by dashboard every 3 seconds
app.get("/api/status", (req, res) => {
    if (!cachedData) {
        res.json({
            connected: tallyConnected,
            ready: false,
            message: tallyConnected ? "Loading data..." : "Tally not connected"
        });
        return;
    }

    res.json({
        connected: tallyConnected,
        ready: true,
        modTime: cachedData.modTime,
        fileName: cachedData.fileName,
        totalRows: cachedData.rows.length,
        dataSource: "tally",
        tallyCompany: tallyCompany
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
                    .filter(Boolean)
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
