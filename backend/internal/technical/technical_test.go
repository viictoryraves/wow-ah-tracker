package technical

import (
	"math"
	"testing"
	"time"

	"github.com/manuel/wow-ah-tracker/internal/store"
)

var t0 = time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)

func near(a, b, tol float64) bool { return math.Abs(a-b) <= tol }

// The textbook example (Wilder's smoothing, 14 periods): the first RSI is 70.46, the second 66.25 and the
// last 37.79 (published sheets that round the averages to two decimals show 70.53 for the first).
var textbookCloses = []float64{
	44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00,
	46.03, 46.41, 46.22, 45.64, 46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57, 43.42, 42.66, 43.13,
}

func TestRSIMatchesTheTextbookExample(t *testing.T) {
	for _, c := range []struct {
		n    int // prices used
		want float64
	}{{15, 70.46}, {16, 66.25}, {len(textbookCloses), 37.79}} {
		got, ok := rsi(textbookCloses[:c.n], 14)
		if !ok || !near(got, c.want, 0.01) {
			t.Errorf("RSI over %d prices = %.2f (ok=%v), want %.2f", c.n, got, ok, c.want)
		}
	}
}

func TestRSIOfAShortSeriesByHand(t *testing.T) {
	// period 2 over 10,12,11: changes +2 and -1, so average gain 1 and average loss 0.5: RS 2, RSI 66.67
	if got, ok := rsi([]float64{10, 12, 11}, 2); !ok || !near(got, 66.67, 0.01) {
		t.Errorf("RSI = %.2f (ok=%v), want 66.67", got, ok)
	}
	// one more price, smoothed: gain (1*1+0)/2 = 0.5, loss (0.5*1+2)/2 = 1.25 after a fall of 2: RS 0.4, RSI 28.57
	if got, ok := rsi([]float64{10, 12, 11, 9}, 2); !ok || !near(got, 28.57, 0.01) {
		t.Errorf("RSI = %.2f (ok=%v), want 28.57", got, ok)
	}
}

func TestRSIOfARiseAFallAndAFlatLine(t *testing.T) {
	up := []float64{1, 2, 3, 4, 5, 6}
	down := []float64{6, 5, 4, 3, 2, 1}
	flat := []float64{5, 5, 5, 5, 5, 5}
	for _, c := range []struct {
		name   string
		prices []float64
		want   float64
	}{{"only rises", up, 100}, {"only falls", down, 0}, {"no movement", flat, 50}} {
		if got, ok := rsi(c.prices, 3); !ok || got != c.want {
			t.Errorf("%s: RSI = %v (ok=%v), want %v", c.name, got, ok, c.want)
		}
	}
}

func TestRSINeedsOneMorePriceThanThePeriod(t *testing.T) {
	if _, ok := rsi([]float64{1, 2, 3}, 3); ok {
		t.Error("3 prices are only 2 changes: not enough for a period of 3")
	}
	if _, ok := rsi([]float64{1, 2, 3, 4}, 3); !ok {
		t.Error("4 prices are 3 changes: enough for a period of 3")
	}
}

// hourly returns n snapshots one hour apart, the last one at t0, with the median price given by price(i)
// (i = 0 is the oldest).
func hourly(n int, price func(i int) int64) []store.Point {
	pts := make([]store.Point, n)
	for i := range pts {
		p := price(i)
		pts[i] = store.Point{Time: t0.Add(-time.Duration(n-1-i) * time.Hour), Min: p, Median: p, Avg: p, Quantity: 1000}
	}
	return pts
}

// soldEach gives every point after the first the flow of sold(i) units (the first has nothing before it).
func soldEach(pts []store.Point, sold func(i int) int) []store.FlowPoint {
	var out []store.FlowPoint
	for i := 1; i < len(pts); i++ {
		out = append(out, store.FlowPoint{Time: pts[i].Time, SoldLow: sold(i), SoldHigh: sold(i)})
	}
	return out
}

