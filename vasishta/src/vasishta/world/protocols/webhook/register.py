"""Setting a webhook up: our address and secret put into the vendor's create call, then the row."""

import secrets
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from uuid import UUID, uuid4

from pydantic import HttpUrl, SecretStr

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.rest.result import Response
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.protocols.webhook.webhook import Registration, Webhook, WebhookConfig, hashed
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.paths import at, place
from vasishta.world.security.webhook.signing import Signing

#: The vendor's create call, sent as any REST call is.
Rest = Callable[[RestCall], Awaitable[Response]]
TOKEN_BYTES = 32
CREATED = range(200, 300)


def address(public_url: HttpUrl, token: str) -> str:
    return f"{str(public_url).rstrip('/')}/webhooks/{token}"


def check(call: WebhookCall, scheme: Signing) -> None:
    """A registration only for a vendor whose row takes one, and always for one that does."""
    if call.registration is not None and not scheme.url_paths:
        message = f"{call.service} takes the address from the user; call again without registration"
        raise Refused(Refusal.MALFORMED_CALL, message)
    if call.registration is None and scheme.url_paths:
        message = f"{call.service} creates webhooks through its API; pass its create call"
        raise Refused(Refusal.MALFORMED_CALL, message)


def create_call(
    service: str,
    registration: Registration,
    scheme: Signing,
    address: str,
    secret: SecretStr | None,
) -> RestCall:
    """The vendor's create call with our address, and our secret when we issue it, put in."""
    body = registration.body
    for path in scheme.url_paths:
        body = place(body, path, address)
    if secret is not None:
        for path in scheme.secret_paths:
            body = place(body, path, secret.get_secret_value())
    return RestCall(
        service=service,
        method=registration.method,
        endpoint=registration.endpoint,
        path_params=registration.path_params,
        query_params=registration.query_params,
        body=body,
        headers=registration.headers,
    )


def read_reply(response: Response, scheme: Signing) -> tuple[str | None, SecretStr | None]:
    """The vendor's id for the webhook, and its signing secret when the vendor issues one."""
    if response.status not in CREATED:
        message = f"HTTP {response.status}: the service did not create the webhook"
        raise Refused(Refusal.NOT_LIVE, message)
    vendor_id = at(response.body, scheme.reply_id_path) if scheme.reply_id_path else None
    return (None if vendor_id is None else str(vendor_id)), scheme.issued_by.read(response.body)


async def register(
    host: Host, user_id: UUID, service_id: UUID, call: WebhookCall, auth: Auth, rest: Rest
) -> Webhook:
    """The row for a webhook the vendor now knows, or will test, with the secret sealed in it."""
    scheme = auth.signing()
    check(call, scheme)
    token, secret, vendor_id = secrets.token_urlsafe(TOKEN_BYTES), scheme.issued_by.made(), None
    if call.registration is not None:
        where = address(host.config.public_url, token)
        sent = create_call(call.service, call.registration, scheme, where, secret)
        vendor_id, issued = read_reply(await rest(sent), scheme)
        secret = secret or issued
    return Webhook(
        id=uuid4(),
        service_id=service_id,
        user_id=user_id,
        label=call.label,
        token_hash=hashed(token),
        secret=host.encryption.seal(secret.get_secret_value()) if secret else None,
        state=scheme.handshake.starts,
        config=WebhookConfig(
            outcome=call.outcome,
            registration=call.registration,
            vendor_id=vendor_id,
            key_id=host.encryption.key_id,
        ),
        created_at=datetime.fromtimestamp(host.now(), UTC),
    )
