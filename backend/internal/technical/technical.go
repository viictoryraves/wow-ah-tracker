// Package technical applies two classic indicators of technical analysis to an item's hourly history, the
// relative strength index (RSI) of its price and the volume of its sales, to say whether the item looks like a
// buy, a sell or neither.
//
// The rule is the textbook one: an RSI at or below 30 says the price fell further and faster than it rose
// (oversold: a buying opportunity) and at or above 70 the opposite (overbought: a selling one), but only when
// the volume confirms it, meaning the last day sold more than the days before did. A move on thin trading says
// little. Like any technical analysis it describes the past and promises nothing.
package technical

import (
	"time"

	"github.com/manuel/wow-ah-tracker/internal/insights"
	"github.com/manuel/wow-ah-tracker/internal/store"
)

const (
	// RSIPeriod is the number of snapshots (hours) the RSI averages over: Wilder's usual 14.
	RSIPeriod = 14
	// OversoldAt and OverboughtAt are the classic RSI thresholds (a value equal to one belongs to its zone).
	OversoldAt   = 30.0
	OverboughtAt = 70.0
	// MinPoints is how many snapshots the RSI needs to settle: its smoothing is seeded by the first period.
	MinPoints = 2 * RSIPeriod
	// VolumeWindow is how much recent trading is compared with the earlier days.
	VolumeWindow = 24 * time.Hour
	// MinRecentHours and MinBaselineHours are how long sales must have been measured in the recent window and in
	// the days before it for their ratio to mean something.
	MinRecentHours   = 12.0
	MinBaselineHours = 24.0
)

// Signal is what the indicators recommend.
type Signal string

const (
	Buy     Signal = "buy"
	Sell    Signal = "sell"
	Hold    Signal = "hold"
	Unknown Signal = "unknown" // not enough history to judge
)

// Zone is where the RSI stands.
type Zone string

const (
	Oversold    Zone = "oversold"
	Neutral     Zone = "neutral"
	Overbought  Zone = "overbought"
	UnknownZone Zone = "unknown"
)

// Analysis is the reading of an item. RSI is 0 to 100; VolumeRatio is the sales per hour of the last day over the
// sales per hour of the days before (1 = the same, 2 = double). Either is nil when there is too little history.
type Analysis struct {
	RSI            *float64 `json:"rsi"`
	Zone           Zone     `json:"rsiZone"`
	VolumeRatio    *float64 `json:"volumeRatio"`
	VolumeConfirms bool     `json:"volumeConfirms"` // the last day sold at least as much as the days before
	Signal         Signal   `json:"signal"`
}

// Analyse reads the RSI of the median price and the volume ratio from points (oldest first) and the flows
// measured over the same time, and combines them into a signal: buy when oversold and the volume confirms, sell
// when overbought and the volume confirms, hold otherwise, and unknown when either indicator cannot be computed.
func Analyse(points []store.Point, flows []store.FlowPoint) Analysis {
	a := Analysis{Zone: UnknownZone, Signal: Unknown}
	if len(points) >= MinPoints {
		prices := make([]float64, len(points))
		for i, p := range points {
			prices[i] = float64(p.Median)
		}
		if v, ok := rsi(prices, RSIPeriod); ok {
			a.RSI = &v
			a.Zone = zoneOf(v)
		}
	}
	if v, ok := VolumeRatio(points, flows); ok {
		a.VolumeRatio = &v
		a.VolumeConfirms = v >= 1
	}
	if a.RSI == nil || a.VolumeRatio == nil {
		return a
	}
	switch {
	case a.Zone == Oversold && a.VolumeConfirms:
		a.Signal = Buy
	case a.Zone == Overbought && a.VolumeConfirms:
		a.Signal = Sell
	default:
		a.Signal = Hold
	}
	return a
}

func zoneOf(rsi float64) Zone {
	switch {
	case rsi <= OversoldAt:
		return Oversold
	case rsi >= OverboughtAt:
		return Overbought
	}
	return Neutral
}

// rsi is Wilder's relative strength index of prices (oldest first): the first average gain and loss are the plain
// averages of the first period of changes and every later one is smoothed with (previous x (period-1) + change) /
// period. It is 100 when the price only rose, 0 when it only fell and 50 when it did not move. ok is false with
// fewer than period+1 prices.
func rsi(prices []float64, period int) (value float64, ok bool) {
	if period < 1 || len(prices) < period+1 {
		return 0, false
	}
	var gain, loss float64
	for i := 1; i <= period; i++ {
		gain, loss = gain+maxf(prices[i]-prices[i-1], 0), loss+maxf(prices[i-1]-prices[i], 0)
	}
	gain, loss = gain/float64(period), loss/float64(period)
	for i := period + 1; i < len(prices); i++ {
		d := prices[i] - prices[i-1]
		gain = (gain*float64(period-1) + maxf(d, 0)) / float64(period)
		loss = (loss*float64(period-1) + maxf(-d, 0)) / float64(period)
	}
	switch {
	case loss == 0 && gain == 0:
		return 50, true
	case loss == 0:
		return 100, true
	}
	return 100 - 100/(1+gain/loss), true
}

// VolumeRatio compares the units sold per hour (the cautious SoldLow count) in the last VolumeWindow with those
// in the time before it, over points (oldest first) and the flows measured between them. ok is false when either
// part has too little measured time, or when nothing sold before.
func VolumeRatio(points []store.Point, flows []store.FlowPoint) (ratio float64, ok bool) {
	if len(points) < 2 {
		return 0, false
	}
	cutoff := points[len(points)-1].Time.Add(-VolumeWindow)
	k := 0 // the first snapshot of the recent window
	for k < len(points) && !points[k].Time.After(cutoff) {
		k++
	}
	if k == 0 || k == len(points) {
		return 0, false
	}
	// The snapshot at the cutoff belongs to both parts: it ends the baseline and anchors the recent window, whose
	// first flow covers the hour before its snapshot.
	baseline := rate(points[:k], flows)
	recent := rate(points[k-1:], flows)
	if baseline.ObservedHours < MinBaselineHours || recent.ObservedHours < MinRecentHours || baseline.PerDayLow <= 0 {
		return 0, false
	}
	return recent.PerDayLow / baseline.PerDayLow, true
}

// rate is the demand over points, counting only the flows measured between the first and the last of them (the
// flow of the first snapshot covers time before the window).
func rate(points []store.Point, flows []store.FlowPoint) insights.Demand {
	first, last := points[0].Time, points[len(points)-1].Time
	var inside []store.FlowPoint
	for _, f := range flows {
		if f.Time.After(first) && !f.Time.After(last) {
			inside = append(inside, f)
		}
	}
	return insights.ComputeDemand(points, inside)
}

func maxf(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
