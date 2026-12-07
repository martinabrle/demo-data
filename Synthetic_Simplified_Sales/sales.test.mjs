import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { parseCsv, weatherEffect, weatherStations } from "./weather.mjs";

const sales = parseCsv(readFileSync(new URL("sales.csv", import.meta.url), "utf8"));
const contacts = parseCsv(readFileSync(new URL("contacts.csv", import.meta.url), "utf8"));
const archive = JSON.parse(readFileSync(new URL("weather-history.json", import.meta.url), "utf8"));
const cents = (value) => {
  assert(/^\d+\.\d{2}$/.test(value), `Invalid monetary value: ${value}`);
  return Number(value.replace(".", ""));
};
const totalRevenue = (rows) => rows.reduce((sum, row) => sum + cents(row.invoiceAmount), 0);

test("weather columns are absent and every retained value and row order is unchanged", () => {
  for (const sale of sales) {
    assert.equal(Object.keys(sale).length, 37);
    assert(Object.keys(sale).every((column) => !/weather/i.test(column)));
  }
  const hash = createHash("sha256").update(JSON.stringify(sales)).digest("hex");
  assert.equal(hash, "4e85fc6511f59736cecabdf0384d7b2a01431824a126074834df5e44f58aae43");
});

test("CSV parser handles quotes, commas, missing values, CRLF and embedded newlines", () => {
  assert.deepEqual(parseCsv('a,b,c\r\n"one, two","a ""quote""",\r\n"x\ny",z,q\r\n'), [
    { a: "one, two", b: 'a "quote"', c: "" },
    { a: "x\ny", b: "z", c: "q" },
  ]);
  assert.throws(() => parseCsv('a,b\n"unfinished,z'), /Unterminated/);
});

test("10,000 complete sales preserve all 1,000 contact identities and company links", () => {
  assert.equal(sales.length, 10000);
  assert.equal(contacts.length, 1000);
  const hash = createHash("sha256").update(readFileSync(new URL("contacts.csv", import.meta.url))).digest("hex");
  assert.equal(hash, "2df1a974a8892b270d00dbe05537785e9b895726a8321fc3bf0c67c1fb25c524");
  const contactLookup = new Map(contacts.map((contact) => [contact.contactId, contact]));
  assert.equal(contactLookup.size, 1000);
  assert.equal(new Set(sales.map((sale) => sale.saleId)).size, 10000);
  assert.equal(new Set(sales.map((sale) => sale.invoiceNumber)).size, 10000);
  assert.equal(new Set(sales.map((sale) => sale.contactId)).size, 1000);
  for (const sale of sales) {
    const contact = contactLookup.get(sale.contactId);
    assert(contact, `Unknown contact on ${sale.saleId}`);
    assert.equal(sale.customerId, contact.customerId);
    assert.equal(sale.customerCompanyName, contact.customerCompanyName);
    for (const [field, value] of Object.entries(sale)) {
      assert.notEqual(value, "", `Empty ${field}`);
    }
  }
});

test("every invoice has exact cent-rounded discounts, taxes and totals", () => {
  for (const sale of sales) {
    const gross = cents(sale.price) * Number(sale.quantity);
    const discount = Math.floor((gross * Number(sale.discountPercentage) + 50) / 100);
    const net = gross - discount;
    const taxRate = Number(sale.taxPercentage.replace(".", ""));
    const tax = Math.floor((net * taxRate + 50000) / 100000);
    assert.equal(cents(sale.grossAmount), gross);
    assert.equal(cents(sale.discountAmount), discount);
    assert.equal(cents(sale.invoiceAmount), net);
    assert.equal(cents(sale.taxAmount), tax);
    assert.equal(cents(sale.invoiceAmountWithTax), net + tax);
    assert.equal(sale.currency, "USD");
    assert(Number.isInteger(Number(sale.quantity)) && Number(sale.quantity) >= 1 && Number(sale.quantity) <= 25);
  }
});

