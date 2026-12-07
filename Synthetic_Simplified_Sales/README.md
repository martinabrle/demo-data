---
title: Synthetic simplified sales
description: Two linked synthetic CSV tables for sales analysis demonstrations.
---

## Dataset

* [sales.csv](sales.csv): 10,000 records, each representing one complete single-product invoice
* [contacts.csv](contacts.csv): 1,000 contacts belonging to 250 fictional US companies

Join `sales.contactId` to `contacts.contactId` using a many-to-one relationship.
Every contact appears in at least one sale. Each contact belongs to the customer
company recorded on the sale. Customer and product details are intentionally
repeated in the sales table so no additional tables are required.

All customer and sales data is synthetic, not sourced from real customers.
Historical NOAA weather observations are used internally to shape dates and
delivery delays; no weather-related columns are included in either CSV.
Person names are generated
combinations and may coincidentally match real people. Company names, street
addresses, and tax identifiers are fictional. Cities, states, and postal codes
provide US geographic context. Phone numbers use the reserved fictional
202-555-0100 through 202-555-0199 range; extensions distinguish company and contact
phone numbers. Email addresses use the reserved `.example` domain.
Tax identifiers beginning with `SYN-US-` are deliberately not valid tax IDs.

## Format and assumptions

CSV files use UTF-8, comma separators, quoted fields, a header row, and CRLF line
endings. Import identifiers, postal codes, and phone numbers as text to preserve
formatting and leading zeros. Dates use `YYYY-MM-DD`; amounts use a decimal point
and two decimal places. All amounts are USD.

The dataset covers the last five completed calendar years as of October 2026:
2021 through 2025, including all 60 months. Invoices are dated zero to two business
days after ordering; deliveries are dated one to five business days after
invoicing, plus zero to three business days for modeled weather disruption.
Invoicing and delivery skip weekends and federal holidays. Orders are allowed
on weekends and holidays, but at reduced frequency.

The final year has an order cutoff of December 16, reserving ten business days
for fulfillment so all deliveries remain within 2025. Actual generated dates
range from 2021-01-01 to 2025-12-16 for orders, 2021-01-04 to 2025-12-18
for invoices, and 2021-01-05 to 2025-12-24 for deliveries.
All rows represent completed sales, with no returns, shipping charges, or
outstanding orders.

## Growth, seasonality and holidays

The 10,000 orders are allocated across years using a 5% annual growth target,
normalized to preserve the total record count. A shared product, quantity, and
discount basket mix keeps revenue growth modest rather than letting random
product-mix changes dominate the trend. Each year adds more baskets, while
customers and dates are sampled independently.

| Order year | Orders | Invoice amount before tax, USD |
|------------|--------|--------------------------------|
| 2021 | 1,810 | 5,697,244.80 |
| 2022 | 1,900 | 5,962,345.39 |
| 2023 | 1,995 | 6,268,749.28 |
| 2024 | 2,095 | 6,494,132.34 |
| 2025 | 2,200 | 6,831,560.44 |

These are order-year summaries; use `orderDate` for direct comparisons.
Invoices and deliveries may fall in the following year, except after 2025.

Dates are sampled with multiplicative demand weights, conditional on customer
city and order year:

```text
dateWeight = seasonalFactor * weekdayFactor * holidayDemandFactor * weatherDemandFactor
```

January and February have a 0.85 seasonal factor. June and July dip to 0.80 and
0.75; August and September rise to 1.10 and 1.25. November and December rise to
1.50 and 1.30. October is 1.05; March through May are 1.00.
Weekends have a 0.35 weekday factor, versus 1.00 for weekdays.
The generated dataset has 1,238 November orders, versus 599 in June and 604 in July,
aggregated across all five years.

US federal holidays, including their Friday/Monday observed dates, have a 0.20
demand factor. The calendar includes New Year's Day, Martin Luther King Jr. Day,
Washington's Birthday, Memorial Day, Juneteenth (from 2021), Independence Day,
Labor Day, Columbus Day, Veterans Day, Thanksgiving, and Christmas Day.
Black Friday and Cyber Monday are promotions, not federal holidays, and have
demand factors of 2.40 and 2.60. All ten promotion dates appear in the data.
Average orders per represented date are 6.89 on ordinary weekdays, 1.81 on
holidays, and 23.10 on promotion days. These are aggregate demo patterns, not
empirical estimates of real commercial behavior.

