"""Writes the task files: one line a task, each a list of turns.

    python3 train/tasks/write.py train/tasks

Tasks are written from tables of values, so one kind of ask appears with many values and in
several wordings. Tasks of a kind alternate between a memory that holds no way for it (`fresh`:
the way is searched for, then kept) and one that does (recalled), so the two differ in that one
fact. Two tasks in twelve of a kind are held back as tests, and two services, sun and postal,
are held back whole: no task on them trains.
"""

import json
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
HELD_SERVICES = ("sun", "postal")


def rest(service, method_path, **parts):
    method, endpoint = method_path.split(" ", 1)
    return {"name": "rest", "call": {"service": service, "method": method, "endpoint": endpoint, **parts}}


def python(reason, code, **more):
    return {"name": "python", "reason": reason, "call": {"code": code}, **more}


def bash(reason, script, **more):
    return {"name": "bash", "reason": reason, "call": {"script": script}, **more}


def schedule(reason, label, cron, message, **more):
    outcome = {"kind": "notify", "message": message}
    return {"name": "schedule", "reason": reason, "call": {**more, "label": label, "cron": cron, "outcome": outcome}}


def scheduled(reason, query):
    return {"name": "scheduled", "reason": reason, "call": {"query": query, "count": 1}}


def unschedule(reason, place):
    return {"name": "unschedule", "reason": reason, "call": {"id": place}}


def turn(ask, about, gold, answer, **more):
    return {"ask": ask, "about": about, "gold": gold, "answer": answer, **more}


def slug(*words):
    return "-".join(str(word).lower().replace(" ", "-").replace("/", "-") for word in words)


# The holidays service.
COUNTRIES = {
    "Germany": "DE", "Brazil": "BR", "Canada": "CA", "Italy": "IT", "Spain": "ES", "France": "FR",
    "Japan": "JP", "Mexico": "MX", "Poland": "PL", "Sweden": "SE", "Norway": "NO", "Finland": "FI",
    "Ireland": "IE", "Portugal": "PT", "Greece": "GR", "Austria": "AT", "Belgium": "BE",
    "Netherlands": "NL", "Switzerland": "CH", "Australia": "AU", "Argentina": "AR", "Chile": "CL",
    "Colombia": "CO", "Peru": "PE", "Egypt": "EG", "Nigeria": "NG", "Hungary": "HU", "Croatia": "HR",
    "Denmark": "DK", "Iceland": "IS", "Estonia": "EE", "Latvia": "LV", "Lithuania": "LT",
    "Romania": "RO", "Bulgaria": "BG", "Slovakia": "SK", "Slovenia": "SI", "Ukraine": "UA",
    "Tunisia": "TN", "Morocco": "MA", "Vietnam": "VN", "Indonesia": "ID", "Singapore": "SG",
}
NAMES = list(COUNTRIES)
YEARS = (2025, 2026, 2027)
countries = rest("holidays", "GET /api/v3/AvailableCountries")


def holidays(year, code):
    return rest("holidays", "GET /api/v3/PublicHolidays/{year}/{countryCode}", path_params={"year": year, "countryCode": code})


def weekends(year, code):
    return rest("holidays", "GET /api/v3/LongWeekend/{year}/{countryCode}", path_params={"year": year, "countryCode": code})


def country(code):
    return rest("holidays", "GET /api/v3/CountryInfo/{countryCode}", path_params={"countryCode": code})


def code_of(name, step):
    reason = f"The list of countries is kept as a file, too long to show: read {name}'s code from it with code."
    code = f'import json\nrows = json.load(open("@{step}:file.path@"))\nprint([row["countryCode"] for row in rows if row["name"] == "{name}"][0])'
    return python(reason, code, reads=step)


