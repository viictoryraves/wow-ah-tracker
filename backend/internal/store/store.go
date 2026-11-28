// Package store persists price snapshots in SQLite.
package store

import (
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/manuel/wow-ah-tracker/internal/poller"
	_ "modernc.org/sqlite"
)

type Store struct{ db *sql.DB }

const schema = `
CREATE TABLE IF NOT EXISTS snapshots (
	realm_id INTEGER NOT NULL,
	item_id  INTEGER NOT NULL,
	ts       INTEGER NOT NULL, -- unix seconds
	min      INTEGER NOT NULL,
	median   INTEGER NOT NULL,
	avg      INTEGER NOT NULL,
	quantity INTEGER NOT NULL,
	PRIMARY KEY (realm_id, item_id, ts)
);
CREATE INDEX IF NOT EXISTS snapshots_ts ON snapshots(ts);
CREATE TABLE IF NOT EXISTS items (
	id   INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	icon TEXT, -- NULL = not fetched yet, '' = fetched, the item has no icon
	vendor_sell INTEGER, -- what a vendor pays for one, in copper; NULL = not fetched yet, 0 = they do not buy it
	class_id INTEGER, -- the item's category (Armor, Trade Goods...); NULL = not fetched yet, -1 = it has none
	class_name TEXT
);
CREATE TABLE IF NOT EXISTS flows (
	house_id  INTEGER NOT NULL,
	item_id   INTEGER NOT NULL,
	ts        INTEGER NOT NULL, -- the snapshot the movement was measured at
	sold_low  INTEGER NOT NULL, -- units sold or cancelled that cannot have expired
	sold_high INTEGER NOT NULL, -- every unit that left (sold, cancelled or expired)
	sales     INTEGER NOT NULL, -- listings that vanished or shrank
	listed    INTEGER NOT NULL, -- units newly listed
	PRIMARY KEY (house_id, item_id, ts)
);
CREATE INDEX IF NOT EXISTS flows_ts ON flows(ts);
CREATE TABLE IF NOT EXISTS item_kinds (
	item_id   INTEGER PRIMARY KEY,
	commodity INTEGER NOT NULL -- 1 = sold by quantity at a unit price, 0 = one item per auction
);`

func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1) // SQLite: one writer, keep it simple
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	// NULL, not 0, for rows from before the value of what sold was recorded: they say nothing about prices.
	if err := addColumn(db, "flows", "sold_value_low", "INTEGER"); err != nil {
		db.Close()
		return nil, err
	}
	for _, col := range [][2]string{{"cheap_qty", "INTEGER"}, {"cheap_avg", "INTEGER"}, {"variants", "INTEGER"}} { // the cheap tier of a snapshot row
		if err := addColumn(db, "snapshots", col[0], col[1]); err != nil {
			db.Close()
			return nil, err
		}
	}
	for _, col := range [][2]string{{"icon", "TEXT"}, {"vendor_sell", "INTEGER"}, {"class_id", "INTEGER"}, {"class_name", "TEXT"}, {"name_es", "TEXT"}, {"class_name_es", "TEXT"}, {"tooltip", "TEXT"}, {"tooltip_es", "TEXT"}} {
		if err := addColumn(db, "items", col[0], col[1]); err != nil {
			db.Close()
			return nil, err
		}
	}
	return &Store{db: db}, nil
}

