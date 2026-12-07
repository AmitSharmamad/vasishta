package api

import (
	"net/http"
	"strings"
)

// Place is somewhere the almanac knows the sky over.
type Place struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Country   string  `json:"country"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	Zone      string  `json:"zone"`
}

var places = []Place{
	{"ber", "Berlin", "DE", 52.52, 13.40, "Europe/Berlin"},
	{"hyd", "Hyderabad", "IN", 17.39, 78.49, "Asia/Kolkata"},
	{"lis", "Lisbon", "PT", 38.72, -9.14, "Europe/Lisbon"},
	{"nbo", "Nairobi", "KE", -1.29, 36.82, "Africa/Nairobi"},
}

// searchPlaces finds places by a part of their name: q is needed, limit is not.
func searchPlaces(w http.ResponseWriter, r *http.Request) {
	q, ok := needed(w, r, "q")
	if !ok {
		return
	}
	limit := number(r, "limit", 10)
	found := []Place{}
	for _, place := range places {
		if strings.Contains(strings.ToLower(place.Name), strings.ToLower(q)) && len(found) < limit {
			found = append(found, place)
		}
	}
	answer(w, http.StatusOK, map[string]any{"places": found})
}

func place(id string) (Place, bool) {
	for _, one := range places {
		if one.ID == id {
			return one, true
		}
	}
	return Place{}, false
}

// onePlace gives a place by its id.
func onePlace(w http.ResponseWriter, r *http.Request) {
	found, ok := place(r.PathValue("id"))
	if !ok {
		refuse(w, http.StatusNotFound, "no such place")
		return
	}
	answer(w, http.StatusOK, found)
}
