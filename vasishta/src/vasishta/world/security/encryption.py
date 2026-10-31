"""Secrets at rest: AES-256-GCM under the master key, a fresh nonce in front of each one."""

import base64
import hashlib
import os
from dataclasses import dataclass
from typing import Self

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused

KEY_BYTES = 32
NONCE_BYTES = 12
KEY_ID_CHARS = 16


@dataclass(frozen=True)
class Encryption:
    key: bytes
    key_id: str

    @classmethod
    def of(cls, master_key: SecretStr) -> Self:
        """The master key is urlsafe base64 of 32 random bytes; anything else stops the boot."""
        key = base64.urlsafe_b64decode(master_key.get_secret_value())
        if len(key) != KEY_BYTES:
            message = "the master key must be urlsafe base64 of 32 bytes"
            raise ValueError(message)
        return cls(key=key, key_id=hashlib.sha256(key).hexdigest()[:KEY_ID_CHARS])

    def seal(self, text: str) -> bytes:
        nonce = os.urandom(NONCE_BYTES)
        return nonce + AESGCM(self.key).encrypt(nonce, text.encode(), None)

    def unseal(self, sealed: bytes) -> SecretStr:
        nonce, ciphertext = bytes(sealed[:NONCE_BYTES]), bytes(sealed[NONCE_BYTES:])
        try:
            text = AESGCM(self.key).decrypt(nonce, ciphertext, None)
        except InvalidTag as error:
            message = "the stored secret does not open with this master key"
            raise Refused(Refusal.CREDENTIAL_REJECTED, message) from error
        return SecretStr(text.decode())
