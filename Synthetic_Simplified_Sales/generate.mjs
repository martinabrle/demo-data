import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadWeather, parseCsv, weatherEffect } from "./weather.mjs";

const overwrite = process.argv.includes("--overwrite-sales");
assert(process.argv.slice(2).every((arg) => arg === "--overwrite-sales"), "Unknown generator argument");
assert(overwrite || !existsSync(new URL("sales.csv", import.meta.url)),
  "sales.csv already exists; use --overwrite-sales to explicitly replace it");

let seed = 20261030;

function randomInt(min, max) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return min + Math.floor((seed / 4294967296) * (max - min + 1));
}

function pick(values) {
  return values[randomInt(0, values.length - 1)];
}

function money(cents) {
  return (cents / 100).toFixed(2);
}

function dateAfter(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function phone(index) {
  return `+1-202-555-${String(100 + (index % 100)).padStart(4, "0")} ext ${1000 + index}`;
}

function writeCsv(filename, rows, replace = false) {
  const columns = Object.keys(rows[0]);
  const escape = (value) => `"${String(value).replaceAll('"', '""')}"`;
  const lines = [
    columns.map(escape).join(","),
    ...rows.map((row) => columns.map((column) => escape(row[column])).join(",")),
  ];
  writeFileSync(new URL(filename, import.meta.url), `${lines.join("\r\n")}\r\n`, {
    encoding: "utf8",
    flag: replace ? "w" : "wx",
  });
}

const firstNames = [
  "Alex", "Amelia", "Arjun", "Avery", "Benjamin", "Camila", "Charlotte",
  "Daniel", "Elena", "Ethan", "Fatima", "Gabriel", "Grace", "Hannah",
  "Harper", "Henry", "Isabella", "Jack", "James", "Jasmine", "Jordan",
  "Leo", "Liam", "Lucas", "Maya", "Mia", "Noah", "Nora", "Oliver",
  "Olivia", "Priya", "Riley", "Samuel", "Sofia", "Theodore", "Zoe",
];
const lastNames = [
  "Adams", "Ahmed", "Anderson", "Bennett", "Brooks", "Brown", "Campbell",
  "Carter", "Chen", "Clark", "Collins", "Davis", "Evans", "Garcia",
  "Green", "Hall", "Harris", "Jackson", "Johnson", "Kim", "Lee", "Lewis",
  "Lopez", "Martin", "Miller", "Morgan", "Nguyen", "Parker", "Patel",
  "Reed", "Rivera", "Robinson", "Smith", "Taylor", "Walker", "Wilson",
];
const locations = [
  ["Seattle", "WA", "98101", 10.25],
  ["Austin", "TX", "78701", 8.25],
  ["Boston", "MA", "02108", 6.25],
  ["Chicago", "IL", "60601", 10.25],
  ["Denver", "CO", "80202", 8.81],
  ["Portland", "OR", "97201", 0],
  ["San Francisco", "CA", "94103", 8.625],
  ["Miami", "FL", "33101", 7],
  ["New York", "NY", "10001", 8.875],
  ["Atlanta", "GA", "30303", 8.9],
];
const productDefinitions = [
  ["Laptop 14-inch", "Computers", "Northstar", 89900],
  ["Laptop 16-inch", "Computers", "Northstar", 129900],
  ["Desktop Workstation", "Computers", "Northstar", 159900],
  ["Mini Desktop", "Computers", "Northstar", 54900],
  ["Monitor 24-inch", "Displays", "Vista", 17900],
  ["Monitor 27-inch", "Displays", "Vista", 27900],
  ["Monitor 32-inch", "Displays", "Vista", 44900],
  ["Monitor Arm", "Displays", "Vista", 6900],
  ["Wireless Keyboard", "Accessories", "Keyline", 4900],
  ["Wireless Mouse", "Accessories", "Keyline", 2900],
  ["USB-C Dock", "Accessories", "Keyline", 14900],
  ["USB-C Cable", "Accessories", "Keyline", 1299],
  ["Webcam HD", "Accessories", "Keyline", 5900],
  ["Headset", "Audio", "Soundfield", 7900],
  ["Conference Speaker", "Audio", "Soundfield", 18900],
  ["Desktop Speakers", "Audio", "Soundfield", 4500],
  ["Office Chair", "Furniture", "Oakbridge", 24900],
  ["Standing Desk", "Furniture", "Oakbridge", 49900],
  ["Filing Cabinet", "Furniture", "Oakbridge", 12900],
  ["Desk Lamp", "Furniture", "Oakbridge", 3900],
  ["Laser Printer", "Printing", "Printwell", 22900],
  ["Multifunction Printer", "Printing", "Printwell", 34900],
  ["Black Toner", "Printing", "Printwell", 6900],
  ["Color Toner Set", "Printing", "Printwell", 18900],
  ["Copy Paper Pack", "Office Supplies", "Papertrail", 899],
  ["Notebook Pack", "Office Supplies", "Papertrail", 1499],
  ["Ballpoint Pen Box", "Office Supplies", "Papertrail", 1099],
  ["Binder Pack", "Office Supplies", "Papertrail", 1999],
  ["Wi-Fi Router", "Networking", "Linkstone", 12900],
  ["Network Switch", "Networking", "Linkstone", 19900],
  ["Ethernet Cable", "Networking", "Linkstone", 999],
  ["Wireless Access Point", "Networking", "Linkstone", 15900],
];
const products = productDefinitions.map(([name, category, brand, cents], index) => ({
  productId: `PRD${String(index + 1).padStart(4, "0")}`,
  productName: name,
  productCategory: category,
  productBrand: brand,
  unitPriceCents: cents,
}));
const companies = Array.from({ length: 250 }, (_, index) => {
  const [city, state, postalCode, taxPercentage] = locations[index % locations.length];
  const prefix = ["Amber", "Blue", "Cedar", "Delta", "Elm", "Fair", "Golden", "Harbor", "Ivy", "Juniper"];
  const sector = ["Office", "Trade", "Business", "Retail", "Logistics"];
  const number = index + 1;
  return {
    customerId: `CUS${String(number).padStart(4, "0")}`,
    customerCompanyName: `${prefix[index % 10]} ${sector[Math.floor(index / 10) % 5]} ${String(number).padStart(3, "0")} LLC`,
    customerAddressLine1: `${100 + number * 7} Example Commerce Way`,
    customerAddressLine2: `Suite ${100 + (index % 20)}`,
    customerCity: city,
    customerState: state,
    customerPostalCode: postalCode,
    customerCountry: "United States",
    customerPhoneNumber: phone(index),
    customerTaxIdentifier: `SYN-US-${String(number).padStart(6, "0")}`,
    taxPercentage,
  };
});
const contacts = Array.from({ length: 1000 }, (_, index) => {
  const company = companies[Math.floor(index / 4)];
  const firstName = pick(firstNames);
  const lastName = pick(lastNames);
  return {
    contactId: `CON${String(index + 1).padStart(5, "0")}`,
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
    jobTitle: ["Purchasing Manager", "Office Manager", "Finance Specialist", "Operations Coordinator"][index % 4],
    email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${index + 1}@company${Math.floor(index / 4) + 1}.example`,
    phoneNumber: phone(250 + index),
    mobilePhoneNumber: `+1-202-555-${String(100 + (index % 100)).padStart(4, "0")}`,
    customerId: company.customerId,
    customerCompanyName: company.customerCompanyName,
  };
});
const contactsUrl = new URL("contacts.csv", import.meta.url);
if (existsSync(contactsUrl)) {
  assert.deepEqual(parseCsv(readFileSync(contactsUrl, "utf8")), contacts,
    "Existing contacts differ from the fixed-seed dataset; refusing to change contact identities");
}

const holidays = new Map();

function addHoliday(date, name) {
  holidays.set(date, name);
}

function fixedHoliday(year, month, day, name) {
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  addHoliday(date, name);
  const weekday = new Date(date).getUTCDay();
  if (weekday === 0 || weekday === 6) {
    addHoliday(dateAfter(date, weekday === 0 ? 1 : -1), `${name} (observed)`);
  }
}

function weekdayInMonth(year, month, weekday, occurrence) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  return dateAfter(first, (weekday - new Date(first).getUTCDay() + 7) % 7 + 7 * (occurrence - 1));
}

for (let year = 2020; year <= 2026; year += 1) {
  fixedHoliday(year, 1, 1, "New Year's Day");
  addHoliday(weekdayInMonth(year, 1, 1, 3), "Martin Luther King Jr. Day");
  addHoliday(weekdayInMonth(year, 2, 1, 3), "Washington's Birthday");
  const lastMay = `${year}-05-31`;
  addHoliday(dateAfter(lastMay, -((new Date(lastMay).getUTCDay() + 6) % 7)), "Memorial Day");
  if (year >= 2021) fixedHoliday(year, 6, 19, "Juneteenth");
  fixedHoliday(year, 7, 4, "Independence Day");
  addHoliday(weekdayInMonth(year, 9, 1, 1), "Labor Day");
  addHoliday(weekdayInMonth(year, 10, 1, 2), "Columbus Day");
  fixedHoliday(year, 11, 11, "Veterans Day");
  addHoliday(weekdayInMonth(year, 11, 4, 4), "Thanksgiving");
  fixedHoliday(year, 12, 25, "Christmas Day");
}

function calendar(date) {
  const parsed = new Date(date);
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth();
  const isWeekend = [0, 6].includes(parsed.getUTCDay());
  const thanksgiving = weekdayInMonth(year, 11, 4, 4);
  const promotion = date === dateAfter(thanksgiving, 1) ? "Black Friday"
    : date === dateAfter(thanksgiving, 4) ? "Cyber Monday" : "None";
  const holidayName = holidays.get(date) ?? "None";
  const holidayFactor = holidayName !== "None" ? 0.2
    : promotion === "Black Friday" ? 2.4 : promotion === "Cyber Monday" ? 2.6 : 1;
  return {
    season: ["Winter", "Winter", "Spring", "Spring", "Spring", "Summer",
      "Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter"][month],
    seasonalFactor: [0.85, 0.85, 1, 1, 1, 0.8, 0.75, 1.1, 1.25, 1.05, 1.5, 1.3][month],
    holidayName,
    isHoliday: Number(holidayName !== "None"),
    promotion,
    holidayFactor,
    isWeekend: Number(isWeekend),
    weekdayFactor: isWeekend ? 0.35 : 1,
  };
}

function businessDate(date, days) {
  let result = date;
  let remaining = days;
  while (remaining > 0 || calendar(result).isWeekend || holidays.has(result)) {
    result = dateAfter(result, 1);
    if (!calendar(result).isWeekend && !holidays.has(result)) remaining -= Number(remaining > 0);
  }
  return result;
}

const weather = await loadWeather();
const dayPools = new Map();
for (const [city] of locations) {
  for (let year = 2021; year <= 2025; year += 1) {
    const days = [];
    let total = 0;
    for (let date = `${year}-01-01`; date <= `${year}-12-31`; date = dateAfter(date, 1)) {
      if (businessDate(date, 10) > "2025-12-31") continue;
      const day = calendar(date);
      const observation = weather.get(`${city}:${date}`);
      const effect = weatherEffect(observation);
      total += day.seasonalFactor * day.holidayFactor * day.weekdayFactor * effect.factor;
      days.push({ date, day, observation, effect, cumulative: total });
    }
    dayPools.set(`${city}:${year}`, { days, total });
  }
}

function sampleDay(city, year) {
  const pool = dayPools.get(`${city}:${year}`);
  const target = randomInt(0, 0xffffffff) / 4294967296 * pool.total;
  let low = 0;
  let high = pool.days.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (pool.days[middle].cumulative > target) high = middle;
    else low = middle + 1;
  }
  return pool.days[low];
}

const annualWeights = Array.from({ length: 5 }, (_, index) => 1.05 ** index);
const totalWeight = annualWeights.reduce((sum, weight) => sum + weight, 0);
const exactCounts = annualWeights.map((weight) => weight / totalWeight * 10000);
const annualCounts = exactCounts.map(Math.floor);
const remainderOrder = exactCounts.map((count, index) => ({ index, fraction: count % 1 }))
  .sort((left, right) => right.fraction - left.fraction);
const remainingCount = 10000 - annualCounts.reduce((sum, count) => sum + count, 0);
for (let index = 0; index < remainingCount; index += 1) {
  annualCounts[remainderOrder[index].index] += 1;
}

// Reusing a basket mix makes growth visible without random product-mix revenue swings.
const baskets = Array.from({ length: Math.max(...annualCounts) }, () => ({
  product: pick(products),
  quantity: randomInt(1, 25),
  discountPercentage: pick([0, 0, 0, 5, 5, 10, 10, 15, 20]),
}));
function createSale(index, year, basket) {
  const contactIndex = index < contacts.length ? index : randomInt(0, contacts.length - 1);
  const contact = contacts[contactIndex];
  const company = companies[Math.floor(contactIndex / 4)];
  const { product, quantity, discountPercentage } = basket;
  const grossCents = product.unitPriceCents * quantity;
  const discountCents = Math.round(grossCents * discountPercentage / 100);
  const invoiceCents = grossCents - discountCents;
  const taxCents = Math.round(invoiceCents * Math.round(company.taxPercentage * 1000) / 100000);
  const { date: orderDate, day, effect } = sampleDay(company.customerCity, year);
  const invoiceDate = businessDate(orderDate, randomInt(0, 2));
  const deliveryDate = businessDate(invoiceDate, randomInt(1, 5) + effect.delay);
  const { taxPercentage, ...customer } = company;
  assert(orderDate <= invoiceDate && invoiceDate < deliveryDate && deliveryDate <= "2025-12-31");
  assert(invoiceCents >= 0 && discountCents <= grossCents);
  return {
    saleId: `SAL${String(index + 1).padStart(6, "0")}`,
    invoiceNumber: `INV-${invoiceDate.slice(0, 4)}-${String(index + 1).padStart(6, "0")}`,
    contactId: contact.contactId,
    productId: product.productId,
    productName: product.productName,
    productCategory: product.productCategory,
    productBrand: product.productBrand,
    currency: "USD",
    price: money(product.unitPriceCents),
    quantity,
    grossAmount: money(grossCents),
    discountAmount: money(discountCents),
    discountPercentage: discountPercentage.toFixed(2),
    invoiceAmount: money(invoiceCents),
    taxPercentage: taxPercentage.toFixed(3),
    taxAmount: money(taxCents),
    invoiceAmountWithTax: money(invoiceCents + taxCents),
    orderDate,
    invoiceDate,
    deliveryDate,
    season: day.season,
    holidayName: day.holidayName,
    isHoliday: day.isHoliday,
    promotion: day.promotion,
    isWeekend: day.isWeekend,
    seasonalFactor: day.seasonalFactor,
    holidayDemandFactor: day.holidayFactor,
    ...customer,
  };
}

const sales = [];
for (let yearIndex = 0; yearIndex < annualCounts.length; yearIndex += 1) {
  for (let basketIndex = 0; basketIndex < annualCounts[yearIndex]; basketIndex += 1) {
    sales.push(createSale(sales.length, 2021 + yearIndex, baskets[basketIndex]));
  }
}

assert.equal(new Set(contacts.map((contact) => contact.contactId)).size, 1000);
assert.equal(new Set(sales.map((sale) => sale.contactId)).size, 1000);
assert.equal(new Set(sales.map((sale) => sale.productId)).size, products.length);
assert.equal(sales.length, 10000);
if (!existsSync(contactsUrl)) writeCsv("contacts.csv", contacts);
writeCsv("sales.csv", sales, overwrite);
for (let year = 2021; year <= 2025; year += 1) {
  const rows = sales.filter((sale) => sale.orderDate.startsWith(String(year)));
  const revenue = rows.reduce((sum, sale) => sum + Math.round(Number(sale.invoiceAmount) * 100), 0);
  console.log(`${year}: ${rows.length} orders, USD ${money(revenue)} net revenue`);
}
console.log(`Created 10,000 sales; preserved existing contacts in ${fileURLToPath(new URL(".", import.meta.url))}`);