// addColumn upgrades databases created before a column existed.
func addColumn(db *sql.DB, table, column, typ string) error {
	rows, err := db.Query(`SELECT name FROM pragma_table_info('` + table + `')`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return err
		}
		if name == column {
			return nil
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	_, err = db.Exec(`ALTER TABLE ` + table + ` ADD COLUMN ` + column + ` ` + typ)
	return err
}

func (s *Store) Close() error { return s.db.Close() }

// SaveSnapshot stores one stats row per item for a realm at time ts.
// Saving the same (realm, item, ts) again replaces the previous row.
func (s *Store) SaveSnapshot(realmID int, ts time.Time, stats []poller.ItemStats) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare(`INSERT OR REPLACE INTO snapshots (realm_id,item_id,ts,min,median,avg,quantity,cheap_qty,cheap_avg,variants) VALUES (?,?,?,?,?,?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, st := range stats {
		if _, err := stmt.Exec(realmID, st.ItemID, ts.Unix(), st.Min, st.Median, st.Avg, st.Quantity, st.CheapQty, st.CheapAvg, st.Variants); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// HasSnapshot reports whether the house already has a snapshot stored for that moment.
func (s *Store) HasSnapshot(houseID int, ts time.Time) (bool, error) {
	var one int
	err := s.db.QueryRow(`SELECT 1 FROM snapshots WHERE realm_id = ? AND ts = ? LIMIT 1`, houseID, ts.Unix()).Scan(&one)
	if err == sql.ErrNoRows {
		return false, nil
	}
	return err == nil, err
}

// LatestSnapshot is the newest moment a house has prices for; ok is false when it has none.
func (s *Store) LatestSnapshot(houseID int) (at time.Time, ok bool, err error) {
	var ts sql.NullInt64
	if err := s.db.QueryRow(`SELECT MAX(ts) FROM snapshots WHERE realm_id = ?`, houseID).Scan(&ts); err != nil {
		return time.Time{}, false, err
	}
	if !ts.Valid {
		return time.Time{}, false, nil
	}
	return time.Unix(ts.Int64, 0).UTC(), true, nil
}

type Point struct {
	Time     time.Time `json:"time"`
	Min      int64     `json:"min"`
	Median   int64     `json:"median"`
	Avg      int64     `json:"avg"`
	Quantity int       `json:"quantity"`
}

// History returns an item's points on a realm since the given time, oldest first.
func (s *Store) History(realmID, itemID int, since time.Time) ([]Point, error) {
	rows, err := s.db.Query(`SELECT ts,min,median,avg,quantity FROM snapshots
		WHERE realm_id=? AND item_id=? AND ts>=? ORDER BY ts`, realmID, itemID, since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var pts []Point
	for rows.Next() {
		var p Point
		var ts int64
		if err := rows.Scan(&ts, &p.Min, &p.Median, &p.Avg, &p.Quantity); err != nil {
			return nil, err
		}
		p.Time = time.Unix(ts, 0).UTC()
		pts = append(pts, p)
	}
	return pts, rows.Err()
}

// DeleteOlderThan removes snapshots before cutoff and returns how many rows went.
func (s *Store) DeleteOlderThan(cutoff time.Time) (int64, error) {
	res, err := s.db.Exec(`DELETE FROM snapshots WHERE ts < ?`, cutoff.Unix())
	if err != nil {
		return 0, err
	}
	if _, err := s.db.Exec(`DELETE FROM flows WHERE ts < ?`, cutoff.Unix()); err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// DeleteAbove deletes the snapshot rows whose lowest price is above max copper, and returns how many.
func (s *Store) DeleteAbove(max int64) (int64, error) {
	res, err := s.db.Exec(`DELETE FROM snapshots WHERE min > ?`, max)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// SaveFlows stores how each item's listings moved in a house at snapshot time ts.
// Saving the same (house, item, ts) again replaces the previous row.
func (s *Store) SaveFlows(houseID int, ts time.Time, flows []poller.ItemFlow) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare(`INSERT OR REPLACE INTO flows (house_id,item_id,ts,sold_low,sold_high,sales,listed,sold_value_low) VALUES (?,?,?,?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, f := range flows {
		if _, err := stmt.Exec(houseID, f.ItemID, ts.Unix(), f.SoldLow, f.SoldHigh, f.Sales, f.Listed, f.SoldValueLow); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// FlowPoint is the movement of one item's listings between two snapshots.
type FlowPoint struct {
	Time     time.Time `json:"time"`
	SoldLow  int       `json:"soldLow"`
	SoldHigh int       `json:"soldHigh"`
	Sales    int       `json:"sales"`
	Listed   int       `json:"listed"`
}

// SalePrice is the price per unit at which an item's units left the market since the given time: what they
// were listed at, weighted by units (the SoldLow estimate, which leaves out listings that may simply have
// expired), and over how many units. Flows stored before their value was recorded are left out. It is 0
// over 0 units when nothing left.
func (s *Store) SalePrice(houseID, itemID int, since time.Time) (price int64, units int, err error) {
	var value int64
	err = s.db.QueryRow(`SELECT COALESCE(SUM(sold_value_low), 0), COALESCE(SUM(CASE WHEN sold_value_low IS NOT NULL THEN sold_low END), 0)
		FROM flows WHERE house_id = ? AND item_id = ? AND ts >= ?`, houseID, itemID, since.Unix()).Scan(&value, &units)
	if err != nil || units == 0 {
		return 0, 0, err
	}
	return (value + int64(units)/2) / int64(units), units, nil
}

// FlowHistory returns an item's flows in a house since the given time, oldest first.
func (s *Store) FlowHistory(houseID, itemID int, since time.Time) ([]FlowPoint, error) {
	rows, err := s.db.Query(`SELECT ts,sold_low,sold_high,sales,listed FROM flows
		WHERE house_id=? AND item_id=? AND ts>=? ORDER BY ts`, houseID, itemID, since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var pts []FlowPoint
	for rows.Next() {
		var p FlowPoint
		var ts int64
		if err := rows.Scan(&ts, &p.SoldLow, &p.SoldHigh, &p.Sales, &p.Listed); err != nil {
			return nil, err
		}
		p.Time = time.Unix(ts, 0).UTC()
		pts = append(pts, p)
	}
	return pts, rows.Err()
}

// SaveItem stores an item's name and icon URL ("" when it has none).
// RealmsWithData returns the realms that have at least one stored snapshot row.
func (s *Store) RealmsWithData() (map[int]bool, error) {
	rows, err := s.db.Query(`SELECT DISTINCT realm_id FROM snapshots`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int]bool{}
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

// SaveItem stores an item's name, icon URL ("" when it has none) and the price a
// vendor pays for one (0 when they do not buy it).
func (s *Store) SaveItem(id int, name, icon string, vendorSell int64) error {
	_, err := s.db.Exec(`INSERT OR REPLACE INTO items (id,name,icon,vendor_sell) VALUES (?,?,?,?)`, id, name, icon, vendorSell)
	return err
}

// SaveItemKinds records, per item, whether it is a commodity (true) or a single
// item per auction (false). Later calls replace earlier ones.
func (s *Store) SaveItemKinds(kinds map[int]bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	stmt, err := tx.Prepare(`INSERT OR REPLACE INTO item_kinds (item_id, commodity) VALUES (?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for id, commodity := range kinds {
		if _, err := stmt.Exec(id, commodity); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// ItemFacts are the item properties that change how to price it. A nil field is unknown.
type ItemFacts struct {
	VendorSell *int64 // what a vendor pays for one, in copper
	Commodity  *bool
}

func (s *Store) ItemFacts(id int) (ItemFacts, error) {
	var f ItemFacts
	var vendor sql.NullInt64
	err := s.db.QueryRow(`SELECT vendor_sell FROM items WHERE id = ?`, id).Scan(&vendor)
	if err != nil && err != sql.ErrNoRows {
		return f, err
	}
	if vendor.Valid {
		f.VendorSell = &vendor.Int64
	}
	var commodity bool
	switch err := s.db.QueryRow(`SELECT commodity FROM item_kinds WHERE item_id = ?`, id).Scan(&commodity); err {
	case nil:
		f.Commodity = &commodity
	case sql.ErrNoRows:
	default:
		return f, err
	}
	return f, nil
}

// ItemRef is what a list needs to show an item: its name and tooltip (in the language asked, English where there
// is no such text yet) and its icon URL ("" when it has none).
type ItemRef struct {
	Name    string
	Icon    string
	Tooltip string // what the game shows for the item, one line per row ("" when nothing)
}

// ItemRefs looks up the named items among ids. An id the store has no item record for is left out of the answer.
func (s *Store) ItemRefs(ids []int, lang string) (map[int]ItemRef, error) {
	out := map[int]ItemRef{}
	if len(ids) == 0 {
		return out, nil
	}
	name := "name"
	if lang == LangSpanish {
		name = "COALESCE(NULLIF(name_es, ''), name)"
	}
	marks := strings.TrimSuffix(strings.Repeat("?,", len(ids)), ",")
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	rows, err := s.db.Query(`SELECT id, `+name+`, COALESCE(icon, ''), `+tooltipColumn("", lang)+` FROM items WHERE id IN (`+marks+`)`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int
		var ref ItemRef
		if err := rows.Scan(&id, &ref.Name, &ref.Icon, &ref.Tooltip); err != nil {
			return nil, err
		}
		out[id] = ref
	}
	return out, rows.Err()
}

// ItemsMissingName lists up to limit item IDs that have prices but no complete
// item record yet (no name, or an icon, vendor price or category that was never fetched). The items worth
// the most on the market (lowest price x units listed) come first, so the dear and the popular ones show up
// in the lists long before the long tail does.
func (s *Store) ItemsMissingName(limit int) ([]int, error) {
	rows, err := s.db.Query(`SELECT item_id FROM snapshots
		WHERE item_id NOT IN (SELECT id FROM items WHERE icon IS NOT NULL AND vendor_sell IS NOT NULL AND class_id IS NOT NULL)
		GROUP BY item_id ORDER BY MAX(min * quantity) DESC, item_id LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

type ItemSummary struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Icon     string `json:"icon"`
	Min      int64  `json:"min"`
	Median   int64  `json:"median"`
	Quantity int    `json:"quantity"`
	// Tooltip is what the game shows for the item, one line per row ("" when it has nothing to show).
	Tooltip string `json:"tooltip"`
	// Units sold or cancelled (low) and every unit that left (high) since ItemQuery.Since.
	SoldLow  int `json:"soldLow"`
	SoldHigh int `json:"soldHigh"`
	// Current is false when the item is not on sale in the latest snapshot of the market: the price is then
	// the last one seen, not the lowest now.
	Current bool `json:"current"`
}

// SaveItemSpanish records the Spanish name of an item and of its category. Empty texts mean Blizzard
// has none: the item is then marked as done, so it is not asked for again, and shows in English.
func (s *Store) SaveItemSpanish(id int, name, className string) error {
	_, err := s.db.Exec(`UPDATE items SET name_es = ?, class_name_es = ? WHERE id = ?`, name, className, id)
	return err
}

// SaveItemTooltip records an item's tooltip in English and in Spanish (see blizzard.ItemInfo.Tooltip). Empty
// texts mean the item has nothing to show: it is then marked as done, so it is not asked for again.
func (s *Store) SaveItemTooltip(id int, tooltip, tooltipES string) error {
	_, err := s.db.Exec(`UPDATE items SET tooltip = ?, tooltip_es = ? WHERE id = ?`, tooltip, tooltipES, id)
	return err
}

// ItemsMissingTexts lists up to limit items that have prices and a record, but whose Spanish name or whose
// tooltip was never fetched (they were named before those existed).
func (s *Store) ItemsMissingTexts(limit int) ([]int, error) {
	rows, err := s.db.Query(`SELECT id FROM items
		WHERE (name_es IS NULL OR tooltip IS NULL) AND id IN (SELECT DISTINCT item_id FROM snapshots) LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// SaveItemClass records an item's category; classID -1 means the item has none.
func (s *Store) SaveItemClass(id, classID int, name string) error {
	_, err := s.db.Exec(`UPDATE items SET class_id = ?, class_name = ? WHERE id = ?`, classID, name, id)
	return err
}

// ItemQuery says which items to list. With a Query, items whose name contains it
// (case-insensitive) in name order; without one, a browse of what is on sale now,
// the most listed first. Class limits the result to one category (id 0 is valid).
type ItemQuery struct {
	Query string
	Class *int
	Limit int
	Lang  string    // "es" for Spanish names (English where there is none yet); anything else is English
	Sort  string    // "" for the default order, or SortPrice / SortSoldLow / SortSoldHigh
	Asc   bool      // with a Sort: lowest first instead of highest first
	Since time.Time // the sold sorts count the units sold since then
}

// LangSpanish asks for Spanish (Spain) texts; any other language is English.
const LangSpanish = "es"

// Orders a search can be sorted by, highest first unless ItemQuery.Asc says otherwise.
const (
	SortPrice    = "price"     // the lowest buyout now
	SortSoldLow  = "sold-low"  // units sold or cancelled recently that cannot have expired
	SortSoldHigh = "sold-high" // every unit that left recently
)

// tooltipColumn is the SQL for an item's tooltip in a language: the Spanish one when asked for Spanish (the English
// one while there is none yet), else the English one; "" when it was never fetched or the item has nothing to show.
// prefix is the table alias with its dot, or "".
func tooltipColumn(prefix, lang string) string {
	if lang == LangSpanish {
		return "COALESCE(NULLIF(" + prefix + "tooltip_es, ''), " + prefix + "tooltip, '')"
	}
	return "COALESCE(" + prefix + "tooltip, '')"
}

// SearchItems lists items that have prices in a market, each with its latest price.
func (s *Store) SearchItems(realmID int, q ItemQuery) ([]ItemSummary, error) {
	class := -2 // matches no item: -1 is the "no category" marker
	anyClass := 1
	if q.Class != nil {
		class, anyClass = *q.Class, 0
	}
	// The name shown, and what a typed name is matched against: both languages in Spanish, so English works too.
	name, match := "i.name", "i.name LIKE '%' || ?2 || '%'"
	if q.Lang == LangSpanish {
		name = "COALESCE(NULLIF(i.name_es, ''), i.name)"
		match = "(i.name LIKE '%' || ?2 || '%' OR COALESCE(i.name_es, '') LIKE '%' || ?2 || '%')"
	}
	browsing := 0
	order := name
	if q.Query == "" {
		browsing, order = 1, "sn.quantity DESC, "+name
	}
	dir := "DESC"
	if q.Asc {
		dir = "ASC"
	}
	switch q.Sort {
	case SortPrice:
		order = "on_sale DESC, sn.min " + dir + ", " + name // a price last seen earlier never outranks one on sale now, either way
	case SortSoldLow:
		order = "sold_low " + dir + ", " + name
	case SortSoldHigh:
		order = "sold_high " + dir + ", " + name
	}
	rows, err := s.db.Query(`
		SELECT i.id, `+name+`, COALESCE(i.icon, ''), sn.min, sn.median, sn.quantity, `+tooltipColumn("i.", q.Lang)+`,
		       (sn.ts = (SELECT MAX(ts) FROM snapshots WHERE realm_id = ?1)) AS on_sale,
		       (SELECT COALESCE(SUM(f.sold_low), 0) FROM flows f
		         WHERE f.house_id = ?1 AND f.item_id = i.id AND f.ts >= ?7) AS sold_low,
		       (SELECT COALESCE(SUM(f.sold_high), 0) FROM flows f
		         WHERE f.house_id = ?1 AND f.item_id = i.id AND f.ts >= ?7) AS sold_high
		FROM items i
		JOIN snapshots sn ON sn.item_id = i.id AND sn.realm_id = ?1
		WHERE `+match+`
		  AND (?4 = 1 OR i.class_id = ?5)
		  AND sn.ts = CASE WHEN ?6 = 1
		        THEN (SELECT MAX(ts) FROM snapshots WHERE realm_id = ?1)
		        ELSE (SELECT MAX(ts) FROM snapshots WHERE realm_id = ?1 AND item_id = i.id) END
		ORDER BY `+order+` LIMIT ?3`, realmID, q.Query, q.Limit, anyClass, class, browsing, q.Since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ItemSummary
	for rows.Next() {
		var it ItemSummary
		if err := rows.Scan(&it.ID, &it.Name, &it.Icon, &it.Min, &it.Median, &it.Quantity, &it.Tooltip, &it.Current, &it.SoldLow, &it.SoldHigh); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

// Opportunity is an item on sale now that looks worth buying: its cheap tier sells for less than its median
// price even after the auction house cut. The planner takes a closer look at these.
type Opportunity struct {
	ItemID    int
	Name      string
	Icon      string
	Min       int64
	Median    int64
	Quantity  int   // every unit listed
	TierUnits int   // units priced within a few percent of the lowest
	TierPrice int64 // their average price per unit
	Tooltip   string
}

// SoldPerDay is, for every item with measured sales in the house since the given time, how many units a day
// left the market: the cautious SoldLow count (which leaves out listings that may simply have expired) over the
// hours the house was measured, scaled to a day. Items with nothing measured are left out.
func (s *Store) SoldPerDay(houseID int, since time.Time) (map[int]float64, error) {
	var hours float64 // one flow moment per hourly gap between snapshots
	if err := s.db.QueryRow(`SELECT COUNT(DISTINCT ts) FROM flows WHERE house_id = ? AND ts >= ?`, houseID, since.Unix()).Scan(&hours); err != nil {
		return nil, err
	}
	out := map[int]float64{}
	if hours < 1 {
		return out, nil
	}
	rows, err := s.db.Query(`
		SELECT item_id, SUM(sold_low) * 24.0 / ?3
		FROM flows WHERE house_id = ?1 AND ts >= ?2
		GROUP BY item_id HAVING SUM(sold_low) > 0`, houseID, since.Unix(), hours)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int
		var v float64
		if err := rows.Scan(&id, &v); err != nil {
			return nil, err
		}
		out[id] = v
	}
	return out, rows.Err()
}

// InvestmentCandidates lists up to limit named items on sale in the market's latest snapshot whose cheap tier
// costs less than their median price after cutPercent, the ones with the most to gain (the profit per unit
// times the units of the tier) first. Only items whose listings are all one product count: when an item id is sold
// in several variants (random suffixes, quality versions) its lowest and its median price belong to different
// products. With only (even if empty), just those items; nil means any. Names come in
// Spanish when lang is "es" and the item has one.
func (s *Store) InvestmentCandidates(houseID int, cutPercent float64, lang string, only map[int]bool, limit int) ([]Opportunity, error) {
	name := "i.name"
	if lang == LangSpanish {
		name = "COALESCE(NULLIF(i.name_es, ''), i.name)"
	}
	rows, err := s.db.Query(`
		SELECT sn.item_id, `+name+`, COALESCE(i.icon, ''), sn.min, sn.median, sn.quantity, sn.cheap_qty, sn.cheap_avg, `+tooltipColumn("i.", lang)+`
		FROM snapshots sn JOIN items i ON i.id = sn.item_id
		WHERE sn.realm_id = ?1 AND sn.ts = (SELECT MAX(ts) FROM snapshots WHERE realm_id = ?1)
		  AND sn.cheap_qty > 0 AND sn.variants = 1 AND i.name <> ''
		  AND sn.median * (100 - ?2) / 100.0 > sn.cheap_avg
		ORDER BY (sn.median * (100 - ?2) / 100.0 - sn.cheap_avg) * sn.cheap_qty DESC, sn.item_id`, houseID, cutPercent)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Opportunity
	for rows.Next() && len(out) < limit {
		var o Opportunity
		if err := rows.Scan(&o.ItemID, &o.Name, &o.Icon, &o.Min, &o.Median, &o.Quantity, &o.TierUnits, &o.TierPrice, &o.Tooltip); err != nil {
			return nil, err
		}
		if only != nil && !only[o.ItemID] {
			continue // filtered here and not in SQL: the list is short, and a long IN (...) is not worth it
		}
		out = append(out, o)
	}
	return out, rows.Err()
}

// Category is an item category (Armor, Trade Goods, ...).
type Category struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	// Units sold or cancelled (low) and every unit that left (high) in the category since the given time.
	SoldLow  int `json:"soldLow"`
	SoldHigh int `json:"soldHigh"`
}

// Categories lists the categories of the items that have prices in a market, by name, with the
// units sold in each since the given time. Items whose category is not known yet are left out.
func (s *Store) Categories(realmID int, since time.Time, lang string) ([]Category, error) {
	// One entry per category even while only some of its items have a Spanish name: Spanish wins when any has it.
	name := "MAX(i.class_name)"
	if lang == LangSpanish {
		name = "COALESCE(MAX(NULLIF(i.class_name_es, '')), MAX(i.class_name))"
	}
	rows, err := s.db.Query(`
		SELECT i.class_id, `+name+` AS cname, COALESCE(SUM(f.sold_low), 0), COALESCE(SUM(f.sold_high), 0)
		FROM items i
		LEFT JOIN flows f ON f.item_id = i.id AND f.house_id = ?1 AND f.ts >= ?2
		WHERE i.class_id >= 0 AND i.class_name <> ''
		  AND EXISTS (SELECT 1 FROM snapshots sn WHERE sn.item_id = i.id AND sn.realm_id = ?1)
		GROUP BY i.class_id
		ORDER BY cname`, realmID, since.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Category
	for rows.Next() {
		var c Category
		if err := rows.Scan(&c.ID, &c.Name, &c.SoldLow, &c.SoldHigh); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
