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
const connectDB    = require("./server/db/database");
const authRoutes   = require("./server/routes/auth");
const adminRoutes  = require("./server/routes/admin");
const assetsRoutes = require("./server/routes/assets");
const fuelStationsRoutes = require("./server/routes/fuelStations");

const Unit = require("./server/models/Unit");
const { authenticate } = require("./server/middleware/auth");

const app = express();
app.use(express.json()); // Parse JSON request bodies (needed for auth & admin routes)

// ===== CONFIGURATION =====
const PORT         = process.env.PORT         || 3000;
const TALLY_HOST   = process.env.TALLY_HOST   || "localhost";   // Change to Tally PC's IP for remote
const TALLY_PORT   = parseInt(process.env.TALLY_PORT) || 9000;
const TALLY_URL    = `http://${TALLY_HOST}:${TALLY_PORT}`;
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
// CORE: FETCH FROM TALLY USING DGPAPICollection
// ===================================================

async function fetchFromTally(triggerSource = "periodic") {
    console.log("\n🔄 Fetching data from Tally...");
    auditLog("TALLY_FETCH_START", { triggerSource, tallyUrl: TALLY_URL });

    try {
        // Read the XML request (your working DGPAPICollection)
        const xmlPath = path.join(__dirname, "xml", "dgpdaybook.xml");
        const dgpRequest = fs.readFileSync(xmlPath, "utf8");

        // Send to Tally
        const tallyResponse = await fetch(TALLY_URL, {
            method: "POST",
            headers: { "Content-Type": "text/xml" },
            body: dgpRequest
        });

        const tallyXml = await tallyResponse.text();
        const data = parser.parse(tallyXml);

        tallyConnected = true;

        // Navigate to the LEDGERENTRY array
        // Path: ENVELOPE → BODY → DATA → COLLECTION → LEDGERENTRY
        const entries = data?.ENVELOPE?.BODY?.DATA?.COLLECTION?.LEDGERENTRY;

        if (!entries) {
            console.log("  ⚠ No LEDGERENTRY found in Tally response");
            console.log("  Response keys:", JSON.stringify(Object.keys(data?.ENVELOPE?.BODY?.DATA || {})));
            auditLog("TALLY_FETCH_EMPTY", { message: "No LEDGERENTRY found in response" }, "WARN");
            return;
        }

        // Ensure it's an array (single entry comes as object)
        const entryList = Array.isArray(entries) ? entries : [entries];
        console.log(`  ✓ Received ${entryList.length} ledger entries from Tally`);

        // Detect company name from first entry
        if (entryList.length > 0 && entryList[0].CMPNAME) {
            tallyCompany = String(entryList[0].CMPNAME);
        }

        // Transform each LEDGERENTRY into dashboard RAW_DATA format
        const rows = [];
        const bankLedgers = new Set();
        const cashSubHeads = new Set();
        const units = new Set();
        const dates = new Set();
        const openingBalancesMap = new Map();
        const closingStockMap = new Map();

        for (const entry of entryList) {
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

            // Convert date: YYYYMMDD → YYYY-MM-DD
            const dateFormatted = parseTallyDate(dateRaw);

            // Debit / Credit (same logic as your dgp.js)
            let dr = 0, cr = 0;
            if (isDeemedPositive === "Yes") {
                dr = Math.abs(amount);
            } else {
                cr = Math.abs(amount);
            }

            // Classify into dashboard category
            const cat = classifyMainHead(mainGroup, ledgerGroup, ledgerName);

            // Track bank/cash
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

            // Extract Opening Balance from entry if available (handles all Tally TDL variations)
            const obRaw = entry.OPENINGBALANCE || entry.OPENINGBAL || entry.OPENING_BALANCE || entry.OPENING || entry.OPENINGVALUE || entry.OB;
            const obDrRaw = entry.OBDR || entry.OPENINGBALANCEDR;
            const obCrRaw = entry.OBCR || entry.OPENINGBALANCECR;
            const isOpeningVoucher = (vchType && vchType.toLowerCase().includes("opening")) || (str(entry.ISOPENING) === "Yes");

            if (obRaw !== undefined || obDrRaw !== undefined || obCrRaw !== undefined || isOpeningVoucher) {
                let obDr = 0;
                let obCr = 0;
                if (obDrRaw || obCrRaw) {
                    obDr = parseFloat(obDrRaw) || 0;
                    obCr = parseFloat(obCrRaw) || 0;
                } else if (obRaw !== undefined && obRaw !== null && obRaw !== "") {
                    const obVal = parseFloat(obRaw) || 0;
                    const obDeemedPos = str(entry.ISOPENINGDEEMEDPOSITIVE || entry.ISDEEMEDPOSITIVE);
                    if (obDeemedPos === "Yes" || obVal > 0) {
                        obDr = Math.abs(obVal);
                    } else {
                        obCr = Math.abs(obVal);
                    }
                } else if (isOpeningVoucher) {
                    obDr = dr;
                    obCr = cr;
                }

                if (obDr > 0 || obCr > 0) {
                    const obKey = `${unitName || ""}::${cat || ""}::${ledgerGroup || ""}::${ledgerName || ""}`;
                    if (!openingBalancesMap.has(obKey)) {
                        openingBalancesMap.set(obKey, {
                            u: unitName,
                            cat: cat,
                            mh: mainGroup,
                            sh: ledgerGroup,
                            lg: ledgerName,
                            as: assetSubType,
                            obDr: obDr,
                            obCr: obCr
                        });
                    } else {
                        const existing = openingBalancesMap.get(obKey);
                        existing.obDr += obDr;
                        existing.obCr += obCr;
                    }
                }
            }

            // Extract Closing Stock from entry if available (handles all Tally TDL variations)
            const csRaw = entry.CLOSINGSTOCK || entry.CLOSINGSTOCKVALUE || entry.CLOSINGBALANCE || entry.CLOSINGBAL || entry.CLOSING_BALANCE || entry.STOCKVALUE || entry.STOCKVAL || entry.INVENTORYVALUE || entry.CLOSINGVALUE;
            const csQtyRaw = entry.CLOSINGQTY || entry.STOCKQTY || entry.CLOSINGSTOCKQTY || entry.QTY || entry.ACTUALQTY;
            const csUnitRaw = entry.STOCKUNIT || entry.UOM || entry.BASEUNITS;

            const isStockLedger = (mainGroup && (mainGroup.toLowerCase().includes("stock") || mainGroup.toLowerCase().includes("inventory"))) ||
                                  (ledgerGroup && (ledgerGroup.toLowerCase().includes("stock") || ledgerGroup.toLowerCase().includes("inventory"))) ||
                                  (assetType && (assetType.toLowerCase().includes("stock") || assetType.toLowerCase().includes("inventory")));

            if ((csRaw !== undefined && csRaw !== null && csRaw !== "") || isStockLedger) {
                const csVal = csRaw !== undefined ? Math.abs(parseFloat(csRaw) || 0) : Math.abs(amount || 0);
                if (csVal > 0) {
                    const csKey = `${unitName || ""}::${ledgerGroup || mainGroup || "Stock"}::${ledgerName || assetSubType || "Stock Item"}`;
                    if (!closingStockMap.has(csKey)) {
                        closingStockMap.set(csKey, {
                            u: unitName,
                            mh: mainGroup || "Stock-in-Hand",
                            sh: ledgerGroup || "Stock",
                            lg: ledgerName || assetSubType || "Stock Item",
                            as: assetSubType,
                            value: csVal,
                            qty: parseFloat(csQtyRaw) || 0,
                            unit: str(csUnitRaw) || "Ltrs"
                        });
                    } else {
                        const existing = closingStockMap.get(csKey);
                        existing.value += csVal;
                        if (csQtyRaw) existing.qty += (parseFloat(csQtyRaw) || 0);
                    }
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

        // Also check if COLLECTION has dedicated STOCKITEM or INVENTORY entries
        const collection = data?.ENVELOPE?.BODY?.DATA?.COLLECTION;
        const extraStockItems = collection?.STOCKITEM || collection?.INVENTORYENTRY || collection?.STOCKENTRY || [];
        const extraStockList = Array.isArray(extraStockItems) ? extraStockItems : (extraStockItems ? [extraStockItems] : []);

        for (const item of extraStockList) {
            const uName = str(item.UNITNAME || item.UNIT);
            const itemName = str(item.NAME || item.STOCKITEMNAME || item.STOCKITEM || item.ITEM);
            const grp = str(item.PARENT || item.STOCKGROUP || "Stock-in-Hand");
            const csVal = Math.abs(parseFloat(item.CLOSINGBALANCE || item.CLOSINGVALUE || item.CLOSINGSTOCK || item.BALANCE || item.AMOUNT) || 0);
            const obVal = Math.abs(parseFloat(item.OPENINGBALANCE || item.OPENINGVALUE || item.OPENINGBAL || item.OB) || 0);
            const qty = parseFloat(item.CLOSINGQTY || item.OPENINGQTY || item.QTY || item.ACTUALQTY) || 0;
            const uom = str(item.BASEUNITS || item.UOM || item.STOCKUNIT || "Ltrs");

            if (csVal > 0 && itemName) {
                const csKey = `${uName}::${grp}::${itemName}`;
                if (!closingStockMap.has(csKey)) {
                    closingStockMap.set(csKey, {
                        u: uName,
                        mh: "Stock-in-Hand",
                        sh: grp,
                        lg: itemName,
                        as: itemName,
                        value: csVal,
                        qty: qty,
                        unit: uom
                    });
                }
            }

            if (obVal > 0 && itemName) {
                const obKey = `${uName}::Current Assets::Stock::${itemName}`;
                if (!openingBalancesMap.has(obKey)) {
                    openingBalancesMap.set(obKey, {
                        u: uName,
                        cat: "Current Assets",
                        mh: "Stock-in-Hand",
                        sh: grp,
                        lg: itemName,
                        as: itemName,
                        obDr: obVal,
                        obCr: 0
                    });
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
        console.log(`  ✅ Ready: ${rows.length} rows, ${units.size} units, dates ${sortedDates[0] || '?'} → ${sortedDates[sortedDates.length-1] || '?'}`);
        auditLog("TALLY_FETCH_SUCCESS", {
            entryCount: entryList.length,
            rowsTransformed: rows.length,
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
        return `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}`;
    }
    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        return s.slice(0, 10);
    }
    // DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2,"0")}-${dmy[1].padStart(2,"0")}`;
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

// Raw Tally data — same as your working /api/dgp endpoint
app.get("/api/dgp", async (req, res) => {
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

        res.json({ success: true, parsedData: data });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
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