func constant(v int) func(int) int { return func(int) int { return v } }

func TestTheVolumeRatioIsTheLastDayAgainstTheDaysBefore(t *testing.T) {
	pts := hourly(96, func(int) int64 { return 100 })
	// 100 units an hour until the last day, then 250
	flows := soldEach(pts, func(i int) int {
		if i >= 96-24 {
			return 250
		}
		return 100
	})
	got, ok := VolumeRatio(pts, flows)
	if !ok || !near(got, 2.5, 0.01) {
		t.Errorf("volume ratio = %.3f (ok=%v), want 2.5", got, ok)
	}
	got, _ = VolumeRatio(pts, soldEach(pts, constant(100)))
	if !near(got, 1, 0.01) {
		t.Errorf("steady sales: ratio = %.3f, want 1", got)
	}
	got, _ = VolumeRatio(pts, soldEach(pts, func(i int) int {
		if i >= 96-24 {
			return 20
		}
		return 100
	}))
	if !near(got, 0.2, 0.01) {
		t.Errorf("sales dried up: ratio = %.3f, want 0.2", got)
	}
}

func TestTheVolumeRatioNeedsADayOfBaselineAndHalfADayOfRecentSales(t *testing.T) {
	short := hourly(30, func(int) int64 { return 100 }) // 29 hours: the last day leaves only 5 for the baseline
	if _, ok := VolumeRatio(short, soldEach(short, constant(100))); ok {
		t.Error("a ratio with 5 hours of baseline is not meaningful")
	}
	// plenty of history, but nothing sold before the last day: there is no average to compare with
	pts := hourly(96, func(int) int64 { return 100 })
	flows := soldEach(pts, func(i int) int {
		if i >= 96-24 {
			return 100
		}
		return 0
	})
	if _, ok := VolumeRatio(pts, flows); ok {
		t.Error("a baseline of zero sales has no ratio")
	}
}

func TestAGapInTheSnapshotsDoesNotInflateTheRatio(t *testing.T) {
	// 96 hourly snapshots, but one of them missing a day ago: the flow of the snapshot after it covers two hours
	pts := hourly(96, func(int) int64 { return 100 })
	gap := 96 - 30
	pts = append(pts[:gap], pts[gap+1:]...)
	var flows []store.FlowPoint
	for i := 1; i < len(pts); i++ {
		hours := pts[i].Time.Sub(pts[i-1].Time).Hours()
		flows = append(flows, store.FlowPoint{Time: pts[i].Time, SoldLow: int(100 * hours), SoldHigh: int(100 * hours)})
	}
	got, ok := VolumeRatio(pts, flows)
	if !ok || !near(got, 1, 0.01) {
		t.Errorf("steady 100 an hour with one snapshot missing: ratio = %.3f (ok=%v), want 1", got, ok)
	}
}

// fallingThenFlat is a price that has dropped steadily: RSI 0.
func falling(n int) []store.Point { return hourly(n, func(i int) int64 { return int64(10000 - 20*i) }) }
func rising(n int) []store.Point  { return hourly(n, func(i int) int64 { return int64(5000 + 20*i) }) }
func wobbling(n int) []store.Point {
	return hourly(n, func(i int) int64 { return int64(5000 + 10*(i%2)) })
}

func busyLately(pts []store.Point) []store.FlowPoint {
	return soldEach(pts, func(i int) int {
		if i >= len(pts)-24 {
			return 300
		}
		return 100
	})
}

func quietLately(pts []store.Point) []store.FlowPoint {
	return soldEach(pts, func(i int) int {
		if i >= len(pts)-24 {
			return 30
		}
		return 100
	})
}

func TestAnOversoldPriceWithVolumeAboveAverageIsABuy(t *testing.T) {
	pts := falling(96)
	a := Analyse(pts, busyLately(pts))
	if a.Signal != Buy || a.Zone != Oversold || !a.VolumeConfirms || a.RSI == nil || *a.RSI > OversoldAt || a.VolumeRatio == nil || *a.VolumeRatio <= 1 {
		t.Errorf("got %+v, want a buy: oversold with volume above average", a)
	}
}