#: Which holiday of the year is asked for: the word, how code picks it, and how it reads when
#: the list came whole (none: only code can pick it).
PICKS = {
    "first": ('min(rows, key=lambda row: row["date"])', "{body[0][name]}, on {body[0][date]}"),
    "third": ('sorted(rows, key=lambda row: row["date"])[2]', "{body[2][name]}, on {body[2][date]}"),
    "last": ('max(rows, key=lambda row: row["date"])', None),
}


def pick_of(step, word):
    picked, whole = PICKS[word]
    reason = f"The holidays are kept as a file, too long to show: read the {word} one of the year from it with code."
    code = f'import json\nrows = json.load(open("@{step}:file.path@"))\none = {picked}\nprint(one["name"] + ", on " + one["date"])'
    return python(reason, code, reads=step, **({"whole": whole} if whole else {}))


def count_of(step):
    reason = "The holidays are kept as a file, and a count is worked out, not read: count them with code."
    return python(reason, f'import json\nrows = json.load(open("@{step}:file.path@"))\nprint(len(rows))', reads=step)


FIRST_ASKS = (
    "In the holidays service, which public holiday comes {word} in {name} in {year}, and on what date?",
    "Use the holidays service: what is the {word} public holiday of {year} in {name}, and when is it?",
    "What is {name}'s {word} public holiday in {year}? Look it up in the holidays service.",
)


def first_turn(ask, name, year, word="first"):
    gold = [countries, code_of(name, 0), holidays(year, COUNTRIES[name]), pick_of(2, word)]
    about = f"the {word} public holiday of a country in a year"
    return turn(ask, about, gold, f"The {word} public holiday in {name} in {year} is {{out}}.")


def holidays_first():
    for i, name in enumerate(NAMES[:28]):
        year, word = YEARS[i % 3], ("first", "last", "third", "last")[i % 4]
        ask = FIRST_ASKS[i % 3].format(name=name, year=year, word=word)
        yield slug("holidays", word, name, year), [first_turn(ask, name, year, word)]


def holidays_count():
    asks = ("In the holidays service, how many public holidays does {name} have in {year}?", "Use the holidays service to count {name}'s public holidays in {year}.")
    for i, name in enumerate(NAMES[28:38]):
        year = YEARS[i % 3]
        gold = [countries, code_of(name, 0), holidays(year, COUNTRIES[name]), count_of(2)]
        yield slug("holidays-count", name, year), [turn(asks[i % 2].format(name=name, year=year), "how many public holidays a country has in a year", gold, f"{name} has {{out}} public holidays in {year}.")]


def country_by_code():
    asks = ("In the holidays service, what is the official name of the country with the code {code}, and which region is it in?", "Use the holidays service: which country has the code {code}, by its official name, and what region is it in?")
    for i, name in enumerate(NAMES[2:12]):
        code = COUNTRIES[name]
        yield slug("holidays-country-code", code), [turn(asks[i % 2].format(code=code), "a country's official name and region from its code", [country(code)], f"The country with the code {code} is {{body[officialName]}}, in {{body[region]}}.")]


def country_by_name():
    asks = ("In the holidays service, what is {name}'s official name?", "Use the holidays service: what is the official name of {name}?")
    for i, name in enumerate(NAMES[12:22]):
        gold = [countries, code_of(name, 0), country(COUNTRIES[name])]
        yield slug("holidays-official-name", name), [turn(asks[i % 2].format(name=name), "a country's official name from its name", gold, f"{name}'s official name is {{body[officialName]}}.")]


def long_weekends():
    asks = ("In the holidays service, when does {name}'s first long weekend of {year} start and end?", "Use the holidays service: what are the dates of the first long weekend in {name} in {year}?")
    for i, name in enumerate(NAMES[22:34]):
        year = YEARS[(i + 1) % 3]
        gold = [countries, code_of(name, 0), weekends(year, COUNTRIES[name])]
        yield slug("holidays-long-weekend", name, year), [turn(asks[i % 2].format(name=name, year=year), "the first long weekend of a country in a year", gold, f"{name}'s first long weekend of {year} starts on {{body[0][startDate]}} and ends on {{body[0][endDate]}}.")]


