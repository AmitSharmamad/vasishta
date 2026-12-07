package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
)

// answer writes a value as JSON.
func answer(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}

// refuse writes why a call cannot be answered.
func refuse(w http.ResponseWriter, status int, why string) {
	answer(w, status, map[string]string{"error": why})
}

// needed reads a query parameter the call cannot do without.
func needed(w http.ResponseWriter, r *http.Request, name string) (string, bool) {
	value := r.URL.Query().Get(name)
	if value == "" {
		refuse(w, http.StatusBadRequest, fmt.Sprintf("%s is needed in the query", name))
		return "", false
	}
	return value, true
}

// neededNumber reads a whole number the call cannot do without.
func neededNumber(w http.ResponseWriter, r *http.Request, name string) (int, bool) {
	text, ok := needed(w, r, name)
	if !ok {
		return 0, false
	}
	number, err := strconv.Atoi(text)
	if err != nil {
		refuse(w, http.StatusBadRequest, fmt.Sprintf("%s must be a whole number", name))
		return 0, false
	}
	return number, true
}

// number reads a whole number the call may leave out.
func number(r *http.Request, name string, otherwise int) int {
	found, err := strconv.Atoi(r.URL.Query().Get(name))
	if err != nil {
		return otherwise
	}
	return found
}

// body reads the call's JSON body into a value.
func body(w http.ResponseWriter, r *http.Request, into any) bool {
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		refuse(w, http.StatusBadRequest, "the body is not the JSON this call takes: "+err.Error())
		return false
	}
	return true
}