test("all dates stay in 2021–2025, cover every month, and respect fulfillment chronology", () => {
  const months = new Set(sales.map((sale) => sale.orderDate.slice(0, 7)));
  assert.equal(months.size, 60);
  const closedDates = new Set([
    "2021-06-18", "2021-07-05", "2021-12-24", "2021-12-31",
    "2022-06-20", "2022-12-26", "2023-01-02", "2023-06-19",
    "2024-06-19", "2025-06-19", "2025-11-27", "2025-12-25",
  ]);
  for (const sale of sales) {
    for (const field of ["orderDate", "invoiceDate", "deliveryDate"]) {
      assert(/^\d{4}-\d{2}-\d{2}$/.test(sale[field]));
      assert.equal(new Date(sale[field]).toISOString().slice(0, 10), sale[field]);
      assert(sale[field] >= "2021-01-01" && sale[field] <= "2025-12-31");
    }
    assert(sale.orderDate <= sale.invoiceDate && sale.invoiceDate < sale.deliveryDate);
    assert.equal(sale.invoiceNumber.slice(4, 8), sale.invoiceDate.slice(0, 4));
    for (const field of ["invoiceDate", "deliveryDate"]) {
      assert(![0, 6].includes(new Date(sale[field]).getUTCDay()));
      assert(!closedDates.has(sale[field]), `Fulfillment on a federal holiday: ${sale[field]}`);
    }
    assert((new Date(sale.deliveryDate) - new Date(sale.orderDate)) / 86400000 <= 22);
  }
});

test("order counts and net revenue grow modestly each year", () => {
  let previous;
  for (let year = 2021; year <= 2025; year += 1) {
    const rows = sales.filter((sale) => sale.orderDate.startsWith(String(year)));
    const current = { count: rows.length, revenue: totalRevenue(rows) };
    if (previous) {
      const countGrowth = current.count / previous.count - 1;
      const revenueGrowth = current.revenue / previous.revenue - 1;
      assert(countGrowth >= 0.045 && countGrowth <= 0.055);
      assert(revenueGrowth >= 0.02 && revenueGrowth <= 0.08);
    }
    previous = current;
  }
});

test("seasonality, holiday closures and shopping promotions are visible in actual rows", () => {
  const countMonth = (month) => sales.filter((sale) => sale.orderDate.slice(5, 7) === month).length;
  assert(countMonth("11") > (countMonth("06") + countMonth("07")) / 2 * 1.5);
  const byDate = new Map();
  for (const sale of sales) {
    const rows = byDate.get(sale.orderDate) ?? [];
    rows.push(sale);
    byDate.set(sale.orderDate, rows);
  }
  const regular = [...byDate.values()].filter(([sale]) =>
    sale.isHoliday === "0" && sale.isWeekend === "0" && sale.promotion === "None");
  const holiday = [...byDate.values()].filter(([sale]) => sale.isHoliday === "1");
  const promotion = [...byDate.values()].filter(([sale]) => sale.promotion !== "None");
  const average = (groups) => groups.reduce((sum, rows) => sum + rows.length, 0) / groups.length;
  assert(holiday.length > 10);
  assert(average(holiday) < average(regular) * 0.6);
  assert.equal(promotion.length, 10, "Black Friday and Cyber Monday must appear in all 5 years");
  assert(average(promotion) > average(regular) * 2);
  for (const sale of sales) {
    if (sale.isHoliday === "1") assert.equal(sale.holidayDemandFactor, "0.2");
    if (sale.promotion === "Black Friday") assert.equal(sale.holidayDemandFactor, "2.4");
    if (sale.promotion === "Cyber Monday") assert.equal(sale.holidayDemandFactor, "2.6");
  }
  console.log(`Seasonality: November ${countMonth("11")} orders; June ${countMonth("06")}; July ${countMonth("07")}.`);
  console.log(`Orders/day: regular ${average(regular).toFixed(2)}, holidays ${average(holiday).toFixed(2)}, promotions ${average(promotion).toFixed(2)}.`);
});