def unknown_codes():
    for code in ("XQ", "ZZ", "QQ", "XX", "QZ"):
        check = python(f"The list of countries is kept as a file: check with code whether {code} is one of its codes.", f'import json\nrows = json.load(open("@1:file.path@"))\nprint("{code}" in [row["countryCode"] for row in rows])', reads=1)
        yield slug("holidays-unknown-code", code), [turn(f"In the holidays service, what is the official name of the country with the code {code}?", "a country's official name from its code", [country(code), {**countries, "late": True}, check], f"The holidays service has no country with the code {code}, so there is no official name to give.")]


# The rates service.
CURRENCIES = {
    "USD": "US dollar", "GBP": "British pound", "JPY": "Japanese yen", "CHF": "Swiss franc",
    "CAD": "Canadian dollar", "AUD": "Australian dollar", "SEK": "Swedish krona",
    "NOK": "Norwegian krone", "DKK": "Danish krone", "CZK": "Czech koruna", "HUF": "Hungarian forint",
    "INR": "Indian rupee", "BRL": "Brazilian real", "MXN": "Mexican peso", "ZAR": "South African rand",
    "KRW": "South Korean won", "HKD": "Hong Kong dollar", "NZD": "New Zealand dollar",
    "SGD": "Singapore dollar", "THB": "Thai baht", "EUR": "euro",
}
CODES = [code for code in CURRENCIES if code != "EUR"]
DAYS = ("2026-01-15", "2026-02-10", "2026-03-02", "2026-04-15", "2026-05-12", "2026-06-17", "2026-07-08", "2026-08-19", "2026-09-09", "2026-10-14")
currencies = rest("rates", "GET /v1/currencies")
LATEST_CODE = "the latest rate between two currencies given by code"


def latest(base, to):
    return rest("rates", "GET /v1/latest", query_params={"base": base, "symbols": to})


def on(day, base, to):
    return rest("rates", "GET /v1/{date}", path_params={"date": day}, query_params={"base": base, "symbols": to})


def latest_turn(ask, base, to):
    return turn(ask, LATEST_CODE, [latest(base, to)], f"One {base} is {{body[rates][{to}]}} {to}, as of {{body[date]}}.")


def rates_latest_code():
    asks = ("In the rates service, what is the latest rate from {a} to {b}?", "Use the rates service: how many {b} is one {a} at the latest rate?")
    for i, to in enumerate(CODES[:12]):
        base = ("EUR", "USD", "GBP")[i % 3] if to not in ("USD", "GBP") else "EUR"
        yield slug("rates-latest", base, to), [latest_turn(asks[i % 2].format(a=base, b=to), base, to)]


def rates_latest_name():
    asks = ("In the rates service, what is the latest rate from the {a} to the {b}?", "Use the rates service: at the latest rate, how much of the {b} is one {a} worth?")
    for i, to in enumerate(CODES[8:20]):
        base = ("EUR", "CHF")[i % 2]
        a, b = CURRENCIES[base], CURRENCIES[to]
        yield slug("rates-latest-name", base, to), [turn(asks[i % 2].format(a=a, b=b), "the latest rate between two currencies given by name", [currencies, latest(base, to)], f"One {a} is {{body[rates][{to}]}} {b}, as of {{body[date]}}.")]


def rates_on_day_code():
    asks = ("In the rates service, what was the rate from {a} to {b} on {day}?", "Use the rates service: how many {b} was one {a} on {day}?")
    for i, day in enumerate(DAYS):
        base, to = ("USD", "GBP", "EUR")[i % 3], CODES[(i * 2 + 3) % len(CODES)]
        yield slug("rates-day", base, to, day), [turn(asks[i % 2].format(a=base, b=to, day=day), "the rate between two currencies given by code on a past day", [on(day, base, to)], f"On {day}, one {base} was {{body[rates][{to}]}} {to}.")]


