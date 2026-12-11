// Terjemahan Inggris deskripsi tool dan argumen MCP untuk halaman /docs. Server MCP sendiri hanya mengembalikan teks Indonesia;
// terjemahan ini ditulis tangan dan DIGABUNGKAN oleh gen-mcp-catalog.mjs, yang gagal bila ada tool atau argumen tanpa terjemahan.
// Nama kolom, nilai enum, dan contoh tidak diterjemahkan (identifier tetap).

const LIMITS = `Data limits: 2009-12-01 to 2011-12-09 (partialPeriods=true when the window touches a partial period), money in GBP.`
const LIMITS_NOPART = `Data limits: 2009-12-01 to 2011-12-09, money in GBP.`
const COUNTRY_NOTE = `Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.`
const FROM = `start date YYYY-MM-DD`
const TO = `end date YYYY-MM-DD`
const COUNTRIES50 = `at most 50 country names`

export const EN = {
  get_data_coverage: {
    description: `Returns the available data range (dataFrom, dataTo), whether its ends are partial, and a note on the data limits. Also includes rfmSnapshots (quarterly RFM snapshot dates: snapshotDate, retailYear, retailQuarter) used by get_segment_transitions. Call it first when you need to know which periods can be asked about. Examples: "What period does the data cover?", "Is the 2011 data complete?". Without from/to it means all data. ${LIMITS}`,
    args: {},
  },
  get_kpis: {
    description: `Sales KPIs (revenue, orders, units, customers, average order value) with the year-over-year (yoy) change for a given date range and countries. Examples: "What was the 2011 revenue?", "How many customers in Germany?". Without a filter it means all data. Revenue is a GBP decimal string; do not round it. Without from/to it means all data. ${LIMITS}`,
    args: { from: FROM, to: TO, countries: COUNTRIES50 },
  },
  get_sales_trend: {
    description: `Sales trend per period (revenue, orders, units, customers, last-year revenue, yoyPct). grain: MONTH (default), QUARTER, YEAR, or WEEK_RETAIL (retail calendar week). Examples: "What is the monthly revenue trend for 2011?", "Which quarter is the strongest?". Partial periods are marked isPartial. Without from/to it means all data. ${LIMITS}`,
    args: { from: FROM, to: TO, countries: COUNTRIES50, grain: `MONTH, QUARTER, YEAR, or WEEK_RETAIL (default MONTH)` },
  },
  get_top_products: {
    description: `Top products (code, description, units, revenue, sharePct, orders, customers, maxOrderUnits, maxOrderUnitsSharePct, bulkDriven); non-product service codes are excluded. sort: revenue (default), units, orders, or customers. limit 1 to 50 (default 8). customers = the number of identified customers who bought that product. bulkDriven=true means a single invoice contributes >= 50% of the units (a bulk purchase). This tool always requests the orders/customers/bulkDriven columns, so every call takes about 1.7-1.8 s on the full data. Examples: "Which products sell best in the UK?", "Top 10 products of 2010", "Which product has the most customers?". Without from/to it means all data. ${LIMITS}`,
    args: { from: FROM, to: TO, countries: COUNTRIES50, limit: `number of products 1 to 50 (default 8)`, sort: `revenue, units, orders, or customers (default revenue)` },
  },
  compare_periods: {
    description: `Compare two date windows (A then B) per product or per country: revenue A and B, the difference (diff = B - A), percent change, rank A/B, and rank change. entity=product uses productComparison over all products (country optionally narrows it to one country); entity=country compares all countries and does not accept country. sort: diff (default), pct, revenue_b, or rank_change; limit 1 to 100 (default 20). All four dates are required, YYYY-MM-DD. Examples: "Which product rose the most between 2010-Q4 and 2011-Q4?", "Which country dropped the most in rank?". Notes: diff, pct, rank_change are ordered by absolute value; a positive rankChange = rose in rank (rankA - rankB); a product or country present in only one window has 0 in the other window with a null rank, and pctChange is null when revenueA = 0. Ranks are computed over all entities in that window, not only the returned rows. Money in GBP (£). Data 2009-12-01 to 2011-12-09.`,
    args: {
      entity: `product or country`,
      a_from: `start of window A, YYYY-MM-DD`,
      a_to: `end of window A, YYYY-MM-DD`,
      b_from: `start of window B, YYYY-MM-DD`,
      b_to: `end of window B, YYYY-MM-DD`,
      country: `narrows products to one country (only for entity=product)`,
      sort: `diff, pct, revenue_b, or rank_change (default diff)`,
      limit: `number of rows 1 to 100 (default 20)`,
    },
  },
  get_basket_pairs: {
    description: `Products often bought together (basket analysis): pairOrders, supportPct, confidence A->B and B->A, lift. sort: LIFT (default), PAIR_ORDERS, CONFIDENCE; min_pair_orders defaults to 30; limit 1 to 100 (default 20). Only the top 300 products are analysed and the country filter is ignored; the date range is mapped to the overlapping retail weeks (see appliedFrom/appliedTo). Example: "Which products are often bought together?". ${LIMITS_NOPART}`,
    args: {
      from: `start date YYYY-MM-DD (optional)`,
      to: `end date YYYY-MM-DD (optional)`,
      sort: `LIFT (default), PAIR_ORDERS, or CONFIDENCE`,
      min_pair_orders: `minimum number of paired orders, 1 or more (default 30)`,
      limit: `number of pairs 1 to 100 (default 20)`,
    },
  },
  get_product_companions: {
    description: `Products most often bought together with one product (stock_code): pairOrders, confidence = P(companion | product), lift. limit 1 to 100 (default 5). An unknown code or one outside the top 300 products returns an empty list; the country filter does not apply. Example: "What is usually bought together with 85123A?". ${LIMITS_NOPART}`,
    args: {
      stock_code: `product code (StockCode), required`,
      from: `start date YYYY-MM-DD (optional)`,
      to: `end date YYYY-MM-DD (optional)`,
      limit: `number of products 1 to 100 (default 5)`,
    },
  },
  list_countries: {
    description: `List of all countries with revenue, orders, customers, share, and yoy growth; can be filtered by continent. Examples: "Which countries are in Asia?", "List the European countries with their revenue." ${COUNTRY_NOTE}`,
    args: { from: FROM, to: TO, continent: `continent name to filter by (optional)` },
  },
  get_top_countries: {
    description: `Top countries by metric (revenue, orders, aov, growth, customers). Growth excludes thin-data countries and those without yoy. Examples: "Which 5 countries have the highest revenue?", "Which country grows fastest?" ${COUNTRY_NOTE}`,
    args: { from: FROM, to: TO, metric: `revenue, orders, aov, growth, or customers (default revenue)`, limit: `number of countries 1 to 50 (default 5)` },
  },
  get_country_profile: {
    description: `Profile of one country: KPIs, monthly trend, and the top 5 products. Examples: "How is Germany performing?", "Best-selling products in France?" ${COUNTRY_NOTE}`,
    args: { country: `country name exactly as in the data, e.g. Germany`, from: FROM, to: TO },
  },
  compare_countries: {
    description: `Compare 1 to 10 countries side by side; names that are not found are reported in data.missing. Example: "Compare Germany and France." ${COUNTRY_NOTE}`,
    args: { countries: `1 to 10 country names`, from: FROM, to: TO },
  },
  get_continent_breakdown: {
    description: `Revenue, number of countries, and customers per continent with their shares; the exclude_uk option removes the United Kingdom (shares are computed after the exclusion). Example: "Which continent is biggest outside the UK?" ${COUNTRY_NOTE}`,
    args: { from: FROM, to: TO, exclude_uk: `true to compute without the United Kingdom` },
  },
  get_country_retention: {
    description: `Customer retention per country: number of customers, repeat customers, repeatRatePct, orders per customer, and the RFM segment distribution. The optional country argument narrows to one country; a country that does not exist returns an error. Examples: "Which country's customers come back most often?", "Retention for Germany." Notes: static data over the whole period (no date filter); country = the customer's first-transaction country; repeat = customers with 2 or more orders; segments are the global RFM segments of that country's customers; segment revenue in GBP (£). Countries with fewer than 10 customers are flagged as thin data (provenance.thinCountries). "Unspecified" is a pseudo-country from the source and is counted like any other country. Data ends 2011-12-09 (right-censored), so the repeat rate of newly joined customers looks low. Identified customers only.`,
    args: { country: `one country name (case-insensitive); empty = all countries` },
  },
  get_rfm_segments: {
    description: `RFM customer segmentation: number of customers, revenue, share, and revenue per customer for each segment (Champions, At risk, etc.). A static snapshot as of the asOf date (partialPeriods is always false); it cannot be filtered by date or country. Examples: "How many Champions are there?", "Which segment contributes the most revenue?". ${LIMITS_NOPART}`,
    args: {},
  },
  get_segment_transitions: {
    description: `Matrix of customers moving between RFM segments across two quarterly snapshots (flows: from, to, customer count; NEW_ENTRANT for new customers). from and to (YYYY-MM-DD) must be existing snapshot dates; leave both empty to use the last two snapshots. Example: "How many Champions dropped to At risk last quarter?". ${LIMITS_NOPART}`,
    args: {
      from: `start snapshot date YYYY-MM-DD; empty together with to means the last two snapshots`,
      to: `end snapshot date YYYY-MM-DD; empty together with from means the last two snapshots`,
    },
  },
  get_new_customers: {
    description: `New and returning customers per calendar period and per country. Arguments: from, to (YYYY-MM-DD, optional), country (one country, optional), grain month (default) or quarter. data.rows holds {periodStart, country, newCustomers, returningCustomers}; data.totals.newCustomers sums the new customers across all rows. Examples: "How many new customers per quarter in 2011?", "New customers in Germany per month." Notes: country = the customer's first-transaction country (a customer across countries is counted once); periods are calendar (month or quarter), not the retail calendar. There is no row for a (period, country) with neither new nor returning customers, so a missing row means 0; a quarter that only has returning customers still has a row with newCustomers=0. returningCustomers are distinct customers in that period and must NOT be summed across rows or across grains (a quarter's number is not the sum of its three months), which is why totals only holds newCustomers. The 2009-12 period includes customers first seen on the first day of the data (2009-12-01), so some may already have been customers before the data. "Unspecified" is a pseudo-country from the source. Active customers are not the same as new customers. Only identified customers (with a Customer ID) are counted. Data runs 2009-12-01 to 2011-12-09, so the last period (2011-12) is partial (see provenance.partialPeriods). A from or to in the middle of a month/quarter includes the whole period that contains it (provenance.from/to only repeat the filter or the data limits). Without a country filter, grain=month returns about 540 rows; for broad questions use grain=quarter or set country.`,
    args: {
      from: FROM,
      to: TO,
      country: `one country name (the customer's first-transaction country); empty = all countries`,
      grain: `month or quarter (default month)`,
    },
  },
  get_growth_bridge: {
    description: `Year-over-year revenue growth bridge (LMDI decomposition) over the same retail weeks: contributions from customers, frequency, units per order, and price per unit. No arguments. partialPeriods is true because it covers the current retail year. When there is not enough data, the result still succeeds with null data and provenance.note explains it. Example: "What is driving revenue growth this year?". ${LIMITS_NOPART}`,
    args: {},
  },
  get_year_forecast: {
    description: `Forecast of total revenue for the current retail year (actualToDate, projectedTotal, low/high band, weekly points). This is an ESTIMATE from a single base year (see basisYear) using seasonal ratios, not a promise; the band is wide. partialPeriods is true because it covers the current retail year. When there is not enough data, the result succeeds with null data and provenance.note explains it. Example: "What is the forecast for year-end revenue?". ${LIMITS_NOPART}`,
    args: {},
  },
  get_pipeline_runs: {
    description: `History of data pipeline runs (task, status, start/finish time, bronze, silver, and quarantine row counts; bronze = silver + quarantine). last 1 to 50 (default 10). Aggregate numbers only, no row data or customer IDs. Examples: "Did the last pipeline run succeed?", "How many rows were rejected in the last run?".`,
    args: { last: `number of latest runs 1 to 50 (default 10)` },
  },
  get_data_quality: {
    description: `Data quality check results (checkName, status, expected, actual) for one run; without run_id it uses the latest run. Aggregate numbers only, no row data or customer IDs. Example: "Did any quality check fail?".`,
    args: { run_id: `run ID; empty means the latest run` },
  },
  get_rejects_by_reason: {
    description: `Breakdown of the rows rejected by the clean stage per reason for one pipeline run: bronze, silver, quarantine, and per reason the row count, share, quantity, and revenue. The run_id argument is optional (empty = the latest run that has a breakdown). Examples: "Why were 290 thousand rows rejected?", "Biggest rejection reason of the last run." Notes: each rejected row has exactly one reason, so rows can be summed across reasons. quarantine (the rejected-rows zone) already includes removed duplicates, and bronze = silver + quarantine (an example on the current data: 1,067,371 = 776,579 + 290,792; not a guarantee). quantity is a whole-number string without scale (e.g. "951648"); revenue is a 2-digit decimal string (GBP; can be negative for cancelled invoices). The breakdown only exists when the run recorded it: detailRecorded=false means an older run or a run with no rejections, which cannot be told apart, and empty reasons does not mean zero rejections. Aggregates only, no row data.`,
    args: { run_id: `pipeline run id; empty = the latest run that has a breakdown` },
  },
  get_churn_overview: {
    description: `Customer churn model summary (latest run): algorithm, snapshot date, test metrics (AUC, precision, recall, baseRate), number of customers scored, and the distribution of customers per risk band LOW/MEDIUM/HIGH with the average probability. No arguments. Examples: "How many customers are at high churn risk?", "How accurate is the churn model?" Notes: churn = no order within horizonDays (90) days after the snapshot date (asOf, the last day of data, 2011-12-09). avgProbability and the LOW/MEDIUM/HIGH bands are model PROBABILITIES, not certainty; no single customer can be concluded to be leaving. The metrics (auc, precision, recall at the threshold) belong to the model trained up to trainUntil and tested on the testFrom snapshot..; baseRate is the churn share of the test data, a benchmark for precision. The final scores use a model retrained on all labelled data, so the metrics are not exactly that model's. The data spans only about 2 years and the label window is right-censored; churn at snapshots after October is high because of the Christmas season. Aggregates only: no customer IDs or row data. If the model has never been trained, data is empty (null) with a note.`,
    args: {},
  },
  search: {
    description: `Search retail data documents: countries, top products (50 by revenue), the KPI summary, RFM segmentation, and pipeline status. Returns a list of ids to read with fetch. Examples: "Germany", "lantern", "85123A", "rfm", "pipeline". Aggregate numbers only, no Customer ID. Money in GBP; data 2009-12-01 to 2011-12-09 (the start and end are partial).`,
    args: { query: `keywords: a country name, a product code or name, or a topic (kpi, rfm, pipeline)` },
  },
  fetch: {
    description: `Fetch the full content of one document from the search results by id (e.g. country:Germany, product:85123A, overview:kpis, rfm:segments, pipeline:latest). text holds aggregate JSON; metadata describes the currency and data range.`,
    args: { id: `an id from the search results, e.g. country:Germany, product:85123A, overview:kpis` },
  },
  get_customer_clusters: {
    description: `Customer clusters (K-Means, latest run): the number of clusters k, the silhouette, and per cluster the label, number of customers, share, average recency, orders, revenue, and revenue share. No arguments. Examples: "Which customer segment contributes the most?", "How many customers are dormant?" Notes: K-Means over identified customers on standardised features (recency, number of orders, revenue) at the snapshot date asOf; k is chosen by silhouette (-1..1, higher means better separated). Labels (high_value, loyal, at_risk, new, occasional, dormant) come from RULES over the cluster averages, not a model finding, so two different clusters can have similar labels and labels can change between runs. avgRevenue is in GBP (£, decimal string). Sorted by revenueSharePct descending. Aggregates only: no customer IDs or row data. If the model has never been trained, data is empty (null) with a note.`,
    args: {},
  },
}