test("internal weather observations still cover every sale and preserve the modeled demand pattern", () => {
  assert.equal(archive.sources.length, 50);
  const lookup = new Map(archive.sources.flatMap((source) =>
    source.days.map((day) => [`${source.stationId}:${day[0]}`, day])));
  assert.equal(lookup.size, 18260);
  const stationLookup = new Map(weatherStations);
  const adverseSaleIds = new Set();
  for (const sale of sales) {
    const stationId = stationLookup.get(sale.customerCity);
    assert(stationId, `Missing station for ${sale.customerCity}`);
    const observation = lookup.get(`${stationId}:${sale.orderDate}`);
    assert(observation, `Missing observation for ${sale.saleId}`);
    const [, minTemperature, maxTemperature, precipitation, wind, snow] = observation;
    const effect = weatherEffect({ minTemperature, maxTemperature, precipitation, wind, snow });
    if (effect.factor < 1) adverseSaleIds.add(sale.saleId);
  }
  assert(adverseSaleIds.size > 500);
  const weekdays = archive.sources.flatMap((source) => source.days)
    .filter(([date]) => ![0, 6].includes(new Date(date).getUTCDay()));
  const adverseDays = weekdays.filter(([, minTemperature, maxTemperature, precipitation, wind, snow]) =>
    weatherEffect({ minTemperature, maxTemperature, precipitation, wind, snow }).factor < 1).length;
  const weekdaySales = sales.filter((sale) => sale.isWeekend === "0");
  const adverseSales = weekdaySales.filter((sale) => adverseSaleIds.has(sale.saleId)).length;
  const weatherRateRatio = (adverseSales / adverseDays)
    / ((weekdaySales.length - adverseSales) / (weekdays.length - adverseDays));
  assert(weatherRateRatio > 0.5 && weatherRateRatio < 0.9);
  console.log(`Adverse-weather weekday orders per station-day: ${(weatherRateRatio * 100).toFixed(1)}% of other-weather rate.`);
});

test("weather thresholds reduce demand and add capped business-day delays without inventing missing measurements", () => {
  const typical = { minTemperature: 10, maxTemperature: 20, precipitation: 0, wind: 5, snow: 0 };
  assert.deepEqual(weatherEffect(typical), { label: "No extreme reported", factor: 1, delay: 0 });
  assert.deepEqual(weatherEffect(undefined), { label: "Missing observations", factor: 1, delay: 0 });
  for (const change of [{ maxTemperature: 0 }, { maxTemperature: 35 }, { precipitation: 25.4 }, { wind: 12.9 }, { snow: 0.1 }]) {
    const effect = weatherEffect({ ...typical, ...change });
    assert.equal(effect.factor, 0.8);
    assert.equal(effect.delay, 1);
  }
  const combined = weatherEffect({ ...typical, maxTemperature: -5, precipitation: 30, wind: 15, snow: 10 });
  assert.equal(combined.factor, 0.4096);
  assert.equal(combined.delay, 3);
  assert.equal(weatherEffect({ ...typical, precipitation: null, snow: null }).factor, 1);
});

test("cached generation is reproducible and refuses accidental overwrites", () => {
  const directory = mkdtempSync(join(tmpdir(), "synthetic-sales-test-"));
  try {
    for (const filename of ["generate.mjs", "weather.mjs", "weather-history.json", "contacts.csv"]) {
      copyFileSync(new URL(filename, import.meta.url), join(directory, filename));
    }
    const run = (...args) => spawnSync(process.execPath, [join(directory, "generate.mjs"), ...args], { encoding: "utf8" });
    const generated = run();
    assert.equal(generated.status, 0, generated.stderr);
    assert.deepEqual(readFileSync(join(directory, "sales.csv")), readFileSync(new URL("sales.csv", import.meta.url)));
    const refused = run();
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /already exists/);
    const replaced = run("--overwrite-sales");
    assert.equal(replaced.status, 0, replaced.stderr);
    assert.deepEqual(readFileSync(join(directory, "sales.csv")), readFileSync(new URL("sales.csv", import.meta.url)));
  } finally {
    rmSync(directory, { recursive: true });
  }
});
