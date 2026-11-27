"""Password hashing, credential generation and login throttling (stdlib only)."""
import hashlib
import hmac
import secrets
import threading
import time

_SCRYPT = dict(n=2**14, r=8, p=1, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, salt_hex, digest_hex = stored.split("$")
        if algo != "scrypt":
            return False
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), **_SCRYPT)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


# Short, unambiguous words so a temporary password can be read off a printed card
# or dictated over the phone, in any accent.
_WORDS = (
    "amber anchor apollo arctic aurora axis beacon birch bolt breeze cedar comet "
    "copper coral cosmos crystal delta drift echo ember falcon fjord flare forest "
    "galaxy glacier harbor helix horizon indigo iris jade jet kite lagoon laser "
    "lumen lunar maple matrix meteor mint nebula nova oasis ocean onyx orbit "
    "orchid photon pixel planet polar prism pulse quartz radar raven ridge river "
    "rocket sage signal solar sonic spark spruce summit tango tidal titan topaz "
    "vector velvet vista volt willow zenith zephyr"
).split()


def generate_password() -> str:
    words = [secrets.choice(_WORDS).capitalize() for _ in range(3)]
    return "-".join(words) + "-" + str(secrets.randbelow(900) + 100)


def new_token() -> str:
    return secrets.token_urlsafe(32)


class LoginThrottle:
    """Locks a (client, key) pair after repeated failures."""

    def __init__(self, max_failures: int = 6, window: int = 900):
        self.max_failures = max_failures
        self.window = window
        self._fails: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str) -> list[float]:
        now = time.time()
        hits = [t for t in self._fails.get(key, []) if now - t < self.window]
        self._fails[key] = hits
        return hits

    def blocked(self, key: str) -> bool:
        with self._lock:
            return len(self._recent(key)) >= self.max_failures

    def fail(self, key: str) -> None:
        with self._lock:
            self._recent(key).append(time.time())

    def clear(self, key: str) -> None:
        with self._lock:
            self._fails.pop(key, None)
