package api

import (
	"net/http"
	"time"
)

// Span is what workdays takes. Country, start and end are needed. Skip holds more dates to
// leave out, and IncludeSaturday counts Saturdays as working days; both may be left out.
type Span struct {
	Country         string   `json:"country"`
	Start           string   `json:"start"`
	End             string   `json:"end"`
	Skip            []string `json:"skip,omitempty"`
	IncludeSaturday bool     `json:"include_saturday,omitempty"`
}

// workdays counts the working days between two dates in a country, both ends counted. It works
// the answer out and keeps nothing.
func workdays(w http.ResponseWriter, r *http.Request) {
	var span Span
	if !body(w, r, &span) {
		return
	}
	if span.Country == "" || span.Start == "" || span.End == "" {
		refuse(w, http.StatusBadRequest, "country, start and end are all needed")
		return
	}
	start, errStart := time.Parse(day, span.Start)
	end, errEnd := time.Parse(day, span.End)
	if errStart != nil || errEnd != nil {
		refuse(w, http.StatusBadRequest, "start and end must be written as 2026-12-07")
		return
	}
	off := map[string]bool{}
	for _, date := range span.Skip {
		off[date] = true
	}
	for year := start.Year(); year <= end.Year(); year++ {
		for _, one := range inYear(span.Country, year) {
			if one.Kind == "public" {
				off[one.Date] = true
			}
		}
	}
	count := 0
	for on := start; !on.After(end); on = on.AddDate(0, 0, 1) {
		weekend := on.Weekday() == time.Sunday || (on.Weekday() == time.Saturday && !span.IncludeSaturday)
		if !weekend && !off[on.Format(day)] {
			count++
		}
	}
	answer(w, http.StatusOK, map[string]any{"country": span.Country, "working_days": count})
}