func TestAnOverboughtPriceWithVolumeAboveAverageIsASell(t *testing.T) {
	pts := rising(96)
	a := Analyse(pts, busyLately(pts))
	if a.Signal != Sell || a.Zone != Overbought || !a.VolumeConfirms {
		t.Errorf("got %+v, want a sell: overbought with volume above average", a)
	}
}

func TestWithoutVolumeAboveAverageNeitherExtremeIsActedOn(t *testing.T) {
	for name, pts := range map[string][]store.Point{"oversold": falling(96), "overbought": rising(96)} {
		a := Analyse(pts, quietLately(pts))
		if a.Signal != Hold || a.VolumeConfirms {
			t.Errorf("%s with quiet trading: got %+v, want hold (the move is not confirmed by volume)", name, a)
		}
	}
	if a := Analyse(falling(96), busyLately(falling(96))); a.Signal != Buy {
		t.Errorf("the same fall with busy trading: %+v, want a buy", a)
	}
}

func TestVolumeConfirmsFromTheAverageUp(t *testing.T) {
	pts := falling(96)
	recent := func(units int) []store.FlowPoint {
		return soldEach(pts, func(i int) int {
			if i >= len(pts)-24 {
				return units
			}
			return 100
		})
	}
	for _, c := range []struct {
		units int
		want  Signal
	}{{100, Buy}, {120, Buy}, {99, Hold}, {95, Hold}} { // 100 an hour all along is exactly the average
		if got := Analyse(pts, recent(c.units)).Signal; got != c.want {
			t.Errorf("selling %d an hour in the last day against 100 before: %q, want %q", c.units, got, c.want)
		}
	}
}

func TestAnUndecidedPriceIsAHoldWhateverTheVolume(t *testing.T) {
	pts := wobbling(96)
	a := Analyse(pts, busyLately(pts))
	if a.Signal != Hold || a.Zone != Neutral || a.RSI == nil || !near(*a.RSI, 50, 5) {
		t.Errorf("got %+v, want hold with a neutral RSI around 50", a)
	}
}

func TestTooLittleDataGivesNoSignal(t *testing.T) {
	pts := falling(MinPoints - 1)
	if a := Analyse(pts, busyLately(pts)); a.Signal != Unknown || a.RSI != nil {
		t.Errorf("got %+v, want unknown with %d snapshots", a, MinPoints-1)
	}
	// RSI is known (40 snapshots) but the volume cannot be compared yet: no signal, but the RSI is still shown
	pts = falling(40)
	a := Analyse(pts, soldEach(pts, constant(100)))
	if a.Signal != Unknown || a.RSI == nil || a.VolumeRatio != nil || a.Zone != Oversold {
		t.Errorf("got %+v, want unknown signal with the RSI and its zone", a)
	}
	if a := Analyse(nil, nil); a.Signal != Unknown || a.RSI != nil || a.VolumeRatio != nil {
		t.Errorf("no data: %+v", a)
	}
}

func TestTheThresholdsAreTheClassicOnes(t *testing.T) {
	if OversoldAt != 30 || OverboughtAt != 70 || RSIPeriod != 14 {
		t.Errorf("period %d, oversold at %v, overbought at %v, want 14, 30 and 70", RSIPeriod, OversoldAt, OverboughtAt)
	}
	// the thresholds belong to their zone
	for _, c := range []struct {
		rsi  float64
		want Zone
	}{{0, Oversold}, {30, Oversold}, {30.01, Neutral}, {69.99, Neutral}, {70, Overbought}, {100, Overbought}} {
		if got := zoneOf(c.rsi); got != c.want {
			t.Errorf("RSI %v: zone %q, want %q", c.rsi, got, c.want)
		}
	}
}
