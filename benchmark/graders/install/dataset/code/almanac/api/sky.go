package api

import (
	"math"
	"net/http"
	"time"
)

const day = "2006-01-02"

// sunTimes gives sunrise and sunset at a place from a date, for some days: date is needed,
// days is not.
func sunTimes(w http.ResponseWriter, r *http.Request) {
	where, ok := place(r.PathValue("place"))
	if !ok {
		refuse(w, http.StatusNotFound, "no such place")
		return
	}
	text, ok := needed(w, r, "date")
	if !ok {
		return
	}
	start, err := time.Parse(day, text)
	if err != nil {
		refuse(w, http.StatusBadRequest, "date must be written as 2026-12-07")
		return
	}
	days := number(r, "days", 1)
	rows := []map[string]string{}
	for offset := 0; offset < days; offset++ {
		on := start.AddDate(0, 0, offset)
		swing := 2 * math.Sin(float64(on.YearDay())/365*2*math.Pi) * where.Latitude / 45
		rise := on.Add(time.Duration((6-swing)*60) * time.Minute)
		set := on.Add(time.Duration((18+swing)*60) * time.Minute)
		rows = append(rows, map[string]string{
			"date": on.Format(day), "sunrise": rise.Format("15:04"), "sunset": set.Format("15:04"),
		})
	}
	answer(w, http.StatusOK, map[string]any{"place": where.ID, "zone": where.Zone, "days": rows})
}

var phases = []string{"new", "first quarter", "full", "last quarter"}

func phase(on time.Time) string {
	age := math.Mod(float64(on.Unix())/86400-10.3, 29.53)
	return phases[int(age/7.3825)%4]
}

// moonOn gives the moon's phase on a date: date is needed.
func moonOn(w http.ResponseWriter, r *http.Request) {
	text, ok := needed(w, r, "date")
	if !ok {
		return
	}
	on, err := time.Parse(day, text)
	if err != nil {
		refuse(w, http.StatusBadRequest, "date must be written as 2026-12-07")
		return
	}
	answer(w, http.StatusOK, map[string]string{"date": text, "phase": phase(on)})
}

// moonPhases gives each day the phase turns in a year, or in one month of it: year is needed,
// month is not.
func moonPhases(w http.ResponseWriter, r *http.Request) {
	year, ok := neededNumber(w, r, "year")
	if !ok {
		return
	}
	month := number(r, "month", 0)
	turns := []map[string]string{}
	last := ""
	for on := time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC); on.Year() == year; on = on.AddDate(0, 0, 1) {
		now := phase(on)
		if now != last && (month == 0 || int(on.Month()) == month) {
			turns = append(turns, map[string]string{"date": on.Format(day), "phase": now})
		}
		last = now
	}
	answer(w, http.StatusOK, map[string]any{"year": year, "turns": turns})
}
