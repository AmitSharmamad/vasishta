// Package api holds every route of the almanac.
package api

import "net/http"

// Routes is the whole API, as it sits under /v1.
func Routes() *http.ServeMux {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /places", searchPlaces)
	mux.HandleFunc("GET /places/{id}", onePlace)

	mux.HandleFunc("GET /sun/{place}", sunTimes)
	mux.HandleFunc("GET /moon", moonOn)
	mux.HandleFunc("GET /moon/phases", moonPhases)

	mux.HandleFunc("GET /holidays/{country}", holidays)
	mux.HandleFunc("GET /holidays/{country}/next", nextHolidays)

	mux.HandleFunc("GET /timezones", timezones)
	mux.HandleFunc("GET /time", timeIn)
	mux.HandleFunc("POST /convert", convert)
	mux.HandleFunc("POST /workdays", workdays)

	return mux
}
