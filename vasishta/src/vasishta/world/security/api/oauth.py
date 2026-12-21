"""OAuth 2.0: a token from the vendor's token endpoint, by one of four grants."""

import base64
import hashlib
from datetime import UTC, datetime, timedelta
from typing import Literal, Self
from urllib.parse import parse_qsl, urlencode, urlsplit

import httpx
from pydantic import Field, HttpUrl, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.calling import Attachment, Calling, Request
from vasishta.world.security.credential import Secret
from vasishta.world.security.encryption import Encryption


def challenge(verifier: str) -> str:
    """PKCE: the S256 challenge of a verifier, base64url without padding."""
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def granted(answer: object, now: datetime) -> Secret:
    """The token the vendor returned, with its expiry and its refresh token when it sent them."""
    if not isinstance(answer, dict) or not isinstance(answer.get("access_token"), str):
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the token endpoint returned no access token")
    seconds = answer.get("expires_in")
    expires_at = now + timedelta(seconds=seconds) if isinstance(seconds, int) else None
    refresh = answer.get("refresh_token")
    return Secret(
        value=SecretStr(answer["access_token"]),
        expires_at=expires_at,
        refresh=SecretStr(refresh) if isinstance(refresh, str) else None,
    )


class OAuth(Calling):
    type: Literal["oauth"] = "oauth"
    grant: Literal["authorization_code", "client_credentials", "device", "saml_bearer"]
    token_url: HttpUrl
    #: The sign-in page, with the vendor's own parameters when it needs any: Google gives a
    #: refresh token only to `access_type=offline`.
    authorize_url: HttpUrl | None = None
    client_id: str | None = None
    #: The app's secret, sealed under the master key, as urlsafe base64.
    client_secret: str | None = None
    scopes: list[str] = Field(default_factory=list)
    audience: str | None = None
    header: str = "Authorization"
    prefix: str = "Bearer"

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        return Attachment(headers={self.header: f"{self.prefix} {secret.get_secret_value()}"})

    def with_app(self, encryption: Encryption, client_id: str, client_secret: SecretStr) -> Self:
        """The same row with the vendor's app registration, the secret sealed."""
        sealed = base64.urlsafe_b64encode(encryption.seal(client_secret.get_secret_value()))
        return self.model_copy(update={"client_id": client_id, "client_secret": sealed.decode()})

    def app(self, encryption: Encryption) -> tuple[str, str]:
        """The app's id and its secret, unsealed; a row without them cannot sign in."""
        if self.client_id is None or self.client_secret is None:
            raise Refused(Refusal.AUTH_MISSING, "this service has no app registered")
        sealed = base64.urlsafe_b64decode(self.client_secret)
        return self.client_id, encryption.unseal(sealed).get_secret_value()

    def begin(self, encryption: Encryption, state: str, verifier: str, redirect: str) -> str:
        """Where the browser goes to sign in: the vendor's authorize URL with our state and PKCE."""
        if self.authorize_url is None:
            raise Refused(Refusal.MALFORMED_CALL, f"the {self.grant} grant has no sign-in page")
        client_id, _ = self.app(encryption)
        page = urlsplit(str(self.authorize_url))
        query = {
            **dict(parse_qsl(page.query)),
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect,
            "scope": " ".join(self.scopes),
            "state": state,
            "code_challenge": challenge(verifier),
            "code_challenge_method": "S256",
        }
        return page._replace(query=urlencode(query)).geturl()

    def missing(self) -> Refused:
        if self.client_id is None:
            return Refused(Refusal.AUTH_MISSING, "this service has no app registered")
        return Refused(Refusal.SIGN_IN_REQUIRED, "the user has not signed in")

    def alone(self) -> bool:
        """Whether it signs in by itself: client_credentials takes a token as the app, no user."""
        return self.grant == "client_credentials"

    def asked(self) -> dict[str, str]:
        """The client_credentials form: the grant, and the scopes when the service names any."""
        form = {"grant_type": "client_credentials"}
        if self.scopes:
            form["scope"] = " ".join(self.scopes)
        return form

    async def token(
        self,
        http: httpx.AsyncClient,
        encryption: Encryption,
        form: dict[str, str],
        refused: Refusal,
    ) -> Secret:
        """One POST to the token endpoint as the app; a refused grant raises the given refusal."""
        client_id, client_secret = self.app(encryption)
        data = {**form, "client_id": client_id, "client_secret": client_secret}
        try:
            answer = await http.post(
                str(self.token_url), data=data, headers={"Accept": "application/json"}
            )
        except httpx.TransportError as error:
            raise Refused(
                Refusal.UNREACHABLE, f"the token endpoint did not answer: {error}"
            ) from error
        if answer.status_code != httpx.codes.OK:
            message = f"the token endpoint answered HTTP {answer.status_code}"
            raise Refused(refused, message)
        return granted(answer.json(), datetime.now(UTC))

    async def exchange(
        self,
        http: httpx.AsyncClient,
        encryption: Encryption,
        code: str,
        verifier: str,
        redirect: str,
    ) -> Secret:
        """The code the vendor sent the browser back with, exchanged for the token."""
        form = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect,
            "code_verifier": verifier,
        }
        return await self.token(http, encryption, form, Refusal.CREDENTIAL_REJECTED)

    async def renew(
        self, http: httpx.AsyncClient, encryption: Encryption, refresh: SecretStr | None
    ) -> Secret | None:
        """A fresh token: the app's own by client_credentials, else from the refresh token.

        None without a refresh token; a refused grant expires the credential.
        """
        if self.alone():
            return await self.token(http, encryption, self.asked(), Refusal.CREDENTIAL_REJECTED)
        if refresh is None:
            return None
        form = {"grant_type": "refresh_token", "refresh_token": refresh.get_secret_value()}
        return await self.token(http, encryption, form, Refusal.CREDENTIAL_EXPIRED)
