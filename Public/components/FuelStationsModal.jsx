import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { fmtINR } from '../utils/formatters';

// Defined list of 7 fuel station brands requested by user
const FUEL_BRANDS = [
  { id: 'hpcl', name: 'HPCL', fullName: 'Hindustan Petroleum Corp Ltd', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe', icon: '⛽' },
  { id: 'iocl', name: 'IOCL', fullName: 'Indian Oil Corporation Ltd', color: '#c2410c', bg: '#fff7ed', border: '#fed7aa', icon: '⛽' },
  { id: 'bpcl', name: 'BPCL', fullName: 'Bharat Petroleum Corp Ltd', color: '#15803d', bg: '#f0fdf4', border: '#bbf7d0', icon: '⛽' },
  { id: 'nayara', name: 'Nayara', fullName: 'Nayara Energy', color: '#b45309', bg: '#fefce8', border: '#fef08a', icon: '⛽' },
  { id: 'jio', name: 'Jio', fullName: 'Jio-bp Mobility Hub', color: '#6d28d9', bg: '#faf5ff', border: '#e9d5ff', icon: '⚡' },
  { id: 'megha', name: 'Megha Gas', fullName: 'Megha City Gas Distribution', color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4', icon: '🔥' },
  { id: 'bhagyanagar', name: 'Bhagyanagar Gas', fullName: 'Bhagyanagar Gas Ltd (BGL)', color: '#4338ca', bg: '#eef2ff', border: '#c7d2fe', icon: '🔥' }
];

// Default station types
const STATION_TYPES = [
  "Retail Outlet (RO)",
  "COCO (Company Owned Company Operated)",
  "DOCO (Dealer Owned Company Operated)",
  "DODO (Dealer Owned Dealer Operated)",
  "EV Charging Hub",
  "CNG Station",
  "Auto LPG Dispenser",
  "Bio-Fuel Outlet",
  "Commercial Depot"
];

// Available fuel types
const FUEL_OPTIONS = [
  "Petrol (MS)",
  "Speed / Premium Petrol",
  "Diesel (HSD)",
  "CNG",
  "EV Fast Charging (120kW)",
  "Auto LPG",
  "Bio-Diesel (B20)"
];

// SVG Icons
const MapPinIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

// Comprehensive GPS Coordinates and names for all AP Police Districts & Units
export const AP_DISTRICT_COORDINATES = {
  // Anantapur / Ananthapur
  'ananthapur': { lat: 14.6819, lng: 77.6006, name: 'Anantapur' },
  'anantapur': { lat: 14.6819, lng: 77.6006, name: 'Anantapur' },
  'atp': { lat: 14.6819, lng: 77.6006, name: 'Anantapur' },
  'dargah': { lat: 14.6819, lng: 77.6006, name: 'Anantapur' },

  // Sri Sathya Sai / Puttaparthi
  'sri sathya sai': { lat: 14.1662, lng: 77.8109, name: 'Puttaparthi' },
  'sathya sai': { lat: 14.1662, lng: 77.8109, name: 'Puttaparthi' },
  'puttaparthi': { lat: 14.1662, lng: 77.8109, name: 'Puttaparthi' },
  'dharmavaram': { lat: 14.4137, lng: 77.7126, name: 'Dharmavaram' },
  'kadiri': { lat: 14.1130, lng: 78.1600, name: 'Kadiri' },

  // Kurnool
  'kurnool': { lat: 15.8281, lng: 78.0373, name: 'Kurnool' },
  'knl': { lat: 15.8281, lng: 78.0373, name: 'Kurnool' },

  // Nandyal
  'nandyal': { lat: 15.4786, lng: 78.4836, name: 'Nandyal' },
  'allagadda': { lat: 15.1333, lng: 78.5167, name: 'Allagadda' },

  // YSR Kadapa / Cuddapah
  'kadapa': { lat: 14.4673, lng: 78.8242, name: 'Kadapa' },
  'ysr kadapa': { lat: 14.4673, lng: 78.8242, name: 'Kadapa' },
  'cuddapah': { lat: 14.4673, lng: 78.8242, name: 'Kadapa' },
  'proddatur': { lat: 14.7500, lng: 78.5500, name: 'Proddatur' },

  // Annamayya / Rayachoty
  'annamayya': { lat: 14.0560, lng: 78.7523, name: 'Rayachoty' },
  'rayachoti': { lat: 14.0560, lng: 78.7523, name: 'Rayachoty' },
  'rayachoty': { lat: 14.0560, lng: 78.7523, name: 'Rayachoty' },
  'madanapalle': { lat: 13.5500, lng: 78.5000, name: 'Madanapalle' },

  // Chittoor
  'chittoor': { lat: 13.2172, lng: 79.1003, name: 'Chittoor' },
  'ctr': { lat: 13.2172, lng: 79.1003, name: 'Chittoor' },
  'palamaner': { lat: 13.2000, lng: 78.7500, name: 'Palamaner' },

  // Tirupati
  'tirupati': { lat: 13.6288, lng: 79.4192, name: 'Tirupati' },
  'tpt': { lat: 13.6288, lng: 79.4192, name: 'Tirupati' },
  'tirupathi': { lat: 13.6288, lng: 79.4192, name: 'Tirupati' },
  'srikalahasti': { lat: 13.7500, lng: 79.7000, name: 'Srikalahasti' },

  // Nellore / SPSR Nellore
  'nellore': { lat: 14.4426, lng: 79.9865, name: 'Nellore' },
  'spsr nellore': { lat: 14.4426, lng: 79.9865, name: 'Nellore' },
  'nlr': { lat: 14.4426, lng: 79.9865, name: 'Nellore' },
  'gudur': { lat: 14.1500, lng: 79.8500, name: 'Gudur' },
  'kavali': { lat: 14.9167, lng: 79.9833, name: 'Kavali' },

  // Prakasam / Ongole
  'prakasam': { lat: 15.5057, lng: 80.0499, name: 'Ongole' },
  'ongole': { lat: 15.5057, lng: 80.0499, name: 'Ongole' },
  'pkm': { lat: 15.5057, lng: 80.0499, name: 'Ongole' },
  'chirala': { lat: 15.8200, lng: 80.3500, name: 'Chirala' },
  'markapur': { lat: 15.7333, lng: 79.2833, name: 'Markapur' },

  // Bapatla
  'bapatla': { lat: 15.9042, lng: 80.4676, name: 'Bapatla' },

  // Guntur
  'guntur': { lat: 16.3067, lng: 80.4365, name: 'Guntur' },
  'gnt': { lat: 16.3067, lng: 80.4365, name: 'Guntur' },
  'tenali': { lat: 16.2430, lng: 80.6400, name: 'Tenali' },

  // Palnadu / Narasaraopet
  'palnadu': { lat: 16.2359, lng: 80.0494, name: 'Narasaraopet' },
  'narasaraopet': { lat: 16.2359, lng: 80.0494, name: 'Narasaraopet' },
  'macherla': { lat: 16.4800, lng: 79.4300, name: 'Macherla' },

  // Krishna / Machilipatnam
  'krishna': { lat: 16.1875, lng: 81.1389, name: 'Machilipatnam' },
  'krsn': { lat: 16.1875, lng: 81.1389, name: 'Machilipatnam' },
  'ksna': { lat: 16.1875, lng: 81.1389, name: 'Machilipatnam' },
  'machilipatnam': { lat: 16.1875, lng: 81.1389, name: 'Machilipatnam' },
  'gudivada': { lat: 16.4300, lng: 80.9900, name: 'Gudivada' },

  // NTR District / Vijayawada
  'ntr': { lat: 16.5062, lng: 80.6480, name: 'Vijayawada' },
  'vijayawada': { lat: 16.5062, lng: 80.6480, name: 'Vijayawada' },
  'vja': { lat: 16.5062, lng: 80.6480, name: 'Vijayawada' },
  'nandigama': { lat: 16.7800, lng: 80.3000, name: 'Nandigama' },
  'jaggayyapeta': { lat: 16.8900, lng: 80.1000, name: 'Jaggayyapeta' },

  // Eluru / West Godavari
  'eluru': { lat: 16.7107, lng: 81.0952, name: 'Eluru' },
  'west godavari': { lat: 16.5449, lng: 81.5212, name: 'Bhimavaram' },
  'bhimavaram': { lat: 16.5449, lng: 81.5212, name: 'Bhimavaram' },
  'tadepalligudem': { lat: 16.8130, lng: 81.5270, name: 'Tadepalligudem' },
  'wg': { lat: 16.7107, lng: 81.0952, name: 'Eluru' },

  // East Godavari / Rajahmundry
  'east godavari': { lat: 17.0005, lng: 81.8040, name: 'Rajahmundry' },
  'rajahmundry': { lat: 17.0005, lng: 81.8040, name: 'Rajahmundry' },
  'rajamahendravaram': { lat: 17.0005, lng: 81.8040, name: 'Rajahmundry' },
  'eg': { lat: 17.0005, lng: 81.8040, name: 'Rajahmundry' },

  // Kakinada
  'kakinada': { lat: 16.9891, lng: 82.2475, name: 'Kakinada' },
  'tuni': { lat: 17.3500, lng: 82.5500, name: 'Tuni' },
  'peddapuram': { lat: 17.0800, lng: 82.1300, name: 'Peddapuram' },

  // Konaseema / Amalapuram
  'konaseema': { lat: 16.5787, lng: 82.0061, name: 'Amalapuram' },
  'amalapuram': { lat: 16.5787, lng: 82.0061, name: 'Amalapuram' },
  'ravulapalem': { lat: 16.7500, lng: 81.8400, name: 'Ravulapalem' },

  // Visakhapatnam
  'visakhapatnam': { lat: 17.6868, lng: 83.2185, name: 'Visakhapatnam' },
  'vizag': { lat: 17.6868, lng: 83.2185, name: 'Visakhapatnam' },
  'anakapalli': { lat: 17.6913, lng: 83.0039, name: 'Anakapalli' },
  'anakapalle': { lat: 17.6913, lng: 83.0039, name: 'Anakapalli' },
  'gajuwaka': { lat: 17.6900, lng: 83.2100, name: 'Gajuwaka' },
  'vsp': { lat: 17.6868, lng: 83.2185, name: 'Visakhapatnam' },

  // Alluri Sitharama Raju / Paderu
  'alluri sitharama raju': { lat: 18.0833, lng: 82.6667, name: 'Paderu' },
  'asr': { lat: 18.0833, lng: 82.6667, name: 'Paderu' },
  'paderu': { lat: 18.0833, lng: 82.6667, name: 'Paderu' },
  'araku': { lat: 18.3333, lng: 82.8667, name: 'Araku' },

  // Vizianagaram
  'vizianagaram': { lat: 18.1067, lng: 83.3956, name: 'Vizianagaram' },
  'vzm': { lat: 18.1067, lng: 83.3956, name: 'Vizianagaram' },
  'bobbili': { lat: 18.5700, lng: 83.3700, name: 'Bobbili' },

  // Parvathipuram Manyam
  'parvathipuram manyam': { lat: 18.7797, lng: 83.4286, name: 'Parvathipuram' },
  'parvathipuram': { lat: 18.7797, lng: 83.4286, name: 'Parvathipuram' },
  'manyam': { lat: 18.7797, lng: 83.4286, name: 'Parvathipuram' },

  // Srikakulam
  'srikakulam': { lat: 18.2949, lng: 83.8938, name: 'Srikakulam' },
  'sklm': { lat: 18.2949, lng: 83.8938, name: 'Srikakulam' },
  'palasa': { lat: 18.7700, lng: 84.4200, name: 'Palasa' },
  'tekkali': { lat: 18.6200, lng: 84.2300, name: 'Tekkali' },

  // Special Units / Police Training / Battalions / Mangalagiri
  'pts ananthapur': { lat: 14.6819, lng: 77.6006, name: 'PTS Anantapur' },
  'police training college': { lat: 14.6819, lng: 77.6006, name: 'Anantapur' },
  'mangalagiri': { lat: 16.4300, lng: 80.5600, name: 'Mangalagiri' },
  'dgp office': { lat: 16.4300, lng: 80.5600, name: 'Mangalagiri' },
  'cid ap': { lat: 16.4300, lng: 80.5600, name: 'Mangalagiri' },
  'apsyll': { lat: 16.4300, lng: 80.5600, name: 'Mangalagiri' },
  'battalion': { lat: 16.4300, lng: 80.5600, name: 'Mangalagiri' }
};

// Helper to look up District Center Coordinates & standardized District Name
export function getDistrictCoordinates(unitName = '') {
  if (!unitName) return null;
  const raw = String(unitName).toLowerCase();

  if (AP_DISTRICT_COORDINATES[raw]) return AP_DISTRICT_COORDINATES[raw];

  const clean = raw.replace(/district|dist|city|rural|urban|\.|,/g, '').trim();
  if (AP_DISTRICT_COORDINATES[clean]) return AP_DISTRICT_COORDINATES[clean];

  for (const [key, coords] of Object.entries(AP_DISTRICT_COORDINATES)) {
    if (clean.includes(key) || key.includes(clean)) {
      return coords;
    }
  }
  return null;
}

// Function to generate the exact Google Maps URL for any fuel station
export function getGoogleMapsUrl(st, defaultUnit = '') {
  if (!st) return 'https://www.google.com/maps';

  const lat = String(st.latitude || '').trim();
  const lng = String(st.longitude || '').trim();
  const unit = (st.unitName || defaultUnit || '').trim();
  const distCoords = getDistrictCoordinates(unit);

  // 1. If valid custom GPS coordinates are set
  const isCustomGps = lat && lng && 
    !isNaN(Number(lat)) && !isNaN(Number(lng)) &&
    Number(lat) !== 0 && Number(lng) !== 0 &&
    lat !== '16.5062' && lng !== '80.6480';

  if (isCustomGps) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }

  // 2. Construct clean search query
  const brand = (st.brandName || '').trim();
  const name = (st.stationName || '').trim();
  const addr = (st.address || '').trim();

  // Clean brand prefix from station name if present (e.g. "HPCL - Dargah" -> "Dargah")
  let locality = name;
  if (brand && locality.toLowerCase().startsWith(brand.toLowerCase())) {
    locality = locality.slice(brand.length).replace(/^[\s\-:]+/, '').trim();
  }

  const queryTerms = [];

  // Add brand and fuel category
  if (brand.toLowerCase().includes('gas')) {
    queryTerms.push(`${brand} CNG Station`);
  } else if (brand.toLowerCase() === 'jio') {
    queryTerms.push('Jio-bp Fuel Station');
  } else if (brand) {
    queryTerms.push(`${brand} Petrol Pump`);
  }

  // Add locality / sub-place name (e.g. "Dargah", "Clock Tower")
  if (locality && locality.toLowerCase() !== brand.toLowerCase()) {
    queryTerms.push(locality);
  }

  // Add specific address part if not redundant
  if (addr) {
    const cleanAddr = addr.replace(/,\s*Andhra Pradesh/gi, '').replace(/,\s*AP/gi, '').trim();
    if (!cleanAddr.toLowerCase().includes(locality.toLowerCase()) &&
        !cleanAddr.toLowerCase().includes(unit.toLowerCase())) {
      queryTerms.push(cleanAddr);
    }
  }

  // Add District Name (e.g. "Anantapur")
  const districtName = distCoords ? distCoords.name : unit;
  if (districtName && !queryTerms.some(t => t.toLowerCase().includes(districtName.toLowerCase()))) {
    queryTerms.push(districtName);
  }

  // Ensure Andhra Pradesh state context
  queryTerms.push('Andhra Pradesh');

  const fullQuery = queryTerms.filter(Boolean).join(', ');

  // Center camera directly at the district GPS coordinates so Google Maps NEVER defaults to Vijayawada / current location
  if (distCoords && distCoords.lat && distCoords.lng) {
    return `https://www.google.com/maps/search/${encodeURIComponent(fullQuery)}/@${distCoords.lat},${distCoords.lng},14z`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullQuery)}`;
}

// Function to accurately match brand from all Tally transaction strings
function detectBrandFromTexts(...textSources) {
  const combined = textSources.filter(Boolean).join(' ').toLowerCase();
  if (!combined.trim()) return null;

  // 1. HPCL
  if (
    combined.includes('hpcl') ||
    combined.includes('hindustan petroleum') ||
    combined.includes('h.p.c.l') ||
    combined.includes('hp petrol') ||
    combined.includes('hp gas') ||
    combined.includes('hp auto') ||
    combined.includes('hp bunk') ||
    combined.includes('hp retail')
  ) {
    return 'HPCL';
  }

  // 2. IOCL
  if (
    combined.includes('iocl') ||
    combined.includes('indian oil') ||
    combined.includes('indianoil') ||
    combined.includes('i.o.c.l') ||
    combined.includes('indane') ||
    combined.includes('ioc petrol') ||
    combined.includes('ioc bunk') ||
    combined.includes('ioc auto') ||
    combined.includes('indian oil corp')
  ) {
    return 'IOCL';
  }

  // 3. BPCL
  if (
    combined.includes('bpcl') ||
    combined.includes('bharat petroleum') ||
    combined.includes('b.p.c.l') ||
    combined.includes('bharat gas') ||
    combined.includes('bpcl petrol') ||
    combined.includes('bpcl bunk') ||
    combined.includes('bharat petrol') ||
    combined.includes('bharat petroleum corp')
  ) {
    return 'BPCL';
  }

  // 4. Nayara
  if (
    combined.includes('nayara') ||
    combined.includes('nayara energy') ||
    combined.includes('essar') ||
    combined.includes('essar oil') ||
    combined.includes('nayara petrol') ||
    combined.includes('nayara bunk')
  ) {
    return 'Nayara';
  }

  // 5. Jio
  if (
    combined.includes('jio-bp') ||
    combined.includes('jio bp') ||
    combined.includes('jiobp') ||
    combined.includes('jio') ||
    combined.includes('reliance petroleum') ||
    combined.includes('reliance petrol') ||
    combined.includes('jio mobility')
  ) {
    return 'Jio';
  }

  // 6. Megha Gas
  if (
    combined.includes('megha gas') ||
    combined.includes('megha city gas') ||
    combined.includes('mcgd') ||
    (combined.includes('megha') && (combined.includes('gas') || combined.includes('cng') || combined.includes('fuel')))
  ) {
    return 'Megha Gas';
  }

  // 7. Bhagyanagar Gas
  if (
    combined.includes('bhagyanagar gas') ||
    combined.includes('bhagyanagar') ||
    combined.includes('bgl') ||
    combined.includes('bhagyanagar gas ltd')
  ) {
    return 'Bhagyanagar Gas';
  }

  return null;
}

function isFuelRelatedText(...textSources) {
  const combined = textSources.filter(Boolean).join(' ').toLowerCase();
  const fuelKeywords = [
    'petrol', 'diesel', 'fuel', 'hsd', 'ms', 'pol bunk', 'pol station',
    'petrol bunk', 'service station', 'cng', 'auto lpg', 'dispenser',
    'fuel depot', 'fuel outlet', 'filling station', 'gas station'
  ];
  return fuelKeywords.some(kw => combined.includes(kw));
}

// Extract dispensing nozzles and tank capacity directly from Tally metadata/transactions
function extractTallyPumpAndCapacity(...textSources) {
  const combined = textSources.filter(Boolean).join(' ');
  if (!combined.trim()) return { nozzles: null, capacity: null };

  let nozzles = null;
  let capacity = null;

  // 1. Look for Nozzles / Pumps / Dispensers (e.g. "4 Nozzles", "2 Dispensing Pumps", "6 Dispensers", "8 MPD", "4 Pumps")
  const nozzleMatch = combined.match(/(\d+)\s*(?:nozzle|nozzles|dispensing pump|dispenser|dispensers|pumps?|mpd)/i);
  if (nozzleMatch) {
    nozzles = parseInt(nozzleMatch[1], 10);
  }

  // 2. Look for Tank Capacity (e.g. "20 KL", "25000 Liters", "20000 Ltr", "3000 Kg", "45000 L")
  const klMatch = combined.match(/(\d+(?:\.\d+)?)\s*(?:kl|kilo\s*liters?|kilo\s*litres?)/i);
  if (klMatch) {
    capacity = parseFloat(klMatch[1]) * 1000;
  } else {
    const literMatch = combined.match(/(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:liters?|litres?|ltrs?|kg)/i);
    if (literMatch) {
      capacity = parseFloat(literMatch[1].replace(/,/g, ''));
    }
  }

  return { nozzles, capacity };
}

export default function FuelStationsModal({
  show,
  onClose,
  units = [],
  rawData = []
}) {
  const { token, user } = useAuth();

  // Navigation Level State:
  // 'brands': Level 1 - List of Brands (HPCL, IOCL, BPCL, Nayara, Jio, Megha gas, Bhagyanagar gas) or Unit Overview
  // 'units': Level 2 - List of Units for Selected Brand (e.g. NTR Dist, Guntur Dist)
  // 'stations': Level 3 - List of Stations & Places in Selected Unit with Address & Map
  const [currentLevel, setCurrentLevel] = useState('brands');

  // View Mode in Level 1: 'brandView' | 'unitView'
  const [viewMode, setViewMode] = useState('brandView');

  // Selected State
  const [selectedBrand, setSelectedBrand] = useState(null); // Brand Object
  const [selectedUnit, setSelectedUnit] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // DB Fuel Stations List
  const [dbFuelStations, setDbFuelStations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  // Station Detail Modal View State
  const [selectedStationDetail, setSelectedStationDetail] = useState(null);

  // Add/Edit Station Modal Form State
  const [showFormModal, setShowFormModal] = useState(false);
  const [editStationId, setEditStationId] = useState(null);
  const [formData, setFormData] = useState({
    brandName: 'HPCL',
    unitName: '',
    assetName: '',
    stationName: '',
    stationCode: '',
    stationType: 'Retail Outlet (RO)',
    fuelTypes: ['Petrol (MS)', 'Diesel (HSD)'],
    nozzlesCount: '',
    capacityLiters: '',
    dealerName: '',
    licenseNumber: '',
    status: 'Active',
    latitude: '',
    longitude: '',
    address: '',
    notes: ''
  });

  // Extract all available Units directly from Tally rawData or units prop
  const availableUnits = useMemo(() => {
    const set = new Set();
    if (Array.isArray(rawData) && rawData.length > 0) {
      rawData.forEach(r => {
        if (r.u && String(r.u).trim() && String(r.u).toUpperCase() !== "CITY POLICE SERVICE STATION") {
          set.add(String(r.u).trim());
        }
      });
    }
    if (Array.isArray(units) && units.length > 0) {
      units.forEach(u => {
        if (u && String(u).trim() && String(u).toUpperCase() !== "CITY POLICE SERVICE STATION") {
          set.add(String(u).trim());
        }
      });
    }
    if (Array.isArray(dbFuelStations) && dbFuelStations.length > 0) {
      dbFuelStations.forEach(s => {
        if (s.unitName && String(s.unitName).trim() && String(s.unitName).toUpperCase() !== "CITY POLICE SERVICE STATION") {
          set.add(String(s.unitName).trim());
        }
      });
    }
    return Array.from(set).sort();
  }, [rawData, units, dbFuelStations]);

  // Combine All Fuel Stations (From Tally rawData + Saved DB Records)
  const allStations = useMemo(() => {
    const list = [];
    const setKeys = new Set();

    // 1. Extract stations directly from Tally rawData
    if (Array.isArray(rawData) && rawData.length > 0) {
      const tallyAssetMap = new Map();

      rawData.forEach(r => {
        const uName = (r.u || '').trim();
        if (!uName || uName.toUpperCase() === "CITY POLICE SERVICE STATION") return;

        const assetSub = (r.as || '').trim();
        const assetLoc = (r.l || '').trim();
        const assetType = (r.at || '').trim();
        const ledgerName = (r.lg || '').trim();
        const subHead = (r.sh || '').trim();
        const mainHead = (r.mh || '').trim();
        const narration = (r.di || '').trim();
        const companyName = (r.c || '').trim();

        // Check across ALL fields for brand detection
        const matchedBrand = detectBrandFromTexts(assetSub, ledgerName, assetLoc, assetType, subHead, narration, mainHead, companyName);
        const isFuel = matchedBrand || isFuelRelatedText(assetSub, ledgerName, assetLoc, assetType, subHead, narration, mainHead);

        if (isFuel) {
          const finalBrand = matchedBrand || 'HPCL';
          const stationDisplayName = assetSub || ledgerName || `${finalBrand} Station`;
          const key = `${uName}::${finalBrand}::${stationDisplayName}`;

          const distCoords = getDistrictCoordinates(uName);
          const districtName = distCoords ? distCoords.name : uName;

          // Check if Tally row has nozzles/capacity in direct fields or text
          let tallyNozzles = null;
          let tallyCapacity = null;
          if (r.nz) tallyNozzles = parseInt(r.nz, 10) || null;
          if (r.cap) tallyCapacity = parseFloat(r.cap) || null;

          const extracted = extractTallyPumpAndCapacity(narration, assetSub, assetLoc, ledgerName, assetType, subHead);
          if (!tallyNozzles && extracted.nozzles) tallyNozzles = extracted.nozzles;
          if (!tallyCapacity && extracted.capacity) tallyCapacity = extracted.capacity;

          // Build clean, non-duplicate address (e.g. "Dargah, Ananthapur District, Andhra Pradesh")
          const addrParts = [];
          if (assetLoc && assetLoc.toLowerCase() !== uName.toLowerCase() && assetLoc.toLowerCase() !== districtName.toLowerCase()) {
            addrParts.push(assetLoc);
          }
          if (assetSub && assetSub.toLowerCase() !== uName.toLowerCase() && assetSub.toLowerCase() !== districtName.toLowerCase() && !addrParts.includes(assetSub)) {
            addrParts.push(assetSub);
          }
          addrParts.push(uName);
          addrParts.push('Andhra Pradesh');
          const cleanAddress = addrParts.join(', ');

          if (!tallyAssetMap.has(key)) {
            tallyAssetMap.set(key, {
              uName,
              brandName: finalBrand,
              stationName: stationDisplayName,
              assetName: stationDisplayName,
              address: cleanAddress,
              latitude: distCoords ? String(distCoords.lat) : '',
              longitude: distCoords ? String(distCoords.lng) : '',
              nozzlesCount: tallyNozzles || null,
              capacityLiters: tallyCapacity || null,
              ledgerName,
              subHead,
              txnCount: 1,
              totalDr: r.dr || 0,
              totalCr: r.cr || 0,
              latestDate: r.d || ''
            });
          } else {
            const existing = tallyAssetMap.get(key);
            existing.txnCount += 1;
            existing.totalDr += (r.dr || 0);
            existing.totalCr += (r.cr || 0);
            if (!existing.nozzlesCount && tallyNozzles) existing.nozzlesCount = tallyNozzles;
            if (!existing.capacityLiters && tallyCapacity) existing.capacityLiters = tallyCapacity;
            if (r.d && (!existing.latestDate || r.d > existing.latestDate)) {
              existing.latestDate = r.d;
            }
          }
        }
      });

      // Populate Tally assets into stations
      tallyAssetMap.forEach((item) => {
        const bName = item.brandName;
        const idStr = `tally-${bName}-${item.uName}-${item.stationName}`.replace(/\s+/g, '-');
        if (!setKeys.has(idStr)) {
          setKeys.add(idStr);
          list.push({
            id: idStr,
            brandName: bName,
            unitName: item.uName,
            assetName: item.assetName,
            stationName: item.stationName.includes(bName) ? item.stationName : `${bName} - ${item.stationName}`,
            stationCode: `TALLY-${bName.slice(0, 3).toUpperCase()}-${item.uName.slice(0, 3).toUpperCase()}`,
            stationType: 'Retail Outlet (RO)',
            fuelTypes: bName.includes('Gas') ? ['CNG'] : bName === 'Jio' ? ['EV Fast Charging (120kW)', 'Petrol (MS)', 'Diesel (HSD)'] : ['Petrol (MS)', 'Diesel (HSD)'],
            nozzlesCount: item.nozzlesCount || null,
            capacityLiters: item.capacityLiters || null,
            dealerName: `Tally Registered Asset`,
            licenseNumber: `TALLY-${item.uName.slice(0, 3).toUpperCase()}-001`,
            status: 'Active',
            latitude: item.latitude || '',
            longitude: item.longitude || '',
            address: item.address,
            notes: `Synced from Tally Prime (${item.txnCount} transactions, Volume ₹${(item.totalDr + item.totalCr).toLocaleString('en-IN')})`,
            txnCount: item.txnCount,
            totalTurnover: item.totalDr + item.totalCr,
            isTallySynced: true
          });
        }
      });
    }

    // 2. Merge DB Saved Fuel Stations
    if (Array.isArray(dbFuelStations)) {
      dbFuelStations.forEach(dbItem => {
        const matchIdx = list.findIndex(s => 
          (s._id && dbItem._id && String(s._id) === String(dbItem._id)) ||
          (s.id && dbItem.id && s.id === dbItem.id) ||
          (s.brandName === dbItem.brandName && s.unitName === dbItem.unitName && s.stationName === dbItem.stationName)
        );
        if (matchIdx >= 0) {
          list[matchIdx] = { ...list[matchIdx], ...dbItem, isDbSaved: true };
        } else {
          list.push({ ...dbItem, isDbSaved: true });
        }
      });
    }

    return list;
  }, [rawData, dbFuelStations]);

  // Load Saved Fuel Stations from API
  async function fetchDbFuelStations() {
    try {
      setLoading(true);
      const res = await fetch('/api/fuel-stations', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.stations)) {
          setDbFuelStations(data.stations);
        }
      }
    } catch (err) {
      console.warn("Could not fetch DB fuel stations:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (show) {
      fetchDbFuelStations();
      setCurrentLevel('brands');
      setSelectedBrand(null);
      setSelectedUnit('');
      setSearchQuery('');
      setSelectedStationDetail(null);
      setShowFormModal(false);
    }
  }, [show]);

  // Handle Keyboard Navigation (Backspace to go back, Escape to close/back)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!show) return;

      // Handle Escape Key
      if (e.key === 'Escape') {
        if (showFormModal) {
          setShowFormModal(false);
          return;
        }
        if (selectedStationDetail) {
          setSelectedStationDetail(null);
          return;
        }
        if (currentLevel === 'stations') {
          if (selectedBrand) {
            setSelectedUnit('');
            setCurrentLevel('units');
          } else {
            setSelectedUnit('');
            setCurrentLevel('brands');
          }
          setSearchQuery('');
          return;
        }
        if (currentLevel === 'units') {
          setSelectedBrand(null);
          setCurrentLevel('brands');
          return;
        }
        onClose();
        return;
      }

      // Handle Backspace Key Navigation
      if (e.key === 'Backspace') {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        e.preventDefault();

        if (showFormModal) {
          setShowFormModal(false);
          return;
        }
        if (selectedStationDetail) {
          setSelectedStationDetail(null);
          return;
        }
        if (currentLevel === 'stations') {
          if (selectedBrand) {
            setSelectedUnit('');
            setCurrentLevel('units');
          } else {
            setSelectedUnit('');
            setCurrentLevel('brands');
          }
          setSearchQuery('');
          return;
        }
        if (currentLevel === 'units') {
          setSelectedBrand(null);
          setCurrentLevel('brands');
          return;
        }
        if (currentLevel === 'brands') {
          onClose();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, showFormModal, selectedStationDetail, currentLevel, selectedBrand, onClose]);

  // Handler 1: Click on a Fuel Station Brand (e.g. HPCL) -> Show Units that actually have HPCL
  const handleSelectBrand = (brandObj) => {
    setSelectedBrand(brandObj);
    setCurrentLevel('units');
  };

  // Handler 2: Click on a Unit (e.g. NTR Dist) -> Show stations in NTR Dist
  const handleSelectUnit = (uName) => {
    setSelectedUnit(uName);
    setCurrentLevel('stations');
  };

  // GPS Auto-detection Handler for Form
  const handleDetectGPS = () => {
    if (!navigator.geolocation) {
      setMsg({ type: 'error', text: '⚠ Geolocation is not supported by your web browser.' });
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setFormData(prev => ({
          ...prev,
          latitude: lat,
          longitude: lng
        }));
        setDetectingGps(false);
        setMsg({ type: 'success', text: `✓ Live GPS Location captured! Latitude: ${lat}, Longitude: ${lng}` });
        setTimeout(() => setMsg({ type: '', text: '' }), 4000);
      },
      (error) => {
        setDetectingGps(false);
        let errStr = 'Failed to get GPS location.';
        if (error.code === error.PERMISSION_DENIED) errStr = 'Location permission denied by user/browser.';
        else if (error.code === error.POSITION_UNAVAILABLE) errStr = 'Location position unavailable.';
        else if (error.code === error.TIMEOUT) errStr = 'Location request timed out.';
        setMsg({ type: 'error', text: `⚠ ${errStr}` });
        setTimeout(() => setMsg({ type: '', text: '' }), 4000);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Open Form Modal for Adding Station
  const handleOpenAddForm = (preBrand = selectedBrand?.name, preUnit = selectedUnit) => {
    const targetBrand = preBrand || 'HPCL';
    const targetUnit = preUnit || availableUnits[0] || (units.length > 0 ? units[0] : 'NTR Dist');
    setEditStationId(null);
    setFormData({
      brandName: targetBrand,
      unitName: targetUnit,
      assetName: `${targetBrand} Location`,
      stationName: `${targetBrand} Station`,
      stationCode: `FS-${targetBrand.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      stationType: 'Retail Outlet (RO)',
      fuelTypes: ['Petrol (MS)', 'Diesel (HSD)'],
      nozzlesCount: 4,
      capacityLiters: 20000,
      dealerName: `${targetBrand} Dealer`,
      licenseNumber: '',
      status: 'Active',
      latitude: '',
      longitude: '',
      address: `Main Road, ${targetUnit}, Andhra Pradesh`,
      notes: ''
    });
    setShowFormModal(true);
  };

  // Open Form Modal for Editing Existing Station
  const handleOpenEditForm = (station) => {
    setEditStationId(station._id || station.id);
    setFormData({
      brandName: station.brandName || 'HPCL',
      unitName: station.unitName || '',
      assetName: station.assetName || station.stationName || `${station.brandName || 'HPCL'} Station`,
      stationName: station.stationName || '',
      stationCode: station.stationCode || '',
      stationType: station.stationType || 'Retail Outlet (RO)',
      fuelTypes: Array.isArray(station.fuelTypes) && station.fuelTypes.length > 0 ? station.fuelTypes : ['Petrol (MS)'],
      nozzlesCount: station.nozzlesCount || 4,
      capacityLiters: station.capacityLiters || 20000,
      dealerName: station.dealerName || '',
      licenseNumber: station.licenseNumber || '',
      status: station.status || 'Active',
      latitude: station.latitude || '',
      longitude: station.longitude || '',
      address: station.address || '',
      notes: station.notes || ''
    });
    setShowFormModal(true);
  };

  // Save Station Handler
  const handleSaveStation = async (e) => {
    e.preventDefault();
    if (!formData.unitName || !formData.stationName) {
      alert("Please fill in Unit Name and Station Name.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        id: editStationId,
        ...formData
      };

      const res = await fetch('/api/fuel-stations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      const savedItem = (data.success && data.station) ? data.station : { ...formData, _id: editStationId || `local-${Date.now()}` };

      setDbFuelStations(prev => {
        const existingIndex = prev.findIndex(s => 
          (editStationId && (s._id === editStationId || s.id === editStationId)) ||
          (s._id && savedItem._id && String(s._id) === String(savedItem._id)) ||
          (s.brandName === savedItem.brandName && s.unitName === savedItem.unitName && s.stationName === savedItem.stationName)
        );
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = savedItem;
          return updated;
        }
        return [savedItem, ...prev];
      });

      if (selectedStationDetail && (selectedStationDetail._id === editStationId || selectedStationDetail.id === editStationId || selectedStationDetail.stationName === formData.stationName)) {
        setSelectedStationDetail(savedItem);
      }

      setShowFormModal(false);
      setMsg({ type: 'success', text: '✓ Fuel station details updated successfully!' });
      setTimeout(() => setMsg({ type: '', text: '' }), 4000);
    } catch (err) {
      console.warn("API save error, updated locally:", err);
      const fallbackItem = { ...formData, _id: editStationId || `local-${Date.now()}` };
      setDbFuelStations(prev => {
        const existingIndex = prev.findIndex(s => (s._id === editStationId || s.id === editStationId));
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = fallbackItem;
          return updated;
        }
        return [fallbackItem, ...prev];
      });
      if (selectedStationDetail) setSelectedStationDetail(fallbackItem);
      setShowFormModal(false);
      setMsg({ type: 'success', text: '✓ Fuel station details saved locally!' });
      setTimeout(() => setMsg({ type: '', text: '' }), 4000);
    } finally {
      setSaving(false);
    }
  };

  // Delete Station Handler
  const handleDeleteStation = async (stationId) => {
    if (!window.confirm("Are you sure you want to delete this Fuel Station record?")) return;
    try {
      await fetch(`/api/fuel-stations/${stationId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
    } catch (e) {}
    setDbFuelStations(prev => prev.filter(s => s._id !== stationId && s.id !== stationId));
  };

  // Compute Units that ACTUALLY have stations for currently selected Brand
  const unitsForSelectedBrand = useMemo(() => {
    if (!selectedBrand) return [];
    const set = new Set();
    allStations.forEach(s => {
      if (s.brandName && s.brandName.toLowerCase() === selectedBrand.name.toLowerCase()) {
        if (s.unitName) set.add(s.unitName);
      }
    });
    return Array.from(set).sort();
  }, [selectedBrand, allStations]);

  // Compute Stations for selected Brand & selected Unit
  const stationsForCurrentUnit = useMemo(() => {
    if (!selectedUnit) return [];
    return allStations.filter(s => {
      const matchBrand = !selectedBrand || (s.brandName || '').toLowerCase() === selectedBrand.name.toLowerCase();
      const matchUnit = (s.unitName || '').toLowerCase() === selectedUnit.toLowerCase();
      if (!matchBrand || !matchUnit) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mName = (s.stationName || '').toLowerCase().includes(q);
        const mAddr = (s.address || '').toLowerCase().includes(q);
        const mCode = (s.stationCode || '').toLowerCase().includes(q);
        const mType = (s.stationType || '').toLowerCase().includes(q);
        const mBrand = (s.brandName || '').toLowerCase().includes(q);
        if (!mName && !mAddr && !mCode && !mType && !mBrand) return false;
      }
      return true;
    });
  }, [allStations, selectedBrand, selectedUnit, searchQuery]);

  // Group summary per Unit: how many of the 7 brands are present in each unit
  const unitBrandSummaries = useMemo(() => {
    return availableUnits.map(uName => {
      const uStations = allStations.filter(s => (s.unitName || '').toLowerCase() === uName.toLowerCase());
      const activeBrandsSet = new Set(uStations.map(s => s.brandName).filter(Boolean));
      const activeBrandsList = FUEL_BRANDS.filter(b => activeBrandsSet.has(b.name));
      const missingBrandsList = FUEL_BRANDS.filter(b => !activeBrandsSet.has(b.name));
      return {
        unitName: uName,
        totalStations: uStations.length,
        activeBrandsCount: activeBrandsSet.size,
        activeBrandsList,
        missingBrandsList,
        stations: uStations
      };
    });
  }, [availableUnits, allStations]);

  if (!show) return null;

  return (
    <div className="drilldown-overlay show" style={{ zIndex: 1100 }}>
      <div className="drilldown-page" style={{ maxWidth: '1350px', background: '#f8fafc', overflow: 'hidden' }}>
        
        {/* MODAL HEADER & BREADCRUMBS */}
        <div className="drilldown-header" style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #311b92 50%, #4338ca 100%)', padding: '20px 28px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <span style={{ fontSize: '28px', background: 'rgba(255,255,255,0.15)', padding: '6px 14px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
                {selectedBrand ? selectedBrand.icon : '⛽'}
              </span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#fff', margin: 0, letterSpacing: '-0.3px' }}>
                    Fuel Stations &amp; Gas Outlets Master
                  </h2>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    background: 'rgba(255,255,255,0.18)',
                    color: '#e0e7ff',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    border: '1px solid rgba(255,255,255,0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}>
                    ⌨️ ⌫ Backspace / Esc to go back
                  </span>
                </div>
                
                {/* BREADCRUMB TRAIL */}
                <div className="dd-breadcrumb" style={{ marginTop: '6px', fontSize: '13px', color: '#c7d2fe', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    onClick={() => { setCurrentLevel('brands'); setSelectedBrand(null); setSelectedUnit(''); setSelectedStationDetail(null); }}
                    style={{ color: '#93c5fd', cursor: 'pointer', fontWeight: currentLevel === 'brands' ? '700' : '500', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    title="Click or press Backspace to go back to Brands"
                  >
                    🏠 All Fuel Station Brands
                  </span>

                  {selectedBrand && (
                    <>
                      <span style={{ color: '#818cf8' }}>➔</span>
                      <span
                        onClick={() => { setCurrentLevel('units'); setSelectedUnit(''); setSelectedStationDetail(null); }}
                        style={{ color: '#a5f3fc', cursor: 'pointer', fontWeight: currentLevel === 'units' ? '700' : '500', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        title="Click or press Backspace to go back to Units"
                      >
                        {selectedBrand.icon} {selectedBrand.name}
                      </span>
                    </>
                  )}

                  {selectedUnit && (
                    <>
                      <span style={{ color: '#818cf8' }}>➔</span>
                      <span
                        onClick={() => { setSelectedStationDetail(null); }}
                        style={{ color: '#fef08a', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        🏢 {selectedUnit}
                      </span>
                    </>
                  )}

                  {selectedStationDetail && (
                    <>
                      <span style={{ color: '#818cf8' }}>➔</span>
                      <span style={{ color: '#fed7aa', fontWeight: '800' }}>
                        ⛽ {selectedStationDetail.stationName}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => handleOpenAddForm(selectedBrand?.name, selectedUnit)}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#fff',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '8px',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span>+ Add Fuel Station</span>
            </button>

            <button className="dd-close" onClick={onClose} title="Close Modal (Esc / ⌫)">
              ✕
            </button>
          </div>
        </div>

        {/* MAIN BODY CONTENT */}
        <div className="drilldown-body" style={{ padding: '24px 28px', maxHeight: 'calc(88vh - 110px)', overflowY: 'auto' }}>
          
          {msg.text && (
            <div style={{
              padding: '12px 18px',
              borderRadius: '8px',
              marginBottom: '18px',
              fontSize: '13px',
              fontWeight: '600',
              background: msg.type === 'error' ? '#fee2e2' : '#dcfce7',
              color: msg.type === 'error' ? '#991b1b' : '#166534',
              border: `1px solid ${msg.type === 'error' ? '#fca5a5' : '#86efac'}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
            }}>
              <span>{msg.text}</span>
              <button
                onClick={() => setMsg({ type: '', text: '' })}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 'bold', color: 'inherit' }}
              >
                ✕
              </button>
            </div>
          )}

          {/* ========================================================================= */}
          {/* LEVEL 1: FUEL STATIONS LIST (HPCL, IOCL, BPCL, Nayara, Jio, Megha Gas, Bhagyanagar Gas) */}
          {/* ========================================================================= */}
          {currentLevel === 'brands' && (
            <div>
              <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                    Select Fuel Station Company / Brand
                  </h3>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '4px 0 0 0' }}>
                    Accurate data fetched directly from Tally Prime and local unit records. Units with existing stations are listed under each brand.
                  </p>
                </div>

                {/* VIEW MODE TOGGLE (By Brand vs By Unit) */}
                <div style={{ display: 'flex', background: '#e2e8f0', padding: '3px', borderRadius: '8px', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setViewMode('brandView')}
                    style={{
                      background: viewMode === 'brandView' ? '#fff' : 'transparent',
                      color: viewMode === 'brandView' ? '#1e1b4b' : '#64748b',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: viewMode === 'brandView' ? '0 2px 4px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    ⛽ 7 Brands View
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('unitView')}
                    style={{
                      background: viewMode === 'unitView' ? '#fff' : 'transparent',
                      color: viewMode === 'unitView' ? '#1e1b4b' : '#64748b',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      boxShadow: viewMode === 'unitView' ? '0 2px 4px rgba(0,0,0,0.08)' : 'none'
                    }}
                  >
                    🏢 Unit Wise Summary
                  </button>
                </div>
              </div>

              {/* VIEW MODE 1: 7 BRANDS VIEW */}
              {viewMode === 'brandView' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '22px' }}>
                  {FUEL_BRANDS.map((b) => {
                    const bStations = allStations.filter(s => (s.brandName || '').toLowerCase() === b.name.toLowerCase());
                    const bUnitsSet = new Set(bStations.map(s => s.unitName).filter(Boolean));
                    const unitsCount = bUnitsSet.size;
                    const stationsCount = bStations.length;

                    return (
                      <div
                        key={b.id}
                        onClick={() => handleSelectBrand(b)}
                        style={{
                          background: '#fff',
                          borderRadius: '14px',
                          padding: '22px',
                          border: `2px solid ${b.border}`,
                          boxShadow: '0 4px 15px rgba(0,0,0,0.04)',
                          cursor: 'pointer',
                          transition: 'all 0.25s ease',
                          position: 'relative',
                          overflow: 'hidden'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = b.color;
                          e.currentTarget.style.transform = 'translateY(-4px)';
                          e.currentTarget.style.boxShadow = `0 12px 28px ${b.color}25`;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = b.border;
                          e.currentTarget.style.transform = 'translateY(0)';
                          e.currentTarget.style.boxShadow = '0 4px 15px rgba(0,0,0,0.04)';
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                          <div>
                            <span style={{ fontSize: '11px', fontWeight: '800', color: b.color, background: b.bg, padding: '4px 10px', borderRadius: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              {b.name} NETWORK
                            </span>
                            <h4 style={{ fontSize: '22px', fontWeight: '900', color: '#0f172a', margin: '8px 0 2px 0' }}>
                              {b.name}
                            </h4>
                            <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
                              {b.fullName}
                            </div>
                          </div>

                          <span style={{ fontSize: '32px', background: b.bg, padding: '10px 14px', borderRadius: '12px', border: `1px solid ${b.border}` }}>
                            {b.icon}
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '14px', background: '#f8fafc', borderRadius: '10px', marginBottom: '16px' }}>
                          <div>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Units / Districts</div>
                            <div style={{ fontSize: '17px', fontWeight: '800', color: '#0f172a' }}>
                              {unitsCount > 0 ? `${unitsCount} Units` : 'No Units Yet'}
                            </div>
                          </div>

                          <div>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>Total Outlets</div>
                            <div style={{ fontSize: '17px', fontWeight: '800', color: stationsCount > 0 ? b.color : '#94a3b8' }}>
                              {stationsCount > 0 ? `${stationsCount} Outlets` : '0 Outlets'}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px dashed #e2e8f0' }}>
                          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                            {unitsCount > 0 ? `View Units for ${b.name}` : `+ Add ${b.name} Station`}
                          </span>
                          <span style={{ fontSize: '13px', fontWeight: '800', color: b.color, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {unitsCount > 0 ? 'View Units ➔' : '+ Register ➔'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* VIEW MODE 2: UNIT WISE SUMMARY (Shows all Units & which of 7 brands they have) */}
              {viewMode === 'unitView' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '20px' }}>
                  {unitBrandSummaries.map((uSum) => (
                    <div
                      key={uSum.unitName}
                      onClick={() => handleSelectUnit(uSum.unitName)}
                      style={{
                        background: '#fff',
                        borderRadius: '14px',
                        padding: '20px',
                        border: '2px solid #e2e8f0',
                        boxShadow: '0 4px 15px rgba(0,0,0,0.04)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#4f46e5';
                        e.currentTarget.style.transform = 'translateY(-3px)';
                        e.currentTarget.style.boxShadow = '0 10px 24px rgba(79, 70, 229, 0.12)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#e2e8f0';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = '0 4px 15px rgba(0,0,0,0.04)';
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                        <div>
                          <span style={{ fontSize: '11px', fontWeight: '800', color: '#4f46e5', background: '#eef2ff', padding: '3px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                            DISTRICT UNIT
                          </span>
                          <h4 style={{ fontSize: '19px', fontWeight: '900', color: '#0f172a', margin: '4px 0 2px 0' }}>
                            {uSum.unitName}
                          </h4>
                        </div>
                        <span style={{
                          fontSize: '12px',
                          fontWeight: '800',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          background: uSum.activeBrandsCount > 0 ? '#dcfce7' : '#f1f5f9',
                          color: uSum.activeBrandsCount > 0 ? '#166534' : '#64748b',
                          border: `1px solid ${uSum.activeBrandsCount > 0 ? '#bbf7d0' : '#cbd5e1'}`
                        }}>
                          {uSum.activeBrandsCount} of 7 Brands
                        </span>
                      </div>

                      {/* ACTIVE BRANDS BADGES */}
                      <div style={{ marginBottom: '14px' }}>
                        <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', marginBottom: '6px', textTransform: 'uppercase' }}>
                          Available Fuel Brands:
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {FUEL_BRANDS.map(b => {
                            const isPresent = uSum.activeBrandsList.some(ab => ab.id === b.id);
                            return (
                              <span
                                key={b.id}
                                style={{
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  padding: '3px 8px',
                                  borderRadius: '4px',
                                  background: isPresent ? b.bg : '#f8fafc',
                                  color: isPresent ? b.color : '#94a3b8',
                                  border: `1px solid ${isPresent ? b.border : '#e2e8f0'}`,
                                  opacity: isPresent ? 1 : 0.6
                                }}
                              >
                                {b.icon} {b.name} {isPresent ? '✓' : ''}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px dashed #e2e8f0', fontSize: '12px' }}>
                        <span style={{ color: '#64748b', fontWeight: '600' }}>
                          {uSum.totalStations} Outlets in {uSum.unitName}
                        </span>
                        <span style={{ fontWeight: '800', color: '#4f46e5' }}>
                          View Stations ➔
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* LEVEL 2: UNITS FOR SELECTED BRAND (e.g. Click HPCL -> Shows Units with HPCL) */}
          {/* ========================================================================= */}
          {currentLevel === 'units' && selectedBrand && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => { setCurrentLevel('brands'); setSelectedBrand(null); }}
                      style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      title="Back to Brands"
                    >
                      ← Back to Brands
                    </button>

                    <h3 style={{ fontSize: '19px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                      🏢 Units related to {selectedBrand.name}
                    </h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '6px 0 0 0' }}>
                    Showing only units that have {selectedBrand.name} fuel stations registered or detected from Tally.
                  </p>
                </div>

                <button
                  onClick={() => handleOpenAddForm(selectedBrand.name)}
                  style={{ background: '#059669', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
                >
                  + Add {selectedBrand.name} Station
                </button>
              </div>

              {unitsForSelectedBrand.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: '14px', border: '1px dashed #cbd5e1' }}>
                  <div style={{ fontSize: '42px', marginBottom: '12px' }}>{selectedBrand.icon}</div>
                  <h4 style={{ color: '#1e293b', fontSize: '18px', fontWeight: '800' }}>
                    No Units Currently Registered for {selectedBrand.name}
                  </h4>
                  <p style={{ color: '#64748b', fontSize: '13px', maxWidth: '500px', margin: '6px auto 16px auto' }}>
                    No {selectedBrand.name} transactions were found in Tally data for current units. You can register a new {selectedBrand.name} station for any unit below.
                  </p>
                  <button
                    onClick={() => handleOpenAddForm(selectedBrand.name)}
                    style={{ background: selectedBrand.color, color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}
                  >
                    + Register {selectedBrand.name} Station to a Unit
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' }}>
                  {unitsForSelectedBrand.map((uName) => {
                    const brandUnitStations = allStations.filter(s => 
                      (s.brandName || '').toLowerCase() === selectedBrand.name.toLowerCase() && 
                      (s.unitName || '').toLowerCase() === uName.toLowerCase()
                    );
                    const activeCount = brandUnitStations.filter(s => s.status === 'Active').length;

                    return (
                      <div
                        key={uName}
                        onClick={() => handleSelectUnit(uName)}
                        style={{
                          background: '#fff',
                          borderRadius: '14px',
                          padding: '22px',
                          border: '2px solid #e2e8f0',
                          boxShadow: '0 4px 15px rgba(0,0,0,0.04)',
                          cursor: 'pointer',
                          transition: 'all 0.25s ease'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = selectedBrand.color;
                          e.currentTarget.style.transform = 'translateY(-3px)';
                          e.currentTarget.style.boxShadow = `0 10px 25px ${selectedBrand.color}20`;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = '#e2e8f0';
                          e.currentTarget.style.transform = 'translateY(0)';
                          e.currentTarget.style.boxShadow = '0 4px 15px rgba(0,0,0,0.04)';
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                          <div>
                            <span style={{ fontSize: '11px', fontWeight: '800', color: '#3b82f6', background: '#eff6ff', padding: '4px 10px', borderRadius: '4px', textTransform: 'uppercase' }}>
                              DISTRICT / UNIT
                            </span>
                            <h4 style={{ fontSize: '20px', fontWeight: '900', color: '#1e293b', margin: '6px 0 2px 0' }}>
                              {uName}
                            </h4>
                            <div style={{ fontSize: '12px', color: '#64748b' }}>Brand: {selectedBrand.name}</div>
                          </div>

                          <span style={{ fontSize: '28px', background: '#f8fafc', padding: '8px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                            🏢
                          </span>
                        </div>

                        <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', marginBottom: '14px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>{selectedBrand.name} Outlets in {uName}:</span>
                            <span style={{ fontSize: '16px', fontWeight: '900', color: selectedBrand.color }}>{brandUnitStations.length} Outlets</span>
                          </div>
                          <div style={{ fontSize: '12px', color: '#059669', fontWeight: '700', marginTop: '6px' }}>
                            ● {activeCount} Operational
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px dashed #e2e8f0' }}>
                          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                            Show all {selectedBrand.name} stations in {uName}
                          </span>
                          <span style={{ fontSize: '13px', fontWeight: '800', color: selectedBrand.color, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            View Stations ➔
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* LEVEL 3: STATIONS & PLACES IN PARTICULAR UNIT WITH ADDRESS & GOOGLE MAPS */}
          {/* ========================================================================= */}
          {currentLevel === 'stations' && selectedUnit && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => {
                        if (selectedBrand) {
                          setCurrentLevel('units');
                          setSelectedUnit('');
                        } else {
                          setCurrentLevel('brands');
                          setSelectedUnit('');
                        }
                      }}
                      style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      title="Back"
                    >
                      ← Back to {selectedBrand ? `${selectedBrand.name} Units` : 'All Units'}
                    </button>

                    <h3 style={{ fontSize: '19px', fontWeight: '800', color: '#0f172a', margin: 0 }}>
                      ⛽ {selectedBrand ? `${selectedBrand.name} Stations & Outlets in ${selectedUnit}` : `All Fuel Stations & Outlets in ${selectedUnit}`}
                    </h3>
                  </div>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '6px 0 0 0' }}>
                    Showing all places &amp; complete addresses for {selectedBrand ? selectedBrand.name : 'fuel outlets'} in {selectedUnit}. Click <strong>Edit</strong> on any station to update its address and details.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="🔍 Search station name, address, code..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '13px',
                      width: '270px',
                      background: '#fff'
                    }}
                  />

                  <button
                    onClick={() => handleOpenAddForm(selectedBrand?.name, selectedUnit)}
                    style={{
                      background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
                      color: '#fff',
                      border: 'none',
                      padding: '8px 18px',
                      borderRadius: '6px',
                      fontWeight: '700',
                      fontSize: '13px',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(139, 92, 246, 0.3)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    + Add Station to {selectedUnit}
                  </button>
                </div>
              </div>

              {/* STATIONS GRID */}
              {stationsForCurrentUnit.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '50px 20px', background: '#fff', borderRadius: '14px', border: '1px dashed #cbd5e1' }}>
                  <div style={{ fontSize: '38px', marginBottom: '10px' }}>⛽</div>
                  <h4 style={{ color: '#334155', fontSize: '17px', fontWeight: '800' }}>
                    No {selectedBrand ? selectedBrand.name : ''} Stations Found in {selectedUnit}
                  </h4>
                  <p style={{ color: '#64748b', fontSize: '13px' }}>
                    Click below to add a new {selectedBrand ? selectedBrand.name : 'fuel'} station to {selectedUnit}.
                  </p>
                  <button
                    onClick={() => handleOpenAddForm(selectedBrand?.name, selectedUnit)}
                    style={{ background: '#7c3aed', color: '#fff', border: 'none', padding: '9px 18px', borderRadius: '6px', fontWeight: '700', cursor: 'pointer', marginTop: '10px' }}
                  >
                    + Add New Station
                  </button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '22px' }}>
                  {stationsForCurrentUnit.map((st) => {
                    const brandMeta = FUEL_BRANDS.find(b => b.name.toLowerCase() === (st.brandName || '').toLowerCase()) || selectedBrand || FUEL_BRANDS[0];
                    const distCoords = getDistrictCoordinates(st.unitName || selectedUnit);
                    const mapUrl = getGoogleMapsUrl(st, selectedUnit);
                    const hasCoordinates = st.latitude && st.longitude && st.latitude !== '16.5062' && st.longitude !== '80.6480';

                    return (
                      <div
                        key={st._id || st.id}
                        style={{
                          background: '#fff',
                          borderRadius: '14px',
                          padding: '22px',
                          border: `1px solid ${brandMeta.border}`,
                          boxShadow: '0 4px 15px rgba(0,0,0,0.05)',
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <div>
                          {/* TOP HEADER & BRAND BADGE */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                            <div style={{ flex: 1, paddingRight: '10px' }}>
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '800',
                                  padding: '3px 8px',
                                  borderRadius: '4px',
                                  textTransform: 'uppercase',
                                  background: brandMeta.bg,
                                  color: brandMeta.color,
                                  border: `1px solid ${brandMeta.border}`
                                }}>
                                  {st.brandName || brandMeta.name}
                                </span>

                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '700',
                                  padding: '3px 8px',
                                  borderRadius: '4px',
                                  background: st.status === 'Active' ? '#f0fdf4' : '#fee2e2',
                                  color: st.status === 'Active' ? '#15803d' : '#991b1b',
                                  border: '1px solid #bbf7d0'
                                }}>
                                  ● {st.status || 'Active'}
                                </span>

                                {st.isTallySynced && (
                                  <span style={{ fontSize: '10px', fontWeight: '700', padding: '3px 8px', borderRadius: '4px', background: '#dbeafe', color: '#1d4ed8', border: '1px solid #93c5fd' }}>
                                    ⚡ Tally Live
                                  </span>
                                )}
                              </div>

                              <h4
                                onClick={() => setSelectedStationDetail(st)}
                                title="Click to view full station details"
                                style={{ fontSize: '18px', fontWeight: '900', color: '#0f172a', margin: '0 0 4px 0', cursor: 'pointer', transition: 'color 0.2s' }}
                                onMouseEnter={(e) => e.currentTarget.style.color = '#4338ca'}
                                onMouseLeave={(e) => e.currentTarget.style.color = '#0f172a'}
                              >
                                {st.stationName}
                              </h4>
                              
                              <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b' }}>
                                CODE: {st.stationCode || 'FS-101'} | TYPE: {st.stationType || 'Retail Outlet'}
                              </div>
                            </div>

                            <span style={{ fontSize: '26px', background: brandMeta.bg, padding: '8px 12px', borderRadius: '10px', border: `1px solid ${brandMeta.border}`, flexShrink: 0 }}>
                              {brandMeta.icon}
                            </span>
                          </div>

                          {/* FUEL TYPES OFFERED */}
                          <div style={{ marginBottom: '14px' }}>
                            <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', marginBottom: '4px', textTransform: 'uppercase' }}>
                              Fuel Options Available:
                            </div>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {(st.fuelTypes || []).map(f => (
                                <span key={f} style={{
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  background: f.includes('EV') ? '#fef9c3' : f.includes('CNG') ? '#ccfbf1' : '#f1f5f9',
                                  color: f.includes('EV') ? '#854d0e' : f.includes('CNG') ? '#115e59' : '#334155',
                                  padding: '2px 8px',
                                  borderRadius: '4px',
                                  border: '1px solid #cbd5e1'
                                }}>
                                  {f}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* METRICS & DEALER INFO */}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', marginBottom: '14px' }}>
                            <div>
                              <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600' }}>Dispensing Pumps</div>
                              <div style={{ fontSize: '13px', fontWeight: '700', color: st.nozzlesCount ? '#0f172a' : '#94a3b8' }}>
                                {st.nozzlesCount ? `⛽ ${st.nozzlesCount} Nozzles` : '— (From Tally)'}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '600' }}>Tank Capacity</div>
                              <div style={{ fontSize: '13px', fontWeight: '700', color: st.capacityLiters ? '#2563eb' : '#94a3b8' }}>
                                {st.capacityLiters ? `🛢️ ${Number(st.capacityLiters).toLocaleString()} ${st.brandName?.toLowerCase().includes('gas') ? 'Kg' : 'L'}` : '— (From Tally)'}
                              </div>
                            </div>
                          </div>

                          {/* CLICKABLE ADDRESS & EXACT GOOGLE MAPS INTEGRATION */}
                          <div style={{
                            background: '#eff6ff',
                            padding: '12px 14px',
                            borderRadius: '10px',
                            border: '1px solid #bfdbfe',
                            marginBottom: '14px'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <div style={{ fontSize: '11px', fontWeight: '800', color: '#1e40af', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <MapPinIcon /> Exact Place &amp; Address:
                              </div>
                              <button
                                onClick={(e) => { e.stopPropagation(); handleOpenEditForm(st); }}
                                title="Edit this station address directly"
                                style={{
                                  background: '#dbeafe',
                                  color: '#1d4ed8',
                                  border: '1px solid #93c5fd',
                                  padding: '2px 8px',
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  cursor: 'pointer'
                                }}
                              >
                                ✏️ Edit Address
                              </button>
                            </div>

                            <a
                              href={mapUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Click to open this exact fuel station location on Google Maps"
                              style={{
                                fontSize: '13px',
                                color: '#1d4ed8',
                                fontWeight: '600',
                                textDecoration: 'none',
                                lineHeight: '1.4',
                                display: 'block'
                              }}
                            >
                              📍 {st.address || `${st.stationName}, ${selectedUnit}, Andhra Pradesh`}
                            </a>

                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                              🗺️ District: <strong>{distCoords ? distCoords.name : (st.unitName || selectedUnit)}</strong> | GPS: {st.latitude || distCoords?.lat || '14.6819'}, {st.longitude || distCoords?.lng || '77.6006'}
                            </div>
                          </div>
                        </div>

                        {/* CARD ACTION BUTTONS */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px solid #f1f5f9', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <a
                              href={mapUrl}
                              target="_blank"
                              rel="noreferrer"
                              title={`View ${st.stationName} on Google Maps`}
                              style={{
                                background: '#2563eb',
                                color: '#fff',
                                textDecoration: 'none',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '700',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)'
                              }}
                            >
                              <span>📍 View on Google Maps ↗</span>
                            </a>

                            <button
                              onClick={() => setSelectedStationDetail(st)}
                              title="View full station details"
                              style={{
                                background: '#f8fafc',
                                color: '#475569',
                                border: '1px solid #cbd5e1',
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '600',
                                cursor: 'pointer'
                              }}
                            >
                              👁️ Details
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              onClick={() => handleOpenEditForm(st)}
                              title="Edit address, fuel types, capacity and details"
                              style={{
                                background: 'linear-gradient(135deg, #4f46e5, #4338ca)',
                                color: '#fff',
                                border: 'none',
                                padding: '6px 14px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: '700',
                                cursor: 'pointer',
                                boxShadow: '0 2px 6px rgba(79, 70, 229, 0.3)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <span>✏️ Edit</span>
                            </button>
                            
                            <button
                              onClick={() => handleDeleteStation(st._id || st.id)}
                              title="Delete station record"
                              style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '6px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                            >
                              🗑️
                            </button>
                          </div>
                        </div>

                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

      </div>

      {/* ========================================================================= */}
      {/* STATION FULL DETAILS MODAL */}
      {/* ========================================================================= */}
      {selectedStationDetail && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          zIndex: 1200,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '20px',
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            background: '#fff',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '750px',
            maxHeight: '92vh',
            overflowY: 'auto',
            boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
            border: '1px solid #cbd5e1'
          }}>
            {/* DETAILS HEADER */}
            <div style={{
              background: 'linear-gradient(135deg, #1e1b4b 0%, #311b92 50%, #4338ca 100%)',
              color: '#fff',
              padding: '20px 24px',
              borderRadius: '16px 16px 0 0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start'
            }}>
              <div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', background: 'rgba(255,255,255,0.2)', padding: '3px 10px', borderRadius: '4px', textTransform: 'uppercase' }}>
                    {selectedStationDetail.brandName || 'HPCL'}
                  </span>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '3px 10px',
                    borderRadius: '4px',
                    background: selectedStationDetail.status === 'Active' ? '#22c55e' : '#ef4444',
                    color: '#fff'
                  }}>
                    ● {selectedStationDetail.status || 'Active'}
                  </span>
                  <span style={{ fontSize: '11px', color: '#c7d2fe' }}>
                    CODE: {selectedStationDetail.stationCode || 'FS-101'}
                  </span>
                </div>
                <h3 style={{ margin: 0, fontSize: '22px', fontWeight: '900', color: '#fff' }}>
                  {selectedStationDetail.stationName}
                </h3>
                <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>
                  🏢 Unit / District: <strong>{selectedStationDetail.unitName}</strong> | Type: {selectedStationDetail.stationType || 'Retail Outlet (RO)'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  onClick={() => {
                    const st = selectedStationDetail;
                    setSelectedStationDetail(null);
                    handleOpenEditForm(st);
                  }}
                  style={{
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#fff',
                    border: 'none',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.4)'
                  }}
                >
                  ✏️ Edit Details
                </button>
                <button
                  onClick={() => setSelectedStationDetail(null)}
                  style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: '18px', width: '34px', height: '34px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  title="Close (Esc or Backspace)"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* DETAILS BODY */}
            <div style={{ padding: '24px' }}>
              
              {/* ADDRESS & MAP SECTION */}
              <div style={{
                background: '#eff6ff',
                borderRadius: '12px',
                padding: '18px',
                border: '1px solid #bfdbfe',
                marginBottom: '20px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '800', color: '#1e40af', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MapPinIcon /> Place &amp; Address Details
                  </div>
                  <button
                    onClick={() => {
                      const st = selectedStationDetail;
                      setSelectedStationDetail(null);
                      handleOpenEditForm(st);
                    }}
                    style={{ background: '#3b82f6', color: '#fff', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                  >
                    ✏️ Update Address
                  </button>
                </div>

                <div style={{ fontSize: '15px', fontWeight: '700', color: '#1e293b', lineHeight: '1.5', marginBottom: '10px' }}>
                  📍 {selectedStationDetail.address || `${selectedStationDetail.stationName}, ${selectedStationDetail.unitName}, Andhra Pradesh`}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '10px', borderTop: '1px dashed #bfdbfe' }}>
                  <div style={{ fontSize: '12px', color: '#475569' }}>
                    {selectedStationDetail.latitude && selectedStationDetail.longitude ? (
                      <span>🌐 <strong>GPS Coordinates:</strong> {selectedStationDetail.latitude}, {selectedStationDetail.longitude}</span>
                    ) : (
                      <span>📍 <strong>Location Pin:</strong> Search mapped to {selectedStationDetail.stationName}</span>
                    )}
                  </div>

                  <a
                    href={getGoogleMapsUrl(selectedStationDetail, selectedStationDetail.unitName)}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      background: '#1d4ed8',
                      color: '#fff',
                      textDecoration: 'none',
                      padding: '6px 14px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    📍 Open Exact Location in Google Maps ↗
                  </a>
                </div>
              </div>

              {/* SPECIFICATIONS GRID */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Fuel Dispensing Pumps
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: selectedStationDetail.nozzlesCount ? '#0f172a' : '#64748b' }}>
                    {selectedStationDetail.nozzlesCount ? `⛽ ${selectedStationDetail.nozzlesCount} Nozzles` : 'As per Tally: Not Specified'}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Storage Tank Capacity
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: selectedStationDetail.capacityLiters ? '#2563eb' : '#64748b' }}>
                    {selectedStationDetail.capacityLiters ? `🛢️ ${Number(selectedStationDetail.capacityLiters).toLocaleString()} ${selectedStationDetail.brandName?.toLowerCase().includes('gas') ? 'Kg' : 'Liters'}` : 'As per Tally: Not Specified'}
                  </div>
                </div>
              </div>

              {/* FUEL OPTIONS AVAILABLE */}
              <div style={{ marginBottom: '20px', background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Fuel Types &amp; Services Available:
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(selectedStationDetail.fuelTypes || []).map(f => (
                    <span key={f} style={{
                      fontSize: '12px',
                      fontWeight: '700',
                      background: f.includes('EV') ? '#fef9c3' : f.includes('CNG') ? '#ccfbf1' : '#fff',
                      color: f.includes('EV') ? '#854d0e' : f.includes('CNG') ? '#115e59' : '#1e293b',
                      padding: '4px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                    }}>
                      {f.includes('EV') ? '⚡' : f.includes('CNG') ? '🔥' : '⛽'} {f}
                    </span>
                  ))}
                </div>
              </div>

              {/* OPERATOR & LICENSE DETAILS */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Dealer / Operating Entity
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#1e293b' }}>
                    👤 {selectedStationDetail.dealerName || 'Authorized Dealer / Tally Asset'}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                    License / Registration No
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: '#1e293b' }}>
                    📄 {selectedStationDetail.licenseNumber || `LIC-${selectedStationDetail.unitName?.slice(0, 3).toUpperCase()}-01`}
                  </div>
                </div>
              </div>

              {/* NOTES & RECORD DETAILS */}
              {selectedStationDetail.notes && (
                <div style={{ background: '#f8fafc', padding: '14px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '20px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Notes &amp; Ledger Information
                  </div>
                  <div style={{ fontSize: '13px', color: '#334155' }}>
                    {selectedStationDetail.notes}
                  </div>
                </div>
              )}

              {/* ACTION BUTTONS */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setSelectedStationDetail(null)}
                  style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '9px 18px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Close (Esc)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const st = selectedStationDetail;
                    setSelectedStationDetail(null);
                    handleOpenEditForm(st);
                  }}
                  style={{ background: 'linear-gradient(135deg, #4f46e5, #4338ca)', color: '#fff', border: 'none', padding: '9px 22px', borderRadius: '6px', fontWeight: '700', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 8px rgba(79, 70, 229, 0.3)' }}
                >
                  ✏️ Edit All Station Details
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* FORM MODAL: ADD / EDIT FUEL STATION */}
      {/* ========================================================================= */}
      {showFormModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          zIndex: 1300,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '20px',
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            background: '#fff',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '700px',
            maxHeight: '92vh',
            overflowY: 'auto',
            boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
            border: '1px solid #cbd5e1'
          }}>
            <div style={{ background: 'linear-gradient(135deg, #1e1b4b, #4338ca)', color: '#fff', padding: '18px 24px', borderRadius: '16px 16px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800' }}>
                  {editStationId ? '✏️ Edit Fuel Station Details & Address' : '+ Add New Fuel Station'}
                </h3>
                <div style={{ fontSize: '12px', color: '#c7d2fe', marginTop: '2px' }}>
                  Update station addresses, fuel types, dispensing capacities, and geo-locations.
                </div>
              </div>
              <button onClick={() => setShowFormModal(false)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: '16px', width: '32px', height: '32px', borderRadius: '6px', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleSaveStation} style={{ padding: '24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Fuel Brand *</label>
                  <select
                    value={formData.brandName}
                    onChange={(e) => setFormData(prev => ({ ...prev, brandName: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', fontWeight: '600', background: '#fff' }}
                    required
                  >
                    {FUEL_BRANDS.map(b => <option key={b.id} value={b.name}>{b.name} ({b.fullName})</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Unit / District *</label>
                  <select
                    value={formData.unitName}
                    onChange={(e) => setFormData(prev => ({ ...prev, unitName: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', fontWeight: '600', background: '#fff' }}
                    required
                  >
                    {availableUnits.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Name *</label>
                  <input
                    type="text"
                    value={formData.stationName}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationName: e.target.value }))}
                    placeholder="e.g. HPCL Petrol Bunk Vijayawada Hub"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    required
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Code</label>
                  <input
                    type="text"
                    value={formData.stationCode}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationCode: e.target.value }))}
                    placeholder="e.g. FS-HYD-04"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Station Type</label>
                  <select
                    value={formData.stationType}
                    onChange={(e) => setFormData(prev => ({ ...prev, stationType: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', background: '#fff' }}
                  >
                    {STATION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Operating Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', background: '#fff' }}
                  >
                    <option value="Active">Active / Operational</option>
                    <option value="Under Maintenance">Under Maintenance</option>
                    <option value="Upcoming">Upcoming / Construction</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '6px' }}>Fuel Types Offered</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {FUEL_OPTIONS.map((fOpt) => {
                    const isChecked = (formData.fuelTypes || []).includes(fOpt);
                    return (
                      <label key={fOpt} style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setFormData(prev => ({ ...prev, fuelTypes: [...(prev.fuelTypes || []), fOpt] }));
                            } else {
                              setFormData(prev => ({ ...prev, fuelTypes: (prev.fuelTypes || []).filter(item => item !== fOpt) }));
                            }
                          }}
                        />
                        {fOpt}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Nozzles Count</label>
                  <input
                    type="number"
                    value={formData.nozzlesCount}
                    onChange={(e) => setFormData(prev => ({ ...prev, nozzlesCount: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Capacity (Liters)</label>
                  <input
                    type="number"
                    value={formData.capacityLiters}
                    onChange={(e) => setFormData(prev => ({ ...prev, capacityLiters: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Dealer / Operator Name</label>
                  <input
                    type="text"
                    value={formData.dealerName}
                    onChange={(e) => setFormData(prev => ({ ...prev, dealerName: e.target.value }))}
                    placeholder="e.g. HPCL Authorized Bunk"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>License / Reg Number</label>
                  <input
                    type="text"
                    value={formData.licenseNumber}
                    onChange={(e) => setFormData(prev => ({ ...prev, licenseNumber: e.target.value }))}
                    placeholder="e.g. LIC-AP-FS-001"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569' }}>
                    GPS Coordinates (Optional - for pin-point location)
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectGPS}
                    disabled={detectingGps}
                    style={{
                      background: '#e0e7ff',
                      color: '#4338ca',
                      border: '1px solid #c7d2fe',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {detectingGps ? '⏳ Detecting GPS...' : '📍 Auto-Detect Current GPS'}
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div>
                    <input
                      type="text"
                      value={formData.latitude}
                      onChange={(e) => setFormData(prev => ({ ...prev, latitude: e.target.value }))}
                      placeholder="Latitude (e.g. 16.5062)"
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <input
                      type="text"
                      value={formData.longitude}
                      onChange={(e) => setFormData(prev => ({ ...prev, longitude: e.target.value }))}
                      placeholder="Longitude (e.g. 80.6480)"
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>
                  Full Address &amp; Place Details *
                </label>
                <textarea
                  rows={3}
                  value={formData.address}
                  onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                  placeholder="Complete postal address, road name, or landmark details..."
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px', lineHeight: '1.4' }}
                  required
                />
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#475569', display: 'block', marginBottom: '4px' }}>Notes / Remarks</label>
                <input
                  type="text"
                  value={formData.notes}
                  onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="e.g. Registered in Tally Prime, near highway junction..."
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '9px 18px', borderRadius: '6px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ background: '#4338ca', color: '#fff', border: 'none', padding: '9px 22px', borderRadius: '6px', fontWeight: '700', cursor: 'pointer' }}
                >
                  {saving ? 'Saving...' : 'Save Station Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
