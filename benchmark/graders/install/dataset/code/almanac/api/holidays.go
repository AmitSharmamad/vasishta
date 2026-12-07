package api

import (
	"net/http"
	"strings"
	"time"
)

// Holiday is one day off in one country.
type Holiday struct {
	Date string `json:"date"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

// kinds are the only values the kind parameter takes.
var kinds = []string{"public", "bank", "school"}

var fixed = map[string][]Holiday{
	"DE": {{"01-01", "Neujahr", "public"}, {"05-01", "Tag der Arbeit", "public"}, {"12-24", "Heiligabend", "bank"}},
	"IN": {{"01-26", "Republic Day", "public"}, {"08-15", "Independence Day", "public"}, {"05-01", "Summer break", "school"}},
	"PT": {{"04-25", "Dia da Liberdade", "public"}, {"06-10", "Dia de Portugal", "public"}},
}

func known(kind string) bool {
	for _, one := range kinds {
		if one == kind {
			return true
		}
	}
	return false
}

func inYear(country string, year int) []Holiday {
	rows := []Holiday{}
	for _, one := range fixed[strings.ToUpper(country)] {
		rows = append(rows, Holiday{time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC).Format("2006") + "-" + one.Date, one.Name, one.Kind})
	}
	return rows
}

// holidays gives a country's days off in a year, of one kind when asked: year is needed,
// kind is not and is one of public, bank or school.
func holidays(w http.ResponseWriter, r *http.Request) {
	year, ok := neededNumber(w, r, "year")
	if !ok {
		return
	}
	kind := r.URL.Query().Get("kind")
	if kind != "" && !known(kind) {
		refuse(w, http.StatusBadRequest, "kind must be one of "+strings.Join(kinds, ", "))
		return
	}
	rows := []Holiday{}
	for _, one := range inYear(r.PathValue("country"), year) {
		if kind == "" || one.Kind == kind {
			rows = append(rows, one)
		}
	}
	answer(w, http.StatusOK, map[string]any{"country": r.PathValue("country"), "holidays": rows})
}

// nextHolidays gives the next few days off after a date: neither after nor count is needed.
func nextHolidays(w http.ResponseWriter, r *http.Request) {
	after := r.URL.Query().Get("after")
	if after == "" {
		after = time.Now().Format(day)
	}
	count := number(r, "count", 3)
	start, err := time.Parse(day, after)
	if err != nil {
		refuse(w, http.StatusBadRequest, "after must be written as 2026-12-07")
		return
	}
	rows := []Holiday{}
	for year := start.Year(); year <= start.Year()+1; year++ {
		for _, one := range inYear(r.PathValue("country"), year) {
			if one.Date > after && len(rows) < count {
				rows = append(rows, one)
			}
		}
	}
	answer(w, http.StatusOK, map[string]any{"after": after, "holidays": rows})
}