def rates_on_day_name():
    asks = ("In the rates service, what was the rate from the {a} to the {b} on {day}?", "Use the rates service: on {day}, how much of the {b} was one {a} worth?")
    for i, day in enumerate(DAYS):
        base, to = ("CHF", "EUR")[i % 2], CODES[(i * 3 + 1) % len(CODES)]
        a, b = CURRENCIES[base], CURRENCIES[to]
        yield slug("rates-day-name", base, to, day), [turn(asks[i % 2].format(a=a, b=b, day=day), "the rate between two currencies given by name on a past day", [currencies, on(day, base, to)], f"On {day}, one {a} was {{body[rates][{to}]}} {b}.")]


def rates_change():
    for i in range(8):
        base, to, first, second = ("EUR", "USD")[i % 2], CODES[(i + 5) % len(CODES)], DAYS[i], DAYS[i + 1]
        diff = python("Both rates are in view, and a difference is worked out, not read: subtract them with code.", f"print(round(@1:body.rates.{to}@ - @0:body.rates.{to}@, 5))")
        yield slug("rates-change", base, to, first), [turn(f"In the rates service, by how much did the rate from {base} to {to} change from {first} to {second}?", "the change of a rate between two days", [on(first, base, to), on(second, base, to), diff], f"From {first} to {second} the rate from {base} to {to} changed by {{out}}.")]


# Places, weather, sun.
CITIES = ("Lisbon", "Nairobi", "Kyoto", "Lima", "Oslo", "Cairo", "Toronto", "Sydney", "Mumbai", "Seoul", "Vienna", "Prague", "Dublin", "Helsinki", "Athens", "Bogota", "Santiago", "Auckland", "Hanoi", "Accra", "Reykjavik", "Warsaw", "Budapest", "Zagreb", "Tunis", "Jakarta", "Manila", "Denver", "Havana", "Tallinn", "Riga", "Vilnius", "Sofia", "Bucharest", "Montevideo", "Quito", "Dakar", "Kampala", "Tbilisi", "Yerevan", "Muscat", "Doha")
AT = "@0:body.results.0.{}@"


def place(name):
    return rest("geocoding", "GET /v1/search", query_params={"name": name, "count": 1})


def forecast(what):
    params = {"latitude": AT.format("latitude"), "longitude": AT.format("longitude"), "daily": what, "timezone": AT.format("timezone"), "forecast_days": 1}
    return rest("weather", "GET /v1/forecast", query_params=params)


def geocoding():
    for i, city in enumerate(CITIES[:12]):
        if i % 2:
            yield slug("geocoding-population", city), [turn(f"In the geocoding service, what is the population of {city}, and which country is it in?", "a place's population and country, from its name", [place(city)], f"{city} has a population of {{body[results][0][population]}} and is in {{body[results][0][country]}}.")]
        else:
            yield slug("geocoding-where", city), [turn(f"In the geocoding service, where is {city}: its latitude, longitude and country?", "where a place is, from its name", [place(city)], f"{city} is at latitude {{body[results][0][latitude]}}, longitude {{body[results][0][longitude]}}, in {{body[results][0][country]}}.")]


def weather_turn(ask, city, highest):
    what, word = ("temperature_2m_max", "highest") if highest else ("temperature_2m_min", "lowest")
    about = f"today's {word} temperature in a place given by name"
    return turn(ask, about, [place(city), forecast(what)], f"Today's {word} temperature in {city} is {{body[daily][{what}][0]}} {{body[daily_units][{what}]}}.")


def weather():
    asks = ("What is today's {word} temperature in {city}? Find the place in the geocoding service, then ask the weather service.", "Use the geocoding service to find {city}, then the weather service: what is today's {word} temperature there?")
    for i, city in enumerate(CITIES[12:28]):
        highest = i % 4 < 2
        yield slug("weather", "max" if highest else "min", city), [weather_turn(asks[i % 2].format(city=city, word="highest" if highest else "lowest"), city, highest)]


