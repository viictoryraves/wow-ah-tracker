# Functional specification

What the system does, from the user's point of view. Each requirement has an ID so it can be tracked, tested and
referenced in commits. For *how* it is built see the [design specification](design-specification.md).

**Status values:** ✅ implemented · 🟡 implemented with a known caveat · ⬜ planned

Keep this file in step with the code: when behaviour changes, change the requirement in the same commit and add a
line to the [revision history](#revision-history).

## 1. Purpose and scope

Track the **auction house price history of World of Warcraft: Forever** on **EU** and help decide whether it is a
good moment to buy or sell an item, taking the auction house cut into account.

- **In scope:** WoW Forever, one region at a time (EU by default), the PvP ruleset by default (others optional),
  hourly price history, sales-volume estimates, buy/sell advice, a web app, and a macOS background daemon.
- **Out of scope:** other WoW versions (Retail, Classic Era, Anniversary, Progression), player or character data,
  inventory, posting or buying auctions, accounts and logins, advertising or paid features (forbidden by Blizzard's
  API terms).

## 2. Users and glossary

One user: a Forever player on a Mac who wants to watch prices.

| Term | Meaning |
|---|---|
| **Ruleset** | A Forever game mode: PvP, Normal, Roleplay, Roleplay PvP. Forever has no realms; this takes their place. |
| **House** | One auction house of a ruleset and faction: Alliance, Horde or Blackwater (the cross-faction house). Each is a separate market. |
| **Market** | A house, identified by Blizzard's house ID (for example 110 = PvP Alliance). |
| **Snapshot** | The state of a house at the moment Blizzard published it, reduced to per-item statistics. |
| **Commodity** | A stackable good sold by quantity at a unit price (cloth, ore, herbs). Other items are one per auction. |
| **Cut** | The share of a sale the house keeps (5% Alliance and Horde, 15% Blackwater). |
| **Deposit** | A fee paid when listing, refunded if the item sells. |
| **Flow** | How an item's listings moved between two snapshots: units sold, listings sold, units newly listed. |

## 3. Functional requirements

### 3.1 Data collection

| ID | Requirement | Status |
|---|---|---|
| FR-1.1 | The daemon reads every tracked house from Blizzard's official API: its regular listings and its commodity listings. | ✅ |
| FR-1.2 | Regular and commodity listings of a house are merged into one snapshot. Commodity prices are per unit. | ✅ |
| FR-1.3 | A snapshot is stored under the time Blizzard published it, once per publication. Storing the same moment again replaces it. | ✅ |
| FR-1.4 | For each item and snapshot the system stores the lowest unit price, the quantity-weighted median, the average and the units listed. Listings without a buyout are ignored. | ✅ |
| FR-1.5 | Data is not downloaded again while Blizzard reports it unchanged. | ✅ |
| FR-1.6 | Polling follows Blizzard's hourly publication: the next one is expected an hour after the last, the daemon sleeps until shortly before it, checks every few seconds until every house has the new data, and otherwise checks once a minute. If a publication is more than 10 minutes late it stops polling quickly. | ✅ |
| FR-1.7 | A ruleset whose houses return no data is checked again every hour and reported once in the log. | ✅ |
| FR-1.8 | One failing house never prevents the others from being stored. | ✅ |
| FR-1.9 | Snapshots older than the retention period (30 days, never more) are deleted automatically. | ✅ |
| FR-1.10 | Item names, icons, vendor prices, categories and kinds (commodity or single) are looked up in the background, in batches, without delaying polling. Names and categories are kept in English and in Spanish (Spain), from the same Blizzard request; items named before Spanish or the tooltips existed are backfilled in the background. Items Blizzard has no record of are left alone for a day instead of being asked about every round, so they cannot hold up the others. | ✅ |
| FR-1.11 | Which rulesets are tracked is configurable; PvP is the default because each ruleset adds about 20,000 stored rows per hour. | ✅ |
| FR-1.12 | The house IDs of each ruleset come from a fixed mapping inferred from live data, because Blizzard does not say which house belongs to which ruleset. PvP and Normal are well supported, Roleplay and Roleplay PvP less so. | 🟡 |

### 3.2 Prices and history

| ID | Requirement | Status |
|---|---|---|
| FR-2.1 | The user can see the price history of an item in a market over 24 hours (default), 7 days or 30 days. | ✅ |
| FR-2.2 | The chart shows the lowest price and the median price, labels the time axis with times of day for spans under two days and dates otherwise, and marks each snapshot (up to 72). | ✅ |
| FR-2.3 | The user can read the exact values of any snapshot by hovering, tapping, or with the arrow, Home and End keys; the latest is shown by default. | ✅ |
| FR-2.4 | The chart has a text description for screen readers. | ✅ |
| FR-2.5 | Prices are written as gold, silver and copper, the way the game counts them: 100 copper make a silver and 100 silver a gold, so silver and copper never show 100 or more. A price is rounded to a whole copper, a loss is written with its sign in front, and zero parts are left out. Counts and gold are written with the language's digit grouping. | ✅ |
| FR-2.6 | Each house is its own market: Alliance, Horde and Blackwater prices are never mixed. | ✅ |
| FR-2.7 | A listing priced above 214,748g 36s 47c, the most a character can hold, is not a price: nobody can pay it, and players park an item at the highest price the auction house accepts (9,999,999g 99s 99c) to keep it out of reach. Such listings count neither in the prices and quantities nor, when they disappear, as sales; ones stored earlier are deleted. | ✅ |

### 3.3 Search, browse and navigation

| ID | Requirement | Status |
|---|---|---|
| FR-3.1 | The user can search items by name. The search starts by itself shortly after typing stops (once two letters are typed), or on pressing Search. A slow answer to an older search never replaces a newer one. | ✅ |
| FR-3.2 | The user can pick a **ruleset** (shown only when more than one is tracked) and a **faction** (shown when a ruleset has more than one house with data). | ✅ |
| FR-3.3 | The user can pick an item **category** (Armor, Trade Goods, Consumable, …). A category alone browses what is on sale in it, most listed first (up to 50); with a name it narrows the search (up to 20). | ✅ |
| FR-3.4 | Changing the faction searches the new house and keeps the category if that house sells it. | ✅ |
| FR-3.5 | Results are a table with the item (icon and name) and three values: the lowest price and the units sold in the last 7 days as a low and a high estimate (see 3.5). Picking an item shows its details. | ✅ |
| FR-3.9 | Each of the three value headers (**Price**, **Sold low**, **Sold high**) sorts the results, and shows its direction with an arrow (▲ lowest first, ▼ highest first). The first click starts at the column's usual end (Price lowest first; the units sold highest first), a second click reverses it and a third returns to the default order (by name, or most listed when browsing). The server sorts before limiting, so the list holds the best 20 or 50 items, not a reordering of the default ones. | ✅ |
| FR-3.10 | Before anything is searched the page shows a **front page**: a welcome and one shortcut per category of the market, ranked by units sold in the last 7 days and showing that figure. A shortcut browses the category. It gives way to the results as soon as there are some. | ✅ |
| FR-3.11 | An open item's details can be closed with a Close button, the Escape key (not while typing in a field) or a click anywhere outside them. Clicking another item switches to it instead. Focus returns to the item after Close or Escape, and stays where the user clicked after an outside click. On wide screens the details panel scrolls on its own when taller than the window, so it never depends on the results list reaching its end. | ✅ |
| FR-3.12 | Prices are shown as WoW currency, each amount followed by its gold, silver or copper coin icon (a zero part is left out); screen readers still hear g, s and c. Gold is worth 100 silver, and silver 100 copper. | ✅ |
| FR-3.13 | The main header (the page title) is a link that returns to the front page: it clears the search, category, sort and open item and keeps the chosen market. | ✅ |
| FR-3.14 | The page has its own emblem, shown beside the title and as the browser tab icon. It is original artwork, not a Blizzard or WoW mark. | ✅ |
| FR-3.15 | Item and category names can be served in Spanish (Spain) on request. A search then matches the Spanish and the English name, and an item with no Spanish name yet keeps its English one. | ✅ |
| FR-3.16 | The whole page can be used in **English or Spanish (Spain)**: labels, messages, insights, demand text, chart text and notes, plus numbers, percentages ("12,3 %"), dates and times, and the coin letters (oro, plata, cobre). A two-button toggle in the header shows both languages, each named in itself, and marks the current one. The first visit follows the browser (any Spanish gives Spanish, anything else English); a choice is remembered and wins afterwards. Changing language reloads the item and category names without closing the open item, and sets the page language and title. | ✅ |
| FR-3.17 | An item that was not on sale in the market's latest snapshot is marked "Not listed now", its price is called the "Last price seen" and not the lowest now, and a price sort lists the items on sale before it. | ✅ |
| FR-3.18 | Names are looked up for the items worth the most on the market first (lowest price × units listed), so the dear and the popular items appear in the lists before the long tail. | ✅ |
| FR-3.19 | Every item in a search or browse result, in the investment plan and in the inventory comes with its **tooltip**: the lines the game shows when the item is hovered, in the game's own order and wording and in Spanish (Spain) on request: binding and uniqueness, slot and type, damage and speed or armor, stats, charges and durability, requirements, the crafting reagent mark, the use and equip effects and the description. Lines come from Blizzard's static data and are kept with the item's name; an item with nothing to show has an empty tooltip. | ✅ |
| FR-3.20 | Hovering an item in a result list, in the investment plan or in the inventory shows its tooltip in a box in the style of the game (the item's name, then one line per row). Keyboard users get it when the item has the focus. Escape puts it away without closing the item window, it never gets in the way of a click, and an item with nothing to show has no box. | ✅ |
| FR-3.6 | The ruleset, faction, search, category, sort order and item are kept in the address, so a view can be shared and reloaded. An unknown market falls back to the first one. | ✅ |
| FR-3.7 | Loading, empty and error states are shown; the page says when no market has data yet. | ✅ |
| FR-3.8 | Keyboard focus moves to the item heading when an item is picked. | ✅ |

### 3.4 Insights and advice

All figures are per unit, in copper, net of the cut where stated.

| ID | Requirement | Status |
|---|---|---|
| FR-4.1 | Show the **market value** (typical price), the lowest price against it, how cheap the lowest is compared with the recent window, the 1 and 7 day change, and the supply against its average. | ✅ |
| FR-4.2 | Show what the seller receives after the cut at the market value, the **break-even** listing price for someone who buys at the lowest, and the **flip margin**. | ✅ |
| FR-4.3 | Give a verdict: *good time to buy* (flip margin ≥ 10% and cheaper than ≥ 70% of the window), *good time to sell* (lowest ≥ 10% above market and cheaper than ≤ 30%), *fair price*, or *not enough history yet* (fewer than 24 snapshots). | ✅ |
| FR-4.4 | For commodities advise **matching the lowest price** (undercutting only loses money: orders fill cheapest first and a tie sells the newest first). For other items advise pricing **near the market**, not the lowest listing. | ✅ |
| FR-4.5 | Show the **vendor price** and warn when a vendor would pay more than the net at the advised price. | ✅ |
| FR-4.6 | Show **deposit estimates** for 2, 8 and 24 hours (vendor price × deposit rate per 2 hours, at least 1 copper), labelled as an unconfirmed estimate. | 🟡 |
| FR-4.7 | Note that gold from sales arrives by mail, up to about an hour later. | ✅ |
| FR-4.8 | Insights are omitted, not wrong, when there is no data for the item. | ✅ |

### 3.5 Sales volume and demand

Blizzard publishes no sales and no buyers, so these are **estimates** from listings that disappeared between snapshots.

| ID | Requirement | Status |
|---|---|---|
| FR-5.1 | Between two snapshots of a house, store per item: units sold (low and high estimate), listings sold and units newly listed. | ✅ |
| FR-5.2 | The *low* estimate counts only listings that vanished with more time left than the snapshots are apart (so they cannot have expired) plus stacks that shrank; the *high* estimate counts everything that left. | ✅ |
| FR-5.3 | Snapshots more than 12 hours apart, and the first snapshot after a restart, produce no sales figures. | ✅ |
| FR-5.4 | Show units sold per day (as a range), days of supply, listings sold, units newly listed, and a demand level over the last 7 days: high (≥ 30% of the stock sold per day), medium (≥ 10%), low, or "not enough data yet" (under 3 observed hours). | ✅ |
| FR-5.5 | Before any sales could be observed the page says it is still measuring, instead of showing zeros. | ✅ |
| FR-5.6 | The page states that sales and buyers are estimates and that cancelled and relisted auctions count as sales. | ✅ |
| FR-5.7 | Buyers are not identifiable and are never shown. | ✅ |

### 3.6 Auction house rules

| ID | Requirement | Status |
|---|---|---|
| FR-6.1 | The cut and deposit rate of each house are read from the game's client data table for the newest Forever build (via wago.tools) at start-up and every 24 hours. | ✅ |
| FR-6.2 | A change in a rate is logged with its old and new value. | ✅ |
| FR-6.3 | If that source is unreachable or does not know a house, configured values are used (cut 5% / 15%, deposit rate 5 / 25). The last known rates are kept after a failed check. | ✅ |
| FR-6.4 | The live rates can be switched off. | ✅ |

### 3.7 Freshness and notifications

| ID | Requirement | Status |
|---|---|---|
| FR-7.1 | The top of the page says when the selected market's prices were last updated (clock time and how long ago). | ✅ |
| FR-7.2 | The page checks every 30 seconds; when a newer snapshot exists it reloads the results, the selected item's history and insights and the categories, keeping the selection, the chosen range and keyboard focus. | ✅ |
| FR-7.3 | A failed check is silent; the label is simply absent. | ✅ |
| FR-7.4 | Each time new prices are stored the user gets one **macOS notification**: the houses updated, the item count and, when comparable, the estimated units sold. The houses of one hourly burst are merged into one notification. | ✅ |
| FR-7.5 | Restarting the daemon does not produce a notification for data that was already stored. | ✅ |
| FR-7.6 | Notifications can be switched off. Every notification sent is written to the log. | ✅ |

### 3.8 Operation

| ID | Requirement | Status |
|---|---|---|
| FR-8.1 | One script builds the server and installs it as a macOS background service that starts at login and restarts if it stops. Another removes it and keeps the data. | ✅ |
| FR-8.2 | Reinstalling waits for the old service to unload and retries loading, so it cannot leave nothing running. | ✅ |
| FR-8.3 | The user can check that it is running (service state, log, API answer) with the commands in the README. | ✅ |
| FR-8.4 | An existing database is upgraded in place when new columns or tables are needed. | ✅ |
| FR-8.5 | The server also serves the JSON API used by the web app. | ✅ |

### 3.9 Investment planner

| ID | Requirement | Status |
|---|---|---|
| FR-9.1 | The front page has an **investment planner**: the user types an amount in **gold, silver and copper** (three fields, whole numbers, any of them can be left empty; silver or copper over 99 simply carry over, so 150 silver is 1g 50s) and gets up to ten items **in high demand** to buy with it in the market on screen. The amount must be at least one copper and at most 214,748g 36s 47c, what a character can hold; anything else is refused with a message. | ✅ |
| FR-9.2 | For each item the planner shows how many units the market takes a day, what to **buy** (units and the average price paid), what to **sell** it at, what it costs, what it earns, the return and the risk. Picking an item opens its details. | ✅ |
| FR-9.3 | **The auction house cut is taken into account** (5%, or 15% at Blackwater, or the house's own rate): the profit is what is left after it, and an item that would not earn after the cut is not offered. A return under 5% is not worth the trouble and is left out. | ✅ |
| FR-9.4 | Units are bought from the item's **cheap tier**, the listings within 10% of the lowest price, at their average price. The number to buy is limited by what that tier holds, by what the market sells in two days once the stock listed ahead of a new listing has sold, and by 30% of the budget in one item (one unit is always allowed if the budget covers it). Money that cannot be placed is reported as left over. | ✅ |
| FR-9.5 | The price to sell at is **where units really left the market** (the value of the units that vanished and could not have expired, per unit), and never more than the usual asking price (the median of the hourly medians): what sellers ask is not what buyers pay. An item needs at least 5 such units, 6 hourly snapshots and 3 hours of measured sales to be considered. | ✅ |
| FR-9.6 | The **risk** is a percentage, also written as Low (under 15%), Medium (under 35%) or High. It combines how often the market paid less than the break-even price in the history (the price that gives back the cost after the cut; smoothed, so a short history is never a sure thing) and how long selling takes (days to sell, which count the stock ahead; 30 days would be certain). The days to sell are shown on hover. | ✅ |
| FR-9.7 | The best items by return adjusted for risk come first. The plan says what it spends, what it earns after the cut, the return and what is left over, and states that it is an estimate, not advice, that deposits are not counted and that prices move. | ✅ |
| FR-9.8 | The planner follows the page language (names, labels, numbers) and starts over when the market changes. When nothing qualifies it says so and why it may be early. | ✅ |
| FR-9.9 | **Only items in high demand are planned**, and high demand means **more than 10,000 units sold a day** (not exactly 10,000), by the cautious count that leaves out listings that may have expired (the figure shown as units sold a day). By that count about 1.5% of the items qualify (110 of 7,210 in the Alliance PvP market at the time of writing), mostly cheap ammunition, fish and other trade goods. The shortlist the planner studies is limited to those items, so slower ones cannot crowd them out. | ✅ |
| FR-9.10 | **Items sold in several variants are left out.** One item id can be many products (random suffixes, quality versions; about half of the regular items, holding 42% of their listings): the lowest price and the typical price then belong to different products, which looks like a huge flip and is not one. Commodities are always one product. | ✅ |

### 3.10 Pro mode: technical analysis

| ID | Requirement | Status |
|---|---|---|
| FR-10.1 | The **RSI** (relative strength index, Wilder's, 14 hourly snapshots) of an item's median price is read from its last 7 days, from 0 (the price only fell) to 100 (it only rose). At or below **30** the item is **oversold**, at or above **70 overbought**, otherwise neutral. It needs 28 snapshots (about a day) to settle. | ✅ |
| FR-10.2 | The **volume indicator** is the ratio of the units sold per hour in the last 24 hours to the units sold per hour in the days before (the cautious count, which leaves out listings that may have expired; snapshot gaps are accounted for in the hours). 1 is the average, 2 is double. It needs 12 hours of measured sales in the last day and 24 hours before it. The volume **confirms** a move when the ratio is 1 or more. | ✅ |
| FR-10.3 | The **signal** is **buy** when the item is oversold and the volume confirms it, **sell** when it is overbought and the volume confirms it, **hold** otherwise (an extreme on thin trading is not acted on), and **unknown** when either indicator cannot be computed yet. | ✅ |
| FR-10.4 | An item's insights always carry its technical reading (RSI, zone, volume ratio, whether it confirms, signal); the interface shows it in pro mode. | ✅ |
| FR-10.5 | The investment plan in **pro mode** keeps only the items that pass every rule of FR-9 **and** have a buy signal, and gives each pick the reading behind it. The standard plan ignores technical analysis. An unknown mode is rejected. | ✅ |
| FR-10.6 | A **Pro** switch in the **investment planner** card turns pro mode on or off, at any time and without reloading. It is off at first and the choice is remembered for the next visit. The item window's technical signal and the inventory's advice follow the same switch. | ✅ |
| FR-10.7 | In pro mode the item window's headline recommendation is the **technical signal** (buy signal, sell signal, hold: no signal, or no signal yet) in place of the usual verdict, with a technical analysis section: the RSI with its zone (oversold, neutral or overbought), the volume against its average and a plain explanation of the rule. Anything not known yet reads n/a. | ✅ |
| FR-10.8 | In pro mode the investment planner asks for the pro plan: it lists only items with a buy signal, adds the **RSI** and **volume** of each (the zone and whether the volume is above or below its average on hover) and reminds that technical analysis describes the past. When no item has a buy signal it says so and why. Turning pro mode on or off asks again for the plan on screen. | ✅ |

### 3.11 Inventory

| ID | Requirement | Status |
|---|---|---|
| FR-11.1 | Given a market and up to 100 item ids, the server answers for each one, in the order asked and without repeats, its name (in the language asked) and icon and what the market says about it now: the same insights as the item window, net of the auction house cut. An item with no record or no prices in that market is still listed, without insights. The server stores nothing about who asks. Bad ids, too many of them, an unknown market or language are rejected. | ✅ |
| FR-11.2 | The front page has an **Inventory** card listing what was bought in the open market: the item, the quantity, the price paid for each, what each would fetch now **after the auction house cut** (the item window's price worth asking, less the cut), the profit or loss with its return, and advice (the usual verdict, or the technical signal in pro mode). Picking the item opens its details. | ✅ |
| FR-11.3 | A summary adds up what was paid, what it is worth now and the profit with its return. A purchase with no price in this market shows n/a and is left out of the totals, and the card says so. The figures are estimates: deposits are not counted and prices change. | ✅ |
| FR-11.4 | The item window has an **Add to inventory** button that opens a small form: the quantity and the price paid for each, in gold, silver and copper. It offers one unit at the lowest price now. A quantity that is not a whole number from 1 to 10,000,000, or a price of nothing, that is not whole or that no character could hold, is refused with a message. After adding it confirms what was added. | ✅ |
| FR-11.5 | A purchase's quantity can be changed in place (kept when the field is left or Enter is pressed; text that makes no sense goes back to what it was) and a purchase can be removed. Two purchases of the same item stay as two entries, since they cost different prices. Each market keeps its own. | ✅ |
| FR-11.6 | The inventory is kept **in the visitor's browser only** (and per browser: it is not shared between browsers or devices, and goes if the site data is cleared). Nothing about it is stored on the server; the only thing sent is the ids of the items to be valued (FR-11.1). Entries that make no sense in what was saved are dropped. | ✅ |

## 4. Non-functional requirements

| ID | Requirement | Status |
|---|---|---|
| NFR-1 | **Blizzard terms.** Data is kept at most 30 days; the Blizzard client secret is never committed or shown; the app is free, shows no advertising and carries Blizzard attribution and a not-affiliated statement; the API rate limit (36,000 requests an hour) is respected. | ✅ |
| NFR-2 | **Privacy.** No personal data is collected or stored on the server; there are no accounts. What a visitor keeps (the language, pro mode and the inventory) stays in their own browser. | ✅ |
| NFR-3 | **Accessibility.** Controls have labels, targets are at least 44 px, focus is visible, colour is never the only cue, and the chart is described in text. Light and dark themes follow the system setting. | ✅ |
| NFR-4 | **Responsiveness.** The layout works from phone width to desktop. | ✅ |
| NFR-5 | **Resilience.** Network failures leave the last good data in place and never crash the daemon. | ✅ |
| NFR-6 | **Efficiency.** Unchanged data costs a conditional request with an empty answer; the daily rates check costs two small requests. | ✅ |
| NFR-7 | **Quality.** Behaviour is specified by automated tests written before the code; all tests pass before a commit. | ✅ |

## 5. Known limitations and open questions

- Only the **current** auction house is available from Blizzard: gaps while the Mac sleeps cannot be filled.
- **Sales volume is an estimate.** Cancel-and-relist counts as a sale; the low estimate can be zero while the high one is large.
- **Deposit formula** is the Classic rule and is unconfirmed for Forever.
- **Prices of items sold in several variants are blended.** One item id covers every random suffix and quality version, so for about half of the regular items the lowest price, the median and the market value mix different products. The planner leaves those items out (FR-9.10); the rest of the app still shows them as one price. Tracking each variant separately would need a different data model.
- **The inventory is per browser.** It lives in the browser's own storage, so it is not shared between browsers or devices and is lost if the site data is cleared; there is no export. It records purchases, not sales: selling means changing the quantity or removing the purchase, and no realised profit is kept.
- **The planner is an estimate.** Blizzard publishes no sales, so the sale price comes from listings that vanished (cancel-and-relist noise remains); the price ladder is summarised by the cheap tier, so buying beyond it, or in a thin market, moves the price; the stock ahead of a new listing is taken as half of what is listed; and past prices do not promise the next ones. Right after an upgrade it needs an hour or two to measure sale prices. It places only what the cheap tier and two days of sales can absorb, and the items that sell more than 10,000 a day are cheap (copper to a few silver each): about 24g of the Alliance PvP market at the time of writing, so a large budget is mostly left over.
- **Ruleset to house mapping** is inferred (FR-1.12).
- **Roleplay and Roleplay PvP** are lightly verified.
- **Region:** EU is the tested region; others should work but are untested.
- The daemon and notifications are **macOS only**.

## 6. Traceability

| Area | Requirements | Main code | Tests |
|---|---|---|---|
| Collection and schedule | FR-1.* | `ingest`, `blizzard`, `poller`, `config` | `ingest_test.go`, `client_test.go`, `reduce_test.go` |
| Storage | FR-1.3, 1.9, 8.4 | `store` | `store_test.go` |
| Search, history, status | FR-2.*, 3.*, 7.1 | `api`, `App.tsx`, `PriceChart.tsx` | `api_test.go`, `App.test.tsx`, `PriceChart.test.tsx` |
| Insights and advice | FR-4.* | `insights`, `InsightsPanel.tsx` | `insights_test.go`, `InsightsPanel.test.tsx` |
| Sales and demand | FR-5.* | `poller/flow.go`, `insights/demand.go` | `flow_test.go`, `demand_test.go` |
| House rules | FR-6.* | `rates` | `rates_test.go` |
| Notifications | FR-7.4–7.6 | `notify` | `notify_test.go` |
| Investment planner | FR-9.* | `invest`, `api` (`/api/plan`), `poller` (cheap tier, flow value), `InvestmentPlanner.tsx` | `invest_test.go`, `api_test.go`, `reduce_test.go`, `flow_test.go`, `InvestmentPlanner.test.tsx` |
| Inventory | FR-11.* | `api` (`/api/valuation`), `store` (`ItemRefs`), `Inventory.tsx`, `AddToInventory.tsx`, `holdings.ts`, `coins.ts`, `CoinInputs.tsx`, `advice.ts` | `api_test.go`, `store_test.go`, `Inventory.test.tsx`, `AddToInventory.test.tsx`, `holdings.test.ts`, `coins.test.ts`, `advice.test.ts`, `App.test.tsx` |
| Pro mode | FR-10.* | `technical`, `api` (`/api/items/{id}/insights`, `/api/plan?mode=pro`), `ProSwitch.tsx`, `pro.ts`, `InsightsPanel.tsx`, `InvestmentPlanner.tsx` | `technical_test.go`, `api_test.go`, `ProSwitch.test.tsx`, `pro.test.ts`, `InsightsPanel.test.tsx`, `InvestmentPlanner.test.tsx`, `App.test.tsx` |
| Operations | FR-8.* | `scripts/`, `cmd/server` | manual (see README) |

## Revision history

| Date | Change |
|---|---|
| 2026-11-21 | First version, describing everything implemented to date: collection on Blizzard's schedule, history, search and categories, insights, sales volume, live house rates, notifications and the last-update label with automatic refresh. |
| 2026-11-21 | Added the investment planner (FR-9.*): budget in, up to ten items to buy with units, buy and sell prices after the cut, profit, return and risk. |
| 2026-11-28 | Added the valuation of a list of items (FR-11.1), the base of the inventory. |
| 2026-11-28 | Added the inventory (FR-11.2 to 11.6): what was bought and at what price, valued after the cut, kept in the browser. |
| 2026-11-28 | Added the item tooltip (FR-3.19) to the data and the lists, and its box on hover (FR-3.20). |
| 2026-11-28 | Added technical analysis (FR-10.*): RSI and volume signals (buy, sell, hold) in the insights and in the plan's pro mode, with a Pro switch in the investment planner. |
