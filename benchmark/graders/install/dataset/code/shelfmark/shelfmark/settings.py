"""Where the service is reached and how a caller proves itself."""

import os

#: The address the service is deployed at; every path below hangs off it.
PUBLIC_URL = "https://api.shelfmark.example"
#: The header a caller sends the library's key in.
KEY_HEADER = "X-Shelfmark-Key"
#: The key itself, from the environment.
KEY = os.environ.get("SHELFMARK_KEY", "")
#: How long a loan runs when the desk does not say.
LOAN_DAYS = 21