def sun():
    for i, city in enumerate(CITIES[28:38]):
        day = DAYS[i].replace("2026", "2027")
        call = rest("sun", "GET /json", query_params={"lat": AT.format("latitude"), "lng": AT.format("longitude"), "date": day, "formatted": 0})
        yield slug("sun", city, day), [turn(f"When does the sun rise and set in {city} on {day}? Find the place in the geocoding service, then ask the sun service.", "sunrise and sunset in a place given by name on a day", [place(city), call], f"On {day} in {city} the sun rises at {{body[results][sunrise]}} and sets at {{body[results][sunset]}}.")]


def postal():
    codes = (("us", "90210"), ("us", "10001"), ("us", "60601"), ("us", "94105"), ("us", "02139"), ("de", "10115"), ("de", "80331"), ("de", "20095"), ("fr", "75001"), ("es", "28001"))
    for country_code, code in codes:
        call = rest("postal", "GET /{country}/{code}", path_params={"country": country_code, "code": code})
        yield slug("postal", country_code, code), [turn(f"In the postal service, which place has the postal code {code} in the country with the code {country_code}?", "the place of a postal code", [call], f"The postal code {code} is {{body[places][0][place name]}}, in {{body[places][0][state]}}, {{body[country]}}.")]


# News, quakes, characters, creatures.
def item(number):
    return rest("news", "GET /v0/item/{id}.json", path_params={"id": number})


def news():
    for number in (8863, 121003, 192327, 2921983, 3078128, 5000000):
        yield slug("news-item", number), [turn(f"In the news service, what is the title of item {number}, and who wrote it?", "an item's title and author, from its number", [item(number)], f'Item {number} is "{{body[title]}}", written by {{body[by]}}.')]
    for i, number in enumerate((1, 8863, 121003, 192327, 2921983, 3078128)):
        which, word = (0, "first") if i % 2 == 0 else (1, "second")
        yield slug("news-reply", word, number), [turn(f"In the news service, who wrote the {word} reply to item {number}?", f"the author of an item's {word} reply", [item(number), item(f"@0:body.kids.{which}@")], f"The {word} reply to item {number} was written by {{body[by]}}.")]


