# Twelve sector questions for The Crop Report

[Run a similar batch](BATCH.md) · [Copy the study plan](plan.json) · [Read the live archive](https://martinnormark.github.io/duke-crops/)

Three AI research agents used [Patronus AI’s FinanceBench sample](https://huggingface.co/datasets/PatronusAI/financebench/tree/e04404e3a97f69f79c14d42f24981a1c9c3bcd18) ([CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)) to develop new peer comparisons. Each study lists the numeric suffixes of its inspiration rows, which begin with `financebench_id_`. The 150-row sample supplied the question patterns. All figures come from SEC filings.

The [filing index](filings.csv) lists every input document, its SEC link and its estimated size. Each study uses one SubQ analysis of whole 10-K and 10-Q reports available through December 15, 2026. We selected recent reports first, targeting 2.72 million estimated filing tokens. The oldest period can vary by issuer. Input counts below come from the API for the analysis and selected editorial draft. They exclude unsuccessful calls and discarded drafts. The second call edits the analysis into a newspaper. The final articles include corrections after checking the drafts against the filings.

| Issue | Issuers | Filings | Analysis input | Editor input | FinanceBench IDs |
| --- | ---: | ---: | ---: | ---: | --- |
| [KeyCorp’s cash rose while its borrowing cushion shrank](https://martinnormark.github.io/duke-crops/issues/006-bank-liquidity.html) | 7 | 28 | 2,654,293 | 4,777 | 00807, 00882 |
| [Old claims turn two underwriting declines into gains](https://martinnormark.github.io/duke-crops/issues/007-insurance-reserves.html) | 8 | 34 | 2,586,135 | 3,829 | 00702, 04481 |
| [Duke’s cash gap nearly doubles, overtaking Xcel’s](https://martinnormark.github.io/duke-crops/issues/008-utility-funding.html) | 8 | 29 | 2,695,384 | 4,452 | 04854, 05718, 00552 |
| [Kilroy’s credit line buys two years of breathing room](https://martinnormark.github.io/duke-crops/issues/009-office-debt.html) | 7 | 46 | 2,668,986 | 4,128 | 01911, 00882, 00859 |
| [AbbVie’s growth drugs offset nearly four times Humira’s decline](https://martinnormark.github.io/duke-crops/issues/010-drug-sales.html) | 8 | 45 | 2,519,896 | 4,216 | 02416, 00724, 00956 |
| [Humana booked $8 billion more and kept less](https://martinnormark.github.io/duke-crops/issues/011-medical-costs.html) | 8 | 56 | 2,442,513 | 5,374 | 01226, 00720, 01487 |
| [Old warranties explain almost all of Tesla’s reserve growth](https://martinnormark.github.io/duke-crops/issues/012-auto-warranties.html) | 8 | 38 | 2,372,267 | 4,746 | 01226, 00678 |
| [ConocoPhillips covers payouts again as production falls](https://martinnormark.github.io/duke-crops/issues/013-oil-payouts.html) | 7 | 52 | 2,486,703 | 4,590 | 04854, 06272, 07966 |
| [M/I Homes loses its spring order momentum](https://martinnormark.github.io/duke-crops/issues/014-builder-incentives.html) | 9 | 57 | 2,572,350 | 6,387 | 00540, 00685 |
| [ServiceNow widened cash margins and diluted shareholders](https://martinnormark.github.io/duke-crops/issues/015-software-dilution.html) | 8 | 35 | 2,198,757 | 4,406 | 00591, 00438 |
| [Hershey’s margin jumps as sales volume falls](https://martinnormark.github.io/duke-crops/issues/016-food-pricing.html) | 10 | 55 | 2,519,682 | 4,565 | 01930, 04103, 10499 |
| [Saia’s cash rebound came mostly from spending less](https://martinnormark.github.io/duke-crops/issues/017-freight-cash.html) | 9 | 70 | 2,463,067 | 5,263 | 03620, 07966, 04854 |

Across 97 issuers and 545 filings, the twelve issues used 30,236,766 input tokens including editing.

### Liquidity Desk

Which regional banks rely most on contingent funding to cover uninsured deposits? Compare cash alone to cash plus incremental borrowing capacity over estimated uninsured deposits. Reconcile pledged collateral, public funds, mergers and overlapping facilities. Distinguish parent and bank liquidity.

CFG, FITB, HBAN, KEY, MTB, RF, ZION

### Underwriting Desk

Whose underwriting profits depend on prior-year reserve releases? Bridge reported combined ratios to current accident year excluding catastrophe losses. Look for ranking reversals. Align segments and earned premium denominators.

AFG, ALL, CB, CINF, HIG, PGR, TRV, WRB

### Utilities Desk

Which utilities have the widest funding gap after cash capex and common dividends? Reconcile operating cash shortfalls to borrowing, new equity and asset sales. Separate regulatory timing from structural needs. Avoid subsidiary double counting.

AEP, DUK, ED, EXC, NEE, SO, WEC, XEL

### Office Landlords

Which office landlords could cover the next 24 months of maturities with cash and committed undrawn lines? Check facility expirations, extensions, JV debt, swaps and tenant commitments. Quantify a 200bp refinancing shock on disclosed exposed balances only.

BXP, CUZ, DEI, HIW, KRC, SLG, VNO

### Patent Cliff Arithmetic

Which drugmakers have already replaced sales lost to generic or biosimilar competition? Match dollar declines to product gains. Separate acquisitions from launches, alliance revenue from partner sales, actual erosion from future expirations.

ABBV, AMGN, BMY, GILD, JNJ, LLY, MRK, PFE

### Health Insurance

Which health insurers kept premium growth ahead of medical costs? Bridge medical ratios to segment margins. Separate prior-year claims development only with matching denominators, and test mix, risk settlements and pharmacy effects.

CI, CNC, CVS, ELV, HUM, MOH, OSCR, UNH

### Auto warranties

Where are warranty payments outrunning accruals? Reconcile reserve changes, prior estimate revisions and claims. Scale provisions to vehicle revenue and reserves to trailing payments. Separate recalls and captive finance. Distinguish passenger, truck and RV fleet ages and terms.

F, GM, LCID, PCAR, RIVN, THO, TSLA, WGO

### Energy Cash Returns

Which oil producers funded dividends and repurchases from operating cash after drilling? Reconcile shortfalls to debt, asset sales and cash drawdowns. Separate acquisitions, working capital and hedges. Check realized commodity prices against volumes.

APA, COP, EOG, FANG, MTDR, OXY, PR

### Home Builders

Which builders traded home-sale margins for net orders? Compare incentives, buydowns, orders per community, cancellations, closing prices and inventory turns. Check conversion into deliveries, owned versus optioned lots and mortgage subsidiary effects.

DHI, KBH, LEN, LGIH, MHO, MTH, NVR, PHM, TOL

### Software Cash Watch

Whose free cash flow margin improved while shareholders were diluted? Compare operating cash less cash capex to revenue, deferred revenue changes, stock compensation, buybacks and split-adjusted shares. Check billing seasonality and loss-year anti-dilution.

ADBE, CRM, DDOG, NOW, SNOW, TEAM, WDAY, ZS

### Consumer Staples

Which food companies held pricing as volume weakened? Bridge organic sales into pricing and volume/mix, then compare gross margins and inventory days. Isolate acquisitions, currency and commodity hedges. Never equate volume/mix with units.

CAG, CPB, GIS, HRL, HSY, KHC, MDLZ, MKC, PEP, SJM

### Freight economics

Who kept more cash per dollar of freight revenue? Compare operating cash less gross cash capex as a percentage of sales. Explain operating ratio changes with ex-fuel yield, freight volumes and labor. Separate rail, LTL and truckload, leased equipment, disposals and working capital.

ARCB, CSX, JBHT, KNX, NSC, ODFL, SAIA, UNP, XPO