## Internal historical US weather model

Weather is retained only as a generator input to preserve the existing sales
patterns and delivery dates. All 11 weather-related columns have been removed
from `sales.csv`, without changing any other values or row order.

Weather comes from
[NOAA NCEI GHCN-Daily summaries](https://www.ncei.noaa.gov/access/services/data/v1?dataset=daily-summaries&stations=USW00024233&startDate=2021-01-01&endDate=2021-01-02&format=json&units=metric).
The [source snapshot](weather-history.json) contains 18,260 station-day records:
one for each city and date in 2021 through 2025, including leap day.
It preserves station names, request URLs, retrieval time, column definitions, and
measurements used by the generator. See the
[NOAA API documentation](https://www.ncei.noaa.gov/support/access-data-service-api-user-documentation)
and [GHCN-Daily field and quality-flag reference](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt).

| Customer city | Airport observation station |
|---------------|-----------------------------|
| Seattle | Seattle-Tacoma, `USW00024233` |
| Austin | Austin-Bergstrom, `USW00013904` |
| Boston | Boston Logan, `USW00014739` |
| Chicago | Chicago O'Hare, `USW00094846` |
| Denver | Denver International, `USW00003017` |
| Portland | Portland International, `USW00024229` |
| San Francisco | San Francisco International, `USW00023234` |
| Miami | Miami International, `USW00012839` |
| New York | JFK International, `USW00094789` |
| Atlanta | Atlanta Hartsfield-Jackson, `USW00013874` |

Internally, every sale is matched to its city's station on `orderDate`. Airport observations
represent regional conditions, not measurements at the fictional customer address.
Daily observation reporting periods follow NOAA's station conventions and are
not guaranteed to be midnight-to-midnight local civil days.

The generator uses observed minimum/maximum temperature in Celsius,
precipitation and snowfall in millimeters, and maximum two-minute sustained wind
in meters per second (`TMIN`, `TMAX`, `PRCP`, `SNOW`, `WSF2`).
Nonblank NOAA quality flags cause the affected measurement to be treated as
missing in the source snapshot; they are never interpolated or replaced with
synthetic weather. Trace amounts remain NOAA's reported zero, with precipitation
attributes preserved in the snapshot.

The internal matches have all five measurements for 8,472 sales and partial
measurements for 1,528, mostly missing snowfall reports. All sales have a matching
station-day record. A missing measurement does not establish that conditions
were normal; the model detects extremes only from available data.
If an entire station-day record is missing during future regeneration, the
internal model labels it `Missing observations`, with neutral weather weighting
and no extra delay. Neither measurements nor model labels are exported.

The weather is real; its effects on demand and delivery are synthetic assumptions:

| Observed condition | Threshold | Demand multiplier | Extra business days |
|--------------------|-----------|-------------------|---------------------|
| Freezing day | Daily maximum temperature at or below 0 C | 0.80 | 1 |
| Heat | Daily maximum temperature at or above 35 C | 0.80 | 1 |
| Heavy precipitation | At least 25.4 mm | 0.80 | 1 |
| High wind | Maximum two-minute wind at least 12.9 m/s | 0.80 | 1 |
| Snow reported | Snowfall greater than 0 mm | 0.80 | 1 |

Multipliers compound when conditions overlap; extra delay is capped at three
business days. Conditions without a detected extreme have a 1.00 multiplier.
Date weights redistribute orders within each city-year rather than reducing
the fixed annual record counts. Weather does not change prices or the basket mix.
In the generated data, adverse-weather weekday orders per available station-day
are about 71% of the rate for other weather. This unadjusted comparison also
reflects seasonality and holidays; it is not a causal estimate.

## Products and financial assumptions

The 32 products span computers, displays, accessories, audio, furniture, printing,
office supplies, and networking. Prices are fixed per product. Quantities range
from 1 to 25, and discounts are 0%, 5%, 10%, 15%, or 20%.
Tax percentages are illustrative demo rates associated with customer locations,
not authoritative tax advice or a jurisdiction-accurate tax model.

## Sales columns

| Columns | Meaning |
|---------|---------|
| `saleId`, `invoiceNumber` | Unique sale and invoice identifiers; one row per invoice |
| `contactId` | Foreign key referencing `contacts.contactId` |
| `productId`, `productName`, `productCategory`, `productBrand` | Product information, embedded in each sale |
| `currency`, `price`, `quantity` | USD currency code, unit price before discount and tax, and units sold |
| `grossAmount` | `price * quantity`, before discount and tax |
| `discountPercentage`, `discountAmount` | Percentage in 0-100 units and the corresponding invoice discount |
| `invoiceAmount` | Invoice total after discount, before tax |
| `taxPercentage`, `taxAmount` | Percentage in 0-100 units and tax on the discounted invoice amount |
| `invoiceAmountWithTax` | Final invoice total including tax |
| `orderDate`, `invoiceDate`, `deliveryDate` | Chronologically consistent transaction dates |
| `season`, `seasonalFactor` | Northern Hemisphere season and modeled monthly demand weight |
| `holidayName`, `isHoliday` | Federal holiday or observed-date label, or `None`; 0/1 holiday indicator |
| `promotion` | `Black Friday`, `Cyber Monday`, or `None` |
| `isWeekend`, `holidayDemandFactor` | 0/1 order-date weekend indicator and holiday/promotion demand weight |
| `customerId`, `customerCompanyName` | Stable customer identifier and fictional company name |
| `customerAddressLine1`, `customerAddressLine2` | Fictional street address and suite |
| `customerCity`, `customerState`, `customerPostalCode`, `customerCountry` | Customer location |
| `customerPhoneNumber`, `customerTaxIdentifier` | Fictional company phone number and synthetic tax identifier |

Financial calculations use integer cents and round half up to the nearest cent:

```text
grossAmount = price * quantity
discountAmount = round(grossAmount * discountPercentage / 100, 2)
invoiceAmount = grossAmount - discountAmount
taxAmount = round(invoiceAmount * taxPercentage / 100, 2)
invoiceAmountWithTax = invoiceAmount + taxAmount
```

## Contact columns

| Columns | Meaning |
|---------|---------|
| `contactId` | Unique contact identifier |
| `firstName`, `lastName`, `fullName` | Synthetic person name |
| `jobTitle` | Purchasing, office, finance, or operations role |
| `email` | Unique synthetic email address on a reserved domain |
| `phoneNumber`, `mobilePhoneNumber` | Fictional contact numbers; mobile numbers may repeat |
| `customerId`, `customerCompanyName` | Customer company associated with this contact |

## Reproducibility

[generate.mjs](generate.mjs) and [weather.mjs](weather.mjs) use a fixed random seed
and built-in Node.js modules (Node.js 18 or newer). No packages or API keys are
required. From the repository root:

```powershell
node .\Synthetic_Simplified_Sales\generate.mjs --overwrite-sales
node --test .\Synthetic_Simplified_Sales\sales.test.mjs
```

The overwrite flag explicitly permits replacing only `sales.csv`.
Existing contacts are verified against the fixed-seed identities and left
byte-for-byte unchanged. Without the overwrite flag, generation refuses to
replace existing sales. If both CSV files are absent, the generator creates both.

The included weather snapshot makes regeneration reproducible and usable
offline. If `weather-history.json` is absent, the weather helper downloads
50 station-year responses from NOAA with bounded concurrency, timeouts, retries,
and explicit failure reporting. A fresh NOAA download may include later quality
corrections and produce different dates. Weather columns remain excluded.

[sales.test.mjs](sales.test.mjs) validates the actual CSV contents, annual growth,
seasonality, holiday/promotional effects, weather-source joins and effects,
financial calculations, date constraints, contact preservation, overwrite
protection, deterministic regeneration, and the absence of weather columns.
A fingerprint verifies that all retained sales values and row order are unchanged.
