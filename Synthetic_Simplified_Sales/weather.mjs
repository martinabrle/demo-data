import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const weatherStations = [
  ["Seattle", "USW00024233"],
  ["Austin", "USW00013904"],
  ["Boston", "USW00014739"],
  ["Chicago", "USW00094846"],
  ["Denver", "USW00003017"],
  ["Portland", "USW00024229"],
  ["San Francisco", "USW00023234"],
  ["Miami", "USW00012839"],
  ["New York", "USW00094789"],
  ["Atlanta", "USW00013874"],
];

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (character === "," || character === "\n")) {
      row.push(field.replace(/\r$/, ""));
      field = "";
      if (character === "\n") {
        rows.push(row);
        row = [];
      }
    } else {
      field += character;
    }
  }
  assert(!quoted, "Unterminated CSV quoted field");
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const [columns, ...values] = rows;
  assert(columns?.length > 1, "CSV header is missing");
  return values.map((fields) => {
    assert.equal(fields.length, columns.length, "CSV column count mismatch");
    return Object.fromEntries(columns.map((column, index) => [column, fields[index]]));
  });
}

function measurement(record, field) {
  const raw = record[field];
  if (raw === undefined || raw.trim() === "") return null;
  const attributes = record[`${field}_ATTRIBUTES`];
  assert(typeof attributes === "string", `NOAA quality attributes missing for ${field}`);
  if (attributes.split(",")[1] !== "") return null;
  const value = Number(raw);
  assert(Number.isFinite(value), `Invalid NOAA measurement: ${raw}`);
  return value === -9999 ? null : value;
}

async function downloadYear(city, stationId, year) {
  const url = "https://www.ncei.noaa.gov/access/services/data/v1"
    + `?dataset=daily-summaries&stations=${stationId}&startDate=${year}-01-01&endDate=${year}-12-31`
    + "&format=json&units=metric&includeAttributes=true&includeStationName=true&dataTypes=TMIN,TMAX,PRCP,SNOW,WSF2";
  let response;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const records = await response.json();
      assert(records.length >= 350, `Insufficient NOAA coverage: ${city} ${year}`);
      return {
        city,
        stationId,
        stationName: records[0].NAME,
        year,
        url,
        days: records.map((record) => {
          assert.equal(record.STATION, stationId);
          assert.equal(Number(record.DATE.slice(0, 4)), year);
          return [
            record.DATE,
            measurement(record, "TMIN"),
            measurement(record, "TMAX"),
            measurement(record, "PRCP"),
            measurement(record, "WSF2"),
            measurement(record, "SNOW"),
            record.PRCP_ATTRIBUTES ?? "",
          ];
        }),
      };
    } catch (error) {
      if (attempt === 3) {
        throw new Error(`Could not download NOAA observations from ${url}`, { cause: error });
      }
      console.warn(`NOAA download failed (${city} ${year}, attempt ${attempt}): ${error.message}; retrying.`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

export async function loadWeather() {
  const cacheUrl = new URL("weather-history.json", import.meta.url);
  let archive;
  if (existsSync(cacheUrl)) {
    archive = JSON.parse(readFileSync(cacheUrl, "utf8"));
  } else {
    const requests = weatherStations.flatMap(([city, stationId]) =>
      [2021, 2022, 2023, 2024, 2025].map((year) => [city, stationId, year]));
    const sources = [];
    for (let index = 0; index < requests.length; index += 5) {
      sources.push(...await Promise.all(
        requests.slice(index, index + 5).map((args) => downloadYear(...args)),
      ));
      console.log(`Downloaded ${sources.length}/50 NOAA station-year files.`);
    }
    archive = {
      source: "NOAA NCEI GHCN-Daily summaries",
      documentation: "https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt",
      retrievedAt: new Date().toISOString(),
      columns: ["date", "minTemperatureC", "maxTemperatureC", "precipitationMm", "maxWindMs", "snowfallMm", "precipitationAttributes"],
      sources,
    };
    writeFileSync(cacheUrl, `${JSON.stringify(archive)}\n`, { flag: "wx" });
  }
  assert.equal(archive.sources.length, 50, "Expected 10 stations across 5 years");
  const weather = new Map();
  for (const [city, stationId] of weatherStations) {
    for (let year = 2021; year <= 2025; year += 1) {
      const sources = archive.sources.filter((source) =>
        source.stationId === stationId && source.city === city && source.year === year);
      assert.equal(sources.length, 1, `Missing/duplicate weather source: ${city} ${year}`);
      assert(sources[0].days.length >= 350, `Insufficient cached weather: ${city} ${year}`);
      for (const [date, minTemperature, maxTemperature, precipitation, wind, snow, precipitationFlag] of sources[0].days) {
        const key = `${city}:${date}`;
        assert(!weather.has(key), `Duplicate weather observation: ${key}`);
        assert.equal(Number(date.slice(0, 4)), year);
        for (const value of [minTemperature, maxTemperature, precipitation, wind, snow]) {
          assert(value === null || Number.isFinite(value), `Invalid cached observation: ${key}`);
        }
        assert(minTemperature === null || maxTemperature === null || minTemperature <= maxTemperature,
          `Minimum temperature exceeds maximum: ${key}`);
        weather.set(key, { stationId, minTemperature, maxTemperature, precipitation, wind, snow, precipitationFlag });
      }
    }
  }
  console.log(`Loaded ${weather.size} historical station-day observations.`);
  return weather;
}

export function weatherEffect(observation) {
  if (!observation) {
    return { label: "Missing observations", factor: 1, delay: 0 };
  }
  const events = [];
  if (observation.maxTemperature !== null && observation.maxTemperature <= 0) events.push("Freezing");
  if (observation.maxTemperature !== null && observation.maxTemperature >= 35) events.push("Heat");
  if (observation.precipitation !== null && observation.precipitation >= 25.4) events.push("Heavy precipitation");
  if (observation.wind !== null && observation.wind >= 12.9) events.push("High wind");
  if (observation.snow !== null && observation.snow > 0) events.push("Snow reported");
  return {
    label: events.join("; ") || "No extreme reported",
    factor: Number((0.8 ** events.length).toFixed(4)),
    delay: Math.min(events.length, 3),
  };
}