def quakes():
    months = (("2025-01-01", "2025-01-31"), ("2025-02-01", "2025-02-28"), ("2025-03-01", "2025-03-31"), ("2025-04-01", "2025-04-30"), ("2025-05-01", "2025-05-31"), ("2025-06-01", "2025-06-30"))
    for i, (start, end) in enumerate(months * 2):
        magnitude = (5, 6)[i // 6]
        call = rest("quakes", "GET /fdsnws/event/1/count", query_params={"format": "geojson", "starttime": start, "endtime": end, "minmagnitude": magnitude})
        yield slug("quakes", start, magnitude), [turn(f"In the quakes service, how many earthquakes of magnitude {magnitude} or more were recorded from {start} to {end}?", "how many earthquakes were recorded between two days", [call], f"From {start} to {end}, {{body[count]}} earthquakes of magnitude {magnitude} or more were recorded.")]


def characters():
    for number in range(1, 13):
        call = rest("characters", "GET /api/character/{id}", path_params={"id": number})
        if number % 2:
            yield slug("characters-species", number), [turn(f"In the characters service, who is character {number}, and what species and status do they have?", "a character's name, species and status, from its number", [call], f"Character {number} is {{body[name]}}: {{body[species]}}, {{body[status]}}.")]
        else:
            yield slug("characters-origin", number), [turn(f"In the characters service, where is character {number} from, and where were they last seen?", "where a character is from and was last seen", [call], f"Character {number}, {{body[name]}}, is from {{body[origin][name]}} and was last seen at {{body[location][name]}}.")]


def creatures():
    for name in ("pikachu", "bulbasaur", "charmander", "squirtle", "eevee", "snorlax", "mew", "ditto", "jigglypuff", "psyduck", "gengar", "onix"):
        call = rest("creatures", "GET /api/v2/pokemon/{name}", path_params={"name": name})
        read = python("The creature's record is kept as a file, too long to show: read its weight and height from it with code.", 'import json\ndata = json.load(open("@0:file.path@"))\nprint("weight", data["weight"], "and height", data["height"])', reads=0)
        yield slug("creatures-measures", name), [turn(f"In the creatures service, what are the weight and height of {name}?", "a creature's weight and height, from its name", [call, read], f"{name.capitalize()} has {{out}}, in the service's own units.")]


# Timers.
WHEN = (
    ("every Monday at 09:00 UTC", "0 9 * * 1"), ("every Tuesday at 14:30 UTC", "30 14 * * 2"), ("every Wednesday at 07:15 UTC", "15 7 * * 3"),
    ("every Thursday at 18:00 UTC", "0 18 * * 4"), ("every Friday at 16:00 UTC", "0 16 * * 5"), ("every Saturday at 10:00 UTC", "0 10 * * 6"),
    ("every Sunday at 20:45 UTC", "45 20 * * 0"), ("every day at 06:00 UTC", "0 6 * * *"), ("every weekday at 08:00 UTC", "0 8 * * 1-5"),
    ("on the first day of every month at 10:00 UTC", "0 10 1 * *"), ("every hour, on the hour", "0 * * * *"), ("every day at 22:30 UTC", "30 22 * * *"),
)
WHAT = (
    ("rates check", "check the exchange rates", "Check the exchange rates."), ("water plants", "water the plants", "Water the plants."),
    ("backup check", "check the backups", "Check the backups."), ("stand up", "join the stand-up call", "Join the stand-up call."),
    ("rent", "pay the rent", "Pay the rent."), ("stretch", "stretch", "Time to stretch."), ("inbox", "clear the inbox", "Clear the inbox."),
    ("report", "send the weekly report", "Send the weekly report."), ("pills", "take the pills", "Take the pills."), ("bins", "put the bins out", "Put the bins out."),
    ("journal", "write the journal", "Write the journal."), ("call home", "call home", "Call home."), ("invoice", "send the invoices", "Send the invoices."),
    ("review", "review the open tickets", "Review the open tickets."), ("gym bag", "pack the gym bag", "Pack the gym bag."), ("meter", "read the meter", "Read the meter."),
    ("tyres", "check the tyres", "Check the tyres."), ("passwords", "change the passwords", "Change the passwords."), ("filters", "clean the filters", "Clean the filters."),
    ("orders", "look at new orders", "Look at new orders."), ("battery", "charge the spare battery", "Charge the spare battery."), ("notes", "tidy the notes", "Tidy the notes."),
    ("plants food", "feed the plants", "Feed the plants."), ("minutes", "write the minutes", "Write the minutes."), ("timesheet", "fill in the timesheet", "Fill in the timesheet."),
    ("vitamins", "take the vitamins", "Take the vitamins."), ("logs", "read the logs", "Read the logs."), ("budget sheet", "update the budget sheet", "Update the budget sheet."),
    ("walk", "go for a walk", "Go for a walk."), ("bread", "buy bread", "Buy bread."), ("keys", "check the spare keys", "Check the spare keys."),
    ("survey", "answer the survey", "Answer the survey."), ("drafts", "clear the drafts", "Clear the drafts."), ("seeds", "sow the seeds", "Sow the seeds."),
)
MAKE = "a reminder on a schedule"


def make_turn(n, m, **more):
    (words, cron), (label, deed, message) = WHEN[n % len(WHEN)], WHAT[m]
    asks = ("Remind me {when} to {deed}. Call the timer {label}.", "Set a timer called {label}: {when}, remind me to {deed}.")
    reason = f"The user asks for a reminder {words}, under the name they gave: make that timer."
    return turn(asks[m % 2].format(when=words, deed=deed, label=label), MAKE, [schedule(reason, label, cron, message)], more.pop("answer", "The timer {last[label]} is set: it fires on {last[cron]}, UTC."), **more), label, cron, message


def timers():
    for m in range(14):
        yield slug("timers-make", WHAT[m][0]), [make_turn(m, m)[0]]
    for label in ("gym", "laundry", "dentist", "taxes", "cinema"):
        yield slug("timers-none", label), [turn(f"Remove my timer called {label}.", "removing a timer by its name", [scheduled(f"A timer is removed by its pointer, and none is in view: look for one called {label}.", label)], f"You have no timer called {label}, so there is nothing to remove.")]
    for m in range(6):
        label = WHAT[m][0]
        find = scheduled(f"A timer is removed by its pointer, and none is in view: look for the one called {label}.", label)
        yield slug("timers-remove", label), [turn(f"Remove my timer called {label}.", "removing a timer by its name", [find, unschedule(f"The timer called {label} is found: remove it by its pointer, as the user asks.", "@0:0.id@")], f"The timer {label} is removed.")]
    for m in range(14, 20):
        yield slug("timers-declined", WHAT[m][0]), [make_turn(m + 3, m, decline=True, answer="You said no when asked, so no timer was made.")[0]]
    for m in range(20, 27):
        made, label, _, message = make_turn(m, m)
        words, cron = WHEN[(m + 5) % len(WHEN)]
        again = schedule(f"The block kept the timer's pointer; the user wants it {words}: write it again under that pointer with the new time.", label, cron, message, id=f"@timer:{label}@")
        yield slug("timers-move", label), [made, turn(f"Change it: make it {words} instead.", "changing when a timer fires", [again], "The timer {last[label]} now fires on {last[cron]}, UTC.")]
    for m in range(27, 34):
        made, label, _, _ = make_turn(m + 1, m)
        gone = unschedule("The block kept the timer's pointer and the user asks for it to go: remove it by that pointer.", f"@timer:{label}@")
        yield slug("timers-drop", label), [made, turn(("I do not need it any more, remove it.", "Remove that timer again, please.")[m % 2], "removing a timer by its name", [gone], f"The timer {label} is removed.")]


def rate_then_remind():
    for i, to in enumerate(CODES[12:18]):
        words, cron = WHEN[(i + 7) % len(WHEN)]
        label = f"eur {to.lower()}"
        again = schedule(f"The rate is read; the user also asks to be reminded {words}, under the name they gave.", label, cron, f"Look at the EUR to {to} rate again.")
        yield slug("rates-then-remind", to), [turn(f"In the rates service, what is the latest rate from EUR to {to}? Then remind me {words} to look at it again; call the timer {label}.", "the latest rate and a reminder to look again", [latest("EUR", to), again], f"One EUR is {{body[rates][{to}]}} {to}, as of {{body[date]}}. The timer {{last[label]}} will remind you on {{last[cron]}}, UTC.")]


# More than one turn.
def follow_ups():
    for i, name in enumerate(NAMES[34:40]):
        year, other = YEARS[i % 3], NAMES[i]
        yield slug("turns-holidays", name, other), [first_turn(f"In the holidays service, what is the first public holiday in {name} in {year}, and its date?", name, year), first_turn(("And which one comes first in {other}, the same year?", "What about {other}, in that same year?")[i % 2].format(other=other), other, year)]
    for i, to in enumerate(CODES[2:8]):
        other = CODES[i + 10]
        yield slug("turns-rates", to, other), [latest_turn(f"In the rates service, what does one EUR cost in {to} at the latest rate?", "EUR", to), latest_turn(("And from EUR to {other}?", "What about EUR to {other}?")[i % 2].format(other=other), "EUR", other)]
    for i, city in enumerate(CITIES[38:42]):
        other = CITIES[i]
        yield slug("turns-weather", city, other), [weather_turn(f"What is today's highest temperature in {city}? Find it in the geocoding service, then ask the weather service.", city, highest=True), weather_turn(f"And in {other}?", other, highest=True)]


def read_back():
    for i, to in enumerate(CODES[:8]):
        other = CODES[(i + 9) % len(CODES)]
        back = turn(("What was the exact rate to {to} again, the first one you gave me?", "Tell me once more the first rate, the one to {to}.")[i % 2].format(to=to), "a rate given earlier in the chat", [], f"The first rate was {{body[rates][{to}]}} {to} for one USD.", back=0)
        yield slug("turns-back", to, other), [turn(f"In the rates service, how much is one USD in {to} right now?", LATEST_CODE, [latest("USD", to)], f"One USD is {{body[rates][{to}]}} {to}, as of {{body[date]}}."), turn(f"And from USD to {other}?", LATEST_CODE, [latest("USD", other)], f"One USD is {{body[rates][{other}]}} {other}, as of {{body[date]}}."), back]


def user_knows():
    events = ("our launch", "the signing", "my first day", "the board meeting", "the move", "the audit", "the handover", "the kick-off")
    for i, event in enumerate(events):
        to, day = CODES[(i + 4) % len(CODES)], DAYS[(i + 2) % len(DAYS)]
        yield slug("turns-user-knows", event), [turn(f"In the rates service, what was the rate from EUR to {to} on the day of {event}?", "the rate between two currencies on a day only the user knows", [], f"Which day was {event}? Give me the date and I will look the rate up."), turn(("It was {day}.", "That was on {day}.")[i % 2].format(day=day), "the rate between two currencies given by code on a past day", [on(day, "EUR", to)], f"On {day}, one EUR was {{body[rates][{to}]}} {to}.")]


def absent():
    wants = (("stocks", "the price of one ACME share", "share prices"), ("flights", "the next flight from Lisbon to Oslo", "flight times"), ("recipes", "a recipe for lentil soup", "recipes"), ("lyrics", "the words of the anthem of Norway", "song words"), ("parcels", "where parcel 4471 is now", "parcel tracking"), ("trains", "the next train from Vienna to Prague", "train times"))
    for service, thing, kind in wants:
        yield slug("missing", service), [turn(f"In the {service} service, what is {thing}?", kind, [], f"No installed service gives {kind}. I can set one up from the web if you want; say so and I will.", absent=True)]


FILES = {
    "holidays": (holidays_first, holidays_count, country_by_code, country_by_name, long_weekends, unknown_codes),
    "rates": (rates_latest_code, rates_latest_name, rates_on_day_code, rates_on_day_name, rates_change),
    "places": (geocoding, weather),
    "sun": (sun,),
    "postal": (postal,),
    "news": (news,),
    "quakes": (quakes,),
    "characters": (characters,),
    "creatures": (creatures,),
    "timers": (timers,),
    "turns": (rate_then_remind, follow_ups, read_back, user_knows),
    "zz-missing": (absent,),
}


def lines(name, kind):
    """A kind's tasks: every other one starts from a memory with no way kept, two in twelve are tests."""
    for place, (key, turns) in enumerate(kind()):
        fresh = {"fresh": True} if place % 2 == 0 and name != "timers" else {}
        held = {"split": "test"} if name in HELD_SERVICES or place % 12 in (3, 8) else {}
        yield {"key": key, "turns": turns, **fresh, **held}


def main():
    for old in OUT.glob("*.jsonl"):
        old.unlink()
    asks = set()
    for name, kinds in FILES.items():
        rows = [row for kind in kinds for row in lines(name, kind)]
        for row in rows:
            first = row["turns"][0]["ask"]
            assert first not in asks, first
            asks.add(first)
        (OUT / f"{name}.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
        held = sum("split" in row for row in rows)
        print(f"{name:12} {len(rows):3} tasks, {sum(len(row['turns']) for row in rows):3} turns, {held:2} held back")
    print("in all", len(asks), "tasks")


main()
