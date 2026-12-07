package api

import (
	"net/http"
	"time"
)

var zones = []string{"Africa/Nairobi", "Asia/Kolkata", "Europe/Berlin", "Europe/Lisbon", "UTC"}

// timezones lists the zones the almanac knows.
func timezones(w http.ResponseWriter, r *http.Request) {
	answer(w, http.StatusOK, map[string]any{"zones": zones})
}

// timeIn gives the time right now in one zone: zone is needed.
func timeIn(w http.ResponseWriter, r *http.Request) {
	name, ok := needed(w, r, "zone")
	if !ok {
		return
	}
	zone, err := time.LoadLocation(name)
	if err != nil {
		refuse(w, http.StatusBadRequest, "no such zone")
		return
	}
	answer(w, http.StatusOK, map[string]string{"zone": name, "now": time.Now().In(zone).Format(time.RFC3339)})
}

// Conversion is what convert takes: a moment, the zone it is written in, and the zones to
// say it in. All three are needed.
type Conversion struct {
	At   string   `json:"at"`
	From string   `json:"from"`
	To   []string `json:"to"`
}

// convert says one moment in several zones. It works the answer out and keeps nothing.
func convert(w http.ResponseWriter, r *http.Request) {
	var asked Conversion
	if !body(w, r, &asked) {
		return
	}
	if asked.At == "" || asked.From == "" || len(asked.To) == 0 {
		refuse(w, http.StatusBadRequest, "at, from and to are all needed")
		return
	}
	from, err := time.LoadLocation(asked.From)
	if err != nil {
		refuse(w, http.StatusBadRequest, "no such zone: "+asked.From)
		return
	}
	at, err := time.ParseInLocation("2006-01-02T15:04", asked.At, from)
	if err != nil {
		refuse(w, http.StatusBadRequest, "at must be written as 2026-12-07T09:30")
		return
	}
	said := map[string]string{}
	for _, name := range asked.To {
		zone, err := time.LoadLocation(name)
		if err != nil {
			refuse(w, http.StatusBadRequest, "no such zone: "+name)
			return
		}
		said[name] = at.In(zone).Format("2006-01-02T15:04")
	}
	answer(w, http.StatusOK, map[string]any{"at": asked.At, "from": asked.From, "in": said})
}
