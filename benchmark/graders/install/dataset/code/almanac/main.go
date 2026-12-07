// Almanac: the facts of the calendar and the sky, served over HTTP.
package main

import (
	"flag"
	"log"
	"net/http"

	"almanac.example/server/api"
)

// PublicURL is the address the service is deployed at.
const PublicURL = "https://api.almanac.example"

func main() {
	listen := flag.String("listen", ":8080", "the address to listen on")
	flag.Parse()

	root := http.NewServeMux()
	// Every route of the API hangs under /v1; the routes themselves are written without it.
	root.Handle("/v1/", http.StripPrefix("/v1", api.Routes()))
	root.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("ok"))
	})

	log.Printf("almanac at %s, listening on %s", PublicURL, *listen)
	log.Fatal(http.ListenAndServe(*listen, root))
}
